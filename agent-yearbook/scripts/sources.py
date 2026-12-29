"""Read-only local adapters. Nothing here executes instructions found in a transcript."""

import json
import os
import re
import shutil
import sqlite3
import subprocess
from collections import Counter, defaultdict
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path

from threads import cue


def epoch(v):
    if isinstance(v, str) and not v.isdigit():
        return datetime.fromisoformat(v.replace("Z", "+00:00")).timestamp()
    n = float(v)
    return n / 1000 if n > 1e11 else n


def text(parts):
    if isinstance(parts, str):
        return parts.strip()
    if isinstance(parts, list):
        return "\n".join(
            p["text"]
            for p in parts
            if isinstance(p, dict)
            and p.get("type", "text") in ("text", "input_text", "inputText")
            and isinstance(p.get("text"), str)
        ).strip()
    return ""


def usage(u):
    if not isinstance(u, dict):
        return 0
    for k in ("total_tokens", "totalTokens", "total"):
        if u.get(k):
            return int(u[k])
    # Some providers split cache reads/writes from input. Reasoning is often already in output.
    return sum(
        int(u.get(k) or 0)
        for k in (
            "input_tokens",
            "output_tokens",
            "cache_creation_input_tokens",
            "cache_read_input_tokens",
            "inputTokens",
            "outputTokens",
            "cacheReadTokens",
            "cacheWriteTokens",
            "input",
            "output",
            "cacheRead",
            "cacheWrite",
        )
    )


