"""Offline integration: python tests/browser_smoke.py [your-private-report.html].
Requires dev-only Playwright, Pillow and the Chrome channel. No remote server.
An explicit private report exports only its three public card PNGs alongside it.
"""

import base64
import hashlib
import io
import re
import sys
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent-yearbook/scripts"))
from sources import Reader  # noqa:E402
from yearbook import draft, render, summarize  # noqa:E402


def fixture(out, sparse):
    r = Reader(out.parent, 2024)
    r.agent = "Example"
    r.ask("active", "2024-06-01T14:00:00", None if sparse else "/home/my/SecretFolder", "如何打磨体验？")
    if not sparse:
        for i, phrase in enumerate(["OK", "继续", "ok", "做个图表", "继续。"]):
            r.ask("active", f"2024-06-0{i + 2}T14:00:00", "/home/my/SecretFolder", phrase)
        r.spend("active", "2024-06-01T14:30:00", 13579)
    b = summarize(r, True)
    story = draft(b)
    if not sparse:
        story.update(
            title="回声本声",
            observation="只在私人日记里出现的旁白。",
            evidence=["reply:ok"],
            stats=["days", "reply:ok", "reply:继续"],
        )
        story["copy"]["tagline"] = "说完了。再说一遍。"
        story["dayNotes"] = {"2024-06-01": "首日", "2024-06-05": "这天有图表。"}
    out.write_text(render(b, story), encoding="utf8")


