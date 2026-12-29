"""Build a small, editable reading from verified observations. No transcript or model calls."""

import re
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path

import moments
import poems
import voice
from threads import PAIRS

ASSETS = Path(__file__).resolve().parents[1] / "assets"
# Each print uses a different composition as well as a palette. The same drawing is
# reused for the cover, the hand-signed poster and the last spread.
WORLDS = {
    "tide": ("春江花月夜", "#f8f2e6", "#102e3d", "#09546a", "#c13c24", "#485e64", "#071c32", "#eeb86b"),
    "ridge": ("终南别业", "#f6f1e2", "#152e27", "#196150", "#b33823", "#455e52", "#09252a", "#f7c277"),
    "bloom": ("春夜喜雨", "#fcf1e7", "#42212b", "#952e46", "#b23a19", "#764a4a", "#261831", "#ffc483"),
}
AGENTS = frozenset(
    "Codex|Claude Code|Claude|DeepSeek Harness|DeepSeek|WorkBuddy|CodeBuddy|Hermes|OpenCode|Pi|OpenClaw|"
    "Antigravity|Gemini CLI|Qwen Code|Copilot CLI|Cursor|Gemini|Qwen|Copilot".split("|")
)
WORK_WORDS = {f"{a}·{b}" for a, words in PAIRS.items() for b in words.split()}
NUMERALS = "零〇一二两三四五六七八九十百千万亿"
CN_DATE = re.compile(rf"([{NUMERALS}]+)月(?:([{NUMERALS}]+)[日号])?")


