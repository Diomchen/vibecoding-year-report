#!/usr/bin/env python3
"""Build the aggregate brief, then weave a curated story and original score into one offline HTML."""

import argparse
import base64
import json
import os
import re
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import folio
import moments
import poems
from sources import Reader
from threads import episodes, work_notes

VERSION = "6.1.0-voyage.1"
ASSETS = Path(__file__).resolve().parents[1] / "assets"
SCENES = (
    "cover",
    "days",
    "agents",
    "hours",
    "projects",
    "returning",
    "interrupted",
    "failed",
    "tokens",
    "reply",
    "questions",
    "pet",
    "style",
    "letter",
)
SONGS = ("postmark", "walk", "signal", "moon", "sunrise")
# Story-planned reports use a finite vocabulary only to make page rhythm inspectable.
# The visual execution is still authored per report; these names are not templates.
LAYOUTS = ("hero", "split", "orbit", "timeline", "stack", "field", "quiet", "coda")
BEATS = ("opening", "gather", "tension", "turn", "after", "return", "coda")
SEED_SCHEMA = "agent-yearbook-seed/v1"
TOPICS = {
    "追问原因": r"为什么|为何|根因|怎么回事|什么原因|怎么会|原因是|\bwhy\b|root cause",
    "比较方案": r"对比|比较|选择|区别|优劣|优缺点|权衡|可行性|trade.?offs?|alternatives?",
    "拆解计划": r"拆[分解]|步骤|先.{0,8}再|计划|规划|任务分解|\bplan\b|to-tickets|to-spec",
    "排查问题": r"修复|报错|异常|排查|调试|复现|诊断|bug|debug|fix\b|crash",
    "检查验证": r"测试|验收|回归|验证|自测|检查|review|\btests?\b|check\b",
    "打磨体验": r"细节|体验|打磨|优化|好看|美观|交互|视觉|丝滑|布局|样式|配色|动效|design|\bui\b",
    "写文档": r"文档|说明书|手册|readme|documentation|写一篇|写一份",
    "寻找参考": r"参考|查阅|网上|搜索|检索|调研|research|search\b",
    "小步迭代": r"继续|再试|再改|再来|再看看|下一步|调一下|改一下|再调整|再优化|continue\b",
    "工具与自动化": r"自动化|自动执行|脚本|定时|自动运行|automation|workflow|工作流",
    "可视化": r"图表|看板|可视化|报表|dashboard|charts?\b",
    "笔记与知识库": r"笔记|知识库|obsidian|文档库",
    "桌面伙伴": r"桌宠|宠物|电子宠|像素小|桌面伙伴|desktop pet|local-pet",
    "原型": r"原型|交互稿|prototype|proof.of.concept",
    "音乐与声音": r"音乐|声音|音效|配乐|soundtrack|audio\b",
    "年度回顾": r"年度报告|年终报告|年度回顾|年度总结|年终总结|year.in.review|yearbook",
    "技能设计": r"技能|[做写创建改]一?个?.{0,8}skill|skill.{0,10}(?:生成|设计|怎么|功能)|SKILL\.md",
}
PATTERNS = {k: re.compile(v, re.I) for k, v in TOPICS.items()}
COMMAND = re.compile(r"^(?:\[?\$|/)([a-zA-Z][\w:-]{1,39})(?=\]|\s|$)")
SECRET = re.compile(
    r"(?:gh[pousr]_|\bsk[-_]|xox[baprs]-|AKIA|eyJ[A-Za-z0-9_]{10}|https?://|@|[\\/]|\d{9,}|[a-f0-9]{16}|[a-zA-Z0-9]{30})",
    re.I,
)


def save(path, body):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as fp:
        fp.write(body)
    os.replace(fp.name, path)


def safe_label(s):
    return bool(re.fullmatch(r"[\w. +\-:()\u3400-\u9fff]{1,48}", s) and not SECRET.search(s))


def summarize(reader, labels=False):
    daily, hourly, agents, projects = Counter(), Counter(), Counter(), Counter()
    project_days, project_agents = defaultdict(set), defaultdict(set)
    topics, skills, by_session = Counter(), Counter(), Counter()
    markers = defaultdict(list)
    replies = Counter()
    short_words = Counter()
    seconds = Counter()
    last_reply = {}
    not_last = Counter()
    # Stable ordering preserves the source order when several messages share a timestamp.
    prompts = sorted(reader.prompts, key=lambda row: row[0])
    if not prompts:
        return None
    for stamp, agent, sid, project, s in prompts:
        date = stamp.date()
        daily[date] += 1
        hourly[stamp.hour] += 1
        agents[agent] += 1
        by_session[agent, sid] += 1
        if by_session[agent, sid] > 1:
            plain = moments.plain_reply(s)
            if (agent, sid) in last_reply:
                not_last[last_reply.pop((agent, sid))] += 1
            if plain in moments.WORDS:
                last_reply[agent, sid] = plain
                short_words[plain] += 1
                if by_session[agent, sid] == 2:
                    seconds[plain] += 1
            for label, pattern in [
                ("追问", "为什么|怎么会|什么原因|为何|原因是|why\\b"),
                ("纠偏", "不对|错了|不是我|我的意思|不应该|还是不行|没解决|依然|不符合"),
                ("继续", "继续"),
                ("再试", "再来|再试|再改|再调|再加|再看看|重新|换一个"),
                ("致谢", "谢谢|辛苦了|感谢|thanks"),
            ]:
                if re.search(pattern, plain):
                    replies[label] += 1
        folder = re.split(r"[\\/]", project.rstrip("\\/"))[-1]
        if folder not in (
            "",
            ".",
            "..",
            "~",
            "cwd",
            reader.home.name,
            "Desktop",
            "Downloads",
            "Documents",
            "tmp",
        ):
            projects[folder] += 1
            project_days[folder].add(date)
            project_agents[folder].add(agent)
        cmd = COMMAND.match(s)
        if cmd:
            skills[cmd[1]] += 1
            s = re.sub(r"^\[\$[\w:-]+\]\([^)]+\)", cmd[1], s)
        s = moments.clean(s)
        tags = [k for k, rx in PATTERNS.items() if rx.search(s)]
        for key in tags:
            topics[key] += 1
            markers[key].append((str(date), agent, tags))
    streak, run, prev = 0, 0, None
    for dt in sorted(daily):
        run = run + 1 if prev and dt - prev == timedelta(days=1) else 1
        if run > streak:
            streak, run_end = run, dt
        prev = dt
    stats = []
    for k, n in agents.most_common():
        ts = [reader.tokens[p] for p in by_session if p[0] == k]
        stats.append(
            dict(name=k, prompts=n, sessions=len(ts), tokens=sum(ts), measured=sum(v > 0 for v in ts))
        )
    folders = []
    for i, (name, n) in enumerate(projects.most_common(6)):
        dates = project_days[name]
        label = name if labels and safe_label(name) else f"项目 {chr(65 + i)}"
        folders.append(
            dict(
                name=label,
                prompts=n,
                days=len(dates),
                agents=len(project_agents[name]),
                first=str(min(dates)),
                last=str(max(dates)),
            )
        )
    samples = {}
    for key, events in markers.items():
        samples[key] = [
            dict(day=d, agent=a, related=[t for t in tags if t != key])
            for d, a, tags in dict.fromkeys(
                (d, a, tuple(t)) for d, a, t in (events[0], max(events, key=lambda x: len(x[2])), events[-1])
            )
        ]
    year_end = f"{reader.year}-12-31"
    cutoff = min(str(datetime.fromtimestamp(reader.end, reader.tz).date()), year_end)
    brief = dict(
        year=reader.year,
        through=cutoff,
        zone=str(reader.tz or "本机时区"),
        first=str(min(daily)),
        firstAgent=prompts[0][1],
        last=str(max(daily)),
        days=len(daily),
        daily={str(d): n for d, n in sorted(daily.items())},
        streak=streak,
        streakEnd=str(run_end),
        hours=[hourly[i] for i in range(24)],
        prompts=len(prompts),
        sessions=len(by_session),
        followups=sum(n > 1 for n in by_session.values()),
        tokens=sum(k["tokens"] for k in stats),
        measured=sum(k["measured"] for k in stats),
        agents=stats,
        projectCount=len(projects),
        projects=folders,
        topics=dict(topics.most_common()),
        commands=sum(skills.values()),
        skills={k: v for k, v in skills.most_common(8) if labels and safe_label(k)},
        replies=dict(replies),
        short_words=dict(short_words.most_common(8)),
        seconds=dict(seconds.most_common(8)),
        not_last=dict(not_last),
        work=work_notes(prompts),
        moments=moments.mine(prompts),
        episodes=episodes(reader.timelines),
        markers=samples,
        missing=sorted(reader.detected - agents.keys()),
        errors=dict(reader.errors),
    )
    brief["insights"] = compute_insights(brief, prompts=prompts)
    return brief