def smoke(browser, path, sparse=False, dump=False):
    errors = []
    requests = []
    page = browser.new_page(
        viewport={"width": 390, "height": 844},
        reduced_motion="reduce",
        is_mobile=True,
        has_touch=True,
        offline=True,
        accept_downloads=True,
    )
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda q: requests.append(q.url) if q.url.startswith(("https:", "http:")) else None)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(path.as_uri())
    page.set_default_timeout(3500)
    page.evaluate("document.fonts.ready")
    assert page.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>0)")
    chapters = page.locator(".chapter").evaluate_all("(items)=>items.map(n=>n.id)")
    keys = "cover days agents hours projects returning interrupted failed tokens reply questions pet style letter".split()
    evidence = page.evaluate(
        "({episodes:D.episodes,work:story.spreads.length,folders:D.projectCount,tokens:D.tokens,n:total,agents:D.agents.length,returning:story.spreads.some(r=>r.days>1),pet:story.memories.some(m=>['桌面伙伴','宠物','像素'].includes(m.topic))||!!story.copy.pet})"
    )
    available = dict(
        projects=evidence["folders"] or evidence["work"],
        agents=evidence["agents"] > 1,
        returning=evidence["returning"],
        tokens=evidence["tokens"],
        reply=evidence["n"] >= 2,
        interrupted="interrupted" in evidence["episodes"],
        failed="failed" in evidence["episodes"],
        pet=evidence["pet"],
    )
    assert chapters == [k for k in keys if available.get(k, True)], chapters
    if not dump:
        assert len(chapters) == (6 if sparse else 9)
    expect(page.locator("#sound")).to_have_attribute("aria-pressed", "false")
    single_poem = page.evaluate("!!story.singlePoem")
    if single_poem:
        assert page.evaluate("story.poem && story.poem.lines.length >= 2")
        expect(page.locator("#poem")).to_contain_text(page.evaluate("story.poem.excerpt"))
        page.locator("#poem").click()
        expect(page.locator("#modal blockquote")).to_contain_text(page.evaluate("story.poem.author"))
        page.keyboard.press("Escape")
    else:
        assert page.evaluate("chapters.every(([id])=>story.poems[id].lines.length>=2)")
        expect(page.locator("#poem")).to_contain_text(page.evaluate("story.poems.cover.excerpt"))
    page.locator("#start").click()
    expect(page.locator("#sound")).to_have_attribute("aria-pressed", "true")
    day = page.locator("#pick-day")
    day.click()
    expect(day.locator("strong")).to_have_text(page.evaluate("hot[0].slice(5).replace('-','.')"))
    if page.locator("#another-day").count():
        page.locator("#another-day").tap()
        expect(page.locator("#days .copy p")).to_have_text(page.evaluate("story.dayNotes[dates[selected]]"))
    day.press("ArrowRight")
    expect(day.locator("span")).to_have_text(page.evaluate("nf(D.daily[dates[selected]])+' 条消息'"))
    day.click()
    expect(day.locator("span")).to_have_text("天有对话")
    if dump:
        # Click an actual visible pad and check the underlying day against the same snapshot.
        x, y = page.evaluate("""() => {
          for(let y=115;y<420;y+=3)for(let x=38;x<350;x+=3)
            if(river.pick(x,y)>=0) return [x,y];
        }""")
        page.touchscreen.tap(x, y)
        assert page.evaluate("selected >= 0")
        expect(day.locator("span")).to_have_text(page.evaluate("nf(D.daily[dates[selected]])+' 条消息'"))
    page.locator(".chapter:visible [data-open=calendar]").click()
    assert page.locator("#modal .day:not(.blank)").count() in [365, 366]
    page.locator("#close").click()
    page.locator("#sound").click()
    for i, key in enumerate(chapters[1:], 1):
        assert page.locator(".chapter:visible").count() == 1
        assert page.locator(".chapter:visible").get_attribute("id") == key
        expect(page.locator("#sound")).to_have_attribute("aria-pressed", "false")
        if not single_poem:
            expect(page.locator("#poem")).to_contain_text(page.evaluate("(key)=>story.poems[key].excerpt", key))
            if key in ("days", "agents", "returning", "interrupted", "pet", "letter"):
                page.locator("#poem").click()
                expect(page.locator("#modal blockquote")).to_contain_text(
                    page.evaluate("(key)=>story.poems[key].author", key)
                )
                page.keyboard.press("Escape")
        else:
            expect(page.locator("#poem")).to_be_hidden()
        if key == "agents":
            buttons = page.locator("#agents [data-agent]")
            assert buttons.count() == evidence["agents"]
            if buttons.count() > 1:
                buttons.nth(1).click()
                expect(page.locator("#agent-read")).to_contain_text(
                    page.evaluate("D.agents[1].name")
                )
            page.locator("#next-agent").click()
            assert page.locator("#agents [aria-pressed=true]").count() == 1
        if key == "returning":
            assert page.locator("#returning .return-line b").count() == 2
        if key == "pet":
            page.locator("#pet-wake").click()
            expect(page.locator("#pet-read")).to_have_text("醒了三秒。然后继续发呆。")
        if key == "letter":
            page.locator("#light").tap()
            expect(page.locator("#light")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(".postscript")).to_have_text(
                page.evaluate('story.copy.lit||"灯替你留着。明天见。"')
            )
        if key == "questions" and page.locator("[data-memory]").count():
            for mem in page.locator("[data-memory]").all():
                mem.tap()
                expect(mem).to_have_attribute("aria-pressed", "true")
                expect(page.locator(".notes .reflection")).to_contain_text(
                    page.evaluate("story.memories[remembered].aside")
                )
        if key == "style":
            name, line, private, stats = page.evaluate("[story.title,tagline,story.observation,story.stats]")
            assert page.evaluate("!('identities' in story)")
            expect(page.locator("#style h2")).to_have_count(1)
            expect(page.locator("#style h2")).to_have_text(name)
            expect(page.locator("#style h3")).to_have_text(line)
            expect(page.locator("#style p")).to_have_text(private)
            expect(page.locator("#style button")).to_have_count(1)
            page.locator("#style .action").tap()
            preview = page.locator("#poster-image")
            expect(preview).to_have_attribute("src", re.compile("^data:image/png;"))
            expect(page.locator("[data-identity], .bylines")).to_have_count(0)
            for show in [True, False]:
                page.locator(".stats-control input").set_checked(show)
                card = page.evaluate("cardFacts(showStats)[0]")
                assert (card["hero"], card["line"]) == (name, line)
                assert card["metrics"] == (stats if show else None)
                assert preview.get_attribute("alt") == card["caption"]
                assert name in card["caption"] and line in card["caption"] and "#" not in card["caption"]
                assert private not in page.evaluate("JSON.stringify(cardFacts(showStats))")
            page.locator(".stats-control input").check()
            page.keyboard.press("Escape")
        if key == "hours":
            dial = page.locator("#dial")
            pos = dial.bounding_box()
            page.touchscreen.tap(pos["x"] + pos["width"] * 0.88, pos["y"] + pos["height"] / 2)
            expect(dial).to_have_attribute("aria-valuenow", "6")
            assert page.evaluate("document.querySelector('#hour-read b').innerText === nf(D.hours[6])")
            dial.press("ArrowRight")
            expect(dial).to_have_attribute("aria-valuenow", "7")
            if page.evaluate("hourly!==peak"):
                page.locator("#reset-hour").click()
            else:
                page.locator("#hours").focus()
            expect(dial).to_have_attribute("aria-valuenow", str(page.evaluate("peak")))
        if key == "interrupted" and "encore" in evidence["episodes"]:
            expect(page.locator("#interrupted .replay")).to_be_hidden()
            for side in ("b", "a"):
                page.locator(f'#interrupted [data-take="{side}"]').click()
                episode = evidence["episodes"]["encore" if side == "b" else "interrupted"]
                expect(page.locator("#interrupted .stage")).to_contain_text(episode["resume"][11:16])
        if key == "failed":
            run = evidence["episodes"]["failed"]
            assert page.locator("#failed .tick").count() == min(132, run["count"] + run["completed"])
        if key == "projects":
            for j in range(evidence["work"]):
                if evidence["work"] > 1:
                    page.locator(f'[data-receipt="{j}"]').click()
                assert page.locator(".bill:visible").count() == 1
                assert page.locator(".bill").nth(j).is_visible()
                aside = page.evaluate("(i)=>story.spreads[i].aside", j)
                if aside and not single_poem:
                    page.locator("#poem").click()
                    expect(page.locator(".inscription")).to_have_text(aside)
                    page.keyboard.press("Escape")
            page.locator(".chapter:visible [data-open=projects]").click()
            page.keyboard.press("Escape")
        if i < len(chapters) - 1:
            page.keyboard.press("ArrowDown")
    page.locator("#menu").click()
    for panel in ("music", "ledger"):
        page.locator(f"#modal [data-open={panel}]").click()
        expect(page.locator("#modal")).to_have_attribute("data-panel", panel)
        page.locator("#modal [data-open=menu]").click()
    page.locator('#modal [data-go="0"]').click()
    page.locator("#share").click()
    expect(page.locator("#poster-image")).to_have_attribute("src", re.compile("^data:image/png;"))

    def poster():
        return base64.b64decode(page.locator("#poster-image").get_attribute("src").split(",")[1])

    seen = set()
    for i, label in enumerate(["年度称号", "年度短句", "同频时刻"]):
        page.locator(f'#modal [data-pick="{i}"]').click()
        with page.expect_download() as save:
            page.locator("#save").click()
        png = save.value.path().read_bytes()
        assert png == poster()
        assert Image.open(io.BytesIO(png)).size == (1080, 1620)
        assert "SecretFolder" not in page.locator("#poster-image").get_attribute("alt")
        if dump:
            save.value.save_as(path.parent / f"{label}.png")
        page.locator(".stats-control input").uncheck()
        for b in [png, poster()]:
            seen.add(hashlib.sha256(b).digest())
        page.locator(".stats-control input").check()
    assert len(seen) == 6
    original = poster()
    brush = page.locator("#brush").bounding_box()
    page.mouse.move(brush["x"] + 45, brush["y"] + 120)
    page.mouse.down()
    page.mouse.move(brush["x"] + 163, brush["y"] + 249, steps=12)
    page.mouse.up()
    assert poster() != original
    with page.expect_download() as painted:
        page.locator("#save").click()
    assert painted.value.path().read_bytes() == poster()
    page.locator("#undo").click()
    assert poster() == original
    page.keyboard.press("Escape")
    # Real touch input through the browser's event pipeline.
    cdp = page.context.new_cdp_session(page)
    for event, y in [("touchStart", 510), ("touchMove", 375), ("touchEnd", 0)]:
        cdp.send(
            "Input.dispatchTouchEvent", {"type": event, "touchPoints": ([{"x": 300, "y": y}] if y else [])}
        )
    expect(page.locator("body")).to_have_attribute("data-view", "days")
    page.keyboard.press("Home")
    page.wait_for_timeout(300)
    page.mouse.wheel(0, 123)
    expect(page.locator("body")).to_have_attribute("data-view", "days")
    page.close()
    assert not errors and not requests, (errors, requests)
    print(
        f"{path.name}: {len(chapters)} scenes, keyboard, swipe, wheel, calendar, ledger, music, six poster variants, offline OK"
    )


