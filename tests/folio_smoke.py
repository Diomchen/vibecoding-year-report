"""Generate synthetic reports and verify the installed runtime on a small browser matrix.

Use .venv/bin/python tests/folio_smoke.py --all-poems to turn through the full live pool.
The command neither collects local history nor starts a model.
"""

import argparse
import json
import sys
import tempfile
from pathlib import Path
from zoneinfo import ZoneInfo

from folio_fixtures import write
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent-yearbook/scripts"))
import yearbook as y  # noqa: E402
import folio  # noqa: E402
import proof  # noqa: E402

SIZES = [
    (320, 568),
    (375, 667),
    (430, 932),
    (768, 1024),
    (1024, 768),
    (1366, 768),
    (844, 390),
    (568, 320),
    (360, 740),
]
PROFILES = {
    "tiny": "小池",
    "editor": "春夜喜雨",
    "automation": "终南别业",
    "nocturne": "春江花月夜",
    "director": "酬乐天扬州初逢席上见赠",
    "curious": "六月二十七日望湖楼醉书·其一",
}


def fixture(folder, profile, *, poem=None, edition="multiverse"):
    folder.mkdir(exist_ok=True, parents=True, mode=0o700)
    source = folder / "fixture.jsonl"
    write(source, profile)
    b = y.summarize(
        y.Reader(folder / "empty", 2024, ZoneInfo("Asia/Shanghai")).collect(
            [source], use_env=False, only_extra=True
        )
    )
    pool = folio.observations(b)
    draft = folio.default_edit(b, pool, poem=poem or PROFILES[profile])
    html = folder / (profile + ".html")
    y.save(html, folio.publish(b, draft, y.bind_theatre, edition=edition))
    y.save(folder / "edit.json", json.dumps(draft, ensure_ascii=False, indent=2))
    return html


def turn_through_bank(page):
    page.set_default_timeout(45000)
    report = page.evaluate("""async()=>{
      const s=Theatre.data.script;
      const seen=[], errors=[];
      const year=Theatre.data.year, original=JSON.stringify(s.scenes);
      for(let i=0;i<s.library.length;i++){
        if(i!==0) document.getElementById('verse-next').click();
        if(i%12===0) await new Promise(requestAnimationFrame);
        const v=s.poem;
        seen.push(v.id);
        const aside=document.querySelector('.poem');
        if(aside.querySelector('span').textContent!==v.excerpt ||
           !aside.querySelector('small').textContent.includes(v.name) ||
           document.documentElement.dataset.world!==v.world ||
           document.documentElement.style.getPropertyValue('--ink')!==s.themes[v.world].ink)
           errors.push('verse or palette '+v.name);
        const r=aside.getBoundingClientRect();
        if(r.left<0 || r.right>innerWidth+1 || r.bottom>innerHeight+1 || r.top<0)
           errors.push('verse bounds '+v.name);
      }
      if(Theatre.data.year!==year || JSON.stringify(s.scenes)!==original)errors.push('statistics changed');
      const last=seen.at(-1);document.getElementById('verse-next').click();
      if(last===s.poem.id)errors.push('repeated at refresh');
      return {distinct:new Set(seen).size,errors};
    }""")
    proof.require(report["distinct"] == 150 and not report["errors"], str(report))
    return report


def sweep(html, all_poems=False):
    failures = []
    count = 0
    with sync_playwright() as pw:
        browser = proof.launch(pw)
        try:
            page = browser.new_page(
                viewport={"width": 1440, "height": 900}, offline=True, reduced_motion="reduce"
            )
            page.on("pageerror", lambda e: failures.append(str(e)))
            page.on(
                "request",
                lambda r: failures.append(r.resource_type) if r.url.startswith(("http:", "https:")) else None,
            )
            page.goto(html.resolve().as_uri())
            page.evaluate("document.fonts.ready")
            page.wait_for_selector("#pool[data-ready]")
            scenes = page.evaluate("Theatre.sceneCount()")
            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.evaluate("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
                proof.require(
                    page.evaluate("document.querySelector('#pool').clientWidth===innerWidth"), "画布尺寸不同步"
                )
                for i in range(scenes):
                    page.evaluate("(i)=>Theatre.go(i,false)", i)
                    active = page.locator(proof.ACTIVE)
                    for side in range(2 if active.locator("[data-explore]").count() else 1):
                        label = f"{w}×{h} {i + 1} face {side + 1}"
                        try:
                            if side:
                                page.keyboard.press("ArrowRight")
                            proof.bounds(page, label)
                            count += 1
                        except ValueError as exc:
                            failures.append(str(exc))
                            if len(failures) < 5:
                                page.screenshot(path=html.with_name(f"layout-{w}-{i}-{side}.png"))
                        finally:
                            if side:
                                page.keyboard.press("ArrowLeft")
                if page.locator("#open-note").count():
                    page.locator("#open-note").click()
                    try:
                        proof.bounds(page, f"{w}×{h} 给你的信")
                        count += 1
                    except ValueError as exc:
                        failures.append(str(exc))
                    page.keyboard.press("Escape")
                page.keyboard.press("Home")
            if all_poems:
                page.set_viewport_size({"width": 1100, "height": 735})
                print("live poems", turn_through_bank(page), flush=True)
            page.emulate_media(reduced_motion="no-preference")
            page.wait_for_timeout(110)
            page.evaluate(
                """()=>{for(let i=0;i<4;i++){Theatre.go(Theatre.sceneCount()-1,false);Theatre.go(1,false)}}"""
            )
            page.emulate_media(reduced_motion="reduce")
            page.evaluate("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
            proof.require(page.locator("#stage > section:not([hidden])").count() == 1, "快速翻页后出现叠页")
            proof.require(
                page.evaluate("!document.getAnimations().some(a=>a.id==='turn')"), "减少动态效果没有停止入场"
            )
            proof.require(page.evaluate("Theatre.currentIndex()===1"), "快速翻页后页码错误")
            proof.frozen(page, "快速翻页后")
        finally:
            browser.close()
    return dict(profile=html.stem, layouts=count, errors=failures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all-poems", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--no-proof", action="store_true", help="只检查尺寸和换诗，略过桌面与手机完整交互检查")
    parser.add_argument("--extra", type=Path, help="补充检查一份本地成品，须为本人生成的 v6 HTML")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="folio-offline-") as temp:
        root = args.out.resolve() if args.out else Path(temp)
        pages = [fixture(root / k, k) for k in PROFILES]
        if args.extra:
            pages.append(args.extra)
        failures = []
        reports = []
        for html in pages:
            report = sweep(html, args.all_poems and html.stem == "nocturne")
            reports.append(report)
            failures.extend(report["errors"])
            print(json.dumps(report, ensure_ascii=False), flush=True)
            if not args.no_proof and html != args.extra:
                try:
                    result = proof.proof(
                        html, png=html.with_name("poster.png"), share_png=html.with_name("share.png")
                    )
                    report["proof"] = result
                    print(json.dumps(result, ensure_ascii=False), flush=True)
                except Exception as exc:
                    print(html.stem, str(exc), flush=True)
                    failures.append(str(exc))
                    report["errors"].append(str(exc))
        y.save(root / "report.json", json.dumps(reports, ensure_ascii=False, indent=2))
        if failures:
            raise SystemExit(f"{len(failures)} 项未通过")


if __name__ == "__main__":
    main()
