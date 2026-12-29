#!/usr/bin/env python3
"""Exercise a finished report, offline, in a temporary browser profile."""

import argparse
import base64
import json
import os
import struct
import sys
import tempfile
from pathlib import Path

VIEWPORTS = (("desktop", 1440, 900), ("mobile", 390, 844))
ACTIVE = "#stage > .scene:not([hidden]):not([inert])"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def launch(pw):
    errors = []
    for opts in ({}, {"channel": "chrome"}, {"channel": "msedge"}):
        try:
            return pw.chromium.launch(headless=True, **opts)
        except Exception as exc:
            errors.append(str(exc).splitlines()[0])
    raise RuntimeError("未找到可启动的 Chromium、Chrome 或 Edge。" + " / ".join(errors))


def bounds(page, key):
    faults = page.locator(ACTIVE).evaluate("""s => {
      const problems=[];
      if(s.scrollWidth-s.clientWidth>3 || s.scrollHeight-s.clientHeight>3) problems.push('滚动溢出');
      const top=document.querySelector('header.chrome').getBoundingClientRect().bottom;
      const foot=document.querySelector('.chrome-foot');
      const bottom=foot.hidden ? innerHeight : foot.getBoundingClientRect().top;
      const items=[...s.querySelectorAll('h1,h2,p,button,.readout,aside')].filter(t=>t.getClientRects().length);
      for (const el of items) {
        const r=el.getBoundingClientRect(), name=el.className||el.nodeName;
        if (r.x<-2 || r.right>innerWidth+2 || r.top<-2 || r.bottom>innerHeight+2)
          problems.push(name+' 越出屏幕');
        if (s.classList.contains('leaf') && !el.classList.contains('period') && (r.top<top-2 || r.bottom>bottom+3))
          problems.push(name+' 侵入页眉或页脚');
      }
      return [...new Set(problems)];
    }""")
    require(not faults, key + " " + " / ".join(faults))


def canvas_state(page):
    return page.evaluate("""() => ['pool','glow'].map(id=>{
      const c=document.getElementById(id), g=c.getContext('2d');
      const bytes=g.getImageData(0,0,c.width,c.height).data;
      let n=0,lo=255,hi=0,signature=0;
      for(let i=0;i<bytes.length;i+=4) {
        if(bytes[i+3]) {
          n++; const v=(bytes[i]+bytes[i+1]+bytes[i+2])/3;
          lo=Math.min(lo,v);hi=Math.max(hi,v);
          if((i&255)===0) signature=(Math.imul(31,signature)+bytes[i]+257*bytes[i+1]+65537*bytes[i+2])|0;
        }
      }
      return {n,range:hi-lo,signature};
    })""")


def frozen(page, key):
    page.evaluate(
        """()=>{window.__proofStill=['pool','glow'].map(id=>document.getElementById(id).toDataURL());}"""
    )
    page.wait_for_timeout(185)
    ok = page.evaluate("""()=>{const result=['pool','glow'].every((id,i)=>
      document.getElementById(id).toDataURL()===window.__proofStill[i]); delete window.__proofStill; return result;}""")
    require(ok, key + " 开启减少动态效果后画布仍在变化")


def read_card(page):
    url = page.locator("#poster-image").get_attribute("src")
    require(url and url.startswith("data:image/png;base64,"), "未得到 PNG 海报")
    return base64.b64decode(url.split(",", 1)[1])


