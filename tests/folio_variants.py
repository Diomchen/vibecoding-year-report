"""Build 580 synthetic drafts with a fixed seed. Never read a local conversation."""

import collections
from datetime import datetime, timedelta
from pathlib import Path
import random
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent-yearbook/scripts"))
import yearbook as y  # noqa: E402
import folio  # noqa: E402
import moments  # noqa: E402


def run():
    rng = random.Random(782)
    zone = ZoneInfo("Asia/Shanghai")
    pool = (
        sorted(moments.WORDS)
        + sorted(moments.STARTS)
        + [
            "顺便，补一段测试",
            "看看桌宠的待机状态",
            "整理字体和导出",
            "帮我画一朵花",
            "排版验证旅行",
            "帮助检查代码",
            "我有一个想法，做个旅行视频",
        ]
    )
    agents = ["Codex", "Claude Code", "Hermes", "bad tool", "Gemini CLI", "新引擎"]
    titles = collections.Counter()
    scenes = collections.Counter()
    failed = []
    start = datetime(2024, 1, 1, tzinfo=zone)
    for seq in range(580):
        count = rng.randint(1, 125)
        days = rng.choice([1, 2, 10, 22, 365])
        words = rng.sample(pool, rng.randint(1, 8))
        size = rng.randint(1, 12)
        src = y.Reader(ROOT / "empty-synthetic", 2024, zone)
        for _ in range(count):
            src.agent = rng.choice(agents[: (seq % 6) + 1])
            stamp = (start + timedelta(days=rng.randint(0, days - 1), minutes=rng.randint(0, 1439))).timestamp()
            src.ask("s" + str(rng.randint(1, size)), stamp, "anon", rng.choice(words))
        brief = y.summarize(src)
        try:
            evidence = folio.observations(brief)
            draft = folio.default_edit(brief, evidence)
            approved = folio.check_edit(brief, draft, evidence)
            scenes.update(item["id"] for item in approved["pages"])
            titles[draft["title"]] += 1
            if brief["prompts"] != count:
                raise AssertionError("Synthetic row count changed")
            if count == 1 and ("portrait" in draft or "letter" in draft):
                raise AssertionError("Not enough evidence")
        except Exception as exc:
            failed.append((seq, count, days, str(exc), words))
    print(
        f"{sum(titles.values())} drafts, {len(titles)} titles, {len(scenes)} scene types, {len(failed)} failures"
    )
    if failed:
        for row in failed[:8]:
            print(row)
        raise SystemExit(1)


if __name__ == "__main__":
    run()