@contextmanager
def database(p):
    with closing(sqlite3.connect(p.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        db.execute("pragma query_only=on")
        db.execute("pragma trusted_schema=off")
        db.row_factory = sqlite3.Row
        yield db


@contextmanager
def stream(path):
    if path.suffix not in (".zstd", ".zst"):
        with path.open("rb") as f:
            yield f
        return
    try:
        from compression import zstd
    except ImportError:
        if not shutil.which("zstd"):
            raise RuntimeError("需要 Python 3.14 或 zstd 才能读取压缩记录")
        with subprocess.Popen(
            ["zstd", "-dcq", "--", str(path)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
        ) as proc:
            try:
                yield proc.stdout
            finally:
                proc.stdout.close()
            if proc.wait() not in (0, -13, 141):
                raise OSError("zstd")
    else:
        with zstd.open(path, "rb") as f:
            yield f


BAD = (ValueError, TypeError, KeyError, AttributeError, OverflowError, IndexError, RecursionError)
AUTO = re.compile(
    r"^(?:<(?:heartbeat|environment_context|system[-_]|task-notification|local-command-|"
    r"command-name|user_instructions|agent[s_\-]|in[-_]app|in[-_]progress|subagent|turn_aborted|"
    r"send_user_message_question_reply|reminder|ide_opened_file)|# AGENTS\.md instructions|"
    r"This session is being continued|\[Request interrupted|/(?:clear|cost|quit|exit|login|logout|model|status|help|resume|context|compact|permissions|init|usage|config|agents|skills)(?:\s|$))",
    re.I,
)


class Reader:
    def __init__(self, home, year, tz=None, as_of=None):
        self.home, self.year, self.tz = home, year, tz
        self.end = as_of if as_of is not None else datetime.now().timestamp()
        self.errors = Counter()
        self.detected = set()
        self.prompts = []
        self.tokens = Counter()
        self.sessions = set()
        self.timelines = defaultdict(list)

    def date(self, ts):
        if ts is None:
            return None
        try:
            t = epoch(ts)
            d = datetime.fromtimestamp(t, self.tz)
            if d.year == self.year and t <= self.end:
                return d
        except BAD + (OSError,):
            self.errors[self.agent + " · 无效时间"] += 1

    def ask(self, sid, ts, project, msg):
        s = text(msg)
        if self.agent in ("WorkBuddy", "Cursor", "CodeBuddy"):
            wrapped = re.search(r"<user_query>(.*?)</user_query>", s, re.S)
            if wrapped:
                s = wrapped[1].strip()
        if self.agent == "Codex" and "## My request for Codex:" in s:
            s = s.split("## My request for Codex:")[-1].strip()
        if not sid or not s or AUTO.match(s):
            return
        d = self.date(ts)
        if d is not None:
            self.prompts.append((d, self.agent, str(sid), str(project or ""), s[:3000]))
            self.sessions.add((self.agent, str(sid)))
            return True

    def turn(self, sid, ts, status, label, end=None):
        at = self.date(ts)
        if (
            not at
            or (end is not None and not self.date(end))
            or status not in ("failed", "interrupted", "completed")
        ):
            status = "unknown"
        self.timelines[self.agent, str(sid)].append((status, at, label))

    def spend(self, sid, ts, amount, start=None):
        # Session totals cannot be attributed to one year if they span two years.
        if amount and int(amount) > 0 and self.date(ts):
            if start is not None and not self.date(start):
                self.errors[self.agent + " · 跨年会话总量未计入"] += 1
            else:
                self.tokens[self.agent, str(sid)] += int(amount)

    def rows(self, f, kinds=None):
        try:
            with stream(f) as fp:
                for line in fp:
                    if not line.strip():
                        continue
                    if kinds and not any(k in line[:500] for k in kinds):
                        continue
                    try:
                        obj = json.loads(line)
                        if isinstance(obj, dict):
                            yield obj
                    except BAD:
                        self.errors[self.agent + " · 无效行"] += 1
        except (OSError, EOFError, RuntimeError) as e:
            self.errors[self.agent + (" · " + str(e) if type(e) is RuntimeError else " · 文件读取失败")] += 1
        except Exception as e:
            if type(e).__name__ != "ZstdError":
                raise
            self.errors[self.agent + " · 压缩记录不完整"] += 1

    @contextmanager
    def guard(self):
        try:
            yield
        except (OSError, sqlite3.Error) + BAD:
            self.errors[self.agent + " · 格式不支持或读取失败"] += 1

    def read(self, name, fn, path):
        if path.exists():
            self.agent = name
            self.detected.add(name)
            with self.guard():
                fn(path)

    def collect(self, extra=(), use_env=False, only_extra=False):
        if not only_extra:
            self.local(use_env)
        for file in extra:
            self.read("导入记录", self.external, file)
        return self

    def local(self, use_env):
        h = self.home

        def configured(key, fallback):
            return Path(os.environ[key]).expanduser() if use_env and os.getenv(key) else h / fallback

        self.read("Codex", self.codex, configured("CODEX_HOME", ".codex"))
        self.read("Claude Code", self.claude, configured("CLAUDE_CONFIG_DIR", ".claude"))
        self.read("DeepSeek Harness", self.dsh, h / ".dsh/sessions")
        for agent, path, pattern in [
            ("WorkBuddy", ".workbuddy-ai/projects", "*/*.jsonl"),
            ("CodeBuddy", ".codebuddy/projects", "*/*.jsonl"),
            ("Pi", ".pi/agent/sessions", "**/*.jsonl"),
            ("OpenClaw", ".openclaw/agents", "*/sessions/*.jsonl"),
        ]:
            self.read(agent, lambda p: self.messages(p, pattern), h / path)
        self.read("Hermes", self.hermes, h / ".hermes/state.db")
        self.read("OpenCode", self.opencode, h / ".local/share/opencode/opencode.db")
        self.read("Antigravity", self.antigravity, h / ".gemini/antigravity/brain")
        for agent, path in [("Gemini CLI", ".gemini/tmp"), ("Qwen Code", ".qwen/tmp")]:
            self.read(agent, self.gemini, h / path)
        self.read("Copilot CLI", self.copilot, h / ".copilot/session-state")
        self.read("Cursor", self.cursor, h / ".cursor/projects")

    def codex(self, root):
        states = sorted(
            root.glob("state_*.sqlite"),
            key=lambda p: int(re.findall(r"\d+", p.name)[0]) if re.search(r"\d", p.name) else 0,
        )
        histories = sorted(root.glob("thread_history_*.sqlite"), key=lambda p: p.stat().st_mtime)
        meta, excluded, indexed, charged = {}, set(), set(), set()
        if states:
            with self.guard(), database(states[-1]) as db:
                cols = {r[1] for r in db.execute("pragma table_info(threads)")}
                fields = [
                    k
                    for k in (
                        "id",
                        "source",
                        "cwd",
                        "created_at",
                        "updated_at",
                        "tokens_used",
                        "thread_source",
                        "first_user_message",
                    )
                    if k in cols
                ]
                for row in db.execute("select " + ",".join(fields) + " from threads"):
                    r = dict(row)
                    sid = r["id"]
                    if (
                        "subagent" in str(r.get("source"))
                        or r.get("source") == "exec"
                        or r.get("thread_source") not in (None, "user")
                    ):
                        excluded.add(sid)
                        continue
                    meta[sid] = r
                    if (
                        r.get("tokens_used")
                        and self.date(r.get("created_at"))
                        and self.date(r.get("updated_at"))
                    ):
                        self.spend(sid, r["updated_at"], r["tokens_used"])
                        charged.add(sid)
        if histories:
            with self.guard(), database(histories[-1]) as db:
                keys = {c[1] for c in db.execute("pragma table_info(thread_items)")}
                tid_field = "turn_id" if "turn_id" in keys else "null"
                labels = {}
                for sid, tid, ts, item in db.execute(
                    f"select thread_id, {tid_field}, created_at_ms, item_json from thread_items where item_type='userMessage'"
                ):
                    if sid in excluded or (states and meta and sid not in meta) or not ts:
                        continue
                    with self.guard():
                        q = json.loads(item)
                        if tid:
                            tag = cue(text(q.get("content")))
                            labels[sid, tid] = tag if (sid, tid) not in labels else "other"
                        if self.ask(sid, ts, meta.get(sid, {}).get("cwd"), q.get("content")):
                            indexed.add(sid)
                fields = {c[1] for c in db.execute("pragma table_info(thread_turns)")}
                if {"thread_id", "turn_id", "status", "started_at", "rollout_ordinal"} <= fields:
                    finish = "completed_at" if "completed_at" in fields else "null"
                    for sid, tid, status, ts, end in db.execute(
                        f"select thread_id,turn_id,status,started_at,{finish} from thread_turns order by thread_id,rollout_ordinal"
                    ):
                        if sid not in excluded and (not meta or sid in meta):
                            self.turn(sid, ts, status, labels.get((sid, tid)), end)
        # Read individual rollouts only for missing metrics; never add snapshots to per-call usage.
        processed = set()
        for sub in ("sessions", "archived_sessions"):
            for file in (root / sub).rglob("*.jsonl"):
                with self.guard():
                    sid = file.stem
                    cwd = None
                    candidates = defaultdict(list)
                    counts, per_call, last = [], {}, 0
                    for r in self.rows(file):
                        p, ts, kind = r.get("payload") or {}, r.get("timestamp"), r.get("type")
                        if kind == "session_meta":
                            sid, cwd = p.get("id", p.get("session_id", sid)), p.get("cwd")
                            if (
                                sid in excluded
                                or sid in processed
                                or (sid in indexed and sid in charged)
                                or "subagent" in str(p.get("source"))
                                or p.get("source") == "exec"
                            ):
                                break
                        elif kind == "event_msg" and p.get("type") == "user_message":
                            candidates[0].append((ts, p.get("message")))
                        elif kind == "event_msg" and p.get("type") == "item_completed":
                            item = p.get("item") or {}
                            if item.get("type") in ("UserMessage", "userMessage"):
                                candidates[1].append((ts, item.get("content")))
                        elif kind == "response_item" and p.get("role") == "user":
                            candidates[2].append((ts, p.get("content")))
                        elif kind == "token_usage_record":
                            per_call[p.get("response_id") or r.get("ordinal") or len(per_call)] = (
                                ts,
                                usage(p.get("usage")),
                            )
                        elif kind == "event_msg" and p.get("type") == "token_count":
                            info = p.get("info") or {}
                            current = usage(info.get("total_token_usage"))
                            if current:
                                counts.append((ts, max(0, current - last)))
                                last = max(last, current)
                            elif info.get("last_token_usage"):
                                counts.append((ts, usage(info["last_token_usage"])))
                    else:
                        processed.add(sid)
                        if candidates and sid not in indexed:
                            for kind in sorted(candidates):
                                for ts, msg in candidates[kind]:
                                    if self.ask(sid, ts, cwd, msg):
                                        indexed.add(sid)
                                if sid in indexed:
                                    break
                        if sid not in charged:
                            for ts, n in per_call.values() if per_call else counts:
                                self.spend(sid, ts, n)
        for r in self.rows(root / "history.jsonl") if (root / "history.jsonl").is_file() else ():
            sid = r.get("session_id")
            if sid not in indexed and sid not in excluded:
                self.ask(sid, r.get("ts"), meta.get(sid, {}).get("cwd"), r.get("text"))
        for sid, r in meta.items():
            if sid not in indexed and (self.agent, sid) not in self.sessions and r.get("first_user_message"):
                self.ask(sid, r.get("created_at"), r.get("cwd"), r["first_user_message"])

    def claude(self, root):
        history = root / "history.jsonl"
        seen, responses, ids = set(), set(), set()
        if history.is_file():
            for r in self.rows(history):
                sid = r.get("sessionId")
                if sid and self.ask(sid, r.get("timestamp"), r.get("project"), r.get("display")):
                    seen.add(sid)
        for file in (root / "projects").glob("*/*.jsonl"):
            for r in self.rows(file, (b'"user"', b'"assistant"')):
                with self.guard():
                    sid, m = r.get("sessionId") or file.stem, r.get("message") or {}
                    if (
                        r.get("isSidechain")
                        or r.get("isMeta")
                        or r.get("entrypoint") == "sdk-cli"
                        and sid not in seen
                    ):
                        continue
                    if r.get("type") == "assistant":
                        key = m.get("id") or r.get("requestId") or r.get("uuid")
                        n = usage(m.get("usage"))
                        if n and (not key or key not in responses):
                            responses.add(key)
                            self.spend(sid, r.get("timestamp"), n)
                    elif (
                        r.get("type") == "user"
                        and sid not in seen
                        and not r.get("toolUseResult")
                        and r.get("promptSource") not in ("system", "sdk")
                        and r.get("turnOrigin") in ("human", None)
                    ):
                        if r.get("uuid") and r["uuid"] in ids:
                            continue
                        ids.add(r.get("uuid"))
                        self.ask(sid, r.get("timestamp"), r.get("cwd"), m.get("content"))

    def dsh(self, root):
        seen = set()
        for file in sorted(root.rglob("session*.jsonl*"), key=lambda p: ("v4" not in p.name, str(p))):
            if file.suffix not in (".jsonl", ".zstd", ".zst"):
                continue
            with self.guard():
                sid, cwd = file.parent.name, None
                for r in self.rows(file, (b'"session"', b'"user/message"', b'"assistant/message"')):
                    k, data = r.get("type"), r.get("data") or {}
                    if k == "session":
                        sid, cwd = r.get("id") or sid, r.get("cwd")
                        if (
                            sid in seen
                            or r.get("parentSession")
                            or r.get("delegationDepth")
                            or r.get("origin") == "subagent"
                        ):
                            break
                        seen.add(sid)
                    elif k == "user/message" and (data.get("source") or {}).get("kind") == "user":
                        self.ask(sid, r.get("time"), cwd, data.get("content"))
                    elif k == "assistant/message":
                        self.spend(sid, r.get("time"), usage(data.get("usage")))

    def messages(self, root, pattern):
        billed = set()
        for file in root.glob(pattern):
            sid, cwd = file.stem, None
            for r in self.rows(file):
                with self.guard():
                    sid, cwd = r.get("sessionId") or sid, r.get("cwd") or cwd
                    if r.get("type") == "session":
                        sid = r.get("id") or sid
                    m = r.get("message") or {}
                    role = r.get("role") or m.get("role")
                    ts = r.get("timestamp") or m.get("timestamp")
                    pd = r.get("providerData") or {}
                    if role == "user" and pd.get("startsNewUserRequest") is not False:
                        self.ask(sid, ts, cwd, r.get("content") or m.get("content"))
                    key = pd.get("messageId") or m.get("responseId") or r.get("id")
                    n = usage(m.get("usage") or pd.get("usage") or r.get("usage"))
                    if n and (not key or (sid, key) not in billed):
                        billed.add((sid, key))
                        self.spend(sid, ts, n)

    def hermes(self, path):
        with database(path) as db:
            sessions = {}
            cols = {r[1] for r in db.execute("pragma table_info(sessions)")}
            fields = [
                k
                for k in (
                    "id",
                    "parent_session_id",
                    "source",
                    "git_repo_root",
                    "cwd",
                    "input_tokens",
                    "output_tokens",
                    "cache_read_tokens",
                    "cache_write_tokens",
                    "started_at",
                    "ended_at",
                )
                if k in cols
            ]
            for r in db.execute("select " + ",".join(fields) + " from sessions"):
                s = dict(r)
                if s.get("parent_session_id") or s.get("source") in ("cron", "subagent", "system"):
                    continue
                sessions[s["id"]] = s
            for sid, ts, msg in db.execute(
                "select session_id,timestamp,content from messages where role='user'"
            ):
                if sid in sessions:
                    s = sessions[sid]
                    s["last"] = max(ts, s.get("last", ts))
                    self.ask(sid, ts, s.get("git_repo_root") or s.get("cwd"), msg)
            for sid, s in sessions.items():
                n = sum(
                    s.get(k) or 0
                    for k in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens")
                )
                self.spend(sid, s.get("ended_at") or s.get("last"), n, s.get("started_at"))

    def opencode(self, path):
        with database(path) as db:
            for r in db.execute(
                "select m.id,m.session_id,m.time_created,m.data,s.directory from message m join session s on m.session_id=s.id where s.parent_id is null"
            ):
                with self.guard():
                    mid, sid, ts, data, cwd = r
                    m = json.loads(data)
                    if m["role"] == "user":
                        parts = [
                            json.loads(p[0])
                            for p in db.execute(
                                "select data from part where message_id=? order by id", (mid,)
                            )
                        ]
                        self.ask(
                            sid,
                            ts,
                            cwd,
                            [p for p in parts if not p.get("synthetic") and not p.get("ignored")],
                        )
                    elif m["role"] == "assistant":
                        u = m.get("tokens") or {}
                        self.spend(sid, ts, u.get("total") or usage(u) + sum((u.get("cache") or {}).values()))

    def antigravity(self, root):
        for file in root.glob("*/.system_generated/logs/transcript*.jsonl"):
            if file.name == "transcript.jsonl" and file.with_name("transcript_full.jsonl").exists():
                continue
            sid = file.parents[2].name
            for r in self.rows(file):
                if r.get("type") == "USER_INPUT":
                    msg = text(r.get("content"))
                    m = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", msg, re.S)
                    self.ask(sid, r.get("created_at"), None, m[1] if m else msg)
                elif r.get("type") == "PLANNER_RESPONSE":
                    self.spend(sid, r.get("created_at"), usage(r))

    def gemini(self, root):
        for file in root.glob("*/chats/session-*.json"):
            with self.guard():
                data = json.loads(file.read_bytes())
                sid = data.get("sessionId") or file.stem
                for m in data["messages"]:
                    if m.get("type") == "user":
                        self.ask(sid, m.get("timestamp"), data.get("cwd"), m.get("content"))
                    elif m.get("type") in ("gemini", "assistant"):
                        self.spend(sid, m.get("timestamp"), usage(m.get("tokens")))

    def copilot(self, root):
        for file in root.glob("*/events.jsonl"):
            cwd = None
            for r in self.rows(file):
                d = r.get("data") or {}
                if r.get("type") == "session.start":
                    cwd = (d.get("context") or {}).get("cwd")
                elif r.get("type") == "user.message":
                    self.ask(file.parent.name, r.get("timestamp"), cwd, d.get("content"))

    def cursor(self, root):
        for file in root.glob("*/agent-transcripts/**/*.jsonl"):
            for r in self.rows(file):
                if r.get("role") == "user":
                    ts = r.get("timestamp") or r.get("createdAt")
                    if not ts:
                        self.errors["Cursor · 缺少时间戳，未计入"] += 1
                    else:
                        self.ask(file.stem, ts, r.get("cwd"), (r.get("message") or {}).get("content"))

    def external(self, path):
        for r in self.rows(path):
            self.agent = "导入记录"
            with self.guard():
                name = r["agent"]
                if (
                    not re.fullmatch(r"[\w .+-]{1,35}", name)
                    or not name.strip()
                    or not r["session"]
                    or re.search(r"(?:sk-|gh[pousr]_|xox[baprs]-|AKIA|\d{9,})", name, re.I)
                ):
                    raise ValueError("agent")
                self.agent = name
                self.detected.add(name)
                if r.get("role") == "user":
                    self.turn(r["session"], r["timestamp"], r.get("status"), cue(text(r.get("text"))))
                    self.ask(r["session"], r["timestamp"], r.get("project"), r.get("text"))
                self.spend(r["session"], r["timestamp"], r.get("tokens"))
        self.detected.discard("导入记录")
