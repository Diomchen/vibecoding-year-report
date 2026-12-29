"""Offline end-to-end browser verification for v1.0.0 Dual-Agent free-form Theatre storybooks."""

import base64
import io
import re
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright


def verify_theatre(path: Path, dump_card: bool = True):
    errors = []
    requests = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)

        # 1. Desktop (1440x900) + Mobile (390x844) layout, zero-overflow, zero-popup, navigation & pointer checks
        for label, w, h, mob in (("desktop", 1440, 900, False), ("mobile", 390, 844, True)):
            page = browser.new_page(
                viewport={"width": w, "height": h},
                is_mobile=mob,
                has_touch=mob,
                offline=True,
                accept_downloads=True,
            )
            page.on("pageerror", lambda e: errors.append(f"{label} pageerror: {e}"))
            page.on("console", lambda m: errors.append(f"{label} console: {m.text}") if m.type == "error" else None)
            page.on("request", lambda q: requests.append(q.url) if q.url.startswith(("http:", "https:")) else None)
            page.goto(path.as_uri())
            page.set_default_timeout(4000)
            page.evaluate("document.fonts.ready")

            # Verify zero legacy popup-link clutter
            assert page.locator('[data-open="calendar"], [data-open="ledger"], [data-open="projects"]').count() == 0
            count = page.locator("#stage > .scene").count()
            assert 6 <= count <= 10, f"Expected 6-10 scenes, got {count}"

            # Walk every scene and verify zero horizontal/vertical overflow & active canvas interaction
            overflows = []
            for idx in range(count):
                if idx:
                    page.evaluate(f"Theatre.go({idx}, false)")
                    page.wait_for_timeout(260)
                active = page.evaluate(
                    """() => {
                        const s = document.querySelector('#stage > .scene:not([hidden]):not([inert])');
                        return [s.dataset.scene, s.scrollHeight - s.clientHeight, s.scrollWidth - s.clientWidth];
                    }"""
                )
                if active[1] > 4 or active[2] > 4:
                    overflows.append(active)
                # Exercise pointer hover & click directly on an empty area of the living canvas stage
                page.mouse.move(w * 0.82, h * 0.22)
                page.mouse.click(w * 0.85, h * 0.24)
                page.wait_for_timeout(90)
                if page.locator("#share-modal[open]").count():
                    page.locator("#share-close").click()
            assert not overflows, f"{label} ({w}x{h}) scene overflows: {overflows}"

            # Verify keyboard navigation & #start button on desktop
            if not mob:
                page.keyboard.press("Home")
                page.wait_for_timeout(180)
                assert page.evaluate("Theatre.currentIndex()") == 0
                has_start = page.locator("#start").count() > 0
                if has_start:
                    page.locator("#start").click()
                    page.wait_for_timeout(220)
                    assert page.evaluate("Theatre.currentIndex()") == 1
                page.keyboard.press("ArrowDown")
                page.wait_for_timeout(180)
                assert page.evaluate("Theatre.currentIndex()") == (2 if has_start else 1)
                page.keyboard.press("ArrowUp")
                page.wait_for_timeout(180)
                assert page.evaluate("Theatre.currentIndex()") == (1 if has_start else 0)

            # Verify Shareable Persona Card Modal, stats toggle, brush stroke, clear, and PNG export on mobile
            if mob:
                page.locator("#share").click()
                preview = page.locator("#poster-image")
                expect(preview).to_have_attribute("src", re.compile("^data:image/png;"))

                def png_bytes():
                    return base64.b64decode(preview.get_attribute("src").split(",")[1])

                with_stats = png_bytes()
                assert Image.open(io.BytesIO(with_stats)).size == (1080, 1620)
                if dump_card:
                    (path.parent / "年度AI人格签.png").write_bytes(with_stats)

                page.locator("#stats-check").uncheck()
                page.wait_for_timeout(120)
                no_stats = png_bytes()
                assert no_stats != with_stats
                page.locator("#stats-check").check()
                page.wait_for_timeout(120)

                box = page.locator("#brush").bounding_box()
                page.mouse.move(box["x"] + 50, box["y"] + 160)
                page.mouse.down()
                page.mouse.move(box["x"] + 190, box["y"] + 260, steps=10)
                page.mouse.up()
                page.wait_for_timeout(140)
                brushed = png_bytes()
                assert brushed != with_stats
                page.locator("#brush-toggle").click()
                page.wait_for_timeout(120)
                assert png_bytes() == with_stats

                with page.expect_download() as dl:
                    page.locator("#save-png").click()
                assert dl.value.path().read_bytes() == with_stats
                page.locator("#share-close").click()

            # Verify prefers-reduced-motion freezes #pool canvas cleanly
            page.emulate_media(reduced_motion="reduce")
            page.wait_for_timeout(180)
            snap1 = page.evaluate("document.getElementById('pool').toDataURL()")
            page.wait_for_timeout(280)
            snap2 = page.evaluate("document.getElementById('pool').toDataURL()")
            assert snap1 == snap2, f"{label}: #pool kept animating under reduced-motion"
            page.close()
            print(f"{path.name} [{label} {w}x{h}]: {count} scenes, zero overflow, zero popups, offline OK")

        browser.close()
    assert not errors and not requests, (errors, requests)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python tests/theatre_smoke.py <path/to/report.html>")
    verify_theatre(Path(sys.argv[1]).resolve())
