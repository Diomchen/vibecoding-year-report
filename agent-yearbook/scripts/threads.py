"""Editorial evidence, scoped to finite vocabularies. No quotes, thread IDs or transcript paths."""

from collections import Counter, defaultdict
from itertools import groupby
import re

from moments import clean

# Pairs represent explicit co-mentions, never inferred actions or completed projects.
PAIRS = {
    "订单": "退款 金额 审核 状态 付款 取消 对账",
    "退款": "金额 审核 精度 支付 订单号 重复 退回",
    "金额": "精度 小数 四舍五入 差额 对账 不一致",
    "发票": "金额 历史数据 重复 导出 导入 缺失 下载 红冲 作废 预览 校验",
    "财务": "历史数据 对账 发票 导入 迁移",
    "历史数据": "导入 兼容 迁移 补齐 修复",
    "Excel": "导出 导入 格式 模板 预览 金额 缺失",
    "字体": "导出 预览 缺失 替换 排版 乱码 缺字 加载 渲染 翻译",
    "导出": "预览 不一致 样式 丢失 格式 PDF",
    "任务": "重试 恢复 失败 监控 中断 定时",
    "重试": "恢复 自动 失败 上限 次数 超时",
    "自动化": "失败 中断 恢复 监控",
    "测试": "回归 边界 失败 通过 覆盖",
    "上线": "回滚 检查",
    "文档": "更新 版本 示例",
    "用户": "体验 反馈 权限",
    "数据": "清洗 可视化 分析 图表 核对",
    "宠物": "像素 动画 表情 待机",
    "图表": "配色 字体 导出",
    "设计": "原型 交互 预览 还原",
    "报告": "分享 音乐 故事",
    "论文": "引用 修改 实验",
    "内容": "排版 选题 修改",
    "课程": "练习 作业",
}
KEYWORDS = {k: k.casefold() for k in dict.fromkeys([*PAIRS, *(b for v in PAIRS.values() for b in v.split())])}


def work_notes(prompts):
    days = defaultdict(set)
    counts = Counter()
    chats = defaultdict(set)
    for dt, agent, sid, _, msg in prompts:
        s = clean(msg).casefold()
        hit = {k for k, t in KEYWORDS.items() if t in s}
        for a in PAIRS:
            if a not in hit:
                continue
            for b in PAIRS[a].split():
                if b not in hit:
                    continue
                key = a + "·" + b
                days[key].add(dt.date())
                counts[key] += 1
                chats[key].add((agent, sid))
    return {
        k: dict(
            messages=n,
            days=len(days[k]),
            chats=len(chats[k]),
            first=str(min(days[k])),
            last=str(max(days[k])),
        )
        for k, n in counts.most_common()
        if n >= 2
    }


def cue(s):
    """Classify a turn from its own initiating item; never guess automation from its hour."""
    if re.match(r"^<heartbeat(?:\s|>)", s, re.I):
        return "heartbeat"
    word = s.lower().strip(" .。，、！!？?~\n")
    if word in ("继续", "ok", "好的", "再试一次", "再看看", "下一步"):
        return word
    # Keep at most the names of fixed themes, never an excerpt. These are not quotes.
    if not s.startswith("<"):
        topic_text = clean(s).casefold()
        return tuple(t for t in PAIRS if t.casefold() in topic_text) or "other"
    return "other"


def episodes(timelines):
    result = []
    for (agent, _), turns in timelines.items():
        # Unknown/pending and out-of-window rows are fences, not gaps we can bridge.
        groups = [(k, list(v)) for k, v in groupby(turns, key=lambda t: t[0])]
        for (kind, bad), (after, good) in zip(groups, groups[1:]):
            if kind not in ("interrupted", "failed") or after != "completed":
                continue
            if len(bad) < 2 and bad[-1][2] != good[0][2]:
                continue
            if good[0][1] < bad[-1][1] or bad[-1][1] < bad[0][1]:
                continue
            key = good[0][2]
            echo = (
                key
                if isinstance(key, str) and key not in ("other", "heartbeat") and key == bad[-1][2]
                else None
            )
            topic = None
            if (
                kind == "interrupted"
                and len(bad) > 1
                and isinstance(bad[0][2], tuple)
                and isinstance(key, tuple)
            ):
                topic = next((t for t in bad[0][2] if t in key), None)
            if not echo and len(bad) < 2:
                continue

            def fmt(row):
                return row[1].isoformat(timespec="minutes")

            automated = all(t[2] == "heartbeat" for t in bad + good[:1])
            # A completed human turn after a heartbeat belongs to a different subject.
            same_kind = next((i for i, t in enumerate(good) if (t[2] == "heartbeat") != (good[0][2] == "heartbeat")), len(good))
            result.append(
                dict(
                    agent=agent,
                    kind=kind,
                    start=fmt(bad[0]),
                    last=fmt(bad[-1]),
                    resume=fmt(good[0]),
                    count=len(bad),
                    completed=same_kind,
                    echo=echo,
                    topic=topic,
                    automated=automated,
                )
            )
    # Prefer a verified echo for the human vignette and a long uninterrupted run for the machine.
    picks = {}
    for kind in ("interrupted", "failed"):
        candidates = [e for e in result if e["kind"] == kind]
        if not candidates:
            continue

        def rank(e):
            return (
                not bool(e["echo"]) if kind == "interrupted" else not e["automated"],
                -e["count"],
                e["start"],
            )

        picks[kind] = min(candidates, key=rank)
        if kind == "interrupted":
            # A second, different take: the *same subject* returns after several broken turns.
            other = [t for t in candidates if t["topic"] and t != picks[kind] and t["count"] > 1]
            if other:
                picks["encore"] = min(other, key=lambda t: (-t["count"], t["start"]))
    return picks
