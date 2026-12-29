"""Check complete, synchronous cuts and local font loading in a real browser."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from folio_smoke import fixture, proof

# Read the screen before another frame can mask a mismatch. The current
# selection, the canvas, the verse and the typography must change together.
CUT = """i=>{
  const t=performance.now();
  Theatre.go(i,false);
  const dt=performance.now()-t, d=Theatre.data.script;
  const sc=d.scenes[i], pool=document.querySelector('#pool'), p=pool.dataset;
  const visible=[...document.querySelectorAll('#stage > .scene:not([hidden])')];
  if(visible.length!==1||visible[0].inert||visible[0].dataset.scene!==sc.id)
    throw Error('wrong or overlapping sheet '+i);
  if(p.ready!==sc.id||p.medium!==sc.medium||document.body.dataset.medium!==sc.medium||
     visible[0].dataset.medium!==sc.medium)
    throw Error('canvas, type and paper have different cuts '+i);
  if(p.traveller!==d.poem.traveller||p.poem!==d.poem.id)
    throw Error('poem lost in cut '+i);
  if(document.getAnimations().some(a=>a.id==='turn'))
    throw Error('overlapping turn '+i);
  const page=visible[0], main=page.querySelector('.passage,.intro,.finale');
  const hero=page.querySelector('.focus strong,h1,.closing h2');
  const font=getComputedStyle(hero);
  if(getComputedStyle(main).position!=='absolute'||parseFloat(font.fontSize)<29)
    throw Error('lost v6 text measure '+i);
  const [x,y,size]=p.position.split(',').map(Number);
  if(!(x>0 && x<innerWidth && y>0 && y<innerHeight && size>18))
    throw Error('lost traveller '+p.position);
  const g=document.querySelector('#glow');
  const bytes=g.getContext('2d').getImageData(0,0,g.width,g.height).data;
  let left=g.width,right=0,top=g.height,bottom=0;
  for(let j=3;j<bytes.length;j+=4){
    if(bytes[j]<24)continue;
    const a=(j>>2)%g.width,b=Math.floor((j>>2)/g.width);
    left=Math.min(a,left);right=Math.max(a,right);
    top=Math.min(b,top);bottom=Math.max(b,bottom);
  }
  if(right-left>g.width*.17||bottom-top>g.height*.17)throw Error('prior page trail '+i);
  return {dt:Math.round(dt),medium:p.medium,traveller:p.traveller,face:font.fontFamily,
    stock:getComputedStyle(document.body).backgroundColor};
}"""


def coordinate(page):
    return page.evaluate("document.querySelector('#pool').dataset.position.split(',').map(Number)")


def check_cuts(page):
    page.wait_for_timeout(1350)
    # Offstage measurement must never switch the reader's current type or
    # paper, even briefly between animation frames.
    page.evaluate("""()=>{
        window.mediumChanges=[];
        const observer=new MutationObserver(rows=>mediumChanges.push(...rows.map(r=>r.oldValue)));
        observer.observe(document.body,{attributes:true,attributeFilter:['data-medium'],attributeOldValue:true});
    }""")
    records = []
    for i in range(9):
        if i:
            # Exercise the one-page lookahead, then cut in reverse without it.
            page.wait_for_timeout(340)
        records.append(page.evaluate(CUT, i))
    proof.require(
        page.evaluate("mediumChanges") == [r["medium"] for r in records[:-1]],
        "Pre-render changed the current paper",
    )
    proof.require(len({r["medium"] for r in records}) == 9, "Repeated medium")
    proof.require(len({r["stock"] for r in records}) >= 8, "Only the illustration changed")
    proof.require({r["traveller"] for r in records} == {"junk"}, "Lost sail")
    for i, face in [(3, "Matrix"), (4, "Paint"), (7, "Brush")]:
        proof.require(face in records[i]["face"], records[i])
        proof.require(
            page.evaluate("name=>[...document.fonts].some(f=>f.family===name&&f.status==='loaded')", face),
            f"{face} not decoded",
        )
    page.locator("#open-note").click()
    proof.bounds(page, "letter")
    page.keyboard.press("Escape")
    for i in [7, 5, 4, 3, 1, 0]:
        page.evaluate(CUT, i)
    return records


def check_wheel(page):
    # Replay a trackpad gesture whose long tail outlasts the ordinary debounce.
    # Use a local clock to keep the test independent of machine speed.
    seen = page.evaluate("""()=>{
      const result=[];
      const original=Object.getOwnPropertyDescriptor(performance, 'now');
      let t=performance.now()+500;
      const roll=(dt,deltaY)=>{
        t+=dt;
        dispatchEvent(new WheelEvent('wheel',{deltaY,cancelable:true}));
        return Theatre.currentIndex();
      };
      try{
        Object.defineProperty(performance,'now',{configurable:true,value:()=>t});
        result.push(roll(0,50));
        for(let i=0;i<28;i++)roll(19,32-i);
        result.push(Theatre.currentIndex(),roll(132,55),roll(420,-55));
      }finally{
        if(original)Object.defineProperty(performance,'now',original);
        else delete performance.now;
      }
      return result;
    }""")
    proof.require(seen == [1, 1, 2, 1], f"滚动手势跳页 {seen}")


def check_pointer(page):
    page.evaluate(CUT, 3)
    xs = []
    for x in (105, 603):
        page.mouse.move(x, 588, steps=6)
        page.wait_for_timeout(630)
        xs.append(coordinate(page)[0])
    proof.require(xs[1] - xs[0] > 35, f"字符船没有跟随鼠标 {xs}")
    page.evaluate(CUT, 4)
    page.mouse.move(322, 610)
    first = coordinate(page)
    page.mouse.move(975, 610)
    second = coordinate(page)
    proof.require(second[0] - first[0] > 500, f"选中时段与船的位置不符 {first}, {second}")
    active = page.locator(proof.ACTIVE)
    preview = active.get_attribute("data-preview")
    page.mouse.click(975, 610)
    page.mouse.move(1, 1)
    proof.require(preview and active.get_attribute("data-picked") == preview, "选定时段未保留")
    return round(second[0] - first[0])


def check_verse(page):
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_timeout(130)
    page.evaluate(CUT, 0)
    before = proof.canvas_state(page)[0]["signature"]
    changed = page.evaluate("""()=>{
      const d=Theatre.data.script;
      let n=0;
      do {document.querySelector('#verse-next').click();n++;} while(d.poem.traveller==='junk'&&n<150);
      const verse=document.querySelector('aside.poem');
      if(verse.title!==d.poem.couplet||!verse.getAttribute('aria-label').includes(d.poem.subject))
        throw Error('stale verse');
      return {n,role:d.poem.traveller};
    }""")
    proof.require(changed["role"] != "junk", "未换主角")
    for i in range(1, 9):
        proof.require(page.evaluate(CUT, i)["traveller"] == changed["role"], "未全卷换画")
    page.evaluate(CUT, 0)
    page.evaluate("n=>{while(n--)document.querySelector('#verse-back').click()}", changed["n"])
    proof.require(proof.canvas_state(page)[0]["signature"] == before, "撤销后封面不一致")
    page.evaluate(CUT, 3)
    original = coordinate(page)
    page.mouse.move(395, 590)
    proof.frozen(page, "字符页")
    proof.require(original == coordinate(page), "减动模式下主角仍在移动")
    # A queued sheet measured at the previous size must never survive a resize.
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
    for i in [4, 5, 6, 7, 8, 0]:
        page.evaluate(CUT, i)
        proof.bounds(page, f"mobile {i}")


def check_travellers(page):
    # Render every role from the real poem pool on transparent paper. This also
    # catches a missing case in a style only used by other drafts (woodcut).
    result = page.evaluate("""()=>{
      const {scenes,poem,library,theme,world}=Theatre.data.script;
      const roles=new Map(library.map(v=>[v.traveller,v]));
      const media=new Set([...scenes.map(s=>s.medium),'wood']);
      const c=document.createElement('canvas');
      c.width=360;c.height=420;
      const g=c.getContext('2d',{willReadFrequently:true});
      const box=Printmaking.plate(g,c.width,c.height,scenes[0],theme,world,{poster:true,portrait:true});
      const blank=[];
      let printed=0;
      for(const medium of media){
        const scene={...scenes[0],medium};
        const plate={...box,p:Impressions.palette(medium,box.p)};
        for(const [name,entry] of roles){
          g.clearRect(0,0,c.width,c.height);
          Voyage.poster(g,c.width,c.height,scene,plate,entry);
          const bytes=g.getImageData(0,0,c.width,c.height).data;
          let ink=0;
          for(let j=3;j<bytes.length;j+=4)if(bytes[j]>96)ink++;
          if(ink<25)blank.push([medium,name,ink]);
          printed++;
        }
      }
      return {roles:roles.size,media:media.size,blank,printed};
    }""")
    proof.require(result["roles"] == 22 and result["media"] == 10 and not result["blank"], str(result))
    return result["printed"]


def run():
    with TemporaryDirectory(prefix="yearbook-voyage-") as tmp, sync_playwright() as pw:
        path = Path(tmp)
        html = fixture(path, "editor", poem="早发白帝城")
        browser = proof.launch(pw)
        try:
            page = browser.new_page(
                viewport={"width": 1280, "height": 800}, offline=True, reduced_motion="no-preference"
            )
            page.set_default_timeout(9000)
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("request", lambda r: errors.append(r.resource_type) if r.url.startswith("http") else None)
            page.goto(html.resolve().as_uri())
            page.wait_for_selector("#pool[data-ready]")
            page.evaluate("document.fonts.ready")
            records = check_cuts(page)
            check_wheel(page)
            travel = check_pointer(page)
            check_verse(page)
            impressions = check_travellers(page)
            proof.require(not errors, str(errors))
            print(
                json.dumps(
                    {
                        "media": [r["medium"] for r in records],
                        "travellerStudies": impressions,
                        "cutMs": [r["dt"] for r in records],
                        "wheel": True,
                        "selectedTravelPx": travel,
                        "poemUndo": True,
                        "mobile": True,
                        "errors": errors,
                    }
                )
            )
        finally:
            browser.close()


if __name__ == "__main__":
    run()
