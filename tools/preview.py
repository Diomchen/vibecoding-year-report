import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
(root / "output/qa").mkdir(parents=True, exist_ok=True, mode=0o700)
html = root / "output/2026.html"
subprocess.run(
    [
        sys.executable,
        "agent-yearbook/scripts/yearbook.py",
        "render",
        "--brief",
        "output/brief.json",
        "--story",
        "output/story.json",
        "--out",
        str(html),
    ],
    check=True,
    cwd=root,
)
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    for i, (w, h) in enumerate(
        [(1440, 900), (390, 844), (1280, 720), (768, 1024), (667, 375), (320, 568), (375, 667)]
    ):
        if str(i) not in sys.argv and "all" not in sys.argv:
            continue
        page = browser.new_page(
            viewport={"width": w, "height": h},
            reduced_motion="reduce",
            is_mobile=i in (1, 3, 4, 5, 6),
            has_touch=i in (1, 3, 4, 5, 6),
            offline=True,
        )
        page.on("pageerror", lambda err: print("ERROR", err))
        page.on("console", lambda msg: print("CONSOLE", msg.text) if msg.type == "error" else None)
        page.goto(html.as_uri())
        page.wait_for_timeout(180)
        count = page.locator(".chapter").count() if "inner" in sys.argv else 1
        (root / f"output/qa/count{i}.txt").write_text(str(count))
        for idx in range(count):
            if idx:
                page.keyboard.press("ArrowDown")
                page.wait_for_timeout(100)
            print(
                i,
                idx,
                page.evaluate(
                    """()=>{const s=document.querySelector('.chapter:not([hidden]):not([inert])');return [s.id,s.scrollHeight-s.clientHeight,s.scrollWidth-s.clientWidth]}"""
                ),
            )
            page.screenshot(path=root / f"output/qa/p{i}-{idx}.png")
        if "share" in sys.argv:
            page.locator("#share").click()
            page.wait_for_timeout(500)
            page.screenshot(path=root / f"output/qa/share{i}.png")
        page.close()
    browser.close()