def save_bytes(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as dst:
        dst.write(data)
    os.replace(dst.name, path)


def check_hover(page, active, key):
    """Check the same action a reader takes, without invoking an internal scene API."""
    if not active.locator(".readout").count():
        return 0
    width = page.viewport_size["width"]
    height = page.viewport_size["height"]
    old = active.inner_text()
    # Sample two arcs of the fan or two positions on the time axis.
    for a, b in [
        (0.25, 0.76),
        (0.67, 0.44),
        (0.83, 0.46),
        (0.8, 0.72),
        (0.59, 0.42),
        (0.64, 0.33),
        (0.74, 0.71),
    ]:
        x, y = int(a * width), int(b * height)
        page.mouse.move(x, y)
        if active.get_attribute("data-preview") is None or active.inner_text() == old:
            continue
        preview = active.inner_text()
        page.mouse.move(3, 3)
        require(active.inner_text() == old, key + " 悬停后移出未还原")
        page.mouse.click(x, y)
        page.mouse.move(3, 3)
        require(active.inner_text() == preview, key + " 点击后未保留选中数据")
        nodes = page.evaluate("Theatre.data.script.scenes[Theatre.currentIndex()].values.length")
        for _ in range(nodes):
            if active.inner_text() == old:
                break
            page.keyboard.press("ArrowLeft")
        require(active.inner_text() == old, key + " 键盘未能回到初始选择")
        return 1
    raise ValueError(key + " 未能悬停预览另一个数据点")


def check_swipe(page):
    active = page.locator(ACTIVE)
    before = active.inner_text()
    devtools = page.context.new_cdp_session(page)
    try:
        width, height = page.viewport_size["width"], page.viewport_size["height"]

        def dispatch(kind, y):
            points = [{"x": int(width * 0.61), "y": int(height * y)}] if y else []
            devtools.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

        dispatch("touchStart", 0.73)
        dispatch("touchMove", 0.63)
        dispatch("touchMove", 0.45)
        dispatch("touchEnd", None)
        page.locator("#progress button").nth(2).and_(page.locator('[aria-current="step"]')).wait_for(
            state="visible"
        )
        page.keyboard.press("ArrowUp")
        require(active.inner_text() == before, "滑动翻页误触了图上的选项")
    finally:
        devtools.detach()


def check_poem(page):
    original = page.evaluate("Theatre.data.script.poem.name")
    previous = canvas_state(page)[0]["signature"]
    names = {original}
    # Exercise a non-central cursor position before reprinting. Static dust must not remember it.
    page.evaluate("window.__initialPrint=document.querySelector('#pool').toDataURL()")
    page.mouse.move(page.viewport_size["width"] * 0.65, page.viewport_size["height"] * 0.73)
    for _ in range(3):
        page.locator("#verse-next").click()
        poem = page.evaluate("Theatre.data.script.poem")
        require(poem["name"] not in names, "换诗重复")
        names.add(poem["name"])
        require(page.locator(ACTIVE + " .poem span").text_content() == poem["excerpt"], "换诗后摘句不同步")
        require(page.locator("html").get_attribute("data-world") == poem["world"], "换诗后画面不同步")
    for _ in range(3):
        page.locator("#verse-back").click()
    require(page.evaluate("Theatre.data.script.poem.name") == original, "未能回到初始诗题")
    require(canvas_state(page)[0]["signature"] == previous, "回到原诗时封面未能还原")
    require(
        page.evaluate("""()=>{const same=window.__initialPrint===document.querySelector('#pool').toDataURL();
            delete window.__initialPrint; return same;}"""),
        "减少动态效果时原诗封面像素不一致",
    )


def check_letter(page, shoot):
    button = page.locator("#open-note")
    if not button.count():
        return False
    button.click()
    note = page.locator("#last-note")
    require(note.is_visible() and not page.locator(".closing").is_visible(), "短笺未展开或出现叠页")
    require(
        note.locator(".letter-line").all_text_contents() == page.evaluate("Theatre.data.script.letter"),
        "短笺与手稿不符",
    )
    bounds(page, "给你的信")
    shoot("letter")
    page.keyboard.press("Escape")
    require(button.is_visible() and not note.is_visible(), "Esc 未收起短笺")
    button.click()
    page.locator("#close-note").click()
    require(button.is_visible() and not note.is_visible(), "短笺回不到终章")
    return True


def check_card(page, png, shoot, share_png=None):
    page.locator(ACTIVE + " [data-open-share]").first.click()
    page.wait_for_selector('#share-modal[open] #poster-image[src^="data:image/png"]')
    original = read_card(page)
    require(struct.unpack(">II", original[16:24]) == (1080, 1620), "海报尺寸错误")
    shoot("poster")
    check = page.locator("#stats-check")
    check.set_checked(False)
    share = read_card(page)
    require(share != original, "隐藏统计无效")
    if share_png:
        save_bytes(share_png, share)
    check.set_checked(True)
    require(read_card(page) == original, "还原统计后图片不一致")
    brush = page.locator("#brush")
    brush.scroll_into_view_if_needed()
    box = brush.bounding_box()
    x, y = box["x"], box["y"]
    page.mouse.move(x + box["width"] * 0.12, y + box["height"] * 0.51)
    page.mouse.down()
    page.mouse.move(x + box["width"] * 0.72, y + box["height"] * 0.64, steps=9)
    page.mouse.up()
    require(read_card(page) != original, "未检测到手绘笔迹")
    page.locator("#brush-toggle").click()
    require(read_card(page) == original, "清除笔迹后 PNG 与原图不同")
    with page.expect_download() as data:
        page.locator("#save-png").click()
    require(data.value.path().read_bytes() == original, "下载内容与预览不符")
    if png:
        save_bytes(png, original)
    page.locator("#share-close").click()
    page.locator(ACTIVE + " [data-go='0']").first.click()
    require(page.evaluate("Theatre.currentIndex()===0"), "终章未能回到封面")


def proof(path, screens=None, png=None, viewports=VIEWPORTS, share_png=None):
    from playwright.sync_api import sync_playwright

    require(path.is_file(), "未找到成品 HTML")
    images = [p for p in (png, share_png) if p]
    require(
        all(p.suffix.lower() == ".png" for p in images)
        and len({p.resolve() for p in (path, *images)}) == 1 + len(images),
        "请为两种海报指定各自独立的 .png 文件",
    )
    if screens:
        screens.mkdir(mode=0o700, parents=True, exist_ok=True)
    errors, network, checks = [], [], []
    with sync_playwright() as pw:
        browser = launch(pw)
        try:
            for label, width, height in viewports:
                mobile = width < 768
                page = browser.new_page(
                    viewport=dict(width=width, height=height),
                    offline=True,
                    reduced_motion="reduce",
                    is_mobile=mobile,
                    has_touch=mobile,
                    accept_downloads=True,
                )
                page.set_default_timeout(6000)
                page.on("pageerror", lambda e: errors.append(str(e)[:240]))
                page.on("console", lambda m: errors.append(m.text[:240]) if m.type == "error" else None)
                page.on(
                    "request",
                    lambda r: (
                        network.append(r.resource_type) if r.url.startswith(("http:", "https:")) else None
                    ),
                )
                page.goto(path.resolve().as_uri())
                page.evaluate("document.fonts.ready")
                count = page.evaluate("Theatre.sceneCount()")
                folio = page.evaluate("!!Theatre.data.script.world")
                require(3 <= count <= 10, "场景数不在支持范围内")
                if folio:
                    page.wait_for_selector("#pool[data-ready]")
                    check_poem(page)
                require(page.locator("#progress button").count() == count, "目录与实际页数不一致")

                def shoot(suffix):
                    if screens:
                        page.screenshot(path=screens / f"{label}-{suffix}.png")

                page.locator("#start").click()
                require(page.evaluate("Theatre.currentIndex()===1"), "开卷按钮失效")
                if folio and mobile:
                    check_swipe(page)
                page.keyboard.press("ArrowUp")
                require(page.evaluate("Theatre.currentIndex()===0"), "键盘翻页失效")
                plates = set()
                actions = hovers = 0
                for idx in range(count):
                    if idx:
                        page.keyboard.press("ArrowDown")
                    key = f"{label} 第 {idx + 1} 幕"
                    require(page.evaluate("Theatre.currentIndex()") == idx, key + " 导航错误")
                    active = page.locator(ACTIVE)
                    require(active.count() == 1, key + " 当前场景不唯一")
                    if folio:
                        require(
                            active.get_attribute("data-scene")
                            == page.locator("#pool").get_attribute("data-ready"),
                            key + " 画面与正文不同步",
                        )
                    bounds(page, key)
                    state = canvas_state(page)
                    require(state[0]["range"] > 36 and state[0]["n"] > 5000, key + " 主画布疑似空白")
                    if folio:
                        require(state[1]["n"] > 0, key + " 前景标记缺失")
                    plates.add(state[0]["signature"])
                    shoot(f"{idx + 1:02}")
                    if idx in {0, count // 2, count - 1}:
                        frozen(page, key)
                    button = active.locator("[data-explore]")
                    if button.count():
                        old = active.inner_text()
                        button.click()
                        require(active.inner_text() != old, key + " 点击后内容没有更新")
                        bounds(page, key + " 点击后")
                        shoot(f"{idx + 1:02}-after")
                        page.keyboard.press("ArrowLeft")
                        require(active.inner_text() == old, key + " 无法还原初始内容")
                        actions += 1
                        if folio and not mobile:
                            hovers += check_hover(page, active, key)
                require(len(plates) >= (count + 1) // 2, label + " 多幕画布疑似重复")
                if folio:
                    require(actions == count - 2, label + " 内页交互不完整")
                has_letter = check_letter(page, shoot) if folio else False
                first = not checks
                check_card(page, png if first else None, shoot, share_png if first else None)
                page.emulate_media(reduced_motion="no-preference")
                page.wait_for_timeout(90)
                page.evaluate("Theatre.go(1,false)")
                page.wait_for_timeout(370)
                shoot("turn")
                page.wait_for_timeout(850)
                require(page.evaluate("Theatre.currentIndex()===1"), label + " 转场中断")
                page.emulate_media(reduced_motion="reduce")
                page.wait_for_timeout(110)
                frozen(page, label + " 动态切换")
                checks.append(
                    dict(
                        screen=f"{width}×{height}",
                        scenes=count,
                        interactions=actions,
                        hover=hovers,
                        swipe=bool(folio and mobile),
                        poemUndo=folio,
                        letter=has_letter,
                    )
                )
                page.close()
        finally:
            browser.close()
    require(not errors, "浏览器错误：" + " / ".join(errors[:4]))
    require(not network, "检测到联网请求：" + ", ".join(network[:6]))
    return dict(
        status="passed",
        checks=checks,
        network=len(network),
        errors=len(errors),
        poster="1080×1620",
        clearRestoresPNG=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--screens", type=Path)
    parser.add_argument("--png", type=Path)
    parser.add_argument("--share-png", type=Path, help="导出隐藏统计数字的海报")
    args = parser.parse_args()
    try:
        print(
            json.dumps(proof(args.html, args.screens, args.png, share_png=args.share_png), ensure_ascii=False)
        )
    except ImportError:
        parser.exit(2, "当前 Python 没有 Playwright。请用已有浏览器或切换到含 Playwright 的 Python 复核。\n")
    except Exception as exc:
        parser.exit(1, "校样失败：" + str(exc)[:680] + "\n")


if __name__ == "__main__":
    sys.exit(main())
