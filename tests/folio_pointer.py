"""Use real pointer events and rendered pixels to check motion, undo and privacy."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from folio_smoke import fixture, proof

# Opaque nib pixels are on the top canvas, distinct from the scene's static plate.
POINT = """()=>{
  const c = document.querySelector('#glow');
  const b = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  let x=0,y=0,n=0;
  for(let i=3;i<b.length;i+=4){
    if(b[i]<245)continue;
    const k=i>>2; x+=k%c.width; y+=Math.floor(k/c.width); n++;
  }
  return n?[x/n/c.width,y/n/c.height]:null;
}"""


def main():
    with TemporaryDirectory(prefix="pointer-book-") as tmp, sync_playwright() as pw:
        html = fixture(Path(tmp), "curious")
        browser = proof.launch(pw)
        try:
            page = browser.new_page(
                viewport={"width": 1280, "height": 800}, offline=True, reduced_motion="no-preference"
            )
            page.set_default_timeout(7000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on(
                "request",
                lambda r: errors.append(r.resource_type) if r.url.startswith(("http:", "https:")) else None,
            )
            page.goto(html.resolve().as_uri())
            page.evaluate("document.fonts.ready")
            page.wait_for_selector("#pool[data-ready]")
            page.keyboard.press("ArrowDown")
            page.wait_for_selector('#pool[data-ready="reply"]')
            page.wait_for_timeout(1270)

            def follow(x):
                page.mouse.move(round(x * 1280), 395, steps=8)
                page.wait_for_timeout(780)
                return page.evaluate(POINT)

            a, b = follow(0.135), follow(0.465)
            proof.require(a and b and b[0] - a[0] > 0.17, f"领航标记未跟随指针 {a}, {b}")
            page.emulate_media(reduced_motion="reduce")
            page.wait_for_timeout(130)
            still = page.evaluate(POINT)
            page.mouse.move(158, 343, steps=8)
            proof.require(still == page.evaluate(POINT), "减少动态效果仍移动领航标记")
            proof.frozen(page, "移动指针后")
            page.keyboard.press("Home")
            page.wait_for_timeout(280)
            page.mouse.wheel(0, 128)
            page.wait_for_selector('#pool[data-ready="reply"]')
            proof.require(page.evaluate("Theatre.currentIndex()===1"), "滚轮未进入下一页")
            page.keyboard.press("Home")

            def card():
                page.locator("#share").click()
                page.wait_for_selector('#poster-image[src^="data:image/png"]')
                page.locator("#poster-image").evaluate("img=>img.decode()")
                png = proof.read_card(page)
                page.locator("#share-close").click()
                return png

            first = card()
            page.locator("#verse-next").click()
            proof.require(first != card(), "换诗没有更新海报")
            page.locator("#verse-back").click()
            proof.require(first == card(), "撤销换诗未能复印原海报")
            proof.require(not errors, str(errors))
            print(
                json.dumps(
                    {
                        "pointerTravel": round(b[0] - a[0], 3),
                        "reduced": True,
                        "wheel": True,
                        "posterUndo": True,
                        "errors": errors,
                    }
                )
            )
        finally:
            browser.close()


if __name__ == "__main__":
    main()