def cn(n):
    # Date numerals have no free-form parsing. Only values present in the brief are allowed.
    digits = "零一二三四五六七八九"
    if n < 10:
        return digits[n]
    return (digits[n // 10] if n >= 20 else "") + "十" + (digits[n % 10] if n % 10 else "")


def number(n):
    if type(n) is not int or not 0 <= n < 10**10:
        raise ValueError("统计数须为非负整数，请用 collect 重新生成摘要")
    return n


def instant(value):
    if not isinstance(value, str) or not re.fullmatch(
        r"\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?", value
    ):
        raise ValueError("时间格式有误，请用 collect 重新生成摘要")
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def day(value):
    if isinstance(value, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", value):
        return date.fromisoformat(value)
    return instant(value).date()


def md(value):
    d = day(value)
    return f"{d.month} 月 {d.day} 日"


def clock(value):
    return instant(value).strftime("%H:%M")


def printed(word):
    return "OK" if word == "ok" else word


def stamp(value):
    return day(value).strftime("%m.%d")


def observations(b):
    """Each entry owns its prose, units, optional detail and plot. Edits never supply numbers."""
    total, sessions, days = map(number, (b["prompts"], b["sessions"], b["days"]))
    followups = number(b["followups"])
    if not (
        0 < days <= total and 0 < sessions <= total and 0 <= followups <= min(sessions, total - sessions)
    ) or (followups == 0 and sessions != total):
        raise ValueError("消息、日期或会话统计不一致，请检查摘要")
    year = number(b["year"])
    first, last = day(b["first"]), day(b["last"])
    if not (year == first.year == last.year and first <= last and days <= (last - first).days + 1):
        raise ValueError("起止日期与年份不符")
    daily = b.get("daily")
    if daily is not None:
        if (
            len(daily) != days
            or min(daily) != first.isoformat()
            or max(daily) != last.isoformat()
            or any(day(k).isoformat() != k or not number(v) for k, v in daily.items())
            or sum(daily.values()) != total
        ):
            raise ValueError("逐日记录与起止日期、天数或消息总数不符")

    def recorded(value):
        dt = day(value)
        if not first <= dt <= last or (daily and str(dt) not in daily):
            raise ValueError("所选片段的日期不在用户消息记录内")
        return dt

    def interval(start, end):
        recorded(start)
        recorded(end)
        if instant(start) > instant(end):
            raise ValueError("所选片段起止时间颠倒")

    def supported_count(value, limit, label, minimum=1):
        n = number(value)
        if not minimum <= n <= limit:
            raise ValueError(f"{label}与摘要合计不一致")
        return n

    choices = {}
    m = b.get("moments") or {}
    insights = b.get("insights") or {}

    def add(
        key,
        art,
        label,
        title,
        hero,
        unit,
        fact,
        action="",
        reveal="",
        *,
        values=(),
        names=(),
        index=0,
        night=False,
    ):
        choices[key] = dict(
            id=key,
            art=art,
            label=label,
            title=title,
            hero=str(hero),
            unit=unit,
            fact=fact,
            action=action,
            reveal=reveal,
            values=list(values),
            names=list(names),
            index=index,
            mood="night" if night else "paper",
        )

    agents = b.get("agents", [])
    names = [a["name"] if a["name"] in AGENTS else f"工具 {i + 1}" for i, a in enumerate(agents)]
    counts = [number(a["prompts"]) for a in agents]
    if counts and (not all(counts) or sum(counts) != total):
        raise ValueError("各工具消息合计与总数不一致")
    if agents:
        if len(agents) > 32:
            # Preserve the exact total and a selectable final rib for custom imports.
            names = names[:31] + [f"其余 {len(names) - 31} 款"]
            counts = counts[:31] + [sum(counts[31:])]
        fact = (
            f"在有记录的 {days:,} 天里，你和 {len(agents)} 款 AI 工具聊了 {sessions:,} 段对话。"
            if len(names) > 1
            else f"你和 {names[0]} 的 {sessions:,} 段对话，分布在 {days:,} 天里。"
        )
        if total == 1:
            fact = f"这条消息发给了 {names[0]}。"
        add(
            "company",
            "fleet",
            "同行",
            "写给谁的消息",
            f"{total:,}",
            "条消息",
            fact,
            "换一位搭档" if len(names) > 1 else "查看记录日期",
            (f"从 {md(b['first'])}到 {md(b['last'])}。" if days > 1 else f"消息记在 {md(b['first'])}。"),
            values=counts,
            names=names,
        )
    if sessions > 1 and followups:
        add(
            "conversations",
            "curl",
            "下文",
            "第一句之后",
            f"{followups:,}",
            "段有下文",
            f"共 {sessions:,} 段对话。在这些有下文的对话里，你至少发过两条消息。",
            "看看只说一句的",
            "这些对话里，只记下了你的一条消息。"
            if followups < sessions
            else "每段对话里，你都发过不止一条消息。",
            values=[followups, sessions],
        )
    short_counts = {k: number(n) for k, n in b.get("short_words", {}).items() if k in moments.WORDS}
    if sum(short_counts.values()) > total - sessions:
        raise ValueError("短答多于非首条消息")
    short = [(k, n) for k, n in short_counts.items() if n > 1]
    if short:
        word, n = max(short, key=lambda item: item[1])
        after = number(b["not_last"].get(word, 0))
        if after > min(n, total - sessions - followups) or n - after > followups:
            raise ValueError("短答与后续消息统计不一致")
        reply = printed(word)
        if after == n:
            text = "每一回，同一段对话里都有你的下一句。"
            reverse = f"没有一次，最后一句停在「{reply}」。"
        elif after == 0:
            text = "在同一段对话里，每次都停在这里。"
            reverse = f"这些「{reply}」全是那段对话里你留下的最后一句。"
        else:
            text = ("多数时候，" if after > n / 2 else "有时，") + "同一段对话里还有你的下一句。"
            reverse = f"剩下这些「{reply}」，是那段对话里你留下的最后一句。"
        add(
            "reply",
            "curl",
            "短答",
            f"「{reply}」之后",
            f"{after:,}",
            "次有下文",
            f"你单独回过 {n:,} 次「{reply}」。{text}",
            "有多少次说完了",
            reverse,
            values=[after, n],
            names=[reply],
        )
    seq = m.get("sequences", {})
    if short:
        twist = voice.next_line(seq, word, after, n)
        if twist:
            look = choices["reply"]
            if n - after:
                look["fact"] = (
                    f"你单独回过 {n:,} 次「{reply}」。同一段对话里，只有 {n - after:,} 次，话就停在这里。"
                )
            look["counter"] = twist
            look["action"] = "猜猜下一句"
            look["reveal"] = f"在同一段对话里，「{reply}」之后，你的下一条消息以「{twist['word']}」开头。"
            echoed = seq[word].get("nextWord", {}).get(word, 0)
            if echoed >= max(3, twist["count"] * 2):
                look["reveal"] += f"另有 {echoed:,} 次，下一条还是「{reply}」。"
    runs = [(w, s["run"]) for w, s in seq.items() if w in moments.WORDS and s.get("run")]
    if runs:
        word, run = max(runs, key=lambda pair: pair[1]["count"])
        start, end = run["start"], run["end"]
        interval(start, end)
        supported_count(run["count"], short_counts.get(word, total - sessions), "同一短答连续次数", 2)
        end_date = "" if day(start) == day(end) else md(end) + " "
        add(
            "run",
            "leaves",
            "连写",
            "再来一遍",
            f"{number(run['count']):,}",
            "次",
            f"{md(start)}，同一段对话里，你连续发了这么多次「{printed(word)}」。",
            "看看首尾时间",
            f"第一条在 {clock(start)}，最后一条在 {end_date}{clock(end)}。",
            values=[run["count"]],
        )
    if days > 1 and "streak" in b and daily:
        n = number(b["streak"])
        end = day(b["streakEnd"])
        if not 1 <= n <= days or any(str(end - timedelta(days=j)) not in daily for j in range(n)):
            raise ValueError("连续记录与逐日统计不符")
        if n > 1:
            start = end - timedelta(days=n - 1)
            add(
                "streak",
                "leaves",
                "连日",
                "日历上没有空格",
                str(n),
                "天",
                f"从 {md(str(start))}到 {md(str(end))}，每天都有你发出的消息。",
                "摊开日历",
                f"这段时间共写下 {sum(number(v) for k, v in b['daily'].items() if start <= day(k) <= end):,} 条消息。",
                values=[n],
            )
    hours = [number(v) for v in b.get("hours", [])]
    if hours and (len(hours) != 24 or sum(hours) != total):
        raise ValueError("小时分布与总消息数不一致")
    if hours and sum(x > 0 for x in hours) >= 3:
        peak = hours.index(max(hours))
        add(
            "hours",
            "hours",
            "一天",
            "一天的起伏",
            f"{peak:02}:00",
            "",
            "把所有日子叠在一起，这个时段的消息数"
            + ("并列最多。" if hours.count(hours[peak]) > 1 else "最多。"),
            "换个时段",
            values=hours,
            index=peak,
        )
    monthly = insights.get("monthly", [])
    if monthly:
        vals = [number(row["prompts"]) for row in monthly]
        labels = [row["month"] for row in monthly]
        if (
            sum(vals) != total
            or sorted(set(labels)) != labels
            or not all(vals)
            or labels[0] != first.isoformat()[:7]
            or labels[-1] != last.isoformat()[:7]
            or any(day(k + "-01").year != year for k in labels)
            or (
                daily and any(sum(v for d, v in daily.items() if d[:7] == k) != n for k, n in zip(labels, vals))
            )
        ):
            raise ValueError("各月消息合计与总数不一致")
    if len(monthly) >= 2:
        months = [f"{day(row['month'] + '-01').month} 月" for row in monthly]
        i = vals.index(max(vals))
        add(
            "months",
            "months",
            "月份",
            "把一年摊开",
            months[i],
            "",
            "这个月的消息数" + ("并列最多。" if vals.count(vals[i]) > 1 else "最多。"),
            "换个月份",
            values=vals,
            names=months,
            index=i,
        )
    longest = insights.get("longestSession")
    if longest:
        recorded(longest["day"])
        supported_count(longest["prompts"], total - sessions + 1, "最长对话消息数")
    if longest and longest["prompts"] >= 4:
        agent = longest["agent"] if longest["agent"] in AGENTS else "AI"
        add(
            "long",
            "leaves",
            "长谈",
            "最长的那一段",
            f"{longest['prompts']:,}",
            "条",
            f"{md(longest['day'])}开始的那段对话里，你给 {agent} 发了这么多条消息。",
            "看看跨度",
            f"首尾两条消息相隔 {number(longest['durationMinutes']):,} 分钟，中间的空白也算在内。",
            values=[longest["prompts"]],
        )
    # A small aside beats the largest generic opener. 'later' always describes one example.
    starts = m.get("starts", {})
    pair = voice.contrast(starts, total)
    if pair:
        a, z = pair["names"]
        x, y = pair["values"]
        add(
            "voices",
            "voices",
            "说话的习惯",
            pair["title"],
            a,
            "",
            f"有 {x:,} 条消息，你用「{a}」开头。",
            pair["action"],
            f"另有 {y:,} 条消息，开头是「{z}」。",
            night=True,
            names=[a, z],
            values=[x, y],
        )
    leads = [
        k
        for k in ("哦对了", "顺便", "要不", "我有一个想法", "等一下", "对了", "还有", "为什么", "如果")
        if k in starts and starts[k].get("later", 0) > 0
    ]
    if leads:
        lead = leads[0]
        example = starts[lead]["sample"]
        tags = [x for x in example.get("tags", []) if x in moments.OBJECTS][:2]
        subject = "那条消息里还提到了" + "和".join(f"「{x}」" for x in tags) + "。" if tags else ""
        recorded(example["at"])
        if starts[lead].get("end"):
            interval(example["at"], starts[lead]["end"])
        later = supported_count(starts[lead]["later"], total - sessions, "开场后续消息数")
        add(
            "aside",
            "moon",
            f"{stamp(example['at'])}　{clock(example['at'])}",
            "话到嘴边",
            lead,
            "",
            f"你用这几个字起头。{subject}",
            "后面还有多少句",
            "就在这段对话里，你接着又写了这么多。",
            values=[later],
            night=True,
        )
    work = [(k, v) for k, v in b.get("work", {}).items() if k in WORK_WORDS and v.get("messages", 0) >= 2]
    if work:
        a, pair = max(work, key=lambda item: item[1]["days"])
        one, two = a.split("·")
        supported_count(pair["messages"], total, "词对共现消息数", 2)
        supported_count(pair["days"], min(days, pair["messages"]), "词对共现天数")
        left = recorded(pair["first"])
        if pair.get("last") and (recorded(pair["last"]) - left).days + 1 < pair["days"]:
            raise ValueError("词对首末日期与共现天数不符")
        add(
            "pair",
            "orbit",
            "同一句里",
            "两个词的交集",
            f"{number(pair['messages']):,}",
            "条",
            f"这些消息里，「{one}」和「{two}」一起出现过，分散在 {number(pair['days']):,} 天里。",
            "翻回第一次",
            f"这份记录里，它们第一次一起出现是在 {md(pair['first'])}。",
            values=[pair["days"]],
        )
    subjects = m.get("subjects", {})
    work_tag = next(
        (
            k
            for k in ("核对", "测试", "字体", "分支", "文档", "数据", "排版", "接口", "课程")
            if k in subjects and subjects[k]["days"] >= 2
        ),
        None,
    )
    aside_tag = next(
        (
            k
            for k in ("桌宠", "宠物", "小游戏", "像素", "食谱", "旅行", "配乐", "古诗", "动效", "故事")
            if k in subjects and subjects[k].get("samples")
        ),
        None,
    )
    if aside_tag and work_tag:
        sample = subjects[aside_tag]["samples"][0]
        other = [
            x
            for x in sample["tags"]
            if x in moments.OBJECTS
            and x != aside_tag
            and x not in aside_tag
            and not (aside_tag == "桌宠" and x == "宠物")
        ][:2]
        names_line = "和".join(f"「{k}」" for k in other)
        recorded(sample["at"])
        for tag in (work_tag, aside_tag):
            record = subjects[tag]
            supported_count(record["days"], days, "话题出现天数")
            if "count" in record:
                supported_count(record["count"], total, "话题出现次数", record["days"])
        count = subjects[work_tag]["days"]
        add(
            "margin",
            "petals",
            "页边",
            "藏在页边的",
            aside_tag,
            "",
            f"{md(sample['at'])}，你在一条消息里提到了它" + (f"，还提到了{names_line}。" if other else "。"),
            "翻回日常",
            f"有 {count:,} 天，你的消息里出现过「{work_tag}」。",
            values=[count],
            names=[aside_tag, work_tag],
        )
    for key in ("interrupted", "encore", "failed"):
        ep = b.get("episodes", {}).get(key)
        if not ep:
            continue
        when, resume = ep["start"], ep["resume"]
        if not (instant(when) <= instant(ep["last"]) <= instant(resume)) or day(when).year != year:
            raise ValueError("轮次时间与年份或先后顺序不符")
        if ep.get("automated") is not True and ep.get("kind") == "interrupted":
            recorded(when)
            recorded(ep["last"])
            recorded(resume)
        if day(when) != day(resume):
            continue
        n, completed = number(ep["count"]), number(ep["completed"])
        if not n or not completed:
            raise ValueError("轮次数量应大于零")
        echo = ep.get("echo")
        if ep.get("automated") is True:
            if ep.get("kind") == "failed":
                add(
                    "watch",
                    "lights",
                    f"{stamp(when)}　自动任务",
                    "另一种值夜",
                    str(n),
                    "轮失败",
                    f"{clock(when)}，这串失败记录从这里开始。最后一轮失败记在 {clock(ep['last'])}。",
                    "看恢复记录",
                    f"{clock(resume)}，下一轮标记成了「完成」。这个状态连续出现了 {completed:,} 次。",
                    night=True,
                    values=[n, completed],
                )
        elif ep.get("kind") == "interrupted":
            if echo in moments.WORDS:
                when = ep["last"]
                add(
                    "restart",
                    "rift",
                    f"{stamp(when)}　中断",
                    "还是那两个字" if len(echo) == 2 else "同一句话",
                    clock(when),
                    "",
                    f"你发了「{printed(echo)}」，这一轮中断了。{clock(resume)}，你又发了一遍「{printed(echo)}」。",
                    "接着读",
                    f"从这次「{printed(echo)}」开始，这段对话连续完成了 {completed:,} 轮。",
                    values=[n, completed],
                    names=[clock(when), clock(resume)],
                )
            elif ep.get("topic") in PAIRS:
                add(
                    "encore",
                    "rift",
                    f"{stamp(when)}　再提起",
                    "回到刚才的话题",
                    clock(when),
                    "",
                    f"连续中断 {n} 轮后，{clock(resume)} 的消息里又出现了「{ep['topic']}」。",
                    "接着往下读",
                    f"接下来连续完成 {completed:,} 轮。",
                    values=[n, completed],
                    names=[clock(when), clock(resume)],
                )
    # Consecutive user messages from the same chat can be days apart.
    for before, after in m.get("returns", []):
        if before["agent"] != after["agent"] or day(before["at"]) >= day(after["at"]):
            continue

        def hint(row):
            if row.get("word") in moments.WORDS:
                return f"只写了「{printed(row['word'])}」"
            tag = next((s for s in row.get("tags", []) if s in moments.OBJECTS), None)
            return f"提到「{tag}」" if tag else None

        a, z = hint(before), hint(after)
        if not (a and z):
            continue
        left, right = before["at"], after["at"]
        interval(left, right)
        add(
            "return",
            "rift",
            "隔日",
            "翻到下一句",
            stamp(left),
            "",
            f"{clock(left)}，你在一条消息里{a}。再看这段对话里的下一句。",
            "下一句是什么",
            f"{clock(right)}，你在同一段对话里的下一条消息{z}。",
            values=[1, (day(right) - day(left)).days],
            names=[stamp(left), stamp(right)],
        )
        break
    if not choices:
        add(
            "first",
            "leaves",
            "起笔",
            "这一年的第一笔",
            stamp(b["first"]),
            "",
            f"从这里开始，留下了 {total:,} 条消息。",
            "看看记录范围",
            f"从 {md(b['first'])} 到 {md(b['last'])}。",
            values=[days],
        )
    return choices


def narrative(b, choices):
    """Return the event that earns the cover and a closing line that answers it."""
    reply = choices.get("reply")
    continued, count = reply["values"] if reply else (0, 0)
    if (
        reply
        and reply.get("counter")
        and reply["counter"]["word"] in voice.PIVOTS
        and reply["counter"]["count"] >= 2
    ):
        return ("reply", "tide", "点头以后", "你点了头，然后呢？", "主见", ["拿得定主意，", "也改得了主意。"])
    if "restart" in choices and count < 12:
        echo = re.search("「(.+?)」", choices["restart"]["fact"])[1]
        return (
            "restart",
            "ridge",
            "接着写",
            "一轮对话被打断，你的下一句是什么？",
            "接",
            ["上一句停过。", f"再写一遍「{echo}」。"],
        )
    if "watch" in choices and not reply and "encore" not in choices:
        return (
            "watch",
            "ridge",
            "再亮一次",
            "单独翻开自动任务这一页，后来发生了什么？",
            "再",
            ["那盏灯暗过。", "再翻一页，亮了。"],
        )
    if "run" in choices and choices["run"]["values"][0] >= max(3, count * 0.5):
        echo = re.search("「(.+?)」", choices["run"]["fact"])[1]
        return (
            "run",
            "tide",
            "叠在一起",
            f"把这一串「{echo}」排成一行，会有多长？",
            "叠",
            ["同一句。", "写了一遍，又一遍。"],
        )
    if reply and (count >= 5 or not ({"return", "aside", "margin", "encore", "pair"} & set(choices))):
        word = reply["names"][0]
        if continued * 2 == count:
            return (
                "reply",
                "tide",
                "刚好一半",
                f"「{word}」之后，往下写和就此停笔，哪种更多？",
                "半",
                ["一半是句号。", "一半，还有下文。"],
            )
        if continued * 2 < count:
            if word in ("谢谢", "好的", "好", "OK", "没问题"):
                return (
                    "reply",
                    "tide",
                    "落款很短",
                    f"你会把「{word}」留在什么地方？",
                    "落款",
                    ["写到这里。", f"最后一句是「{word}」。"],
                )
            return (
                "reply",
                "tide",
                "就写到这",
                f"「{word}」之后，对话还会继续吗？",
                "止",
                [f"写到「{word}」。", "这一页，先停在这里。"],
            )
        if word in ("再看看", "再试一次", "不对"):
            return (
                "reply",
                "ridge",
                "再看一眼",
                f"说了「{word}」，那段对话还有下文吗？",
                "再",
                ["这一眼之后，", "我又写了一句。"],
            )
        if word in ("继续", "下一步", "开始", "执行"):
            return (
                "reply",
                "ridge",
                "接下一行",
                f"发出「{word}」之后，你还会写下去吗？",
                "接",
                ["这一行很短。", "下一行，还在写。"],
            )
        if word in ("为什么", "还有呢"):
            return (
                "reply",
                "tide",
                "问号之后",
                f"回了一句「{word}」，你就问完了吗？",
                "问",
                ["问号落下。", "后面又跟了一句。"],
            )
        if word == "谢谢":
            return (
                "reply",
                "bloom",
                "道谢以后",
                "说完「谢谢」，这段对话就结束了吗？",
                "余音",
                ["谢谢。", "还有一句，差点忘了。"],
            )
        return (
            "reply",
            "tide",
            "还有下文",
            f"回了「{word}」，就算说完了吗？",
            "续",
            ["话说到这里。", "又想起一句。"],
        )
    if "voices" in choices and choices["voices"]["names"] == ["为什么", "如果"]:
        return (
            "voices",
            "ridge",
            "好奇的两面",
            "你爱问「为什么」。那另一面是什么？",
            "想",
            ["弄懂眼前的事。", "再想想它还能怎样。"],
        )
    if "voices" in choices:
        pair = tuple(choices["voices"]["names"])
        if pair in voice.COVERS:
            title, question, keyword, first, last = voice.COVERS[pair]
            return ("voices", "ridge", title, question, keyword, [first, last])
    if "encore" in choices:
        return (
            "encore",
            "ridge",
            "写到一半",
            "中断以前的话题，后来又出现了吗？",
            "接",
            ["那一行停过。", "纸上还有地方。"],
        )
    if "aside" in choices:
        hero = choices["aside"]["hero"]
        title, keyword = {
            "顺便": ("顺便一提", "顺便"),
            "哦对了": ("差点忘了", "想起"),
            "为什么": ("从问号起", "问"),
            "如果": ("假如开头", "如果"),
            "等一下": ("在这停笔", "等"),
            "要不": ("换个开头", "试"),
            "还有": ("多写一行", "添"),
        }.get(hero, ("写在页边", "拾"))
        return (
            "aside",
            "bloom",
            title,
            f"用「{hero}」起头之后，还写了多少？",
            keyword,
            [
                f"从「{hero}」起。",
                "接着，又写了好几句。" if choices["aside"]["values"][0] > 1 else "后面，又添了一句。",
            ],
        )
    if "margin" in choices:
        aside, work = choices["margin"]["names"]
        return (
            "margin",
            "bloom",
            "翻到页边",
            f"翻过写着「{work}」的页，怎么还有「{aside}」？",
            "拾",
            ["把页边折起来。", f"这里藏着{aside}。"],
        )
    if "return" in choices:
        _, after = choices["return"]["names"]
        month, d = map(int, after.split("."))
        return (
            "return",
            "tide",
            "隔页相见",
            f"日历翻到{cn(month)}月{cn(d)}日，哪段旧对话又添了一行？",
            "回",
            ["换了日期。", "接的还是上一句。"],
        )
    if "pair" in choices:
        first, second = re.findall("「([^」]+)」", choices["pair"]["fact"])
        return (
            "pair",
            "bloom",
            "同一行里",
            f"「{first}」和「{second}」，在消息里碰过几次面？",
            "并",
            ["写着写着。", "两个词又碰面了。"],
        )
    if "streak" in choices and b["streak"] > 2:
        return (
            "streak",
            "ridge",
            "没有空格",
            "哪一段日历翻过去，每天都能找到你的一句话？",
            "连",
            ["一天留一行。", "一行接一行。"],
        )
    if "long" in choices:
        return (
            "long",
            "tide",
            "那一长段",
            "只看同一段对话，你写得最多的一次有多长？",
            "长",
            ["一句放不下的。", "接着往下写。"],
        )
    if "hours" in choices:
        return (
            "hours",
            "tide",
            "同一个钟点",
            "把这些日子叠在一起，哪个钟点最热闹？",
            "刻",
            ["把这个钟点，", "留在这一页。"],
        )
    if "conversations" in choices:
        return (
            "conversations",
            "ridge",
            "第一句后",
            "哪些对话，开了头还有下文？",
            "续",
            ["第一句是开头。", "第二句才是下文。"],
        )
    lead = "这一年，能读到的只有这条消息。" if b["prompts"] == 1 else "把有记录的日子，摊开来看。"
    return (
        "company" if "company" in choices else next(iter(choices)),
        "tide",
        "从这里起",
        lead,
        "起",
        ["这一页有了开头。", "下一行，留给我。"],
    )


def default_edit(b, choices, world=None, poem=None, exclude=()):
    """Choose a draft around the strongest available event and vary the level of detail."""
    key, style, title, lead, keyword, ending = narrative(b, choices)
    if key in ("restart", "watch", "encore"):
        order = "company streak pair hours margin reply restart encore watch aside months"
    elif key in ("aside", "margin", "pair"):
        order = "company pair long hours margin return conversations aside streak months"
    else:
        order = "company hours margin restart watch aside return months pair streak long conversations"
    order = order.replace("hours", "hours voices")
    candidates = list(dict.fromkeys([key, *(k for k in order.split() if k in choices), *choices]))
    selected = []
    seen = set()
    limit = 2 if b["prompts"] < 5 else 4 if b["days"] <= 2 else 7
    for k in candidates:
        if choices[k]["art"] in seen:
            continue
        selected.append(k)
        seen.add(choices[k]["art"])
        if len(selected) == limit:
            break
    if key in {"watch", "restart", "encore", "return", "margin", "long", "pair"} and len(selected) > 1:
        selected.insert(max(1, len(selected) - 2), selected.pop(0))
    if (
        "aside" in choices
        and "aside" not in selected
        and limit >= 5
        and choices["aside"]["hero"] in ("哦对了", "顺便")
        and key != "watch"
    ):
        if selected[-1] != key:
            selected[-1] = "aside"
    if "aside" in selected:
        selected.remove("aside")
        selected.append("aside")
        if choices["aside"]["hero"] == "哦对了" and keyword == "续":
            ending = ["话说到这里。", "哦对了，我还有一句。"]

    if poem:
        pick = poems.lookup(poem)
        style = world if world and world != "any" else pick["world"]
    else:
        style = world or style
        options = poems.inspire(1, exclude=exclude, world=None if style == "any" else style)
        if not options:
            raise ValueError("当前画风内没有剩余诗目，请减少排除项目或更换画风")
        pick = options[0]
        style = pick["world"]
    angle, annotations = voice.reading(choices, selected)
    draft = dict(
        world=style,
        poem=pick["name"],
        title=title,
        opening=lead,
        keyword=keyword,
        ending=ending,
        pages=[dict(id=k, title=choices[k]["title"]) for k in selected],
    )
    for page in draft["pages"]:
        page.update(annotations.get(page["id"], {}))
    draft.update(angle)
    return draft


def quoted_words(choices):
    words = set()
    for k, x in choices.items():
        for key in ("fact", "reveal"):
            words.update(re.findall("「([^」]+)」", x[key]))
        if k in ("margin", "aside"):
            words.add(x["hero"])
    return sorted(words)


def notes(b, choices):
    """Bounded copy desk. Only fields needed to edit the page order and prose leave Python."""
    pool = {}
    for k, x in choices.items():
        summary = f"{x['label']} · {x['hero']}{x['unit']}　{x['fact']} {x['reveal']}".strip()
        if x["art"] in ("hours", "months"):
            i = x["index"]
            summary += f" 峰值 {x['values'][i]:,} 条。"
        if k in ("reply", "conversations"):
            a, n = x["values"]
            topic = f"短答「{x['names'][0]}」" if k == "reply" else "对话"
            unit = "次" if k == "reply" else "段"
            summary = f"{topic}共 {n:,} {unit}，其中 {a:,} {unit}在同一段对话里还有用户的下一句，{n - a:,} {unit}没有。"
        if x.get("counter"):
            summary += f" 其中有 {x['counter']['count']:,} 次是下面的第一种情形。{x['reveal']} 两句是否谈同一件事未知。"
        if k == "voices":
            summary += " 两个开头是独立计数，并无前后顺序。"
        if k == "aside":
            summary += f" 后续 {x['values'][0]:,} 条。"
        if k == "long":
            summary += " 只知起始日期和首尾跨度，不能推出结束时刻或工作时长。"
        if k == "return":
            summary += f" 下一句在 {x['names'][1]}，相隔 {x['values'][1]} 个日历日。"
        if k == "margin":
            summary += f" 这项天数只属于「{x['names'][1]}」。"
        pool[k] = summary
    return dict(
        editing="保留 edit.json 中的 poem 和现有字段。每页只写 id、title 和可选的 line、after。portrait 是终章侧写，letter 是可选私信。不要新增 body、copy、数字或数据。正文和互动由出版程序排印。",
        limits="title 3–6 字，opening 4–36 字，keyword 1–2 个汉字，ending 两句各 2–14 字。页标题 2–12 字。portrait 8–48 字。letter 如保留则为两三段数组，各 8–64 字，共不超过 156 字。line 是正面补句，after 在翻面后出现，各 2–23 字。只给有反差或回味的页加。勿编造时刻、对白、原因或结论。日期只用材料中明确出现的中文月日。",
        selection="找两件有反差的小事，写出读者跟人打交道时的脾气。拿用词开个善意的玩笑。只留一次朴素的感想。开头和结尾写同一件事。引号里只用所选页面事实里出现、且属于 quoteWords 的原词，不延长，不把它们拼成一句。",
        quoteWords=quoted_words(choices),
        year=b["year"],
        fromDate=day(b["first"]).isoformat(),
        toDate=day(b["last"]).isoformat(),
        evidence=pool,
        worlds=dict(tide="江潮", ridge="山岚", bloom="花雨"),
        afterAllowed=[
            k for k, x in choices.items() if x["reveal"] and (x["art"] != "fleet" or len(x["values"]) == 1)
        ],
        similarPages=[
            group
            for art in dict.fromkeys(c["art"] for c in choices.values())
            if len(group := [key for key, item in choices.items() if item["art"] == art]) > 1
        ],
    )


def check_edit(b, edit, choices):
    """Validate a narrow editorial surface. All dates, counts, and measurements stay local."""
    expected = {"world", "title", "opening", "keyword", "ending", "pages"}
    if not isinstance(edit, dict) or set(edit) - {"poem", "portrait", "letter"} != expected:
        raise ValueError(
            "请保留 edit.json 的现有字段 " + ", ".join(sorted(expected)) + "。poem、portrait、letter 为可选项"
        )
    world = edit["world"]
    if not isinstance(world, str) or world not in WORLDS:
        raise ValueError("world 请选择 tide、ridge 或 bloom")
    private = {p["name"].casefold() for p in b.get("projects", []) if len(p.get("name", "")) > 1}
    private.update(k.casefold() for k in b.get("skills", {}) if len(k) > 2)

    dates = {day(k) for k in b.get("daily") or {}} | {day(b["first"]), day(b["last"])}
    for ep in b.get("episodes", {}).values():
        if ep.get("automated") is True and ep.get("kind") == "failed":
            dates.add(day(ep["start"]))
    allowed = {(cn(d.month), cn(d.day)) for d in dates} | {(cn(d.month), None) for d in dates}

    # Select quotations only from pages that will actually be visible in this edition.
    selected_ids = (
        {p["id"] for p in edit["pages"] if isinstance(p, dict) and isinstance(p.get("id"), str)}
        if isinstance(edit["pages"], list)
        else set()
    )
    terms = quoted_words({k: x for k, x in choices.items() if k in selected_ids})

    def copy(value, field, limit, least=1):
        if not isinstance(value, str) or not least <= len(value.strip()) <= limit:
            raise ValueError(f"{field} 需 {least}–{limit} 字")
        # Split full-width editorial pauses into short sentences. The original
        # draft stays untouched and both clauses go through all evidence checks.
        s = value.strip().replace("；", "。")

        def as_date(m):
            month, d = map(int, m.groups())
            if not 1 <= month <= 12 or not 1 <= d <= 31:
                raise ValueError(f"{field} 月日超出范围")
            return f"{cn(month)}月{cn(d)}日"

        s = re.sub(r"(?<!\d)(\d{1,2}) *月 *(\d{1,2}) *[日号]", as_date, s)
        if any(match.groups() not in allowed for match in CN_DATE.finditer(s)):
            raise ValueError(f"{field} 请用有记录的月日，或将日期交给程序排印")
        checked = CN_DATE.sub("", s)
        if any(k in s.casefold() for k in private):
            raise ValueError(f"{field} 疑似含有项目名或命令，请换为日常用语")
        if re.search(r"[^\u3400-\u9fffA-Za-z 。，、？！…「」『』《》“”·—（）]", s) or re.search(
            r"[A-Za-z]{12}", s
        ):
            raise ValueError(f"{field} 请只写中文短句，不含阿拉伯数字、标识符或特殊字符")
        if re.search(
            r"[零〇二两三四五六七八九十百千万亿]+(?:次|天|条|段|轮|分钟|点钟|小时|款|月|日|号)", checked
        ):
            raise ValueError(f"{field} 请去掉数量，由程序排印")
        if re.search(
            r"打败了|超过全国|前百分之|人没[有]?熬夜|人睡着|你在睡|你睡了|你在吃饭|你在熬夜|你从不|你总是|天生就是|强迫症|讨好型人格|拖延症|情绪不稳定|人格障碍|[EI][NS][FT][JP]",
            s,
            re.I,
        ):
            raise ValueError(f"{field} 请删去无法从记录得出的推断")

        def verify_quote(match):
            exact = match[1]
            if exact in terms:
                return "「" + exact + "」"
            if exact.lower() == "ok" and "OK" in terms:
                return "「OK」"
            # Some editors quote their expanded cover title as if the full title were the lead.
            # Keep only the verified prefix. All other unknown quotes are rejected.
            start = choices.get("aside", {}).get("hero")
            if start and start in terms and exact.startswith(start) and exact == edit.get("title"):
                return "「" + start + "」"
            raise ValueError(f"{field} 引号内只写事实表 quoteWords 中的词")

        s = re.sub(
            r"「([^」]+)」",
            verify_quote,
            s.replace("“", "「").replace("”", "」").replace("『", "「").replace("』", "」"),
        )
        if any(char in re.sub("「[^「」]+」", "", s) for char in "「」"):
            raise ValueError(f"{field} 请配对使用引号")
        if not least <= len(s) <= limit:
            raise ValueError(f"{field} 排印后应为 {least}–{limit} 字")
        return s

    title = copy(edit["title"], "title", 6, 3)
    opening = copy(edit["opening"], "opening", 36, 4)
    keyword = copy(edit["keyword"], "keyword", 2)
    if not re.fullmatch(r"[\u3400-\u9fff]{1,2}", keyword):
        raise ValueError("keyword 应为一到两个汉字")
    ending = edit["ending"]
    if not isinstance(ending, list) or len(ending) != 2:
        raise ValueError("ending 请写成两句短句的数组")
    ending = [copy(s, f"ending[{i}]", 14, 2) for i, s in enumerate(ending)]
    if ending[0] == ending[1]:
        raise ValueError("ending 两句不应重复")
    pages = edit["pages"]
    minimum = min(5, len({x["art"] for x in choices.values()}))
    if b["prompts"] < 5:
        minimum = min(1, minimum)
    elif b["days"] <= 2:
        minimum = min(3, minimum)
    if not isinstance(pages, list) or not minimum <= len(pages) <= min(7, len(choices)):
        raise ValueError(f"pages 从材料里选 {minimum}–{min(7, len(choices))} 个片段，开头和结尾自动加入")
    seen = set()
    selected = []
    for i, page in enumerate(pages):
        field = f"pages[{i}]"
        if not isinstance(page, dict) or not {"id"} <= set(page) <= {"id", "title", "line", "after"}:
            raise ValueError(field + " 请只保留 id、可选的 title、line 和 after")
        key = page["id"]
        if not isinstance(key, str) or key not in choices or key in seen:
            raise ValueError(
                f"{field}.id 缺失、重复或无证据，可选：" + ", ".join(k for k in choices if k not in seen)
            )
        seen.add(key)
        item = choices[key].copy()
        if selected and selected[-1]["art"] == item["art"]:
            item["art"] = "orbit" if item["art"] != "orbit" else "petals"
        item["title"] = copy(page.get("title", item["title"]), field + ".title", 12, 2)
        if "line" in page:
            item["line"] = copy(page["line"], field + ".line", 23, 2)
        if "after" in page:
            if item["art"] in ("hours", "months") or (item["art"] == "fleet" and len(item["values"]) > 1):
                raise ValueError(field + ".after 只能用于有第二面的页")
            item["after"] = copy(page["after"], field + ".after", 23, 2)
        if item["title"] in {s["title"] for s in selected}:
            raise ValueError(field + ".title 与其他页重名")
        selected.append(item)
    poem = poems.lookup(edit.get("poem", WORLDS[world][0]))
    checked = dict(
        world=world, poem=poem, title=title, opening=opening, keyword=keyword, ending=ending, pages=selected
    )
    if "portrait" in edit:
        if len(selected) < 2:
            raise ValueError("只有一个片段，先不下性格结论。请删除 portrait")
        checked["portrait"] = copy(edit["portrait"], "portrait", 48, 8)
    if "letter" in edit:
        note = edit["letter"]
        if not isinstance(note, list) or not 2 <= len(note) <= 3 or len(selected) < 2:
            raise ValueError("letter 需要至少两个片段，正文请写成两到三段的数组")
        lines = [copy(value, f"letter[{j}]", 64, 8) for j, value in enumerate(note)]
        if len(set(lines)) < len(lines) or sum(map(len, lines)) > 156:
            raise ValueError("letter 请删去重复的段落，总共不超过 156 字")
        checked["letter"] = lines
    return checked


def button(label, attrs):
    return f'<button type="button" {attrs}><span>{escape(label)}</span><i aria-hidden="true"></i></button>'


def markup(scene, i, d):
    key, art = scene["id"], scene["art"]
    title = escape(scene["title"])
    first = (
        f'<section class="scene leaf {art}" data-scene="{key}" data-mood="{scene["mood"]}" '
        f'data-music="{scene["music"]}" aria-label="第 {i + 1} 幕，{title}"'
        + ("" if i == 0 else " hidden inert")
        + ">"
    )
    pin = f'<i class="pin" data-anchor="{key}" aria-hidden="true"></i>'
    if art == "cover":
        poem = d["script"]["poem"]
        return (
            first
            + f"""
        <div class="intro">
          <p class="byline" data-beat="1"><b>{d["year"]}</b><i></i>我和 AI 的这一年</p>
          <h1>{title}{pin}</h1>
          <p class="question" data-beat="4">{escape(scene["fact"])}</p>
          {button("翻开这一年", 'id="start" class="turn" data-beat="5"')}
        </div>
        <aside class="poem" data-beat="5" aria-live="polite"><span>{escape(poem["excerpt"])}</span><small>{escape(poem["author"].split("·")[-1].strip())}《{escape(poem["name"])}》</small></aside>
        <nav class="poem-controls" data-beat="5" aria-label="换一首古诗">
          <button id="verse-back" hidden aria-label="上一首诗" title="上一首">←</button>
          <button id="verse-next" title="随机换首诗并重新着色"><span aria-hidden="true">↻</span> 换首诗</button>
        </nav>
        <p class="period" data-beat="5">{d["year"]} &nbsp; / &nbsp; {stamp(d["first"])} — {stamp(d["last"])}</p></section>"""
        )
    if art == "coda":
        end = d["script"]["ending"]
        reading = d["script"].get("portrait")
        side = f'<p class="portrait" data-beat="4">{escape(reading)}</p>' if reading else ""
        letter = d["script"].get("letter")
        link = postscript = ""
        if letter:
            link = '<button type="button" id="open-note" class="note-link" aria-expanded="false" aria-controls="last-note">给你的信</button>'
            salutation = (
                "哦对了" if any(s.get("hero") == "哦对了" for s in d["script"]["scenes"]) else "还有几句话"
            )
            postscript = f"""
          <article id="last-note" hidden aria-labelledby="note-caption">
            <p id="note-caption" class="folio">{d["year"]}　·　给你的信</p>
            <h3>{salutation}<i class="pin" data-note-pin aria-hidden="true"></i></h3>
            {"".join(f'<p class="letter-line">{escape(s)}</p>' for s in letter)}
            <button type="button" id="close-note" class="rewind">←　回到年度字</button>
          </article>"""
        return (
            first
            + f"""
        <div class="finale{" with-portrait" if reading else ""}">
          <div class="closing">
          <p class="folio">{d["year"]}　·　我的年度关键字</p>
          <h2>{title}{pin}</h2>
          {side}
          <p class="persona-tagline">{escape(end[0])}</p>
          <p class="persona-tagline" data-pause="520">{escape(end[1])}</p>
          <div class="sign" data-beat="5">{link}{button("收藏这张画", 'data-open-share class="turn"')}
          <button class="rewind" type="button" data-go="0">从头再读</button></div>
          <p class="signature" data-beat="5">{d["days"]:,} 天　·　{d["prompts"]:,} 条消息　·　{d["sessions"]:,} 段对话</p>
          </div>
          {postscript}
        </div></section>"""
        )
    hero = escape(scene["hero"])
    unit = escape(scene["unit"])
    label = escape(scene["label"])
    text = escape(scene["fact"])
    line = f'<p class="thought">{escape(scene["line"])}</p>' if scene.get("line") else ""
    if not line and scene.get("after"):
        line = '<p class="thought" hidden></p>'
    value_class = "word" if re.search("[\u3400-\u9fff]", hero) else "digits"
    action = ""
    if scene["action"]:
        attrs = 'class="explore" data-explore'
        if art not in ("fleet", "hours", "months") or len(scene["values"]) == 1:
            attrs += ' aria-pressed="false"'
        action = button(scene["action"], attrs)
    readout = ""
    if art in ("fleet", "hours", "months") and len(scene["values"]) > 1:
        readout = '<output class="readout" aria-live="polite"></output>'
    hint = ""
    if readout:
        surface = "扇面" if art == "fleet" else "曲线"
        hint = f'<small class="guide" data-beat="5" aria-hidden="true">沿{surface}移动查看　·　点击选定</small>'
    return (
        first
        + f"""
       <div class="passage">
         <p class="section-mark" data-beat="1"><i></i>{label}</p>
         <h2>{title}</h2>
         <p class="focus {value_class}" data-beat="2"><strong>{hero}</strong><span>{unit}</span>{pin}</p>
         <div class="essay"><p class="fact" aria-live="polite">{text}</p>{line}</div>
         <div class="response" data-beat="5">{readout}{action}</div>
       </div>{hint}</section>"""
    )


def compose(b, edit):
    choices = observations(b)
    approved = check_edit(b, default_edit(b, choices) if edit is None else edit, choices)
    world = approved["world"]

    def theme_of(values):
        theme = dict(zip(("paper", "ink", "main", "accent", "dim", "nightBg", "nightAccent"), values[1:]))
        theme["nightInk"] = "#fff4de"
        return theme

    def leaf(item):
        return {k: item[k] for k in ("id", "world", "name", "author", "excerpt", "effect")}

    themes = {k: theme_of(v) for k, v in WORLDS.items()}
    theme = themes[world].copy()
    poem = leaf(approved["poem"])
    scenes = [
        dict(id="cover", art="cover", title=approved["title"], fact=approved["opening"], mood="paper"),
        *approved["pages"],
        dict(id="coda", art="coda", title=approved["keyword"], mood="paper"),
    ]
    for scene in scenes:
        if scene["mood"] == "night":
            scene["music"] = "moon"
        else:
            scene["music"] = {"cover": "postmark", "rift": "signal", "coda": "sunrise"}.get(
                scene["art"], "walk"
            )
    stats = [[b["days"], "天有记录"], [b["prompts"], "条消息"], [b["sessions"], "段对话"]]
    persona = dict(
        title=approved["keyword"], keyword=approved["keyword"], tagline="".join(approved["ending"]), stats=stats
    )
    script = dict(
        world=world,
        themes=themes,
        library=[leaf(item) for item in poems.INSPIRATIONS],
        coverTitle=approved["title"],
        theme=theme,
        poem=poem,
        scenes=scenes,
        persona=persona,
        ending=approved["ending"],
    )
    for field in ("portrait", "letter"):
        if approved.get(field):
            script[field] = approved[field]
    data = dict(
        year=b["year"],
        first=day(b["first"]).isoformat(),
        last=day(b["last"]).isoformat(),
        days=b["days"],
        prompts=b["prompts"],
        sessions=b["sessions"],
        script=script,
    )
    return data, "\n".join(markup(s, i, data) for i, s in enumerate(scenes))


def publish(b, edit, bind, edition="multiverse"):
    if edition not in {"classic", "multiverse"}:
        raise ValueError("edition 请选择 multiverse 或 classic")
    data, html = compose(b, edit)

    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    layers = ["printmaking.js"]
    css = asset("folio.css")
    if edition == "multiverse":
        import voyage

        voyage.bind(data["script"])
        css += "\n" + asset("voyage.css")
        layers.extend(("media.js", "voyage.js"))
    layers.append("folio.js")
    return bind(data, html, css, "\n".join(map(asset, layers)))