def animated(browser, path):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 900}, offline=True)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(path.as_uri())
    page.locator("#start").click()
    page.wait_for_timeout(1100)
    assert page.locator(".chapter:visible").count() == 1
    assert page.locator("#sound").get_attribute("aria-pressed") == "true"
    page.locator("#next").click()
    page.wait_for_timeout(1100)
    # Optional story scenes may sit between the first day and the clock.
    page.evaluate("go(chapters.findIndex(c=>c[0]==='hours'))")
    page.wait_for_timeout(1100)
    assert page.locator("#hours").is_visible()
    assert page.evaluate("document.querySelector('#sound').title.includes(Score.name(D.story.music.hours))")
    for k in ["ArrowUp", "ArrowDown", "ArrowDown", "End", "Home"]:
        page.keyboard.press(k)
        page.wait_for_timeout(70)
    page.wait_for_timeout(1150)
    assert page.locator(".chapter:visible").count() == 1
    assert page.locator("#cover").is_visible()
    if page.locator("#interrupted").count():
        page.evaluate("go(chapters.findIndex(c=>c[0]==='interrupted'))")
        page.wait_for_timeout(1000)
        page.locator("#interrupted .replay").click()
        if page.locator("#interrupted .flip").count():
            page.locator("#interrupted .flip").click()
        page.wait_for_timeout(1700)
        expect(page.locator("#interrupted .double span+span")).to_have_css("opacity", "1")
    if page.locator("#tokens").count():
        page.evaluate("go(chapters.findIndex(c=>c[0]==='tokens'))")
        page.wait_for_timeout(1150)
        # The focus is a persistent separate layer, even across rapid reversals.
        page.keyboard.press("Home")
        page.wait_for_timeout(1280)
        page.mouse.click(111, 228)
        page.wait_for_timeout(2100)
        assert page.evaluate("""() => {
           const canvas=document.querySelector('#glow');
           const data=canvas.getContext('2d').getImageData(0,96,255,265).data;
           let count=0;
           for (let i=0;i<data.length;i+=4)
             if (data[i+3]>140 && (data[i]+data[i+1]+data[i+2])>120) count++;
           return count>80;
        }""")
        page.emulate_media(reduced_motion="reduce")
        page.wait_for_timeout(150)
        still = "['pool','glow'].map(id=>document.getElementById(id).toDataURL())"
        snapshot = page.evaluate(still)
        page.wait_for_timeout(260)
        assert snapshot == page.evaluate(still)
    assert not errors, errors
    page.close()
    print("Animated page changes and rapid reversal OK")


if __name__ == "__main__":
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        for n in ("sparse", "full"):
            path = Path(temp) / (n + ".html")
            fixture(path, n == "sparse")
            smoke(browser, path, n == "sparse")
        if len(sys.argv) > 1:
            path = Path(sys.argv[1]).resolve()
            smoke(browser, path, dump=True)
        animated(browser, path)
        browser.close()
