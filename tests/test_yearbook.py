"""Synthetic fixtures only. Running this suite should never touch the user's history."""

import json
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent-yearbook/scripts"))
import yearbook as y  # noqa: E402
from sources import Reader, epoch, usage  # noqa: E402

AT = "2024-04-05T06:14:00Z"
STAMP = epoch(AT)
CUTOFF = epoch("2024-12-24T01:03:00Z")


class YearbookTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.r = Reader(self.root, 2024, ZoneInfo("Asia/Shanghai"), CUTOFF)

    def lines(self, name, *items):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in items), encoding="utf8")
        return path

    def sql(self, name, query):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(p)) as db, db:
            db.executescript(query)

    def test_codex_prefer_db_and_exclude_child(self):
        self.sql(
            ".codex/state_7.sqlite",
            f"""
            CREATE TABLE threads(id TEXT, source TEXT, cwd TEXT, created_at INTEGER, updated_at INTEGER, tokens_used INTEGER, first_user_message TEXT);
            INSERT INTO threads VALUES('main','cli','/a/work',{STAMP},{STAMP},230,'fallback');
            INSERT INTO threads VALUES('child','subagent','/a/work',{STAMP},{STAMP},690,'not a user');
            INSERT INTO threads VALUES('dehydrated','cli','/a/work',{STAMP},{STAMP},0,'first only');""",
        )
        self.sql(
            ".codex/thread_history_2.sqlite",
            f"""
            CREATE TABLE thread_items(thread_id TEXT, created_at_ms INTEGER, item_json TEXT,item_type TEXT);
            INSERT INTO thread_items VALUES('main',{STAMP * 1000},'{{"content":[{{"type":"text","text":"为什么"}}]}}','userMessage');
            INSERT INTO thread_items VALUES('child',{STAMP * 1000},'{{"content":"ignored"}}','userMessage');""",
        )
        for sid in ["main", "child"]:
            self.lines(
                f".codex/sessions/{sid}.jsonl",
                {"type": "session_meta", "payload": {"id": sid}},
                {
                    "timestamp": AT,
                    "type": "event_msg",
                    "payload": {"type": "user_message", "message": "duplicate"},
                },
                {"timestamp": AT, "type": "token_usage_record", "payload": {"usage": {"total_tokens": 999}}},
            )
        self.lines(".codex/history.jsonl", {"session_id": "main", "ts": STAMP, "text": "duplicate"})
        b = y.summarize(self.r.collect())
        self.assertEqual((b["prompts"], b["tokens"], b["measured"]), (2, 230, 1))
        self.assertEqual(b["topics"]["追问原因"], 1)
        self.assertEqual(b["errors"], {})

    def test_codex_rollout_snapshots_and_mirrors(self):
        log = [
            {"type": "session_meta", "payload": {"id": "sid"}},
            {
                "timestamp": AT,
                "type": "event_msg",
                "payload": {"type": "user_message", "message": "question"},
            },
            {"timestamp": AT, "type": "response_item", "payload": {"role": "user", "content": "duplicate"}},
        ]
        for total in (150, 180, 180):
            log.append(
                {
                    "type": "event_msg",
                    "timestamp": AT,
                    "payload": {
                        "type": "token_count",
                        "info": {"total_token_usage": {"total_tokens": total}},
                    },
                }
            )
        self.lines(".codex/archived_sessions/log.jsonl", *log)
        self.lines(".codex/sessions/log.jsonl", *log)
        self.lines(
            ".codex/sessions/internal.jsonl",
            {"type": "session_meta", "payload": {"source": {"subagent": {}}}},
            *log[1:],
        )
        b = y.summarize(self.r.collect())
        self.assertEqual((b["prompts"], b["tokens"]), (1, 180))

    def test_claude_partial_history_and_tokens(self):
        self.lines(
            ".claude/history.jsonl",
            {"sessionId": "c", "timestamp": STAMP * 1000, "display": "排查问题"},
            {"sessionId": "new", "timestamp": "2023-09-01T00:00:00Z", "display": "去年"},
        )
        msg = {
            "sessionId": "c",
            "type": "assistant",
            "timestamp": AT,
            "message": {
                "id": "answer",
                "usage": {"input_tokens": 10, "output_tokens": 20, "cache_read_input_tokens": 5},
            },
        }
        human = {"sessionId": "c", "timestamp": AT, "type": "user", "message": {"content": "为什么"}}
        self.lines(
            ".claude/projects/home/session.jsonl",
            human,
            msg,
            msg,
            dict(human, sessionId="new"),
            dict(human, sessionId="bot", isSidechain=True),
            dict(human, sessionId="metadata", isMeta=True),
        )
        b = y.summarize(self.r.collect())
        self.assertEqual((b["prompts"], b["tokens"]), (2, 35))
        self.assertEqual(b["topics"], {"排查问题": 1, "追问原因": 1})

    def test_independent_workbuddy_and_dsh(self):
        self.lines(
            ".workbuddy-ai/projects/one/log.jsonl",
            {"role": "user", "timestamp": AT, "content": "工具报错 <user_query>优化体验</user_query>"},
            {
                "role": "user",
                "timestamp": AT,
                "content": "fake",
                "providerData": {"startsNewUserRequest": False},
            },
            {"role": "assistant", "timestamp": AT, "providerData": {"usage": {"totalTokens": 321}}},
        )
        user = {
            "time": AT,
            "type": "user/message",
            "data": {"source": {"kind": "user"}, "content": [{"type": "text", "text": "为什么"}]},
        }
        rows = [
            {"type": "session", "id": "main"},
            user,
            {"time": AT, "type": "assistant/message", "data": {"usage": {"total_tokens": 150}}},
        ]
        file = self.lines(".dsh/sessions/one/session-v4.jsonl", *rows)
        if sys.version_info >= (3, 14):
            from compression import zstd

            file.with_suffix(".jsonl.zst").write_bytes(zstd.compress(file.read_bytes()))
            file.unlink()
        self.lines(".dsh/sessions/one/session.jsonl", *rows)
        self.lines(
            ".dsh/sessions/two/session.jsonl", {"type": "session", "id": "other", "delegationDepth": 1}, user
        )
        b = y.summarize(self.r.collect())
        self.assertEqual(b["prompts"], 2)
        self.assertEqual(b["tokens"], 471)
        self.assertEqual(b["topics"], {"打磨体验": 1, "追问原因": 1})
        self.assertEqual(b["errors"], {})

    def test_readonly_sqlite_adapters(self):
        self.sql(
            ".hermes/state.db",
            f"""
            CREATE TABLE sessions(id TEXT,source TEXT,started_at INTEGER, input_tokens INTEGER, output_tokens INTEGER);
            INSERT INTO sessions VALUES('h','cli',{STAMP},10,7),('auto','cron',{STAMP},10,7),('past','cli',1672531200,999,99);
            CREATE TABLE messages(session_id TEXT,timestamp INTEGER,content TEXT,role TEXT);
            INSERT INTO messages VALUES('h',{STAMP},'你好','user'),('auto',{STAMP},'skip','user'),('past',{STAMP},'跨年','user');""",
        )
        self.sql(
            ".local/share/opencode/opencode.db",
            f"""
            CREATE TABLE session(id TEXT,parent_id TEXT,directory TEXT);
            CREATE TABLE message(id TEXT,session_id TEXT,time_created INTEGER,data TEXT);
            CREATE TABLE part(id TEXT,message_id TEXT,data TEXT);
            INSERT INTO session VALUES('o',NULL,'/private/project');
            INSERT INTO message VALUES('p','o',{STAMP * 1000},'{{"role":"user"}}'),('a','o',{STAMP * 1000},'{{"role":"assistant","tokens":{{"input":10,"output":12,"cache":{{"read":5}}}}}}');
            INSERT INTO part VALUES('x','p','{{"type":"text","text":"确认"}}');""",
        )
        b = y.summarize(self.r.collect())
        self.assertEqual((b["prompts"], b["tokens"], b["measured"]), (3, 44, 2))
        self.assertEqual(b["errors"]["Hermes · 跨年会话总量未计入"], 1)

    def test_other_locations(self):
        self.lines(
            ".pi/agent/sessions/x/sid.jsonl",
            {"type": "message", "message": {"role": "user", "content": "图表", "timestamp": STAMP}},
        )
        self.lines(
            ".openclaw/agents/x/sessions/sid.jsonl",
            {"type": "message", "timestamp": AT, "message": {"role": "user", "content": "UI"}},
        )
        self.lines(
            ".gemini/tmp/key/chats/session-a.json",
            {"messages": [{"type": "user", "timestamp": AT, "content": "why"}]},
        )
        self.lines(
            ".gemini/antigravity/brain/f/.system_generated/logs/transcript_full.jsonl",
            {"type": "USER_INPUT", "created_at": AT, "content": "<USER_REQUEST>好的</USER_REQUEST>"},
        )
        self.lines(
            ".cursor/projects/x/agent-transcripts/t.jsonl",
            {"role": "user", "message": {"content": "skip, no timestamp"}},
            {"role": "user", "timestamp": AT, "message": {"content": "ok"}},
        )
        self.lines(
            ".copilot/session-state/m/events.jsonl",
            {"type": "user.message", "timestamp": AT, "data": {"content": "好看"}},
        )
        b = y.summarize(self.r.collect())
        self.assertEqual((b["prompts"], len(b["agents"])), (6, 6))
        self.assertEqual(b["errors"]["Cursor · 缺少时间戳，未计入"], 1)

    def test_year_cutoff_aggregate_and_redaction(self):
        self.lines(".codex/history.jsonl", {"session_id": "must not load", "ts": STAMP, "text": "private"})

        def q(ts, msg):
            return dict(
                agent="Example",
                session="private-session",
                role="user",
                project="/home/secret/private_project",
                timestamp=ts,
                text=msg,
            )

        f = self.lines(
            "data.jsonl",
            q("2023-12-31T15:59:00Z", "前一年"),
            q("2023-12-31T16:05:00Z", "秘密对话 secret123 <script>"),
            q("2024-01-02T01:00:00+08:00", "OK！"),
            q("2024-01-02T02:00:00+08:00", "ok"),
            q(AT, "继续。"),
            q("2024-12-28T01:02:00Z", "还没到"),
            q(AT, "<environment_context>ignored"),
            dict(q(AT, "not counted"), role="assistant", tokens=12),
        )
        b = y.summarize(self.r.collect([f], only_extra=True))
        self.assertEqual(
            (b["prompts"], b["days"], b["streak"], b["first"], b["through"]),
            (4, 3, 2, "2024-01-01", "2024-12-24"),
        )
        self.assertEqual((b["sessions"], b["followups"], b["tokens"]), (1, 1, 12))
        self.assertEqual(b["short_words"], {"ok": 2, "继续": 1})
        self.assertEqual(b["seconds"], {"ok": 1})
        self.assertEqual(b["hours"][14], 1)
        self.assertEqual(y.summarize(self.r, True)["projects"][0]["name"], "private_project")
        html = y.render(b, y.draft(b))
        for key in ("private_project", "private-session", "secret123", "秘密对话", "/home/secret"):
            self.assertNotIn(key, json.dumps(b, ensure_ascii=False))
            self.assertNotIn(key, html)
        for placeholder in ("@@press/", "@@DATA@@", "@@report."):
            self.assertNotIn(placeholder, html)
        self.assertIn("connect-src 'none'", html)

    def test_validation_and_inert_data(self):
        self.r.agent = "A"
        self.r.ask("session", AT, "/home/secret/特别项目", "一个问题")
        b = y.summarize(self.r, True)
        for field, value in [
            ("title", "特别项目总监"),
            ("title", "发了199条消息"),
            ("observation", "</script><script>"),
            ("reason", "http://example.com"),
            ("memories", [{"day": "2024-01-01", "text": "臆造"}]),
        ]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                y.curated(b, {**y.draft(b), field: value})
        draft = y.draft(b)
        draft["music"]["cover"] = "stream"
        with self.assertRaises(ValueError):
            y.curated(b, draft)
        b["projects"][0]["name"] = '</script><img onerror="bad()">'
        html = y.render(b, y.draft(b))
        self.assertNotIn("</script><img", html)
        self.assertIn("\\u003c/script\\u003e", html)

    def test_poem_and_private_reading_validation(self):
        self.r.agent = "Sample"
        self.r.ask("s", STAMP, None, "图表会更清楚吗？")
        b = y.summarize(self.r)
        s = y.draft(b)
        day = b["first"]
        s["memories"] = [dict(day=day, text="有张图。", topic="可视化", aside="今天的图只给自己看。")]
        s["gloss"] = {"days": "这一天。"}
        s["verse"] = {"projects": "望天门山"}
        c = y.curated(b, s)
        self.assertEqual(c["memories"][0]["agent"], "Sample")
        self.assertEqual(set(y.SCENES), set(c["poems"]))
        self.assertEqual(c["poems"]["projects"]["excerpt"], "孤帆一片日边来")
        self.assertNotIn("今天的图", (y.ASSETS / "postcard.js").read_text())
        for f, v in [
            ("verse", {"projects": "小池"}),
            ("gloss", {"x": "无章节"}),
            ("gloss", {"hours": "<img>"}),
            ("memories", [dict(day=day, text="回忆", topic="不存在的主题", aside="不属实")]),
        ]:
            with self.subTest(field=f), self.assertRaises(ValueError):
                y.curated(b, {**s, f: v})
        self.assertEqual(y.poems.select({}, [2] + [0] * 23)["hours"]["name"], "竹里馆")

    def test_nothing_fabricated(self):
        self.assertIsNone(y.summarize(self.r.collect()))
        self.assertEqual(usage({"total_tokens": 51, "output_tokens": 21}), 51)
        self.assertFalse(y.safe_label("sk-abcdefghijklmnop"))
        self.assertTrue(y.safe_label("network-task-ui"))
        self.r.agent = "One"
        self.r.ask("s", STAMP, None, "test")
        b = y.summarize(self.r)
        self.assertEqual((b["measured"], b["tokens"], b["projects"], b["followups"]), (0, 0, [], 0))
        self.assertNotIn("OK", json.dumps(y.draft(b)))

    def test_turn_runs_are_scoped_and_not_manual_retries(self):
        self.sql(
            ".codex/state_7.sqlite",
            """CREATE TABLE threads(id TEXT, source TEXT);
        INSERT INTO threads VALUES ('human','cli'),('machine','cli'),('child','subagent');""",
        )
        self.sql(
            ".codex/thread_history_2.sqlite",
            """
        CREATE TABLE thread_items(thread_id TEXT,turn_id TEXT,item_type TEXT,item_json TEXT,created_at_ms INTEGER);
        CREATE TABLE thread_turns(thread_id TEXT,turn_id TEXT,status TEXT,started_at INTEGER,completed_at INTEGER,rollout_ordinal INTEGER);
        """,
        )
        with closing(sqlite3.connect(self.root / ".codex/thread_history_2.sqlite")) as db, db:
            for sid, states, phrase in [
                ("human", "iccc", "继续！"),
                ("machine", "ffffccf", "<heartbeat>secret</heartbeat>"),
                ("child", "ffffffc", "<heartbeat>secret</heartbeat>"),
                ("removed", "ffffffc", "<heartbeat>secret</heartbeat>"),
            ]:
                for i, status in enumerate(states):
                    now = STAMP + 120 * i
                    row = {"f": "failed", "i": "interrupted", "c": "completed"}[status]
                    db.execute(
                        "insert into thread_items values (?,?,?,?,?)",
                        (sid, str(i), "userMessage", json.dumps({"content": phrase}), now * 1000),
                    )
                    db.execute(
                        "insert into thread_turns values (?,?,?,?,?,?)", (sid, str(i), row, now, now + 2, i)
                    )
        b = y.summarize(self.r.collect())
        echo = b["episodes"]["interrupted"]
        auto = b["episodes"]["failed"]
        self.assertEqual((b["prompts"], b["sessions"]), (4, 1))
        self.assertEqual(
            (echo["echo"], echo["count"], echo["completed"], echo["automated"]), ("继续", 1, 3, False)
        )
        self.assertEqual(
            (echo["start"], echo["resume"]), ("2024-04-05T14:14+08:00", "2024-04-05T14:16+08:00")
        )
        self.assertEqual((auto["count"], auto["completed"], auto["automated"]), (4, 2, True))
        self.assertNotIn("secret", json.dumps(b))
        self.assertNotIn("secret", y.render(b, y.draft(b)))

    def test_moment_paths_stay_inside_one_agent_and_one_chat(self):
        for agent, sid, minutes, msg in [
            ("A", "red", 0, "OK"),  # opening, not a reply
            ("B", "red", 1, "继续"),
            ("A", "red", 2, "顺便帮我看一下图表 private-data"),
            ("B", "red", 3, "OK"),
            ("A", "red", 4, "OK！"),
            ("A", "blue", 5, "OK"),
            ("A", "red", 6, "ok"),
            ("A", "red", 7, "不对，还是有差额"),
            ("A", "red", 8, "OK"),
            ("A", "red", 24 * 60, "继续"),
            ("A", "red", 24 * 60 + 1, "继续。"),
        ]:
            self.r.agent = agent
            self.r.ask(sid, STAMP + minutes * 60, "", msg)
        b = y.summarize(self.r)
        m = b["moments"]
        seq = m["sequences"]["ok"]
        self.assertEqual(dict(seq["byAgent"]), {"A": 3, "B": 1})
        self.assertEqual(seq["run"]["count"], 2)
        self.assertEqual(seq["run"]["sameChatAs"], ["继续"])
        self.assertEqual(seq["nextWord"], {"ok": 1, "继续": 1})
        self.assertEqual(seq["nextLead"], {"不对": 1})
        self.assertEqual(seq["run"]["after"]["tags"], ["差额"])
        self.assertEqual(m["starts"]["顺便"]["later"], 6)
        self.assertEqual(m["days"]["2024-04-05"]["chats"], 3)
        self.assertEqual(m["hours"]["14"]["replies"], {"ok": 4, "继续": 2})
        self.assertEqual(len(m["returns"]), 1)
        self.assertEqual([e["word"] for e in m["returns"][0]], ["ok", "继续"])
        self.assertNotIn("private-data", json.dumps(m, ensure_ascii=False))
        self.assertNotIn("red", json.dumps(m, ensure_ascii=False))
        self.assertNotIn("blue", json.dumps(m, ensure_ascii=False))

    def test_only_predefined_cues_and_limited_reminders_leave_the_brief(self):
        self.r.agent = "Example"
        self.r.ask("private", AT, None, "帮我处理私密行。```导入``` /Users/secret/字体 https://invalid/超时")
        self.r.ask("private", STAMP + 1, None, "这条里有Excel和导出、核对、审批、表情 secret123")
        self.r.ask("private", STAMP + 2, None, "x" * 800 + "论文")
        b = y.summarize(self.r)
        m = b["moments"]
        self.assertEqual(set(m["subjects"]), {"Excel", "导出", "核对", "审批", "表情"})
        reduced = y.moments.details(b)
        self.assertEqual(len(reduced["days"]["2024-04-05"]["tags"]), 2)
        for field in ("starts", "returns", "subjects", "sequences"):
            self.assertNotIn(field, reduced)
        for term in ("私密行", "private", "secret123", "/Users/"):
            self.assertNotIn(term, json.dumps(b, ensure_ascii=False))
        b.pop("moments")
        self.assertIn("Agent Yearbook v" + y.VERSION, y.render(b, y.draft(b)))

    def test_one_nickname_with_verified_evidence_and_public_card_metrics(self):
        self.r.agent = "Example"
        for i, msg in enumerate(["另外一个问题", "OK", "OK", "图表"]):
            self.r.ask("s", STAMP + i * 60, "/home/secret/内部文档", msg)
        b = y.summarize(self.r, True)
        story = dict(
            y.draft(b),
            title="复读机",
            observation="仅本机可见的说明",
            evidence=["start:另外", "reply:ok"],
            stats=["run:ok", "reply:ok", "start:另外"],
            copy={"issue": "另外", "coverTail": "还想补一句。", "tagline": "再来一回。"},
            dayNotes={"2024-04-05": "这天有一张图表。"},
            hourNotes={"14": "午后。"},
        )
        chosen = y.curated(b, story)
        self.assertEqual(chosen["openingCount"], 1)
        self.assertEqual(chosen["title"], "复读机")
        self.assertEqual([r[0] for r in chosen["stats"]], [2, 2, 1])
        self.assertEqual(chosen["copy"]["tagline"], "再来一回。")
        self.assertNotIn("identities", chosen)
        self.assertNotIn("evidence", chosen)
        for key, value in [
            ("evidence", ["start:没有这个词"]),
            ("evidence", []),
            ("stats", ["days", "days", "prompts"]),
            ("stats", ["subject:图表", "days", "agents"]),
            ("stats", ["run:继续", "days", "agents"]),
            ("title", "复读机｜小喇叭"),
            ("title", "#回声派"),
            ("title", "内部文档达人"),
            ("copy", {"tagline": "发了123条消息"}),
            ("copy", {"tagline": "我来啦。＃别的标签"}),
        ]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                y.curated(b, dict(story, **{key: value}))
        for change in (
            dict(identities="不是列表"),
            dict(dayNotes={"2024-04-04": "没有记录"}),
            dict(hourNotes={"3": "没有记录"}),
            dict(copy={"issue": "其实", "coverTail": "并无此事"}),
        ):
            with self.assertRaises(ValueError):
                y.curated(b, dict(story, **change))

    def test_draft_selects_one_habit_and_legacy_story_never_exports_alternatives(self):
        self.r.agent = "Example"
        for i, msg in enumerate(["如果下雨", "如果天晴", "如果降温", "OK", "OK", "OK"]):
            self.r.ask("s", STAMP + i * 60, None, msg)
        b = y.summarize(self.r)
        story = y.draft(b)
        self.assertNotIn("identities", story)
        self.assertEqual(len(story["evidence"]), 1)
        self.assertTrue(y.curated(b, story)["title"])
        first = dict(
            prefix="旧前缀",
            title="小喇叭",
            tagline="我再说一遍。",
            observation="只给自己看的原因。",
            evidence=["reply:ok"],
            stats=["days", "reply:ok", "start:如果"],
        )
        second = dict(first, prefix="假设派", title="另一个外号", observation="另一个故事。")
        old = dict(story, identities=[first, second])
        card = y.curated(b, old)
        self.assertEqual(card["title"], first["title"])
        self.assertEqual(card["copy"]["tagline"], first["tagline"])
        self.assertEqual([r[0] for r in card["stats"]], [1, 3, 3])
        html = y.render(b, old)
        for text in ["旧前缀", "假设派", "另一个外号", "另一个故事", "data-identity", "哪一款最像你"]:
            self.assertNotIn(text, html)
        del story["evidence"]  # v0.6.0 had just the name and anecdote.
        self.assertEqual(y.curated(b, story)["title"], story["title"])

    def test_unknown_or_unfinished_turns_block_a_run(self):
        self.r.agent = "A"
        self.r.ask("s", STAMP, None, "OK")
        for i, status in enumerate(
            ["failed", "failed", "inProgress", "completed", "interrupted", "failed", "completed"]
        ):
            self.r.turn("gap", STAMP + i, status, None)
        for status in ("failed", "failed"):
            self.r.turn("cut", STAMP, status, "other")
        self.r.turn("cut", CUTOFF - 100, "completed", "other", CUTOFF + 2)
        self.r.turn("elsewhere", STAMP + 1, "completed", "other")
        self.assertEqual(y.summarize(self.r)["episodes"], {})

    def test_work_spreads_require_a_real_pair_and_count_same_thread_replies(self):
        self.r.agent = "A"
        for i, msg in enumerate(["订单退款金额和金额", "OK", "继续", "ok", "订单和金额", "退款金额", "ok"]):
            self.r.ask("s", STAMP + i * 21600, "", msg)
        self.r.ask("other", STAMP + 7 * 21600, "", "退款")
        self.r.ask("other", STAMP + 8 * 21600, "", "金额。```退款``` https://example.invalid/退款")
        b = y.summarize(self.r)
        self.assertEqual(b["not_last"]["ok"], 2)
        self.assertEqual(b["short_words"]["ok"], 3)
        self.assertEqual(
            b["work"]["退款·金额"], dict(first="2024-04-05", last="2024-04-06", messages=2, days=2, chats=1)
        )
        story = y.draft(b)
        story["spreads"] = [
            dict(pair="退款·金额", head="退多少？", body="再核对一下。", mark="算一算", days=789)
        ]
        self.assertEqual(y.curated(b, story)["spreads"][0]["days"], 2)
        story["spreads"][0]["pair"] = "不存在的标签"
        with self.assertRaises(ValueError):
            y.curated(b, story)

    def test_b_side_requires_a_recurring_topic_not_a_reconstructed_quote(self):
        data = [
            ("a", "继续", "interrupted"),
            ("a", "继续", "completed"),
            ("b", "查发票：private", "interrupted"),
            ("b", "换个方向", "interrupted"),
            ("b", "再看发票", "completed"),
        ]
        rows = [
            dict(session=sid, agent="Custom", timestamp=STAMP + i, role="user", text=text, status=kind)
            for i, (sid, text, kind) in enumerate(data)
        ]
        path = self.lines("example.jsonl", *rows)
        b = y.summarize(self.r.collect([path], only_extra=True))
        self.assertEqual(b["episodes"]["interrupted"]["echo"], "继续")
        extra = b["episodes"]["encore"]
        self.assertEqual(
            (extra["topic"], extra["count"], extra["completed"], extra["echo"]), ("发票", 2, 1, None)
        )
        self.assertNotIn("private", json.dumps(b))

    def test_import_status_and_missing_turn_are_separate(self):
        rows = [
            dict(agent="Custom", session="x", role="user", timestamp=STAMP + idx, text="继续", status=s)
            for idx, s in enumerate(("interrupted", "completed", "failed", "failed", "absent", "completed"))
        ]
        del rows[-2]["status"]
        file = self.lines("data.jsonl", *rows)
        b = y.summarize(self.r.collect([file], only_extra=True))
        self.assertEqual(list(b["episodes"]), ["interrupted"])
        self.assertEqual(b["episodes"]["interrupted"]["echo"], "继续")

    def test_inspire_custom_poems_and_motif_validation(self):
        picks = y.poems.inspire(count=4, exclude=["秋词·其一"])
        self.assertEqual(len(picks), 4)
        self.assertEqual(len({p["id"] for p in picks}), 4)
        self.assertTrue(all(p["name"] != "秋词·其一" for p in picks))
        self.assertIn("村居", {p["name"] for p in y.poems.INSPIRATIONS})
        self.assertIn("忙趁东风放纸鸢", {p["excerpt"] for p in y.poems.INSPIRATIONS})
        self.r.agent = "Sample"
        self.r.ask("s", STAMP, None, "帮我看看这段动画")
        b = y.summarize(self.r)
        s = y.draft(b)
        s["verse"] = {
            "cover": {
                "name": "秋词·其一",
                "author": "唐 · 刘禹锡",
                "lines": ["晴空一鹤排云上，", "便引诗情到碧霄。"],
                "excerpt": "晴空一鹤排云上",
            }
        }
        s["motif"] = {
            "poem": "秋词·其一",
            "verse": "晴空一鹤排云上，便引诗情到碧霄。",
            "imagery": "晴空云海与排云孤鹤",
            "palette": {
                "paper": "#f2efe8",
                "ink": "#202730",
                "accent": "#d04a2b",
                "dim": "#586673",
                "nightBg": "#141c26",
                "posters": ["#f2efe8", "#f7efe8", "#edf1f3"],
            },
            "slips": {"cover": "轻拂晴空，云鹤会循指尖穿云而来。"},
            "tracks": {"postmark": "碧霄初晴", "walk": "云间鹤影"},
        }
        c = y.curated(b, s)
        self.assertEqual(c["poems"]["cover"]["name"], "秋词·其一")
        self.assertEqual(c["poems"]["cover"]["excerpt"], "晴空一鹤排云上")
        self.assertEqual(c["motif"]["palette"]["paper"], "#f2efe8")
        self.assertEqual(c["motif"]["tracks"]["walk"], "云间鹤影")
        for bad_story in (
            dict(s, verse={"cover": {"name": "无句", "author": "唐", "lines": ["只有一行"]}}),
            dict(s, verse={"cover": {"name": "<script>", "author": "唐", "lines": ["一", "二"]}}),
            dict(s, motif={"palette": {"paper": "red"}}),
            dict(s, motif={"palette": {"posters": ["#111111", "#222222"]}}),
            dict(s, motif={"slips": {"unknown": "提示"}}),
            dict(s, motif={"tracks": {"unknown": "曲名"}}),
        ):
            with self.assertRaises(ValueError):
                y.curated(b, bad_story)

    def test_story_first_seed_requires_one_subject_one_poem_and_varied_scenes(self):
        self.r.agent = "Sample"
        self.r.ask("s", STAMP, None, "优化交互")
        b = y.summarize(self.r)
        story = y.draft(b)
        story["poem"] = {
            "name": "秋词·其一",
            "author": "唐 · 刘禹锡",
            "lines": ["晴空一鹤排云上，", "便引诗情到碧霄。"],
            "excerpt": "晴空一鹤排云上",
        }
        story["narrative"] = {
            "background": "反复试错的工作缝隙里，问题会在另一个窗口回来。",
            "emotion": "克制、耐心，带一点暖意。",
            "subject": "纸鸢",
            "cursorSubject": "纸鸢",
            "object": "反复回来的问题",
            "thesis": "这一年学会辨认什么值得回来。",
            "beats": {
                "opening": "第一次升起。",
                "tension": "线被拉紧。",
                "turn": "回头不是失败。",
                "return": "风变得可用。",
            },
        }
        layouts = ["hero", "split", "orbit", "timeline", "stack", "field", "quiet", "coda"]
        story["motif"] = {
            "subject": "纸鸢",
            "palette": {
                "paper": "#f4f0e8",
                "ink": "#273a3d",
                "main": "#2c6267",
                "accent": "#c87932",
                "dim": "#778786",
                "nightBg": "#142a2b",
                "posters": ["#f4f0e8", "#eff1ec", "#ece8df"],
            },
        }
        story["scenes"] = {
            key: {
                "beat": "opening" if i == 0 else "tension",
                "layout": layouts[i % len(layouts)],
                "focus": "看见主体与客体的关系",
                "subjectAction": "主体靠近后停顿",
                "objectAction": "客体留下可核验证据",
            }
            for i, key in enumerate(y.SCENES)
        }
        manifest = {
            "schema": y.SEED_SCHEMA,
            "story": {
                "background": story["narrative"]["background"],
                "emotion": story["narrative"]["emotion"],
                "thesis": story["narrative"]["thesis"],
                "subject": {"name": "纸鸢", "symbolism": "把风变成方向。", "motion": "被推远又牵回。"},
                "object": {"name": "反复回来的问题", "role": "主体要照看的现实。"},
                "arc": [
                    {"id": "opening", "scene": "第一次升起。", "emotion": "试探", "action": "从留白出现。"},
                    {"id": "tension", "scene": "线被拉紧。", "emotion": "牵挂", "action": "靠近又被推开。"},
                    {"id": "turn", "scene": "回头不是失败。", "emotion": "澄明", "action": "主动改变方向。"},
                    {"id": "return", "scene": "风变得可用。", "emotion": "安定", "action": "回到远景。"},
                ],
            },
            "visual": {
                "viewpoint": "平远斜线。",
                "negativeSpace": "大片留白。",
                "geometry": "一条线与一个主体。",
                "palette": "月白、黛蓝、朱砂。",
                "motion": "风场与弹性。",
                "concreteSubjects": ["纸鸢"],
                "cursorSubject": "纸鸢",
                "interaction": {"cursor": "纸鸢", "feedback": "靠近时线拉紧。"},
            },
        }
        seed = self.root / "aesthetic-seed.html"
        seed.write_text(
            '<script id="yearbook-seed" type="application/json">'
            + json.dumps(manifest, ensure_ascii=False)
            + "</script>",
            encoding="utf8",
        )
        selected = y.curated(b, story, y.validate_seed_html(seed))
        self.assertTrue(selected["singlePoem"])
        self.assertNotIn("poems", selected)
        self.assertEqual(selected["poem"]["name"], "秋词·其一")
        self.assertEqual(len(selected["scenes"]), len(y.SCENES))
        self.assertGreaterEqual(len({p["layout"] for p in selected["scenes"].values()}), 6)
        self.assertEqual(selected["motif"]["palette"]["main"], "#2c6267")
        html = y.render(b, story, seed_path=seed)
        self.assertIn('data-layout="${layout}"', html)
        self.assertIn('"singlePoem":true', html)

        # v0.13: the seed is inspiration, not a contract. Extra subjects, a sparse
        # manifest, reworked narrative wording and partial scenes are all accepted.
        loose = json.loads(json.dumps(manifest, ensure_ascii=False))
        loose["visual"]["concreteSubjects"] = ["纸鸢", "风线"]
        seed.write_text(
            '<script id="yearbook-seed" type="application/json">'
            + json.dumps(loose, ensure_ascii=False)
            + "</script>",
            encoding="utf8",
        )
        y.render(b, story, seed_path=seed)

        sparse_manifest = {
            "schema": y.SEED_SCHEMA,
            "story": {"subject": {"name": "纸鸢"}},
            "visual": {},
        }
        seed.write_text(
            '<script id="yearbook-seed" type="application/json">'
            + json.dumps(sparse_manifest, ensure_ascii=False)
            + "</script>",
            encoding="utf8",
        )
        sparse_story = json.loads(json.dumps(story, ensure_ascii=False))
        sparse_story["narrative"]["thesis"] = "按真实数据重写主题句。"
        sparse_story["narrative"]["beats"] = {"opening": "自定义节拍。"}
        sparse_story["scenes"] = {"cover": {"layout": "wide-open", "beat": "start"}}
        sparse_story["motif"] = {"palette": {"paper": "#f4f0e8", "ink": "#273a3d", "accent": "#c87932"}}
        relaxed = y.curated(b, sparse_story, y.validate_seed_html(seed))
        self.assertEqual(relaxed["narrative"]["thesis"], "按真实数据重写主题句。")
        self.assertEqual(relaxed["scenes"], {"cover": {"layout": "wide-open", "beat": "start"}})
        self.assertEqual(relaxed["motif"]["palette"]["accent"], "#c87932")
        # Missing motif subject, free-form layout and sparse scenes still render offline.
        y.render(b, sparse_story, seed_path=seed)
        # Story-mode CSS/JS no longer need magic keywords; only safety is checked.
        y.render(
            b,
            sparse_story,
            theme_css=":root { --paper: #f4f0e8; }",
            stage_js="const Stage = {};",
            seed_path=seed,
        )

        bad = json.loads(json.dumps(manifest, ensure_ascii=False))
        bad["visual"]["concreteSubjects"] = ["梅花"]
        seed.write_text(
            '<script id="yearbook-seed" type="application/json">'
            + json.dumps(bad, ensure_ascii=False)
            + "</script>",
            encoding="utf8",
        )
        with self.assertRaises(ValueError):
            y.render(b, story, seed_path=seed)


    def test_custom_visual_stage_embeds_offline_p5_and_blocks_network(self):
        self.r.agent = "Sample"
        self.r.ask("s", STAMP, None, "优化交互")
        b = y.summarize(self.r)
        s = y.draft(b)
        s["motif"] = {"palette": {"paper": "#f2efe8", "ink": "#222526", "accent": "#e2ae26"}}
        seed = self.root / "aesthetic-seed.html"
        seed.write_text("<html><body>INTERNAL_SEED_SENTINEL</body></html>", encoding="utf-8")
        css = ":root { --paper: #f2efe8; --peach: #e2ae26; }"
        stage = "const Stage = (() => ({ live(){return{pick:()=>-1,select(){},light(){},anchor(){},scene(){},point(){}};}, plate(){const c=document.createElement('canvas');c.width=1080;c.height=1620;return c;}, trail(){}, palette:()=>({paper:'#f2efe8',ink:'#222526',accent:'#e2ae26',posters:['#f2efe8','#f5f1e6','#edf2ea']}) }))();"
        html = y.render(b, s, theme_css=css, stage_js=stage, seed_path=seed)
        self.assertIn('<meta name="theme-color" content="#f2efe8">', html)
        self.assertIn("p5.js v1.9.4", html)
        self.assertIn("--peach: #e2ae26", html)
        self.assertIn("const Stage =", html)
        self.assertNotIn("INTERNAL_SEED_SENTINEL", html)
        self.assertNotIn("const Pond =", html)
        for bad_css in ("</style><script>bad()</script>", "@import url('x');", "background: url(https://x/a.png);"):
            with self.assertRaises(ValueError):
                y.render(b, s, theme_css=bad_css, stage_js=stage)
        for bad_js in (
            "</script><script>bad()</script>",
            "const Stage={}; fetch('https://example.com');",
            "const Stage={}; const u='http://x';",
            "const NotStage = {};",
        ):
            with self.assertRaises(ValueError):
                y.render(b, s, theme_css=css, stage_js=bad_js)
        with self.assertRaises(ValueError):
            y.render(b, s, theme_css=css, stage_js=stage, seed_path=self.root / "missing.html")

    def test_seed_shell_and_neo_orientalism_manifest_fields(self):
        shell = y.render_seed_shell()
        self.assertIn("p5.js v1.9.4", shell)
        self.assertNotIn("cdnjs.cloudflare.com", shell)
        self.assertIn('id="yearbook-seed"', shell)
        self.assertIn("perspectiveArchetype", shell)
        self.assertIn("algorithmFamily", shell)
        seed = self.root / "seed.html"
        manifest = {
            "schema": y.SEED_SCHEMA,
            "story": {"subject": {"name": "清泉"}},
            "visual": {
                "perspectiveArchetype": "高远上下呼应",
                "algorithmFamily": "障碍流体绕流 + 弹簧阻尼",
                "palette": "雨霁青瓷 #E4EBE7 ＋ 松烟墨绿 #2F5247 ＋ 明月素白 #FFFFFF",
            },
        }
        seed.write_text(
            '<script id="yearbook-seed" type="application/json">'
            + json.dumps(manifest, ensure_ascii=False)
            + "</script>",
            encoding="utf-8",
        )
        parsed = y.validate_seed_html(seed)
        self.assertEqual(parsed["visual"]["perspectiveArchetype"], "高远上下呼应")
        self.assertEqual(parsed["visual"]["algorithmFamily"], "障碍流体绕流 + 弹簧阻尼")

    def test_insights_and_v1_theatre_assemble_validation(self):
        self.r.agent = "Codex"
        for i, msg in enumerate(["排查接口报错", "为什么这样", "再打磨一下体验", "继续"]):
            self.r.ask("sess-1", STAMP + i * 300, "/home/me/SecretApp", msg)
        self.r.agent = "Claude"
        self.r.ask("sess-2", STAMP + 86400, "/home/me/SecretApp", "比较一下两个方案")
        b = y.summarize(self.r, True)
        ins = b["insights"]
        self.assertEqual(ins["agentRoles"][0]["role"], "主力长跑手")
        self.assertTrue(all(1 <= v <= 100 for v in ins["dimensions"].values()))
        self.assertEqual(ins["longestSession"]["prompts"], 4)

        seed = self.root / "seed.html"
        seed.write_text(
            '<html><body>SEED_PRIVATE_MARKER<script id="yearbook-seed" type="application/json">'
            + json.dumps({"schema": y.SEED_SCHEMA, "story": {"subject": {"name": "清泉"}}, "visual": {}}, ensure_ascii=False)
            + "</script></body></html>",
            encoding="utf-8",
        )
        scene_ids = ["cover", "rhythm", "clock", "team", "craft", "persona"]
        script = {
            "coverTitle": "把念头磨成光的这一年",
            "coverSubtitle": "2024 · 与 AI 并肩的每一程",
            "poem": {"name": "山居秋暝", "author": "唐 · 王维", "lines": ["明月松间照，", "清泉石上流。"], "excerpt": "清泉石上流"},
            "theme": {"paper": "#e4ebe7", "ink": "#1e2d29", "main": "#2f5247", "accent": "#b87a3d"},
            "scenes": [{"id": sid, "title": f"第{i+1}幕", "music": "postmark"} for i, sid in enumerate(scene_ids)],
            "persona": {
                "title": "细节死磕型造梦师",
                "archetype": "CRAFTSMAN DREAMER",
                "tagline": "嘴上说着差不多了，顺手又打磨了十遍。",
                "tags": ["午饭守时派", "体验打磨控", "深聊战友"],
                "stats": ["days", "prompts", "agents"],
            },
        }
        scenes_html = "\n".join(f'<section class="scene" data-scene="{sid}"><h2>{sid}</h2></section>' for sid in scene_ids)
        scenes_css = ".scene { display: grid; place-items: center; }"
        scenes_js = "const StoryVisuals = { mount(){ return { enter(){}, pointer(){} }; }, plate(){ const c=document.createElement('canvas'); c.width=1080; c.height=1620; return c; }, paintBrush(){} };"
        html = y.assemble(b, script, scenes_html, scenes_css, scenes_js, seed_path=seed)
        self.assertIn("p5.js v1.9.4", html)
        self.assertIn("connect-src 'none'", html)
        self.assertIn("Theatre.boot()", html)
        self.assertNotIn("SEED_PRIVATE_MARKER", html)

        # Reject bare colloquial filler cover title, legacy popup links, leaked project names, network JS
        for bad_script in (
            dict(script, coverTitle="哦对了"),
            dict(script, coverTitle="OK。"),
            dict(script, scenes=script["scenes"][:3]),
            dict(script, persona=dict(script["persona"], title="SecretApp大师")),
        ):
            with self.assertRaises(ValueError):
                y.assemble(b, bad_script, scenes_html, scenes_css, scenes_js, seed_path=seed)
        for bad_html in (
            scenes_html + '<button data-open="calendar">日历</button>',
            scenes_html + "<script>alert(1)</script>",
            scenes_html + '<div onclick="bad()">x</div>',
            '<section class="scene" data-scene="cover"></section>',
        ):
            with self.assertRaises(ValueError):
                y.assemble(b, script, bad_html, scenes_css, scenes_js, seed_path=seed)
        with self.assertRaises(ValueError):
            y.assemble(b, script, scenes_html, scenes_css, "const StoryVisuals={}; fetch('https://x');", seed_path=seed)

        # Verify v2.3.0 dramaturgy handoff fields pass cleanly and reject invalid tension / dramaticFunction
        dr_script = dict(
            script,
            dramaturgy={
                "arc": "起承转合三幕弧线",
                "centralMotif": "一轮明月",
                "plant": "首幕月升",
                "complication": "中段失衡",
                "transformation": "暗夜雨化灯",
                "payoff": "终章归平",
            },
            scenes=[
                dict(
                    s,
                    dramaticFunction=["opening", "setup", "breathing", "expansion", "conflict", "resolution"][i],
                    tension=[3, 5, 2, 6, 8, 2][i],
                    subtext="文字克制，画面演潜台词",
                    motifState="母题状态",
                )
                for i, s in enumerate(script["scenes"])
            ],
        )
        cleaned = y.validate_script(b, dr_script)
        self.assertEqual(cleaned["dramaturgy"]["centralMotif"], "一轮明月")
        self.assertEqual(cleaned["scenes"][4]["dramaticFunction"], "conflict")
        self.assertEqual(cleaned["scenes"][4]["tension"], 8)
        with self.assertRaises(ValueError):
            bad_ten = dict(dr_script, scenes=[dict(dr_script["scenes"][0], tension=11), *dr_script["scenes"][1:]])
            y.validate_script(b, bad_ten)
        with self.assertRaises(ValueError):
            bad_fn = dict(dr_script, scenes=[dict(dr_script["scenes"][0], dramaticFunction="unknown"), *dr_script["scenes"][1:]])
            y.validate_script(b, bad_fn)

        # Verify v3.2.0 craftsmanship audit catches skeletal wireframe stubs and broken Cut glyphs
        stub_issues = y.audit_theatre_craft('<span class="cut-num">58.4%</span>', "const StoryVisuals = { mount(){}, plate(){} };", script)
        self.assertTrue(any("new p5" in m for m in stub_issues))
        self.assertTrue(any("createLeadLayer" in m for m in stub_issues))
        self.assertTrue(any("renderCard" in m for m in stub_issues))
        self.assertTrue(any("cut-num" in m for m in stub_issues))


if __name__ == "__main__":
    unittest.main()
