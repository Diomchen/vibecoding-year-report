"""Reproducible short-draft, privacy, edition and CLI checks. Uses only generated records."""

import copy
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

from folio_fixtures import records, write

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "agent-yearbook/scripts"
sys.path.insert(0, str(SCRIPTS))
import yearbook as y  # noqa: E402
import folio  # noqa: E402
import poems  # noqa: E402
import voice  # noqa: E402
from sources import Reader  # noqa: E402
from threads import episodes  # noqa: E402
from datetime import datetime, timedelta  # noqa: E402


class FolioTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def brief(self, profile="editor", data=None):
        p = self.root / "sample.jsonl"
        if data is None:
            write(p, profile)
        else:
            p.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in data), encoding="utf-8")
        source = Reader(self.root / "empty", 2024, ZoneInfo("Asia/Shanghai"))
        return y.summarize(source.collect([p], use_env=False, only_extra=True), labels=True)

    def plan(self, profile="editor", data=None):
        b = self.brief(profile, data)
        c = folio.observations(b)
        return b, c, folio.default_edit(b, c)

    def run_y(self, *args, valid=True):
        res = subprocess.run(
            [sys.executable, SCRIPTS / "yearbook.py", *args], cwd=self.root, capture_output=True, text=True
        )
        self.assertEqual(res.returncode, 0 if valid else 2, res.stderr)
        self.assertNotIn("Traceback", res.stderr)
        return res

    def test_four_independent_editions(self):
        titles = set()
        worlds = set()
        for k in ("tiny", "editor", "automation", "nocturne"):
            with self.subTest(k=k):
                b, choices, draft = self.plan(k)
                titles.add(draft["title"])
                worlds.add(draft["world"])
                data, html = folio.compose(b, draft)
                scenes = data["script"]["scenes"]
                self.assertEqual(
                    [x["id"] for x in scenes], ["cover", *[x["id"] for x in draft["pages"]], "coda"]
                )
                self.assertEqual([x["id"] for x in scenes], re.findall('data-scene="([^"]+)"', html))
                self.assertEqual(3 if k == "tiny" else 9, len(scenes))
                self.assertEqual(len(scenes) - 2, html.count("data-explore"))
                self.assertTrue(all(a["art"] != z["art"] for a, z in zip(scenes, scenes[1:])))
                self.assertEqual(poems.lookup(draft["poem"])["world"], draft["world"])
                self.assertEqual(
                    data["script"]["persona"]["stats"][1],
                    [len([r for r in records(k) if not r["text"].startswith("<heartbeat>")]), "条消息"],
                )
        self.assertEqual(len(titles), 4)
        self.assertEqual(worlds, {"tide", "ridge", "bloom"})

    def test_one_message_is_not_a_habit(self):
        b, c, draft = self.plan("tiny")
        self.assertEqual(set(c), {"company"})
        data, html = folio.compose(b, draft)
        self.assertEqual(b["days"], 1)
        self.assertIn("这条消息发给了", html)
        self.assertNotIn("深度对话", html)
        self.assertNotIn('class="readout"', html)
        self.assertEqual(data["sessions"], 1)
        self.assertNotIn("dimensions", data["script"]["persona"])

    def test_event_evidence_is_scoped(self):
        b, p, draft = self.plan("automation")
        self.assertEqual((b["prompts"], b["days"], b["sessions"]), (27, 8, 9))
        self.assertEqual(p["watch"]["values"], [3, 2])
        self.assertIn("自动任务", p["watch"]["label"])
        self.assertNotIn("你", p["watch"]["fact"] + p["watch"]["reveal"])
        self.assertEqual(p["restart"]["names"], ["05:00", "05:02"])
        self.assertEqual(p["reply"]["values"], [8, 8])
        self.assertIn("下一步", folio.notes(b, p)["evidence"]["reply"])
        self.assertIn("02.29", p["restart"]["label"])
        self.assertEqual(b["last"], "2024-03-04")
        self.assertIn("03.05", p["watch"]["label"])
        self.assertIn("05:14", p["watch"]["reveal"])

    def test_status_count_stops_at_a_change_of_subject(self):
        start = datetime(2024, 8, 7, 14, 6)
        log = [
            (status, start + timedelta(minutes=i), cue)
            for i, (status, cue) in enumerate(
                (
                    ("failed", "heartbeat"),
                    ("failed", "heartbeat"),
                    ("completed", "heartbeat"),
                    ("completed", "other"),
                    ("completed", "other"),
                )
            )
        ]
        ep = episodes({("Codex", "app"): log})["failed"]
        self.assertTrue(ep["automated"])
        self.assertEqual(ep["completed"], 1)

    def test_reply_can_end_never_or_sometimes(self):
        for word in ("OK!", "再试一次", "下一步"):
            for extra in range(3):
                rows = []
                for i in range(2):
                    for j, t in enumerate(["请看看", word] + (["再比较一份"] if i < extra else [])):
                        r = records("tiny")[0]
                        r.update(session=f"test-{i}", text=t, timestamp=f"2024-02-2{6 + i}T10:{j:02}:00+08:00")
                        rows.append(r)
                with self.subTest(word=word, extra=extra):
                    b, c, draft = self.plan(data=rows)
                    self.assertEqual(c["reply"]["values"], [extra, 2])
                    self.assertEqual(c["reply"]["hero"], str(extra))
                    self.assertIn(word.rstrip("!"), c["reply"]["fact"])
                    self.assertEqual(c["reply"]["unit"], "次有下文")
                    self.assertIn(f"其中 {extra} 次", folio.notes(b, c)["evidence"]["reply"])
                    folio.compose(b, draft)

    def test_a_reply_is_not_the_first_message(self):
        rows = records("tiny") * 2
        data = [dict(row, text="继续", session=str(i)) for i, row in enumerate(rows)]
        b, c, _ = self.plan(data=data)
        self.assertEqual(b["short_words"], {})
        self.assertNotIn("reply", c)

    def test_distinguishes_the_last_interrupted_reply_from_first(self):
        b = self.brief("automation")
        e = b["episodes"]["interrupted"]
        e.update(count=2, start="2024-02-29T04:52+08:00")
        c = folio.observations(b)
        self.assertEqual(c["restart"]["hero"], "05:00")

    def test_selection_and_counts_do_not_leak(self):
        rows = records("editor")
        for row in rows:
            row["agent"] = "secret-agent secret.log"
        b, c, draft = self.plan(data=rows)
        self.assertTrue(any(p["name"] == "HiddenOrchard" for p in b["projects"]))
        page = folio.publish(b, draft, y.bind_theatre)
        n = json.dumps(folio.notes(b, c), ensure_ascii=False)
        draft_text = json.dumps(draft, ensure_ascii=False)
        for private in (
            "private-sentence-marker",
            "HiddenOrchard",
            "secret-agent",
            "secret.log",
            "/home/fiction",
            "art-10",
            "memo-13",
        ):
            for destination in (page, n, draft_text):
                self.assertNotIn(private, destination)
        data, html = folio.compose(b, draft)
        self.assertIn("工具 1", html)
        self.assertFalse(
            {"zone", "projects", "moments", "topics", "work", "tokens", "daily", "skills", "episodes"}
            & set(data)
        )
        ids = {p["id"] for p in data["script"]["scenes"]}
        for unused in set(c) - ids:
            self.assertNotIn('data-scene="' + unused + '"', html)
        self.assertIn("connect-src 'none'", page)
        self.assertNotRegex(page, r'<(?:script|link|img)\s[^>]*(?:src|href)="(?:https?:|//)')
        self.assertNotIn("@@SCENES_JS@@", page)
        self.assertNotIn("@@press/", page)

    def test_invalid_counts_and_dates(self):
        b, c, edit = self.plan()
        for change in (
            {"days": 0},
            {"year": 2025},
            {"sessions": b["prompts"] + 1},
            {"followups": True},
            {"agents": [{"name": "X", "prompts": 0}]},
            {"first": b["first"] + "@private"},
            {"last": "2024-13-31"},
            {"hours": [0] * 24},
            {"hours": [b["prompts"]]},
            {"daily": {"2024-01-01": 7}},
            {"streak": 101},
            {
                "insights": {
                    "monthly": [{"month": "2023-11", "prompts": 2}, {"month": "2024-02", "prompts": 58}]
                }
            },
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                folio.observations({**b, **change})
        self.assertEqual(folio.clock("2024-03-15T06:45:00Z"), "06:45")

    def test_no_untrusted_copy_overrides_verified_counts(self):
        b, c, draft = self.plan()
        for field, value in (
            ("title", "略短"),
            ("title", "年度年度很长了"),
            ("world", "other"),
            ("poem", "无该诗名"),
            ("keyword", "abcd"),
            ("keyword", "大事记"),
            ("ending", "只有一句"),
            ("ending", ["同一句", "同一句"]),
            ("opening", "这是 @account"),
            ("opening", "路径 /dir/doc"),
            ("opening", "</script>"),
            ("opening", "你睡了八小时"),
            ("opening", "你在熬夜赶稿"),
            ("opening", "HiddenOrchard"),
            ("opening", "写了999次"),
            ("opening", "你写了三十条消息"),
            ("opening", "十二月三日有记录"),
            ("pages", []),
            ("pages", draft["pages"] * 2),
            ("custom", True),
        ):
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                folio.check_edit(b, {**draft, field: value}, c)
        for page in (
            {"id": "unknown"},
            {"id": "company", "body": "新增正文"},
            {"id": "company", "hero": "123"},
            {"id": "company", "title": "字"},
            {"id": "company", "line": "太长" * 14},
            draft["pages"][1],
            {"id": "company", "title": draft["pages"][2]["title"]},
        ):
            with self.subTest(page=page), self.assertRaises(ValueError):
                folio.check_edit(b, {**draft, "pages": [page, *draft["pages"][1:]]}, c)

    def test_date_is_checked_and_layout_can_adapt(self):
        b, c, draft = self.plan()
        draft["opening"] = "三月七日，你说「顺便」。"
        draft["ending"] = ["二月留了空白。", "三月补上了。"]
        draft["pages"] = [{"id": k} for k in ["streak", "long", "hours", "company", "aside"]]
        with self.assertRaisesRegex(ValueError, "letter"):
            folio.compose(b, draft)
        draft.pop("letter")  # It mentioned a scene removed by this edit.
        data, _ = folio.compose(b, draft)
        scenes = data["script"]["scenes"]
        self.assertEqual([p["id"] for p in scenes[1:-1]], ["streak", "long", "hours", "company", "aside"])
        self.assertNotEqual(scenes[1]["art"], scenes[2]["art"])
        for line in ("三月十四日，你说什么？", "二月三十二日。", "四月又来了。"):
            with self.assertRaisesRegex(ValueError, "月日"):
                folio.check_edit(b, {**draft, "opening": line}, c)

    def test_case_sensitive_slots_and_repeatable_printing(self):
        b, c, draft = self.plan("nocturne")
        self.assertIn("return", c)
        a = folio.publish(b, draft, y.bind_theatre)
        self.assertEqual(a, folio.publish(b, copy.deepcopy(draft), y.bind_theatre))
        draft.pop("poem")
        data, _ = folio.compose(b, draft)
        self.assertEqual(data["script"]["poem"]["name"], folio.WORLDS[draft["world"]][0])
        self.assertEqual(len(data["script"]["library"]), 150)
        self.assertEqual(len(data["script"]["themes"]), 3)

    def test_model_style_date_and_quote_are_grounded(self):
        b, c, draft = self.plan()
        draft.update(opening="3月7日那句「顺便一提」，后来呢？", title="顺便一提")
        checked = folio.check_edit(b, draft, c)
        self.assertEqual(checked["opening"], "三月七日那句「顺便」，后来呢？")
        for phrase in (
            "3月19日那句「顺便」呢？",
            "三月七日的「顺便付款」呢？",
            "那句「去旅行」呢？",
            "不配对的「顺便",
        ):
            with self.subTest(phrase=phrase), self.assertRaises(ValueError):
                folio.check_edit(b, {**draft, "opening": phrase}, c)

    def test_full_bank_is_a_unique_permutation(self):
        deck = poems.inspire("all")
        self.assertEqual(len(deck), 150)
        self.assertEqual(len(poems.inspire(15000)), 150)
        for field in ("id", "name", "excerpt"):
            self.assertEqual(len({i[field] for i in deck}), 150)
        for item in deck:
            self.assertEqual(item["excerpt"], poems.select_one(item)["excerpt"])
            self.assertIn(item["excerpt"], "".join(item["lines"]))
            self.assertLessEqual(len(item["excerpt"]), 7)
            self.assertEqual(poems.lookup(item["id"]), poems.lookup(item["name"]))
        self.assertNotIn("滕王阁序", {p["name"] for p in deck})
        self.assertEqual(poems.lookup("滕王阁序")["author"], "唐 · 王勃")

    def test_no_recycling_excluded_poems(self):
        for world in folio.WORLDS:
            draw = poems.inspire("all", world=world)
            self.assertEqual(len(draw), 50)
            self.assertEqual({r["world"] for r in draw}, {world})
            skipped = [draw[0]["name"], draw[1]["id"]]
            self.assertEqual(len(poems.inspire(80, exclude=skipped, world=world)), 48)
            self.assertEqual(poems.inspire(1, exclude=[k["id"] for k in draw], world=world), [])
        with self.assertRaises(ValueError):
            poems.inspire(0)
        self.assertEqual(
            len(json.loads(self.run_y("inspire", "--count", "all", "--json", "--world", "bloom").stdout)), 50
        )
        self.run_y("inspire", "--count", "-1", valid=False)

    def test_cli_roundtrip_and_protected_files(self):
        name = "仅导入这组 fixture.jsonl"
        write(self.root / name, "editor")
        collect = ["collect", "--only-extra", "--extra", name, "--year", "2024", "--tz", "Asia/Shanghai"]
        before = (self.root / name).read_bytes()
        self.run_y(*collect, "--out", name, valid=False)
        self.assertEqual((self.root / name).read_bytes(), before)
        self.run_y(*collect, "--out", "brief.json")
        original = (self.root / "brief.json").read_bytes()
        self.run_y(
            "plan", "--brief", "brief.json", "--notes", "note.json", "--out", "edit.json", "--poem", "题西林壁"
        )
        self.assertEqual(json.loads((self.root / "edit.json").read_bytes())["world"], "ridge")
        self.run_y("plan", "--brief", "brief.json", "--notes", "edit.json", "--out", "edit.json", valid=False)
        self.run_y("plan", "--brief", "brief.json", "--out", "brief.json", valid=False)
        self.run_y("publish", "--brief", "brief.json", "--out", "brief.json", valid=False)
        self.run_y("publish", "--brief", "brief.json", "--out", "report.md", valid=False)
        self.assertEqual((self.root / "brief.json").read_bytes(), original)
        self.run_y("publish", "--brief", "brief.json", "--edit", "edit.json", "--out", "打印 成品.html")
        target = self.root / "打印 成品.html"
        original = target.read_bytes()
        self.assertIn("题西林壁", original.decode())
        if sys.platform != "win32":
            self.assertEqual(target.stat().st_mode & 0o077, 0)
        (self.root / "edit.json").write_text('{"title":"无效"}', encoding="utf-8")
        self.run_y("publish", "--brief", "brief.json", "--edit", "edit.json", "--out", target, valid=False)
        self.assertEqual(target.read_bytes(), original)
        self.run_y("publish", "--brief", "brief.json", "--out", "auto.html")
        self.assertTrue((self.root / "auto.html").is_file())

    def test_separate_automated_day_and_personal_counts(self):
        rows = records("automation")
        b, c, draft = self.plan(data=[r for r in rows if r["role"] == "user"])
        self.assertEqual((sum(b["hours"]), sum(b["daily"].values())), (27, 27))
        self.assertEqual((c["hours"]["hero"], c["hours"]["index"]), ("14:00", 14))
        self.assertEqual(sum(c["company"]["values"]), 27)
        self.assertEqual(sum(c["months"]["values"]), 27)
        self.assertEqual(c["conversations"]["values"], [9, 9])
        self.assertIn("并列", c["hours"]["fact"])

    def test_only_machine_rows_create_no_report(self):
        p = self.root / "tasks.jsonl"
        p.write_text(
            "".join(
                json.dumps(row) + "\n" for row in records("automation") if row["text"].startswith("<heartbeat>")
            )
        )
        self.run_y("collect", "--only-extra", "--extra", p, "--year", "2024", "--out", "none.json", valid=False)
        self.assertFalse((self.root / "none.json").exists())

    def test_personal_reading_has_a_verifiable_exception(self):
        b, c, d = self.plan("curious")
        self.assertEqual(c["reply"]["values"], [8, 8])
        self.assertEqual(c["reply"]["counter"], dict(count=2, word="不对"))
        self.assertIn("不对", folio.notes(b, c)["quoteWords"])
        self.assertEqual(c["voices"]["names"], ["为什么", "如果"])
        self.assertEqual(c["voices"]["values"], [8, 6])
        self.assertEqual(d["title"], "点头以后")
        self.assertIn("主见", d["keyword"])
        self.assertIn("「OK」", d["portrait"])
        data, html = folio.compose(b, d)
        self.assertIn(d["portrait"], html)
        self.assertNotIn(d["portrait"], json.dumps(data["script"]["persona"], ensure_ascii=False))
        self.assertIn("好奇心", html)
        rendered = {s["id"]: s for s in data["script"]["scenes"]}
        self.assertIn("再说一遍", rendered["restart"]["line"])
        self.assertIn("刚点过的头", rendered["reply"]["after"])
        self.assertNotIn("还没换", html)

    def test_no_twist_across_threads_and_no_diagnosis(self):
        rows = records("curious")
        for row in rows:
            if row["text"].startswith("不对"):
                row["session"] = "unrelated-" + row["session"]
        b, c, d = self.plan(data=rows)
        self.assertNotIn("counter", c["reply"])
        self.assertNotEqual(d["title"], "点头以后")
        for label in (
            "你果然是个强迫症。",
            "是个天生的INTJ。",
            "这句话短。",
            "你上个月拖延症发作了。",
            "很好" * 25,
        ):
            with self.assertRaises(ValueError):
                folio.check_edit(b, {**d, "portrait": label}, c)
        tiny, few, edit = self.plan("tiny")
        self.assertNotIn("portrait", edit)
        with self.assertRaisesRegex(ValueError, "一个片段"):
            folio.check_edit(tiny, {**edit, "portrait": "你待人接物有自己的分寸。"}, few)

    def test_old_edit_still_publishes_and_reverse_copy_is_optional(self):
        b, c, d = self.plan("curious")
        d.pop("portrait")
        d.pop("letter")
        d.pop("poem")
        clean = [{"id": v["id"]} for v in d["pages"]]
        data, html = folio.compose(b, {**d, "pages": clean})
        self.assertNotIn("portrait", data["script"])
        self.assertNotIn('class="portrait"', html)
        notes = folio.notes(b, c)
        self.assertNotIn("hours", notes["afterAllowed"])
        for k in ("company", "hours"):
            page = next(p for p in clean if p["id"] == k)
            page.update(after="这个短句没有第二面。")
            with self.assertRaisesRegex(ValueError, "after"):
                folio.check_edit(b, {**d, "pages": clean}, c)
            del page["after"]
        page = next(p for p in clean if p["id"] == "reply")
        page.update(after="很显然你说过「肯定搞定了」。")
        with self.assertRaisesRegex(ValueError, "引号"):
            folio.check_edit(b, {**d, "pages": clean}, c)

    def test_reject_corrupt_observation_before_editing(self):
        for path, value in [
            ("moments.starts.为什么.count", 90),
            ("moments.starts.哦对了.later", 50),
            ("moments.starts.哦对了.sample.at", "2024-07-01T17:02+08:00"),
            ("moments.sequences.ok.nextLead.不对", 15),
            ("insights.longestSession.prompts", 50),
            ("moments.subjects.字体.days", 65),
            ("episodes.interrupted.start", "2024-01-01T13:00+08:00"),
            ("work.图表·字体.days", 30),
            ("short_words.ok", 90),
            ("not_last.ok", 15),
        ]:
            b = self.brief("curious")
            parts = path.split(".")
            node = b
            for k in parts[:-1]:
                node = node[k]
            node[parts[-1]] = value
            with self.subTest(path=path), self.assertRaises(ValueError):
                folio.observations(b)

    def test_world_any_draws_across_the_full_catalogue(self):
        b, c, _ = self.plan("curious")
        for title in ("春江花月夜", "春夜喜雨", "终南别业"):
            skip = [x["name"] for x in poems.INSPIRATIONS if x["name"] != title]
            d = folio.default_edit(b, c, world="any", exclude=skip)
            self.assertEqual(d["poem"], title)
            self.assertEqual(d["world"], poems.lookup(title)["world"])
        with self.assertRaises(ValueError):
            folio.default_edit(b, c, world="any", exclude=[x["id"] for x in poems.INSPIRATIONS])

    def test_large_import_retains_a_selectable_total(self):
        base = records("tiny")[0]
        b, c, d = self.plan(data=[dict(base, agent="secret" + str(i), session=str(i)) for i in range(52)])
        self.assertEqual(len(c["company"]["values"]), 32)
        self.assertEqual(sum(c["company"]["values"]), 52)
        self.assertEqual(c["company"]["names"][-1], "其余 21 款")
        self.assertNotIn("secret", str(folio.compose(b, d)))

    def test_private_letter_cannot_leak_into_the_print_or_override_the_facts(self):
        b, c, d = self.plan("curious")
        data, html = folio.compose(b, d)
        self.assertIn("给你的信", html)
        self.assertTrue(2 <= len(d["letter"]) <= 3)
        for phrase in d["letter"]:
            self.assertNotIn(phrase, json.dumps(data["script"]["persona"], ensure_ascii=False))
        valid = "写到这里，先留一点空白。"
        for note in (
            "一封信",
            [valid],
            [valid, valid],
            ["甲" * 60, "乙" * 60, "丙" * 60],
            [valid, "你写过「编造出来的话」。"],
            [valid, "你写了999条消息。"],
        ):
            with self.subTest(note=note), self.assertRaises(ValueError):
                folio.compose(b, {**d, "letter": note})

    def test_letter_normalizes_fullwidth_pause_without_losing_the_evidence_checks(self):
        b, choices, draft = self.plan("director")
        first = "先把草稿给你，再听你改。"
        raw = "提到「文档」，我翻开本子；提到「食谱」，我摆上筷子。"
        draft["letter"] = [first, raw]
        result = folio.check_edit(b, draft, choices)
        self.assertEqual(result["letter"][1], raw.replace("；", "。"))
        self.assertEqual(draft["letter"][1], raw)
        for tail in ("你写过「从未提到」。", "总共 77 条消息。", "十二月五日。"):
            with self.subTest(tail=tail), self.assertRaises(ValueError):
                folio.check_edit(b, {**draft, "letter": [first, raw.split("；")[0] + "；" + tail]}, choices)

    def test_each_voice_pair_has_independent_repeated_evidence(self):
        for a, z, *_ in voice.PAIRS:
            with self.subTest(pair=(a, z)):
                rows = [
                    dict(records("tiny")[0], text=word + "看看这段文档", session=f"q-{n}")
                    for n, word in enumerate([a, z] * 4)
                ]
                b, c, d = self.plan(data=rows)
                self.assertEqual(c["voices"]["values"], [4, 4])
                self.assertEqual(c["voices"]["names"], [a, z])
                self.assertIn("独立计数", folio.notes(b, c)["evidence"]["voices"])
                self.assertIsNone(voice.contrast({a: {"count": 2}, z: {"count": 8}}, 10))
                folio.check_edit(b, d, c)
                if (a, z) in voice.COVERS:
                    self.assertEqual(d["title"], voice.COVERS[a, z][0])
                    self.assertIn("portrait", d)

    def test_one_exception_cannot_name_the_whole_year(self):
        rows = records("curious")
        next(item for item in rows if item["text"].startswith("不对"))["text"] = "如果先看一下版面"
        b, c, d = self.plan(data=rows)
        self.assertEqual(c["reply"]["counter"], {"count": 1, "word": "不对"})
        self.assertNotEqual(d["keyword"], "主见")
        self.assertNotIn("好糊弄", d.get("portrait", ""))
        folio.check_edit(b, d, c)

    def test_same_answer_back_to_back_is_a_separate_statistic(self):
        rows = records("curious")
        for row in rows:
            if row["text"].startswith("如果"):
                row["text"] = "ok"
        b, c, d = self.plan(data=rows)
        self.assertEqual(c["reply"]["counter"], {"count": 2, "word": "不对"})
        self.assertIn("另有 6 次，下一条还是「OK」", c["reply"]["reveal"])
        self.assertIn("2 次", folio.notes(b, c)["evidence"]["reply"])
        folio.check_edit(b, d, c)

    def test_details_from_another_reader_do_not_follow_this_one(self):
        b, c, d = self.plan("director")
        self.assertEqual(d["title"], "笔在谁手里")
        self.assertIn("食谱", "".join(d["letter"]))
        self.assertIn("我的意思是", "".join(d["letter"]))
        self.assertNotIn("桌宠", str(d))
        self.assertEqual(c["aside"]["hero"], "我有一个想法")
        data, html = folio.compose(b, d)
        self.assertIn("给你的信", html)
        self.assertNotIn("食谱", str(data["script"]["persona"]))

    def test_authored_scene_order_must_match_the_script(self):
        def html(ids):
            return "".join(f'<section data-scene="{name}" class="paper scene"></section>' for name in ids)

        ids = ["cover", "part", "end"]
        page = html(ids) + "<!--" + html(ids) + "-->"
        self.assertEqual(y.validate_scenes_html(page, ids), page)
        for wrong in (ids[::-1], ids + ["other"], ids[:2], ids + ids):
            with self.assertRaises(ValueError):
                y.validate_scenes_html(html(wrong), ids)


if __name__ == "__main__":
    unittest.main()