def compute_insights(b, prompts=None):
    """Derive human-relatable rhythm, collaborator roles, and persona dimensions from aggregate brief data."""
    daily = b.get("daily", {})
    hours = b.get("hours", [0] * 24)
    agents = b.get("agents", [])
    topics = b.get("topics", {})
    total_prompts = max(1, b.get("prompts", 0))
    sessions = max(1, b.get("sessions", 0))
    followups = b.get("followups", 0)

    by_month_p, by_month_d = Counter(), Counter()
    weekdays = [0] * 7
    for day_str, count in daily.items():
        by_month_p[day_str[:7]] += count
        by_month_d[day_str[:7]] += 1
        try:
            weekdays[datetime.strptime(day_str, "%Y-%m-%d").weekday()] += count
        except ValueError:
            pass
    monthly = [
        dict(month=m, prompts=by_month_p[m], days=by_month_d[m]) for m in sorted(by_month_p)
    ]
    weekend_prompts = weekdays[5] + weekdays[6]
    weekend_share = round(weekend_prompts / total_prompts, 3)

    bands = {
        "lateNight": sum(hours[0:5]),
        "dawn": sum(hours[5:9]),
        "morning": sum(hours[9:12]),
        "noon": sum(hours[12:14]),
        "afternoon": sum(hours[14:18]),
        "evening": sum(hours[18:24]),
    }
    peak_day_item = max(daily.items(), key=lambda kv: (kv[1], kv[0])) if daily else (b.get("first", ""), 0)
    peak_hour = hours.index(max(hours)) if hours else 0
    daytime_slice = hours[9:22]
    quiet_daytime_hour = 9 + daytime_slice.index(min(daytime_slice)) if daytime_slice and max(daytime_slice) > 0 else 12

    first_agent = b.get("firstAgent")
    agent_roles = []
    for idx, a in enumerate(agents):
        share = round(a["prompts"] / total_prompts, 3)
        if idx == 0:
            role = "主力长跑手"
        elif idx == 1 and share >= 0.15:
            role = "并肩副驾"
        elif a["name"] == first_agent:
            role = "初遇引路人"
        elif a["prompts"] <= max(5, total_prompts * 0.01):
            role = "惊喜客串"
        else:
            role = "专项外援"
        agent_roles.append(
            dict(name=a["name"], role=role, share=share, prompts=a["prompts"], sessions=a["sessions"])
        )

    longest_session = None
    if prompts:
        per_sess = defaultdict(list)
        for stamp, agent, sid, _, _ in prompts:
            per_sess[(agent, sid)].append(stamp)
        if per_sess:
            (l_agent, _), stamps = max(per_sess.items(), key=lambda kv: (len(kv[1]), kv[1][0]))
            span_min = max(0, int((max(stamps) - min(stamps)).total_seconds() // 60))
            longest_session = dict(
                agent=l_agent,
                day=str(min(stamps).date()),
                prompts=len(stamps),
                durationMinutes=span_min,
            )

    followup_rate = round(followups / sessions, 3)
    polish_hits = topics.get("排查问题", 0) + topics.get("打磨体验", 0) + topics.get("检查验证", 0) + topics.get("小步迭代", 0)
    explore_hits = topics.get("追问原因", 0) + topics.get("比较方案", 0) + topics.get("寻找参考", 0) + topics.get("原型", 0)

    def _score(val, ceiling):
        return max(18, min(99, int(round(18 + 81 * min(1.0, val / max(1e-6, ceiling))))))

    dimensions = {
        "depth": _score(followup_rate, 0.85),
        "polish": _score(polish_hits / total_prompts, 0.22),
        "rhythm": _score((b.get("days", 0) / 180.0) * 0.65 + (b.get("streak", 0) / 21.0) * 0.35, 1.0),
        "breadth": _score(len(agents) * 0.45 + min(30, b.get("projectCount", 0)) * 0.08 + (explore_hits / total_prompts) * 6, 6.0),
    }

    return dict(
        monthly=monthly,
        weekdays=weekdays,
        weekendShare=weekend_share,
        timeBands=bands,
        peakDay=dict(day=peak_day_item[0], prompts=peak_day_item[1]),
        peakHour=dict(hour=peak_hour, prompts=hours[peak_hour] if hours else 0),
        quietDaytimeHour=dict(hour=quiet_daytime_hour, prompts=hours[quiet_daytime_hour] if hours else 0),
        longestSession=longest_session,
        agentRoles=agent_roles,
        followupRate=followup_rate,
        dimensions=dimensions,
    )


def draft_nickname(b):
    """Pick one observable habit for the preview. The editor writes the final inside joke."""
    clues = b.get("moments", {})
    starts = clues.get("starts", {})
    for word in ("哦对了", "顺便", "另外", "还有", "要不"):
        lead = starts.get(word)
        if not lead or lead["count"] < 3 or lead["later"] < 3:
            continue
        day = lead["sample"]["at"][5:10].replace("-", ".")
        return dict(
            title="自带番外体质",
            tagline="我说完了。等等，还有彩蛋。",
            observation=f"{day}，你用「{word}」开了个头。后来在这段对话里，你又发了 {lead['later']} 条消息。",
            evidence=["start:" + word],
        )
    for word, group in clues.get("sequences", {}).items():
        run = group.get("run")
        if not run or run["count"] < 3 or run["minutes"] < 2:
            continue
        printed = "OK" if word == "ok" else word
        day = run["start"][5:10].replace("-", ".")
        return dict(
            title="单曲循环本人",
            tagline="我只说一句。没说只发一遍。",
            observation=f"{day}，有一段对话，你连续 {run['count']} 次只回了「{printed}」。",
            evidence=["reply:" + word],
        )
    for word, title, line in [
        ("为什么", "行走的问号", "我懂了。可这又是为什么？"),
        ("如果", "平行宇宙常客", "这个世界挺好。隔壁那个呢？"),
        ("我的意思是", "自带字幕组", "我来翻译一下。刚才的我。"),
        ("能不能", "脑洞试驾员", "能不能另说。先让我试试。"),
    ]:
        lead = starts.get(word)
        if lead and lead["count"] >= 3:
            return dict(
                title=title,
                tagline=line,
                observation=f"有 {lead['count']} 条消息，开头就是「{word}」。",
                evidence=["start:" + word],
            )
    return dict(
        title="好奇心本猫",
        tagline="我就探个头。顺便问一句。",
        observation=f"从 {b['first'][5:]} 开始，这里记下了你的 {b['prompts']:,} 条消息。",
        evidence=["day:" + b["first"]],
    )


def draft(b):
    hour = b["hours"].index(max(b["hours"]))
    night = hour < 6 or hour >= 21
    nickname = draft_nickname(b)
    picks = []
    for k, events in b["markers"].items():
        event = next((m for m in events if m["day"] not in [p["day"] for p in picks]), None)
        if event:
            picks.append({"day": event["day"], "text": f"那天聊到的主题：{k}。"})
        if len(picks) == 3:
            break
    picks.sort(key=lambda p: p["day"])
    if not picks:
        picks = [{"day": b["first"], "text": "这一页，留给记录里的第一段对话。"}]
    multi = b["followups"] * 2 >= b["sessions"]
    copy = dict(issue="第二句" if multi else "第一句", tagline=nickname.pop("tagline"))
    return dict(
        **nickname,
        copy=copy,
        rhythm="夜深了，光标还在闪。" if night else "这个点，消息最多。",
        memories=picks,
        letter=[
            "谢谢你，愿意把一个个念头写下来。",
            "有些问题有了答案，有些可以留到明天。",
            "新的一年，也给自己留一点空白。",
        ],
        music=dict(
            zip(
                SCENES,
                [
                    "postmark",
                    "postmark",
                    "moon" if night else "walk",
                    "walk",
                    "walk",
                    "signal",
                    "moon",
                    "signal",
                    "walk",
                    "postmark",
                    "postmark",
                    "signal",
                    "postmark",
                    "sunrise",
                ],
            )
        ),
        reason="从轻柔的琴声出发，在数字密集处加入节拍，读信时再慢下来。",
    )



SEED_MANIFEST_RE = re.compile(
    r"<script\b[^>]*\bid=[\"']yearbook-seed[\"'][^>]*>(.*?)</script\s*>", re.I | re.S
)


def _seed_text(value, label, limit=160):
    if (
        not isinstance(value, str)
        or not 0 < len(value.strip()) <= limit
        or re.search(r"[<>\r\n]|https?://|/Users/|/home/|sk-[\w-]{12,}|[\w.]+@[\w.]+", value)
    ):
        raise ValueError(f"{label}为空、过长或含非法格式（上限 {limit} 字）")
    return value.strip()


def validate_seed_html(path):
    """Read only the explicit story manifest from the private seed poster.

    The seed poster remains an internal visual artifact and is never embedded in the
    delivered report.  Its small JSON manifest makes the hand-off from art direction
    to story direction testable without pretending that a renderer can judge taste.
    """
    source = Path(path).read_text(encoding="utf-8")
    match = SEED_MANIFEST_RE.search(source)
    if not match:
        raise ValueError('前置美学 HTML 缺少 <script id="yearbook-seed"> 美学基点')
    try:
        manifest = json.loads(match.group(1).strip())
    except json.JSONDecodeError as exc:
        raise ValueError("前置美学 HTML 的 yearbook-seed 不是有效 JSON") from exc
    if not isinstance(manifest, dict) or manifest.get("schema") != SEED_SCHEMA:
        raise ValueError(f"前置美学 HTML 须声明 schema={SEED_SCHEMA}")
    narrative = manifest.get("story")
    visual = manifest.get("visual")
    if not isinstance(narrative, dict) or not isinstance(visual, dict):
        raise ValueError("前置美学 HTML 必须同时包含 story 与 visual 美学基点")
    # A seed may be sparse. Only the primary subject name is required; everything else
    # is optional inspiration that the story is free to extend, vary or ignore.
    for key, limit in (("background", 160), ("emotion", 96), ("thesis", 180)):
        if narrative.get(key) is not None:
            _seed_text(narrative.get(key), f"seed.story.{key}", limit)
    subject = narrative.get("subject")
    if not isinstance(subject, dict):
        raise ValueError("seed.story.subject 须为对象")
    _seed_text(subject.get("name"), "seed.story.subject.name", 24)
    for key, limit in (("symbolism", 120), ("motion", 120)):
        if subject.get(key) is not None:
            _seed_text(subject.get(key), f"seed.story.subject.{key}", limit)
    object_ = narrative.get("object")
    if object_ is not None:
        if not isinstance(object_, dict):
            raise ValueError("seed.story.object 须为客体对象")
        if object_.get("name") is not None:
            _seed_text(object_["name"], "seed.story.object.name", 48)
        if object_.get("role") is not None:
            _seed_text(object_["role"], "seed.story.object.role", 140)
    arc = narrative.get("arc")
    if arc is not None:
        if not isinstance(arc, list) or not 1 <= len(arc) <= 8:
            raise ValueError("seed.story.arc 须为 1–8 个故事节点")
        for i, item in enumerate(arc):
            if not isinstance(item, dict):
                raise ValueError(f"seed.story.arc[{i}] 须为对象")
            if item.get("id") is not None:
                _seed_text(item["id"], f"seed.story.arc[{i}].id", 24)
            for key, limit in (("scene", 140), ("emotion", 72), ("action", 140)):
                if item.get(key) is not None:
                    _seed_text(item[key], f"seed.story.arc[{i}].{key}", limit)

    concrete = visual.get("concreteSubjects")
    if concrete is not None:
        if (
            not isinstance(concrete, list)
            or not 1 <= len(concrete) <= 4
            or any(not isinstance(c, str) or not c.strip() for c in concrete)
            or subject["name"] not in concrete
        ):
            raise ValueError("seed.visual.concreteSubjects 须为 1–4 个物象，且包含主体")
    if visual.get("cursorSubject") is not None:
        _seed_text(visual.get("cursorSubject"), "seed.visual.cursorSubject", 24)
    for key, limit in (
        ("perspectiveArchetype", 80),
        ("algorithmFamily", 120),
        ("viewpoint", 120),
        ("negativeSpace", 140),
        ("geometry", 200),
        ("palette", 200),
        ("motion", 220),
    ):
        if visual.get(key) is not None:
            _seed_text(visual.get(key), f"seed.visual.{key}", limit)
    interaction = visual.get("interaction")
    if interaction is not None:
        if not isinstance(interaction, dict):
            raise ValueError("seed.visual.interaction 须为对象")
        if interaction.get("cursor") is not None:
            _seed_text(interaction["cursor"], "seed.visual.interaction.cursor", 24)
        if interaction.get("feedback") is not None:
            _seed_text(interaction["feedback"], "seed.visual.interaction.feedback", 200)
    return manifest


def validate_story_seed(story, manifest):
    """Validate and normalize the story hand-off from the seed poster.

    The seed is inspiration, not a contract: the story may reword, extend or drop
    seed fields. Only structure and safety are checked here.
    """
    seed_story = manifest["story"]
    seed_subject = seed_story["subject"]["name"]
    narrative = seed_story.get("background") or ""
    narrative = {
        "background": seed_story.get("background") or "",
        "emotion": seed_story.get("emotion") or "",
        "subject": seed_subject,
        "cursorSubject": seed_subject,
        "object": (seed_story.get("object") or {}).get("name") or "",
        "thesis": seed_story.get("thesis") or "",
        "beats": {},
    }
    raw = story.get("narrative")
    if raw is not None:
        if not isinstance(raw, dict):
            raise ValueError("narrative 须为对象")
        for key, limit in (("background", 240), ("emotion", 140), ("subject", 32), ("cursorSubject", 32), ("object", 180), ("thesis", 240)):
            if raw.get(key) is not None:
                narrative[key] = _seed_text(raw[key], f"narrative.{key}", limit)
        beats = raw.get("beats")
        if beats is not None:
            if not isinstance(beats, dict) or not 1 <= len(beats) <= 8:
                raise ValueError("narrative.beats 须为 1–8 个故事节拍")
            narrative["beats"] = {
                str(k): _seed_text(v, f"narrative.beats.{k}", 220) for k, v in beats.items()
            }

    poem = story.get("poem")
    if poem is None:
        raise ValueError("新版故事只保留全卷一首基点诗，请使用 poem，不要给每一页分配 verse")
    if "verse" in story:
        raise ValueError("带美学基点的年报只允许一首顶层 poem，不要再按页面填写 verse")

    plans = story.get("scenes")
    clean = {}
    if plans is not None:
        if not isinstance(plans, dict):
            raise ValueError("scenes 须为对象")
        unknown = set(plans) - set(SCENES)
        if unknown:
            raise ValueError("scenes 含未知章节键：" + ", ".join(sorted(unknown)))
        for key, plan in plans.items():
            if not isinstance(plan, dict):
                raise ValueError(f"scenes.{key} 须为对象")
            entry = {}
            # layout / beat are free-form stage directions; no fixed vocabulary.
            for field, limit in (("beat", 32), ("layout", 32), ("focus", 140), ("subjectAction", 140), ("objectAction", 140), ("title", 48)):
                if plan.get(field) is not None:
                    entry[field] = _seed_text(plan[field], f"scenes.{key}.{field}", limit)
            clean[key] = entry

    motif = story.get("motif")
    if motif is not None:
        if not isinstance(motif, dict):
            raise ValueError("新版故事必须把基点 HTML 的主体与色彩转入 motif")
        if motif.get("subject") is not None:
            _seed_text(motif["subject"], "motif.subject", 32)
        colors = motif.get("palette")
        if colors is not None:
            hex_re = re.compile(r"^#[0-9a-fA-F]{6}$")
            if not isinstance(colors, dict) or any(
                not isinstance(colors.get(k), str) or not hex_re.fullmatch(colors[k]) for k in ("paper", "ink", "accent")
            ):
                raise ValueError("motif.palette 至少需要 paper / ink / accent 三个六位色值")
            for k, v in colors.items():
                if k == "posters" or k == "shades":
                    if not isinstance(v, list) or not 1 <= len(v) <= 6 or any(not isinstance(c, str) or not hex_re.fullmatch(c) for c in v):
                        raise ValueError(f"motif.palette.{k} 须为 1–6 个六位色值")
                elif not isinstance(v, str) or not hex_re.fullmatch(v):
                    raise ValueError(f"motif.palette.{k} 须为六位十六进制色值")
    return narrative, clean

def curated(b, story, seed_manifest=None):
    if not isinstance(story, dict):
        raise ValueError("故事必须是 JSON 对象")
    seed_narrative = seed_scenes = None
    if seed_manifest is not None:
        seed_narrative, seed_scenes = validate_story_seed(story, seed_manifest)

    def line(value, n):
        if (
            not isinstance(value, str)
            or not 0 < len(value.strip()) <= n
            or re.search(r"[<>\r\n]|https?://|/Users/|/home/|sk-[\w-]{12,}|[\w.]+@[\w.]+|\d{11,}", value)
        ):
            raise ValueError(f"文案为空、过长或含敏感格式（上限 {n} 字）")
        return value.strip()

    def public(value, limit):
        text = line(value, limit)
        if (
            re.search(r"[0-9@/\\#＃]|[a-zA-Z]{4}|[._-]{2}", text)
            or SECRET.search(text)
            or any(len(p["name"]) >= 3 and p["name"].casefold() in text.casefold() for p in b["projects"])
        ):
            raise ValueError("外号或短句含话题标签、数字、标识符或项目名，请改写")
        return text

    # v0.7.0 stored multiple choices. Project only the old default into the new single-name story.
    legacy = story.get("identities", [])
    if not isinstance(legacy, list) or len(legacy) > 4 or (legacy and not isinstance(legacy[0], dict)):
        raise ValueError("旧版年度标签格式有误")
    if legacy:
        first = legacy[0]
        story = dict(
            story,
            title=first["title"],
            observation=first["observation"],
            copy={**story.get("copy", {}), "tagline": first["tagline"]},
            evidence=first.get("evidence"),
            stats=first.get("stats", ["days", "prompts", "agents"]),
        )
    result = dict(rhythm=line(story["rhythm"], 34), reason=line(story["reason"], 100))
    result.update(title=public(story["title"], 13), observation=line(story["observation"], 88))
    if re.search(r"[|｜、]", result["title"]):
        raise ValueError("请只写一个年度外号")
    notes = b.get("moments", {})
    sources = {
        "start": notes.get("starts", {}),
        "reply": notes.get("sequences", {}),
        "subject": notes.get("subjects", {}),
        "topic": b["topics"],
        "work": b.get("work", {}),
        "episode": b.get("episodes", {}),
        "day": b["daily"],
    }
    # Numbers and labels on the public card never come from an authored free-text field.
    # Only aggregates with non-sensitive, common words are candidates. No timestamps or topic names.
    metrics = {
        "days": (b["days"], "天有对话"),
        "agents": (len(b["agents"]), "位 AI 搭档"),
        "prompts": (b["prompts"], "条消息"),
        "chats": (b["sessions"], "段对话"),
        "followups": (b["followups"], "段聊到第二句"),
    }
    for word in ("ok", "继续", "可以", "好的", "下一步", "再看看"):
        printed = "OK" if word == "ok" else word
        metrics["reply:" + word] = (b["short_words"].get(word), "次单独回 " + printed)
        metrics["more:" + word] = (b.get("not_last", {}).get(word), "次 " + printed + " 后还有话")
        metrics["run:" + word] = (
            notes.get("sequences", {}).get(word, {}).get("run", {}).get("count"),
            "次连回 " + printed,
        )
    for word in (
        "另外",
        "顺便",
        "还有",
        "哦对了",
        "如果",
        "为什么",
        "帮我",
        "要不",
        "我希望",
        "能不能",
        "我觉得",
        "我的意思是",
    ):
        metrics["start:" + word] = (
            notes.get("starts", {}).get(word, {}).get("count"),
            "句以「" + word + "」开头",
        )
    # Legacy single-title stories had neither references nor custom stats.
    if "evidence" in story or "stats" in story:
        evidence = story.get("evidence")
        if not isinstance(evidence, list) or not 1 <= len(evidence) <= 3:
            raise ValueError("年度外号须有 1–3 条证据")
        for ref in evidence:
            if not isinstance(ref, str):
                raise ValueError("请使用主题或记录的证据键")
            source, _, key = ref.partition(":")
            if not sources.get(source, {}).get(key):
                raise ValueError("年度外号缺少对应证据：" + ref)
    keys = story.get("stats", ["days", "prompts", "agents"])
    if (
        not isinstance(keys, list)
        or len(keys) != 3
        or not all(isinstance(k, str) and k in metrics and metrics[k][0] for k in keys)
        or len(set(keys)) != 3
    ):
        raise ValueError("海报须使用三项不同且有数据的公开统计")
    result["stats"] = [metrics[k] for k in keys]
    # Optional human-edited captions supersede (but never fabricate) a day/hour on the dial.
    for field, scale, limit in [("dayNotes", "days", 58), ("hourNotes", "hours", 42)]:
        captions = story.get(field, {})
        if not isinstance(captions, dict) or set(captions) - set(notes.get(scale, {})):
            raise ValueError("请为有消息的日期或时段写旁注")
        result[field] = {k: line(v, limit) for k, v in captions.items()}

    if (
        not isinstance(story["memories"], list)
        or not isinstance(story["letter"], list)
        or not 1 <= len(story["memories"]) <= 3
        or not 2 <= len(story["letter"]) <= 4
    ):
        raise ValueError("需要 1–3 段回忆、2–4 行信")
    limits = {
        "issue": 4,
        "coverTail": 23,
        "firstLine": 9,
        "days": 64,
        "hours": 42,
        "agents": 53,
        "companions": 53,
        "projects": 64,
        "returning": 76,
        "interrupted": 63,
        "encore": 63,
        "failed": 65,
        "workTitle": 16,
        "memoryTitle": 16,
        "endTitle": 12,
        "bridge": 8,
        "tokens": 64,
        "reply": 50,
        "questions": 76,
        "pet": 72,
        "tagline": 26,
        "ps": 20,
        "lit": 24,
    }
    result["copy"] = {k: line(v, limits[k]) for k, v in story.get("copy", {}).items() if k in limits}
    if "issue" in result["copy"] and not re.fullmatch(r"[一-鿿]{2,4}", result["copy"]["issue"]):
        raise ValueError("封面刊名须为 2–4 个汉字")
    if "coverTail" in result["copy"]:
        opening = result["copy"].get("issue")
        n = notes.get("starts", {}).get(opening, {}).get("count")
        if not n:
            raise ValueError("带封面下句时，刊名须为提要里出现过的开头词")
        result["openingCount"] = n
    if "tagline" in result["copy"]:
        result["copy"]["tagline"] = public(result["copy"]["tagline"], 26)
    if "poem" in story:
        # v0.10 is one-poem-per-report: the poem is the seed, not a caption factory.
        choice = story["poem"]
        result["poem"] = poems.select_one(choice)
        result["singlePoem"] = True
    else:
        # Keep old drafts readable; the story-first path above never uses this branch.
        result["poems"] = poems.select(story.get("verse", {}), b["hours"])
    # Private marginalia are deliberately separate from the public poster fields.
    gloss = story.get("gloss", {})
    if not isinstance(gloss, dict) or set(gloss) - set(SCENES) - {"encore"}:
        raise ValueError("诗笺须按章节填写")
    result["gloss"] = {k: line(v, 72) for k, v in gloss.items()}
    result["memories"] = []
    for m in story["memories"]:
        if m["day"] not in b["daily"]:
            raise ValueError("回忆日期没有对应的记录")
        memory = dict(day=m["day"], text=line(m["text"], 32))
        if "topic" in m:
            if m["topic"] not in b.get("markers", {}):
                raise ValueError("回忆场景缺少对应主题证据")
            memory["topic"] = m["topic"]
        if "aside" in m:
            sample = next(
                (item for item in b.get("markers", {}).get(m.get("topic"), []) if item["day"] == m["day"]),
                None,
            )
            if not sample:
                raise ValueError("回忆旁注缺少同一天的主题证据")
            memory.update(aside=line(m["aside"], 72), agent=sample["agent"])
        result["memories"].append(memory)
    result["letter"] = [line(s, 34) for s in story["letter"]]
    # A work spread can only refer to a pair present in this exact snapshot. Counts come from the brief.
    result["spreads"] = []
    spreads = story.get("spreads", [])
    if not isinstance(spreads, list) or len(spreads) > 4:
        raise ValueError("工作特写最多四张")
    seen = set()
    for spread in spreads:
        pair = spread["pair"]
        if pair in seen or pair not in b.get("work", {}):
            raise ValueError("工作特写缺少对应的共现记录或选题重复")
        seen.add(pair)
        result["spreads"].append(
            dict(
                pair=pair,
                head=line(spread["head"], 16),
                body=line(spread["body"], 78),
                mark=line(spread["mark"], 7),
                aside=line(spread["aside"], 72) if "aside" in spread else None,
                **{k: b["work"][pair][k] for k in ("messages", "days", "chats", "first", "last")},
            )
        )
    music = story["music"]
    defaults = {"agents": "walk", "returning": "signal", "pet": "postmark"}
    result["music"] = {
        k: music.get(k, defaults.get(k, "moon" if k == "failed" else "signal")) for k in SCENES
    }
    if set(result["music"].values()) - set(SONGS):
        raise ValueError("配乐不在曲库中")
    if "motif" in story and story["motif"] is not None:
        m = story["motif"]
        if not isinstance(m, dict):
            raise ValueError("主题美学配置 motif 须为对象")
        motif = {}
        for k, limit in (
            ("poem", 24),
            ("verse", 48),
            ("imagery", 48),
            ("subject", 24),
            ("symbolism", 120),
            ("background", 160),
            ("emotion", 96),
            ("thesis", 180),
        ):
            if k in m and m[k] is not None:
                motif[k] = line(m[k], limit)
        if "palette" in m and m["palette"] is not None:
            pal = m["palette"]
            if not isinstance(pal, dict):
                raise ValueError("motif.palette 须为对象")
            hex_re = re.compile(r"^#[0-9a-fA-F]{6}$")
            clean_pal = {}
            for k in ("paper", "ink", "main", "accent", "dim", "nightBg", "nightInk", "nightAccent"):
                if k in pal and pal[k] is not None:
                    if not isinstance(pal[k], str) or not hex_re.fullmatch(pal[k].strip()):
                        raise ValueError(f"motif.palette.{k} 须为六位十六进制色值")
                    clean_pal[k] = pal[k].strip()
            if "posters" in pal and pal["posters"] is not None:
                posters = pal["posters"]
                if (
                    not isinstance(posters, list)
                    or len(posters) != 3
                    or not all(isinstance(c, str) and hex_re.fullmatch(c.strip()) for c in posters)
                ):
                    raise ValueError("motif.palette.posters 须为三个六位十六进制色值")
                clean_pal["posters"] = [c.strip() for c in posters]
            motif["palette"] = clean_pal
        if "slips" in m and m["slips"] is not None:
            slips = m["slips"]
            if not isinstance(slips, dict) or set(slips) - set(SCENES):
                raise ValueError("motif.slips 须按章节键填写")
            motif["slips"] = {k: line(v, 48) for k, v in slips.items()}
        if "tracks" in m and m["tracks"] is not None:
            tracks = m["tracks"]
            if not isinstance(tracks, dict) or set(tracks) - set(SONGS):
                raise ValueError("motif.tracks 须按内置曲目 ID 填写")
            motif["tracks"] = {k: line(v, 18) for k, v in tracks.items()}
        result["motif"] = motif
    if seed_narrative is not None:
        result["narrative"] = seed_narrative
        result["scenes"] = seed_scenes
        result["seedSchema"] = SEED_SCHEMA
    return result


FORBIDDEN_CSS = re.compile(r"</style|@import|https?://|url\(\s*['\"]?//", re.I)
FORBIDDEN_JS = re.compile(
    r"</script|https?://|\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b|\bimportScripts\b|\bEventSource\b",
    re.I,
)
STAGE_EXPORT = re.compile(r"\b(?:const|let|var|function)\s+(?:Stage|Pond)\b|window\.(?:Stage|Pond)\b")


def validate_theme_css(css, story_mode=False):
    if not isinstance(css, str):
        raise ValueError("自定义主题 CSS 格式无效")
    if FORBIDDEN_CSS.search(css):
        raise ValueError("自定义主题 CSS 禁止包含外部链接、@import 或 </style>")
    return css


def validate_stage_js(js, story_mode=False):
    if not isinstance(js, str) or not js.strip():
        raise ValueError("自定义视觉脚本不能为空")
    if FORBIDDEN_JS.search(js):
        raise ValueError("自定义视觉脚本禁止包含外部网络请求、链接或 </script>")
    if not STAGE_EXPORT.search(js):
        raise ValueError("自定义视觉脚本须定义 Stage（或 Pond）接口")
    return js


def render(b, story, theme_css="", stage_js="", seed_path=None):
    seed_manifest = None
    story_first = isinstance(story, dict) and ("narrative" in story or "scenes" in story)
    if story_first and seed_path is None:
        raise ValueError("带美学基点的年报必须提供 --seed 前置美学 HTML，不能跳过美学起点")
    if seed_path is not None:
        seed_file = Path(seed_path)
        if not seed_file.is_file():
            raise ValueError("指定的前置美学基调 HTML 不存在：" + str(seed_file))
        # Legacy render calls may pass a placeholder seed. New story-planned calls
        # opt into manifest validation by supplying narrative/scenes in story.json.
        if isinstance(story, dict) and ("narrative" in story or "scenes" in story):
            seed_manifest = validate_seed_html(seed_file)
    theme_css = validate_theme_css(theme_css, story_mode=seed_manifest is not None) if theme_css else ""
    stage_js = validate_stage_js(stage_js, story_mode=seed_manifest is not None) if stage_js else ""
    payload = {
        k: b[k]
        for k in (
            "year",
            "through",
            "zone",
            "days",
            "daily",
            "first",
            "firstAgent",
            "last",
            "streak",
            "streakEnd",
            "hours",
            "prompts",
            "sessions",
            "followups",
            "tokens",
            "measured",
            "agents",
            "projectCount",
            "projects",
            "topics",
            "missing",
            "errors",
        )
    }
    payload["short_words"] = dict(list(b["short_words"].items())[:1])
    payload["not_last"] = {k: b.get("not_last", {}).get(k) for k in payload["short_words"]}
    payload["episodes"] = b.get("episodes", {})
    payload["details"] = moments.details(b)
    payload["story"] = curated(b, story, seed_manifest=seed_manifest)
    data = (
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )
    template = (ASSETS / "report.html").read_text(encoding="utf-8")

    def embed(m):
        p = ASSETS / m[1]
        if p.suffix in (".webp", ".woff2"):
            mime = "image/webp" if p.suffix == ".webp" else "font/woff2"
            return f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode("ascii")
        return p.read_text(encoding="utf-8")

    theme_color = payload["story"].get("motif", {}).get("palette", {}).get("paper", "#faf9f3")
    if stage_js:
        p5_src = (ASSETS / "p5.min.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
        p5_tag = f"<script>\n{p5_src}\n</script>"
        visual_js = stage_js
    else:
        p5_tag = ""
        visual_js = (ASSETS / "storystage.js").read_text(encoding="utf-8")

    template = re.sub(r"@@([\w.-]+\.(?:css|js|txt))@@", embed, template)
    template = re.sub(r"@@(press/[\w.-]+\.(?:webp|woff2))@@", embed, template)
    slots = {
        "THEME_COLOR": theme_color,
        "THEME_CSS": theme_css,
        "P5_SCRIPT": p5_tag,
        "VISUAL_JS": visual_js,
        "VERSION": VERSION,
        "DATA": data,
    }
    return re.sub(r"@@(THEME_COLOR|THEME_CSS|P5_SCRIPT|VISUAL_JS|VERSION|DATA)@@", lambda m: slots[m[1]], template)


def render_seed_shell():
    """Return the offline-ready 3:4 Neo-Orientalism poster scaffold with bundled p5.js inline."""
    shell = (ASSETS / "poster-shell.html").read_text(encoding="utf-8")
    p5_src = (ASSETS / "p5.min.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
    return shell.replace("@@P5_SCRIPT@@", f"<script>\n{p5_src}\n</script>")


FILLER_TITLES = frozenset({"哦对了", "顺便", "另外", "还有", "要不", "ok", "OK", "继续", "可以", "好的", "下一步", "再看看"})
FORBIDDEN_HTML = re.compile(
    r"<\s*(?:script|iframe|object|embed)\b|https?://|javascript:|on[a-z]+\s*=|data-open\s*=\s*['\"](?:calendar|ledger|projects)['\"]",
    re.I,
)
VISUALS_EXPORT = re.compile(r"\b(?:const|let|var|function)\s+StoryVisuals\b|window\.StoryVisuals\b")
SCENE_ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,23}$")


def validate_script(b, script, seed_manifest=None):
    """Validate the Content Director's free-form 6-10 scene storybook script & shareable persona."""
    if not isinstance(script, dict):
        raise ValueError("剧本 script.json 须为 JSON 对象")

    def clean_str(val, limit, label):
        if (
            not isinstance(val, str)
            or not 0 < len(val.strip()) <= limit
            or re.search(r"[<>\r\n]|https?://|/Users/|/home/|sk-[\w-]{12,}|[\w.]+@[\w.]+|\d{11,}", val)
        ):
            raise ValueError(f"{label}为空、过长或含敏感格式（上限 {limit} 字）")
        return val.strip()

    def public_str(val, limit, label):
        text = clean_str(val, limit, label)
        if (
            re.search(r"[@/\\#＃]|[._-]{2}", text)
            or SECRET.search(text)
            or any(len(p["name"]) >= 3 and p["name"].casefold() in text.casefold() for p in b.get("projects", []))
        ):
            raise ValueError(f"{label}含敏感标识符、话题标签或项目名，请改写")
        return text

    cover_title = clean_str(script.get("coverTitle"), 28, "封面主标题 coverTitle")
    stripped_title = re.sub(r"[。！？.!?·\s]+", "", cover_title)
    if stripped_title in FILLER_TITLES or len(stripped_title) < 3:
        raise ValueError("封面主标题须为书面、完整的中文标题，禁止直接堆砌口语关键词（如「哦对了」「OK」）")
    cover_subtitle = (
        clean_str(script.get("coverSubtitle"), 56, "封面副标题 coverSubtitle")
        if script.get("coverSubtitle") is not None
        else ""
    )

    poem = poems.select_one(script.get("poem"))

    hex_re = re.compile(r"^#[0-9a-fA-F]{6}$")
    raw_theme = script.get("theme")
    if not isinstance(raw_theme, dict):
        raise ValueError("script.theme 须包含纸底与东方三色配置")
    theme = {}
    for req_k in ("paper", "ink", "accent"):
        val = raw_theme.get(req_k)
        if not isinstance(val, str) or not hex_re.fullmatch(val.strip()):
            raise ValueError(f"script.theme.{req_k} 须为六位十六进制色值")
        theme[req_k] = val.strip()
    for opt_k in ("main", "dim", "nightBg", "nightInk", "nightAccent"):
        val = raw_theme.get(opt_k)
        if val is not None:
            if not isinstance(val, str) or not hex_re.fullmatch(val.strip()):
                raise ValueError(f"script.theme.{opt_k} 须为六位十六进制色值")
            theme[opt_k] = val.strip()
    if raw_theme.get("posters") is not None:
        posters = raw_theme["posters"]
        if (
            not isinstance(posters, list)
            or not 1 <= len(posters) <= 3
            or not all(isinstance(c, str) and hex_re.fullmatch(c.strip()) for c in posters)
        ):
            raise ValueError("script.theme.posters 须为 1–3 个六位十六进制色值")
        theme["posters"] = [c.strip() for c in posters]

    raw_scenes = script.get("scenes")
    if not isinstance(raw_scenes, list) or not 6 <= len(raw_scenes) <= 10:
        raise ValueError("自由分镜剧本须包含 6–10 幕（推荐 7–9 幕），不可固守旧 14 页模板")
    scenes = []
    seen_ids = set()
    for i, sc in enumerate(raw_scenes):
        if not isinstance(sc, dict):
            raise ValueError(f"scenes[{i}] 须为对象")
        sid = sc.get("id")
        if not isinstance(sid, str) or not SCENE_ID_RE.fullmatch(sid) or sid in seen_ids:
            raise ValueError(f"scenes[{i}].id 须为唯一小写标识（2–24 字符）")
        seen_ids.add(sid)
        song = sc.get("music", "postmark")
        if song not in SONGS:
            raise ValueError(f"scenes[{i}].music 不在内置曲库中：{song}")
        entry = dict(
            id=sid,
            title=clean_str(sc.get("title"), 28, f"scenes[{i}].title"),
            music=song,
        )
        if sc.get("kicker") is not None:
            entry["kicker"] = clean_str(sc["kicker"], 24, f"scenes[{i}].kicker")
        if sc.get("beat") is not None:
            entry["beat"] = clean_str(sc["beat"], 24, f"scenes[{i}].beat")
        if sc.get("mood") is not None:
            mood = sc["mood"]
            if mood not in ("paper", "night"):
                raise ValueError(f"scenes[{i}].mood 须为 paper 或 night")
            entry["mood"] = mood
        if sc.get("visualBrief") is not None:
            entry["visualBrief"] = clean_str(sc["visualBrief"], 220, f"scenes[{i}].visualBrief")
        if sc.get("dramaticFunction") is not None:
            fn = sc["dramaticFunction"]
            allowed_fn = ("opening", "setup", "breathing", "expansion", "conflict", "suspense", "climax", "resolution")
            if fn not in allowed_fn:
                raise ValueError(f"scenes[{i}].dramaticFunction 须为 {', '.join(allowed_fn)} 之一")
            entry["dramaticFunction"] = fn
        if sc.get("tension") is not None:
            ten = sc["tension"]
            if not isinstance(ten, (int, float)) or isinstance(ten, bool) or not 1 <= ten <= 10:
                raise ValueError(f"scenes[{i}].tension 须为 1–10 的整数张力值")
            entry["tension"] = int(round(ten))
        if sc.get("subtext") is not None:
            entry["subtext"] = clean_str(sc["subtext"], 110, f"scenes[{i}].subtext")
        if sc.get("motifState") is not None:
            entry["motifState"] = clean_str(sc["motifState"], 80, f"scenes[{i}].motifState")
        scenes.append(entry)

    raw_persona = script.get("persona")
    if not isinstance(raw_persona, dict):
        raise ValueError("script.persona（年度关键字/人格签）须为对象")
    keyword = (
        public_str(raw_persona.get("keyword"), 4, "persona.keyword")
        if raw_persona.get("keyword") is not None
        else ""
    )
    raw_tags = raw_persona.get("tags")
    if raw_tags is None and keyword:
        tags = []
    elif not isinstance(raw_tags, list) or not (0 if keyword else 2) <= len(raw_tags) <= 4:
        raise ValueError("script.persona.tags 须为 2–4 个标签（若已提供年度关键字 persona.keyword 则可省略）")
    else:
        tags = [public_str(t, 12, "persona.tags") for t in raw_tags]

    insights = b.get("insights") or compute_insights(b)
    followup_pct = int(round(100 * insights["followupRate"]))
    metric_pool = {
        "days": (b["days"], "天有记录"),
        "prompts": (b["prompts"], "条用户消息"),
        "agents": (len(b["agents"]), "位 AI 搭档"),
        "chats": (b["sessions"], "段会话"),
        "followups": (b["followups"], "段有下文"),
        "streak": (b["streak"], "天连续有记录"),
        "projects": (b["projectCount"], "个协作项目"),
        "followupRate": (f"{followup_pct}%", "多轮会话占比"),
    }
    stat_keys = raw_persona.get("stats", ["days", "prompts", "agents"])
    if (
        not isinstance(stat_keys, list)
        or len(stat_keys) != 3
        or len(set(stat_keys)) != 3
        or any(k not in metric_pool for k in stat_keys)
    ):
        raise ValueError("persona.stats 须从允许的公开统计键中选三项不同指标")
    persona_stats = [[metric_pool[k][0], metric_pool[k][1]] for k in stat_keys]

    dims = []
    if raw_persona.get("dimensions") is not None:
        raw_dims = raw_persona["dimensions"]
        if not isinstance(raw_dims, list) or not 3 <= len(raw_dims) <= 5:
            raise ValueError("persona.dimensions 须为 3–5 项维度评分")
        for d in raw_dims:
            if not isinstance(d, dict) or not isinstance(d.get("score"), (int, float)) or not 1 <= d["score"] <= 100:
                raise ValueError("persona.dimensions 每项须包含 label 与 1–100 的 score")
            dims.append(dict(label=public_str(d.get("label"), 10, "dimension.label"), score=int(round(d["score"]))))
    else:
        dmap = insights["dimensions"]
        dims = [
            dict(label="深聊指数", score=dmap["depth"]),
            dict(label="打磨执着", score=dmap["polish"]),
            dict(label="同行耐力", score=dmap["rhythm"]),
            dict(label="协作广度", score=dmap["breadth"]),
        ]

    persona = dict(
        title=public_str(raw_persona.get("title") or keyword, 14, "persona.title"),
        archetype=public_str(raw_persona.get("archetype", "年度关键字"), 28, "persona.archetype"),
        tagline=public_str(raw_persona.get("tagline"), 44, "persona.tagline"),
        summary=public_str(raw_persona.get("summary", raw_persona.get("tagline")), 120, "persona.summary"),
        tags=tags,
        dimensions=dims,
        stats=persona_stats,
    )
    if keyword:
        persona["keyword"] = keyword
    if re.search(r"[|｜、]", persona["title"]):
        raise ValueError("persona.title 请只给一个清晰有力的年度人格称号")

    tracks = {}
    if script.get("tracks") is not None:
        raw_tracks = script["tracks"]
        if not isinstance(raw_tracks, dict) or set(raw_tracks) - set(SONGS):
            raise ValueError("script.tracks 须按内置曲目 ID 填写")
        tracks = {k: clean_str(v, 18, f"tracks.{k}") for k, v in raw_tracks.items()}

    dramaturgy = None
    if script.get("dramaturgy") is not None:
        raw_dr = script["dramaturgy"]
        if not isinstance(raw_dr, dict):
            raise ValueError("script.dramaturgy 须为对象")
        dramaturgy = {}
        for dk, lim in (
            ("arc", 100),
            ("centralMotif", 40),
            ("plant", 90),
            ("complication", 90),
            ("transformation", 90),
            ("payoff", 90),
        ):
            if raw_dr.get(dk) is not None:
                dramaturgy[dk] = clean_str(raw_dr[dk], lim, f"dramaturgy.{dk}")

    out_script = dict(
        coverTitle=cover_title,
        coverSubtitle=cover_subtitle,
        poem=poem,
        theme=theme,
        scenes=scenes,
        persona=persona,
        tracks=tracks,
        musicNote=clean_str(script["musicNote"], 120, "musicNote") if script.get("musicNote") else "",
        subject=(seed_manifest or {}).get("story", {}).get("subject", {}).get("name", ""),
    )
    if dramaturgy:
        out_script["dramaturgy"] = dramaturgy
    return out_script


def validate_scenes_html(html, scene_ids):
    if not isinstance(html, str) or not html.strip():
        raise ValueError("scenes.html 不能为空")
    if FORBIDDEN_HTML.search(html):
        raise ValueError("scenes.html 禁止包含 <script>、外部链接、内联事件或旧版弹窗链接")
    class Scenes(HTMLParser):
        def handle_starttag(self, tag, attrs):
            attributes = dict(attrs)
            if "scene" in (attributes.get("class") or "").split():
                found.append(attributes.get("data-scene"))

    found = []
    parser = Scenes()
    parser.feed(html)
    parser.close()
    if found != list(scene_ids):
        raise ValueError("scenes.html 的 .scene 须与剧本一一对应，按顺序设置 data-scene，不可重复或遗漏")
    return html


def audit_theatre_craft(scenes_html, scenes_js, script):
    """Check authored interfaces and controls before browser proofing."""
    issues = []
    if "new p5" not in scenes_js:
        issues.append("scenes.js 未使用 new p5(...) 绑定离线 p5.js 舞台（禁止退化为简陋裸 Canvas2D 线框）")
    if "createLeadLayer" not in scenes_js:
        issues.append("scenes.js 未调用 Mineral.createLeadLayer(glowCanvas) 驱动独立顶层 #glow 主角跨页领航")
    if "drawSculptedPlane" not in scenes_js and "drawVolumetricMass" not in scenes_js and "createGemStamps" not in scenes_js:
        issues.append("scenes.js 未调用 Mineral.drawSculptedPlane / drawVolumetricMass / createGemStamps（必须具备高辨识度几何抽象体积与受光材质，禁止空心细线框）")
    if "createCameraTransition" not in scenes_js:
        issues.append("scenes.js 未调用 Mineral.createCameraTransition() 渲染真转场与 match-cut")
    if "renderCard" not in scenes_js:
        issues.append("scenes.js 未导出 renderCard(out, withStats, brushPoints, persona, D) 绘制 1080x1620 年度关键字海报")
    for hook in ("mount","enter","pointer","paintBrush"):
        if not re.search(rf"\b{hook}\b",scenes_js):
            issues.append(f"scenes.js 缺少 {hook} 接口")
    if "createCameraTransition" in scenes_js:
        for call in ("capture","step","render"):
            if not re.search(rf"\.{call}\s*\(",scenes_js):
                issues.append(f"scenes.js 已建立转场，请补上 .{call}()")
    if not re.search(r"""\bid\s*=\s*["']start["']""",scenes_html):
        issues.append("scenes.html 缺少 #start 开卷按钮")
    scene_ids = [s["id"] for s in (script.get("scenes") or []) if isinstance(s, dict) and s.get("id")]
    referenced = sum(1 for sid in scene_ids if sid in scenes_js)
    if scene_ids and referenced < max(4, len(scene_ids) - 1):
        issues.append(f"scenes.js 仅响应了 {referenced}/{len(scene_ids)} 个场景 ID，禁止多幕共用同一套背景构图")
    if "data-open-share" not in scenes_html:
        issues.append("scenes.html 终章缺少 data-open-share 按钮（无法直接展开年度关键字海报）")
    if 'data-go="0"' not in scenes_html and "data-go='0'" not in scenes_html:
        issues.append('scenes.html 终章缺少 data-go="0" 返回首幕按钮')
    if re.search(r'class=["\'][^"\']*\bcut-num\b[^"\']*["\'][^>]*>[^<]*[%％/]', scenes_html):
        issues.append('scenes.html 中 .cut-num 内含裸露 % 或 /（Cut 字体缺该字形），请用 <small class="unit">%</small> 包裹')
    return issues


def validate_scenes_js(js):
    if not isinstance(js, str) or not js.strip():
        raise ValueError("scenes.js 不能为空")
    if FORBIDDEN_JS.search(js):
        raise ValueError("scenes.js 禁止包含外部网络请求、链接或 </script>")
    if not VISUALS_EXPORT.search(js):
        raise ValueError("scenes.js 须定义 StoryVisuals 接口（mount / renderCard / paintBrush）")
    return js


def assemble(b, script, scenes_html, scenes_css="", scenes_js="", seed_path=None):
    """Assemble a custom interactive storybook into one offline HTML file."""
    if seed_path is None:
        raise ValueError("自绘装订必须提供 --seed 前置美学基点 HTML")
    seed_file = Path(seed_path)
    if not seed_file.is_file():
        raise ValueError("前置美学基点 HTML 不存在：" + str(seed_file))
    seed_manifest = validate_seed_html(seed_file)
    clean_script = validate_script(b, script, seed_manifest)
    scenes_html = validate_scenes_html(scenes_html, [s["id"] for s in clean_script["scenes"]])
    scenes_css = validate_theme_css(scenes_css) if scenes_css else ""
    scenes_js = validate_scenes_js(scenes_js)

    insights = b.get("insights") or compute_insights(b)
    payload = dict(
        year=b["year"],
        through=b["through"],
        zone=b["zone"],
        first=b["first"],
        last=b["last"],
        days=b["days"],
        streak=b["streak"],
        streakEnd=b["streakEnd"],
        prompts=b["prompts"],
        sessions=b["sessions"],
        followups=b["followups"],
        tokens=b["tokens"],
        measured=b["measured"],
        hours=b["hours"],
        agents=b["agents"],
        projectCount=b["projectCount"],
        topics=b["topics"],
        insights=insights,
        script=clean_script,
    )
    return bind_theatre(payload, scenes_html, scenes_css, scenes_js)


def bind_theatre(payload, scenes_html, scenes_css, scenes_js):
    """Bind the same offline reader for authored scenes and the editorial workflow."""
    clean_script = payload["script"]
    data = (
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )
    template = (ASSETS / "theatre.html").read_text(encoding="utf-8")

    def embed(m):
        p = ASSETS / m[1]
        if p.suffix in (".webp", ".woff2"):
            mime = "image/webp" if p.suffix == ".webp" else "font/woff2"
            return f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode("ascii")
        return p.read_text(encoding="utf-8")

    template = re.sub(r"@@([\w.-]+\.(?:css|js|txt))@@", embed, template)
    template = re.sub(r"@@(press/[\w.-]+\.(?:webp|woff2))@@", embed, template)
    p5_src = (ASSETS / "p5.min.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
    if clean_script.get("edition") == "multiverse":
        scenes_css = re.sub(r"@@(press/(?:brush|paint|matrix)\.woff2)@@", embed, scenes_css)
    slots = {
        "TITLE": escape(f"{clean_script['coverTitle']} · {payload['year']} 年度回声"),
        "THEME_COLOR": clean_script["theme"]["paper"],
        "SCENES_CSS": scenes_css,
        "SCENES_HTML": scenes_html,
        "P5_SCRIPT": f"<script>\n{p5_src}\n</script>",
        "SCENES_JS": scenes_js,
        "VERSION": VERSION,
        "DATA": data,
    }
    return re.sub(
        r"@@(TITLE|THEME_COLOR|SCENES_CSS|SCENES_HTML|P5_SCRIPT|SCENES_JS|VERSION|DATA)@@",
        lambda m: slots[m[1]],
        template,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", action="version", version=f"Agent Yearbook v{VERSION}")
    sub = parser.add_subparsers(dest="action", required=True)
    collect = sub.add_parser("collect")
    collect.add_argument("--home", type=Path)
    collect.add_argument("--year", type=int)
    collect.add_argument("--tz", help="IANA time zone, e.g. Asia/Shanghai")
    collect.add_argument(
        "--labels", action="store_true", help="Allow top folder and command names in the private brief"
    )
    collect.add_argument("--extra", type=Path, action="append", default=[])
    collect.add_argument(
        "--only-extra", action="store_true", help="Use explicit imports only; do not scan the home directory"
    )
    collect.add_argument("--out", type=Path, required=True)
    plan = sub.add_parser("plan", help="从汇总数据选材，写入可编辑短稿与可选的精简事实表")
    plan.add_argument("--brief", required=True, type=Path)
    plan.add_argument("--world", choices=(*folio.WORLDS, "any"), help="选江潮、山岚或花雨诗组，any 从全部诗目中抽取")
    plan.add_argument("--poem", help="指定题名或 id，缺省按所选诗组随机抽诗并写入短稿")
    plan.add_argument("--exclude", action="append", default=[], help="首选诗排除此题名或 id，可重复指定")
    plan.add_argument("--out", required=True, type=Path, help="edit.json")
    plan.add_argument("--notes", type=Path, help="notes.json")
    pub = sub.add_parser("publish", help="用本地画面和经过校验的短稿生成离线年报")
    pub.add_argument("--brief", required=True, type=Path)
    pub.add_argument("--edit", type=Path, help="edit.json，省略时生成自动选材样稿")
    pub.add_argument(
        "--edition", choices=("multiverse", "classic"), default="multiverse",
        help="默认让同一诗中意象随翻页改变画法。classic 保留 v6.0 原版版画。",
    )
    pub.add_argument("--out", required=True, type=Path)
    roll = sub.add_parser("inspire", help="Draw uplifting classical Chinese poetry for an aesthetic seed")
    roll.add_argument("--count", default="1", help="正整数或 all，按剩余诗目去重抽取")
    roll.add_argument("--world", choices=tuple(folio.WORLDS))
    roll.add_argument("--exclude", action="append", default=[], help="Poem name or id to avoid repeating")
    roll.add_argument("--json", action="store_true", help="Emit JSON output")
    shell_cmd = sub.add_parser(
        "seed-shell", help="Write an offline-ready 3:4 Neo-Orientalism p5.js poster scaffold for aesthetic-seed.html"
    )
    shell_cmd.add_argument("--out", type=Path, required=True)
    asm = sub.add_parser(
        "assemble",
        help="Assemble a custom storybook (script + custom scenes HTML/CSS/p5 JS) into one offline HTML",
    )
    asm.add_argument("--brief", type=Path, required=True)
    asm.add_argument("--script", type=Path, required=True, help="Content Director storyboard JSON")
    asm.add_argument("--seed", type=Path, required=True, help="Internal aesthetic-seed.html (verified, never embedded)")
    asm.add_argument("--scenes-html", type=Path, required=True, help="Visual Director bespoke scenes markup")
    asm.add_argument("--scenes-css", type=Path, required=True, help="Visual Director bespoke scenes CSS")
    asm.add_argument("--scenes-js", type=Path, required=True, help="Visual Director bespoke p5.js StoryVisuals script")
    asm.add_argument("--out", type=Path, required=True)
    asm.add_argument("--allow-minimal", action="store_true", help="Skip custom-scene checks (for synthetic tests only)")
    build = sub.add_parser("render")
    build.add_argument("--brief", type=Path, required=True)
    build.add_argument("--story", type=Path, help="AI-edited story JSON; omit for a deterministic draft only")
    build.add_argument("--theme-css", type=Path, help="Custom aesthetic CSS derived from aesthetic-seed.html")
    build.add_argument(
        "--stage-js", type=Path, help="Custom p5.js / Canvas2D Stage implementation derived from aesthetic-seed.html"
    )
    build.add_argument(
        "--seed",
        type=Path,
        help="Path to internal aesthetic-seed.html (verified to exist, never embedded in the delivered report)",
    )
    build.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.action in ("plan", "publish"):
        try:
            paths = [args.brief, args.out, getattr(args, "notes", None), getattr(args, "edit", None)]
            resolved = [p.resolve() for p in paths if p]
            if len(resolved) != len(set(resolved)):
                raise ValueError("摘要、事实表、短稿和成品请分别使用不同路径")
            if args.action == "publish" and args.out.suffix.lower() not in {".html", ".htm"}:
                raise ValueError("成品请使用 .html 后缀")
            if args.action == "plan" and any(p and p.suffix.lower() != ".json" for p in (args.out, args.notes)):
                raise ValueError("短稿和事实表请使用 .json 后缀")
            b = json.loads(args.brief.read_bytes())
            if args.action == "plan":
                pool = folio.observations(b)
                edit = folio.default_edit(b, pool, args.world, args.poem, args.exclude)
                folio.check_edit(b, edit, pool)
                if args.notes:
                    save(args.notes, json.dumps(folio.notes(b, pool), ensure_ascii=False, indent=2))
                save(args.out, json.dumps(edit, ensure_ascii=False, indent=2))
                print(f"{len(pool)} 个可核验片段，选用 {len(edit['pages'])} 个。")
            else:
                edit = json.loads(args.edit.read_bytes()) if args.edit else None
                if args.edit and not edit:
                    raise ValueError("edit.json 不能为空")
                save(args.out, folio.publish(b, edit, bind_theatre, edition=args.edition))
            print(args.out.resolve())
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, OSError, OverflowError) as exc:
            parser.error("请检查摘要或短稿：" + str(exc))
    elif args.action == "seed-shell":
        save(args.out, render_seed_shell())
        print(args.out.resolve())
    elif args.action == "assemble":
        b = json.loads(args.brief.read_bytes())
        script = json.loads(args.script.read_bytes())
        scenes_html_txt = args.scenes_html.read_text(encoding="utf-8")
        scenes_css_txt = args.scenes_css.read_text(encoding="utf-8")
        scenes_js_txt = args.scenes_js.read_text(encoding="utf-8")
        try:
            if not args.allow_minimal:
                craft_issues = audit_theatre_craft(scenes_html_txt, scenes_js_txt, script)
                if craft_issues:
                    raise ValueError("自绘画面检查未通过，请补齐后重新装订：\n- " + "\n- ".join(craft_issues))
            html = assemble(
                b,
                script,
                scenes_html=scenes_html_txt,
                scenes_css=scenes_css_txt,
                scenes_js=scenes_js_txt,
                seed_path=args.seed,
            )
            save(args.out, html)
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            parser.error("装订失败，请检查剧本或场景文件：" + str(exc))
        print(args.out.resolve())
    elif args.action == "inspire":
        try:
            picks = poems.inspire(count=args.count, exclude=args.exclude, world=args.world)
        except ValueError:
            parser.error("抽取数量请用正整数或 all")
        if args.json:
            print(json.dumps(picks, ensure_ascii=False, indent=2))
        else:
            for item in picks:
                print(
                    f"《{item['name']}》（{item['author']}）\n"
                    f"  诗句：{''.join(item['lines'])}\n"
                    f"  意象：{item['imagery']}\n"
                    f"  视角参考：{item['perspective']}  ｜  三色参考：{item['palette']}"
                )
    elif args.action == "collect":
        if args.only_extra and not args.extra:
            parser.error("--only-extra 需要至少一个 --extra 文件")
        try:
            tz = ZoneInfo(args.tz) if args.tz else None
        except (ZoneInfoNotFoundError, ValueError):
            parser.error("无法加载指定的 IANA 时区，请检查名称或使用本机时区")
        year = args.year or datetime.now(tz).year
        for f in args.extra:
            if f.resolve() == args.out.resolve():
                parser.error("摘要不能覆盖导入文件")
            if not f.is_file():
                parser.error("导入文件不存在")
        r = Reader(args.home or Path.home(), year, tz).collect(
            args.extra, use_env=args.home is None, only_extra=args.only_extra
        )
        b = summarize(r, args.labels)
        if not b:
            parser.error(
                "指定年份没有可核验的用户消息；未生成报告。检测到："
                + ", ".join(sorted(r.detected))
                + "。"
                + str(dict(r.errors))
            )
        b["draft"] = draft(b)
        save(args.out, json.dumps(b, ensure_ascii=False, indent=2))
        print(
            year,
            f"{b['days']} 天 · {b['prompts']:,} 条消息 · {len(b['agents'])} 个 Agent；提示：",
            b["errors"] or "无",
        )
    else:
        b = json.loads(args.brief.read_bytes())
        story = json.loads(args.story.read_bytes()) if args.story else draft(b)
        theme_css = args.theme_css.read_text(encoding="utf-8") if args.theme_css else ""
        stage_js = args.stage_js.read_text(encoding="utf-8") if args.stage_js else ""
        try:
            save(args.out, render(b, story, theme_css=theme_css, stage_js=stage_js, seed_path=args.seed))
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            parser.error("请检查提要、故事或视觉脚本格式：" + str(exc))
        print(args.out.resolve())


if __name__ == "__main__":
    main()
