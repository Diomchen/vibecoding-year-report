/* The editor chooses and writes. The reader owns the motion, touch targets and print export. */
const StoryVisuals = (() => {
  const {sin, cos, max, min, abs, pow, PI, hypot} = Math;
  const {plate, spot, ring, disc, line, rgba, mix, clamp, lerp, random} = Printmaking;
  const tau = PI*2, cream='#fff8dc', brass='#e8b05d';
  const two = n => String(n).padStart(2,'0');
  const nf = n => n.toLocaleString('en-US');
  function seedOf(d) {
    const base=d.days*173+d.prompts*59+d.year*131+d.sessions;
    return [...d.script.poem.id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,base);
  }
  const ease = v => (v=clamp(v),v*v*(3-2*v));
  function light(g,x,y,r,color,bright=true) {
    spot(g,x,y,r*4,r*4,color,.39);
    disc(g,x,y,r,color);
    if(bright) disc(g,x-r*.14,y-r*.17,r*.46,cream);
  }
  function sail(g,x,y,size,angle,tone) {
    g.save(); g.translate(x,y); g.rotate(angle); g.scale(size,size);
    g.beginPath();g.moveTo(-1,.37);g.quadraticCurveTo(-.35,-.11,0,-.27);
    g.lineTo(1,-.36);g.lineTo(.02,.15);g.closePath();
    g.fillStyle=tone;g.fill();
    g.beginPath();g.moveTo(-1,.37);g.lineTo(.08,.08);g.lineTo(.29,.48);g.closePath();
    g.fillStyle=brass;g.fill();g.restore();
  }
  function filament(g, points, col, w, tip=1) {
    if(points.length<2)return;
    g.save();g.lineCap='round';g.lineJoin='round';
    g.beginPath(); g.moveTo(...points[0]);
    for(let i=1;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      g.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2);
    }
    g.lineTo(...points.at(-1));g.strokeStyle=col;g.lineWidth=w*tip;g.stroke();
    g.restore();
  }

  // Keep both pages registered to the screen. Uncover the new plate with the edge
  // of a growing ink pool, or the same undulating line that shapes the landscape.
  function createTurn() {
    const sheet=document.createElement('canvas'), back=sheet.getContext('2d',{alpha:false});
    let turn=null;
    function capture(canvas,mode,dir,from,to) {
      if(sheet.width!==canvas.width || sheet.height!==canvas.height){
        sheet.width=canvas.width;sheet.height=canvas.height;
      }
      back.drawImage(canvas,0,0);
      const radial=['match-cut','iris-frame','pull-out','zoom-dive'].includes(mode);
      const source=mode==='match-cut' ? from : to;
      turn={dir,radial,mode,origin:[source.x,source.y],start:performance.now()};
    }
    function render(g,w,h) {
      if(!turn)return;
      const {dir,radial,mode,origin,start}=turn;
      const u=clamp((performance.now()-start)/790);
      if(u>=1){turn=null;return;}
      const progress=ease(u), m=min(w,h), [x,y]=origin;
      const diagonal=hypot(max(x,w-x), max(y,h-y));
      const side=mode==='dolly-pan';
      function edge(offset) {
        const p=new Path2D();
        if(radial){
          for(let i=0;i<=192;i++){
            const f=i/192*tau;
            const rough=.042*sin(4*f+u*3)+.021*sin(9*f-u*5)+.009*sin(20*f+u)+.004*sin(87*f);
            const radius=max(0,(diagonal*progress*1.12 + offset*m)*(1+rough));
            const xx=x+radius*cos(f), yy=y+radius*sin(f);
            if(i)p.lineTo(xx,yy);else p.moveTo(xx,yy);
          }
          p.closePath();
        }else{
          const horizontal=side?w:h, vertical=side?h:w;
          for(let i=0;i<=160;i++){
            const k=i/160;
            const v=(1.15-1.30*progress+offset+.085*sin(k*6-u*3)+.039*sin(k*11+u*2)+
              .008*sin(k*49+u)+.0021*sin(k*148));
            const pos=(dir<0?1-v:v)*horizontal;
            if(side)p.lineTo(pos,vertical*k);else p.lineTo(vertical*k,pos);
          }
          const far=dir<0?-4:horizontal+4;
          if(side){p.lineTo(far,h+4);p.lineTo(far,-4);}
          else {p.lineTo(w+4,far);p.lineTo(-4,far);}
          p.closePath();
        }
        return p;
      }
      const boundary=edge(0);
      const mask=new Path2D(boundary); mask.rect(-2,-2,w+4,h+4);
      g.save();g.clip(mask,'evenodd');
      g.globalAlpha=1-ease((u-.32)/.55);
      g.drawImage(sheet,0,0,w,h);
      g.restore();
      const alpha=pow(sin(u*PI),1.8);
      g.save();
      for(const [shift,weight,intensity,tone] of [[0,.011,.27,cream],[0,.0024,.92,brass],
              [.009,.0012,.71,cream],[-.007,.001,.65,brass],[-.015,.00087,.52,brass]]){
        g.strokeStyle=rgba(tone,alpha*intensity);
        g.lineWidth=max(.6,m*weight);g.stroke(shift?edge(shift):boundary);
      }
      g.restore();
    }
    return {capture,render,cancel:()=>{turn=null;},get active(){return !!turn;}};
  }

  function mount(pool,motion,modal,D,glow) {
    const {scenes,theme,library,themes}=D.script;
    const voyage=D.script.edition==='multiverse' ? Voyage : null;
    let direction=0, flip=0, snap=false;
    let world=D.script.world;
    const elements = Array.from(document.querySelectorAll('#stage > .scene'));
    const state = scenes.map(sc=>({idx:sc.index||0, flipped:false, used:false}));
    const rail=document.getElementById('progress');
    const lead=Mineral.createLeadLayer(glow), cam=createTurn();
    // Static impressions are frequently read back for PNGs and comparisons. Set
    // the hint before p5 gets its context so reads do not change raster paths.
    if(motion.matches)pool.getContext('2d',{willReadFrequently:true});
    const context=c=>c.getContext('2d',{alpha:false,willReadFrequently:motion.matches});
    let buf=document.createElement('canvas'),paint=context(buf);
    let spare,prepared,preparation;
    if(voyage){
      // Decode the three embedded subsets before the first change of hand.
      for(const face of ['Brush','Paint','Matrix'])document.fonts.load('36px '+face);
    }
    let seed=seedOf(D);
    let p5view, ready=false, current=0, sc=scenes[0], el=elements[0], view=state[0];
    let w=0,h=0, geometry, last=0, t=0, age=0, touched=-10, flying=null, ripple=null;
    let attraction=[.5,.5], drift=[.5,.5], jump=null;
    let over=false, preview=null, pull=0;
    const trail=[];
    const chart=()=>['hours','months','fleet'].includes(sc.art)&&sc.values.length>1;
    const loose = random(seed+121);
    const dust = Array.from({length:60},()=>[loose(),loose(),loose(),loose()]);
    elements[0].querySelector('h1').dataset.size=String([...sc.title].length);
    document.documentElement.dataset.world=world;

    // Keep short quotations and clock times intact, including after a page turns.
    const printed = new WeakMap();
    function typeset(node, text) {
      if(!node)return;
      if(printed.get(node)===text)return;
      const parts=text.split(/(「[^「」]{1,8}」|[0-2]\d:[0-5]\d|\d{1,2} 月 \d{1,2} 日)/g);
      node.replaceChildren(...parts.map((part,i)=>{
        if(i%2===0)return document.createTextNode(part);
        const term=document.createElement('span');
        term.className='term';term.textContent=part;
        return term;
      }));
      printed.set(node,text);
    }
    for(const paragraph of document.querySelectorAll('.letter-line,.portrait,.question,.persona-tagline')){
      typeset(paragraph,paragraph.textContent);
    }

    function refreshStory() {
      const {idx,flipped}=view;
      const button=el.querySelector('[data-explore]');
      if(!button)return;
      let title=sc.hero, unit=sc.unit, fact=flipped?sc.reveal:sc.fact, action=flipped?'翻回去':sc.action;
      const read=el.querySelector('.readout');
      const n=sc.values[idx];
      if(sc.art==='fleet'){
        if(read)read.textContent=sc.names[idx]+'　'+nf(n)+' 条';
      } else if(sc.art==='hours'){
        title=two(idx)+':00';
        unit='至 '+two(idx+1)+':00';
        read.textContent=nf(n)+' 条消息';
        const peak=sc.index;
        const max=sc.values[peak];
        fact=idx===peak ? sc.fact : (n===0?'这个时段没有记录到消息。':n===max?'这个时段也并列最多。':
          '比 '+two(peak)+' 点那个时段少 '+nf(max-n)+' 条消息。');
        action='换个时段';
      } else if(sc.art==='months'){
        title=sc.names[idx];
        read.textContent=nf(n)+' 条消息';
        const diff=sc.values[sc.index]-n;
        fact=idx===sc.index?sc.fact:diff?'比 '+sc.names[sc.index]+' 少 '+nf(diff)+' 条消息。':'这个月的消息数也并列最多。';
      } else if(sc.counter && flipped) {
        title=nf(sc.counter.count);unit='次';
      } else if(sc.art==='voices' && flipped) {
        title=sc.names[1];
      } else if((sc.id==='reply'||sc.id==='conversations') && flipped){
        title=nf(sc.values[1]-sc.values[0]);unit=sc.id==='reply'?'次收尾':'段只说一句';
      } else if(sc.id==='margin' && flipped){
        title=sc.names[1];
      } else if(['restart','encore','return'].includes(sc.id) && flipped){
        title=sc.names[1];
      } else if(sc.art==='lights' && flipped){
        title=nf(sc.values[1]); unit='轮完成';
      } else if(sc.art==='moon' && flipped){
        title=nf(sc.values[0]);unit='条消息';
      }
      const flips = {reply:sc.counter?'下一句，话锋一转':sc.values[0]===sc.values[1]?'每一次，都有下文':sc.values[0]?'也有停在这里的时候':'都停在了这里',
        conversations:'只有一条消息的对话',margin:'再翻回日常', restart:'同一句话，接上了',
        watch:'下一轮有了变化', aside:'这句话之后',return:'同一段对话的下一句'};
      const alternate=(sc.art==='hours'||sc.art==='months') && idx!==sc.index;
      const following=alternate ? (sc.art==='hours'?'这一小时':'这一月') : sc.title;
      el.querySelector('h2').textContent=flipped && flips[sc.id] ? flips[sc.id] : following;
      el.querySelector('.focus strong').textContent=title;
      el.querySelector('.focus span').textContent=unit;
      const word = /[\u3400-\u9fff]/.test(title);
      const focus=el.querySelector('.focus');
      focus.className='focus '+(word?'word':'digits');
      focus.dataset.size=String([...title].length);
      typeset(el.querySelector('.fact'),fact);
      const thought=el.querySelector('.thought');
      if(thought){
        const copy=flipped?sc.after:sc.line;
        typeset(thought,copy||'');
        thought.hidden=!copy||alternate;
      }
      button.querySelector('span').textContent=action;
      if(button.hasAttribute('aria-pressed'))button.setAttribute('aria-pressed',String(flipped));
    }

    function measure(page,element) {
      const copy=element.querySelector('.passage,.intro,.finale');
      const center=copy.classList.contains('passage') && !['hours','months','rift'].includes(page.art);
      const mobile=(w<=760||w/h<=.8) && !(w>h && h<=540);
      const copyTop=copy.offsetTop;
      let floor=copyTop+copy.offsetHeight;
      if(!mobile && center)floor-=copy.offsetHeight*.5;
      return {floor,copyTop};
    }

    function printPlate(ctx,i,space) {
      return plate(ctx,w,h,scenes[i],theme,world,{...space,seed:seed+i*43,
        effect:D.script.poem.effect,boat:voyage&&D.script.poem.traveller==='junk'});
    }

    // A single reusable sheet, in the current reading direction. Never keep
    // a stack of retina-sized canvases. Live text and chart selections are
    // checked again at the cut. The prepared sheet is never on the stage.
    function prepare(){
      clearTimeout(preparation);
      const i=current+(direction||1);
      if(!scenes[i])return;
      preparation=setTimeout(()=>{
        if(document.hidden || modal.open || !ready || i===current)return;
        const leaf=elements[i];
        if(!leaf.hidden || !leaf.inert)return;
        // The visible paper, controls, fonts and accessibility tree stay put.
        let space;
        try{
          leaf.classList.add('measuring');
          space=measure(scenes[i],leaf);
        }finally{
          leaf.classList.remove('measuring');
        }
        if(!spare)spare=document.createElement('canvas');
        if(spare.width!==buf.width)spare.width=buf.width;
        if(spare.height!==buf.height)spare.height=buf.height;
        const ctx=context(spare);
        ctx.setTransform(spare.width/w,0,0,spare.height/h,0,0);
        prepared=null;
        const box=printPlate(ctx,i,space);
        prepared={i,...space,box};
      },138);
    }

    function reprint() {
      if(!ready)return;
      const space=measure(sc,el);
      if(prepared && prepared.i===current && prepared.floor===space.floor && prepared.copyTop===space.copyTop){
        [buf,spare]=[spare,buf];paint=context(buf);
        geometry=prepared.box;
        prepared=null;
      }else geometry=printPlate(paint,current,space);
      if(voyage)prepare();
      const lightFoot=['cover','hours','months','rift','lights','moon','voices'].includes(sc.art);
      document.body.dataset.foot=lightFoot?'light':'paper';
      if(voyage){
        const {poem}=D.script;
        pool.dataset.medium=sc.medium;
        pool.dataset.traveller=poem.traveller;
        pool.dataset.poem=poem.id;
        if(sc.art==='cover'){
          const verse=el.querySelector('.poem');
          verse.title=poem.couplet;
          verse.setAttribute('aria-label',poem.name+'。'+poem.couplet+'画中有'+poem.subject+'。');
          verseButton.title=verseIndex+1<history.length?'下一首':'换首诗，换个同行的意象';
        }
      }
    }

    const verseButton=document.querySelector('#verse-next'), verseBack=document.querySelector('#verse-back');
    const history=[{entry:D.script.poem,world}];
    let verseIndex=0, bag=null;
    function pick() {
      if(!bag?.length){
        bag=bag===null ? library.filter(v=>v.id!==D.script.poem.id) : library.slice();
        for(let i=bag.length-1;i>0;i--){
          const n=Math.floor(Math.random()*(i+1));
          [bag[i],bag[n]]=[bag[n],bag[i]];
        }
        const k=bag.length-1;
        if(k>0 && bag[k].id===D.script.poem.id) [bag[0],bag[k]]=[bag[k],bag[0]];
      }
      return bag.pop();
    }
    function changePoem(step) {
      if(current!==0||!ready||modal.open)return;
      if(step<0 && !verseIndex)return;
      if(step>0 && verseIndex+1===history.length) {
        const entry=pick();
        history.push({entry,world:entry.world});
      }
      verseIndex+=step;
      if(history.length>library.length+1){history.shift();verseIndex--;}
      const next=history[verseIndex], poem=next.entry, old=geometry;
      D.script.poem=poem;
      world=D.script.world=next.world;
      Object.assign(theme,themes[world]);
      Theatre.applyTheme(theme);
      document.documentElement.dataset.world=world;
      seed=seedOf(D);
      snap=Boolean(voyage);prepared=null;
      const aside=el.querySelector('.poem');
      aside.querySelector('span').textContent=poem.excerpt;
      aside.querySelector('small').textContent=poem.author.split('·').at(-1).trim()+'《'+poem.name+'》';
      verseBack.hidden=verseIndex===0;
      verseButton.title=verseIndex+1<history.length?'下一首':'随机换首诗并重新着色';
      reprint();
      if(!motion.matches && !voyage) {
        cam.capture(pool,'match-cut',step,old,geometry);
        aside.animate([{opacity:0,translate:'0 -10px'},{opacity:1,translate:'0 0'}],
          {id:'turn',duration:670,easing:'ease-out'});
        age=0;
      }
      Score.drop((verseIndex+1)%7);
      redraw();
    }
    verseButton.onclick=()=>changePoem(1);
    verseBack.onclick=()=>changePoem(-1);

    function viewport(p,initial) {
      prepared=null;
      w=max(1,innerWidth);h=max(1,innerHeight);
      const d=min(devicePixelRatio||1,2,max(1,Math.sqrt(3700000/(w*h))));
      if(initial) p.createCanvas(w,h,p.P2D,pool);
      else p.resizeCanvas(w,h,true);
      pool.id='pool';
      p.pixelDensity(d);
      buf.width=pool.width;buf.height=pool.height;
      paint.setTransform(buf.width/w,0,0,buf.height/h,0,0);
      lead.resize(pool);cam.cancel();jump=null;flying=null;ready=true;
      reprint();
    }
    function redraw() {
      if(ready && (motion.matches||voyage))p5view.redraw();
    }
    function restore() {
      if(preview===null)return;
      const old=view.idx;
      view.idx=preview;preview=null;
      if(old!==view.idx) {
        jump={from:geometry.marks[old],at:t};
        refreshStory();
        if(el.querySelector('.passage').offsetTop+el.querySelector('.passage').offsetHeight>geometry.floor+1
          && ['hours','months'].includes(sc.art))reprint();
      }
      el.removeAttribute('data-preview');
      redraw();
    }
    function leave() {
      over=false;restore();
    }
    function use(index,dir=1) {
      const many=chart();
      preview=null;el.removeAttribute('data-preview');
      const old=view.idx;
      if(many){
        const n=sc.values.length;
        view.idx=(index==null?(view.idx+dir+n)%n:index);
        const points=geometry.marks;
        if(points[old]&&points[view.idx])jump={from:points[old],at:t};
        el.dataset.picked=String(view.idx);
      } else {
        view.flipped=!view.flipped;
      }
      view.used=true;
      const box=el.querySelector('.passage');
      const oldH=box.offsetHeight;
      touched=t;refreshStory();
      if(box.offsetHeight!==oldH && (geometry.mobile||sc.art==='rift'||sc.art==='hours'||sc.art==='months'))reprint();
      if(!motion.matches){
        for(const item of el.querySelectorAll('.focus strong,.fact,.readout')){
          item.animate([{opacity:.25,translate:'0 6px'},{opacity:1,translate:'0 0'}],
            {id:'turn',duration:380,easing:'ease-out'});
        }
      }
      if(sc.art==='rift') Score.echo?.();
      else Score.drop(view.idx%7);
      redraw();
    }
    elements.forEach((s,i)=>{
      const btn=s.querySelector('[data-explore]');
      if(!btn)return;
      btn.addEventListener('click',()=>{if(i===current)use();});
    });
    window.addEventListener('keydown',e=>{
      if(modal.open||e.ctrlKey||e.altKey||e.metaKey||!el.querySelector('[data-explore]'))return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();use(null,e.key==='ArrowLeft'?-1:1);
      }
    });
    const note=document.querySelector('#last-note');
    const openNote=document.querySelector('#open-note'), closeNote=document.querySelector('#close-note');
    function setNote(open,interactive=true){
      if(!note || modal.open || current!==scenes.length-1)return;
      note.hidden=!open;
      const before=el.querySelector('.closing');
      before.hidden=open;
      openNote.setAttribute('aria-expanded',String(open));
      const box=el.querySelector('.finale');
      box.classList.toggle('reading-letter',open);
      reprint();
      if(interactive){
        (open?closeNote:openNote).focus({preventScroll:true});
        if(!motion.matches){
          (open?note:before).animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'0 0'}],
            {id:'turn',duration:480,easing:'ease-out'});
        }
        redraw();
      }
    }
    if(note){
      openNote.onclick=()=>setNote(true);
      closeNote.onclick=()=>setNote(false);
      window.addEventListener('keydown',e=>{
        if(e.key==='Escape' && !modal.open && !note.hidden)setNote(false);
      });
    }
    function focusPoint() {
      const {x,y,r,marks,lineY}=geometry;
      if(sc.art==='coda'||sc.art==='cover'){
        const anchor=sc.art==='coda'&&note&&!note.hidden?'[data-note-pin]':'[data-anchor]';
        return Mineral.anchorOf(anchor,[x,y]).slice(0,2);
      }
      if(['fleet','hours','months'].includes(sc.art)){
        const pin=marks[view.idx]||[x,y];
        if(preview===null && jump && !motion.matches && t-jump.at<.55){
          const u=ease((t-jump.at)/.55);
          return [lerp(jump.from[0],pin[0],u),lerp(jump.from[1],pin[1],u)-.09*r*sin(u*PI)];
        }
        return pin;
      }
      if(sc.art==='orbit')return geometry.orbit(view.flipped?.82:.32,view.flipped?1:0);
      if(sc.art==='curl'){
        const [ax,ay]=geometry.center;
        const v=view.flipped?(sc.counter?.266:.90):.11;
        return [ax+r*1.128*cos(v*tau),ay+r*1.128*sin(v*tau)];
      }
      if(sc.art==='rift'){
        const end=view.flipped?.975:.035;
        return marks[Math.floor(end*marks.length)]||[x,y];
      }
      if(sc.art==='voices')return geometry.orbit(view.flipped?1:0,view.flipped?.78:.364,1.28);
      if(sc.art==='moon') return [x,lineY+.14*r];
      if(sc.art==='lights')return [x+(view.flipped?.5:-.42)*r,lineY-.13*r];
      if(sc.art==='petals'||sc.art==='leaves'){
        const visible=marks.filter(([a,b])=>a>w*.055 && a<w*.92 && b>h*.128 && b<h*.865);
        return visible[view.flipped?visible.length-1:0] || [w*.15,h*.63];
      }
      return [x,y];
    }

    function enter(id,i,dir) {
      leave();trail.length=0;pull=0;
      const prior=geometry, mode=({curl:'match-cut',rift:'crane-rise',lights:'tilt-up',moon:'iris-frame',
        cover:'pull-out',coda:'pull-out',fleet:'dolly-pan',hours:'tilt-up',petals:'iris-frame'})[scenes[i].art]||'zoom-dive';
      current=i;sc=scenes[i];el=elements[i];view=state[i];
      const first=lead.pos;
      direction=dir;flip=Number(view.flipped);
      snap=Boolean(voyage);
      age=0;touched=-10;ripple=null;jump=null;drift=attraction=[.5,.5];
      rail.dataset.count=two(i+1);
      if(note && !note.hidden && sc.art==='coda')setNote(false,false);
      refreshStory();
      if(!ready)return mode;
      reprint();
      if(dir && !motion.matches && prior && !voyage){
        cam.capture(pool,mode,dir,prior,geometry);
        flying=first[0]!=null?first:null;
      } else {cam.cancel();flying=null;}
      redraw();
      return mode;
    }

    function breathe(g) {
      const {x,y,r,p,marks=[],lineY,mobile}=geometry;
      const still=motion.matches, a=still?7:age, z=still?3:t;
      const settle=still?1:ease((a-.17)/1.12);
      const reacted=still?1:ease((t-touched)/1.35);
      const arc=ease(min(a*1.1, 1));
      const art=sc.art;
      const px=drift[0]*w, py=drift[1]*h;
      if(art==='cover'||art==='coda'){
        // Engraved contours bob on a slow swell. Local displacement follows the pointer.
        if(geometry.crest){
          const shape=geometry.crest, near=geometry.water;
          const cursor=clamp((py/h-.1)*1.8)*pull;
          for(let j=0;j<10;j++){
            const edge=j<6?shape:near;
            const nodes=[];
            for(let i=0;i<=104;i++){
              const f=i/104;
              const wave=sin(f*12-z*.91+j*.24)+.63*sin(f*22+z*.54+j*.4);
              const power=Math.exp(-pow((f-drift[0])*6.3,2))*cursor;
              const d= h*(edge(f)+.014*(j%6)+.0085*wave+.021-.039*power);
              nodes.push([f*w,d]);
            }
            filament(g,nodes,rgba(j===2||j===6?brass:cream,.29+.1*sin(j*3+z*.54)),j%3===0?1.23:.63);
            if(j===2||j===6){
              const f=(.77+j*.13+z*.042)%1;
              const q=f*(nodes.length-1), a=Math.floor(q);
              const y0=lerp(nodes[a][1],nodes[a+1][1],q-a);
              if(y0<h)light(g,f*w,y0,2.7,brass);
            }
          }
        }else if(world==='bloom'){
          const wind=(drift[0]-.5)*pull;
          for(let j=0;j<18;j++){
            const f=(z*(.045+j*.0009)+j*.427)%1;
            const u=.66+.28*sin(j*75+f*1.58)+.12*wind*sin(f*PI);
            const v=mobile?.52+.49*f:.13+.85*f;
            g.save();g.translate(w*u,h*v);g.rotate(f*tau+j*5.33+wind);
            g.scale(.26+.72*abs(cos(z*.82+j)),1);
            g.fillStyle=rgba(j%4?p.sun:p.base,sin(f*PI)*.77);
            g.beginPath();g.ellipse(0,0,max(1.5,r*.0074),max(3,r*.021),.23,0,tau);
            g.fill();g.restore();
          }
        }
        const count=note&&!note.hidden?0:state.filter(q=>q.used).length;
        const effect=D.script.poem.effect;
        if(art==='cover' && ['rain','snow','stars','petals'].includes(effect)) {
          for(let j=0;j<dust.length;j++){
            const [u,v,k,q]=dust[j];
            const star=effect==='stars', snow=effect==='snow', rain=effect==='rain';
            if(!snow&&!rain&&!star&&j>24)break;
            const span=mobile?.44:.72;
            const f=star?v:(v+z*(rain?.39:.043)*(1+q))%1;
            const wind=sin(f*4.7+j)+pull*(drift[0]-.5)*2;
            const dx=(mobile?u:.5+u*.48)+(rain?-.055*f:star?0:.048*wind);
            const dy=(mobile?.46:.12)+f*span;
            const xi=dx*w,yi=dy*h;
            if(yi<geometry.floor+6&&mobile)continue;
            const alpha=sin(f*PI)*(.35+.4*k);
            if(rain){
              line(g,xi,yi,xi+.004*w,yi-.032*h,rgba(p.base,alpha*.75),.87);
            }else if(star){
              const a=.36+.54*(.5+.5*sin(z*1.47+j*1.41));
              const size=1.1+q*2.3;
              line(g,xi-size,yi,xi+size,yi,rgba(brass,a),.99);
              line(g,xi,yi-size*1.42,xi,yi+size*1.42,rgba(brass,a),.86);
            }else if(snow){
              disc(g,xi,yi,1.12+2*q,rgba(yi<h*.61?p.base:cream,alpha));
            }else{
              g.save();g.translate(xi,yi);g.rotate(j*16+z*.48);
              g.fillStyle=rgba(p.sun,alpha);g.beginPath();g.ellipse(0,0,2,5,0,0,tau);g.fill();g.restore();
            }
          }
        }
        if(!voyage && world!=='bloom'){
          for(let j=0;j<(art==='coda'?count:effect==='flight'?10:effect==='rain'?0:5);j++){
            const k=j/6, wind=sin(.37*z+j*.83), d=geometry.crest;
            const u=(art==='coda'?.072+.105*k:.53+.036*j)+.012*sin(z*.24+j*.61);
            const py=art==='coda'?h*(.77-.13*k):h*min(d(u)-.094-.04*wind,mobile?.62:.55);
            sail(g,u*w,py, max(4,min(w,h)*(.006+.004*(j%3))),-.28+.18*wind,art==='coda'?p.main:p.deep);
          }
        }
      } else if(art==='curl'){
        const [ox,oy]=geometry.center;
        const on=view.flipped;
        const selected=on&&sc.counter ? marks.filter(m=>m[2]).slice(0,sc.counter.count) : marks.filter(p=>p[2]!==on);
        for(let j=0;j<selected.length*min(settle,reacted);j++){
          const [xx,yy]=selected[j];
          disc(g,xx,yy,max(.36,r*.0062+sin(z*.65+j*.21)*.32),on?p.accent:p.shadow);
        }
        for(let j=0;j<25;j++){
          const u=(j/25+z*.024)%1;
          const [dx,dy]=geometry.spiral(u,.26*sin(j*55));
          disc(g,ox+r*dx,oy+r*dy,(1.14+j%3*.52)*sin(u*PI),j%4?cream:brass);
        }
      } else if(art==='orbit'){
        for(let n=0;n<2;n++){
          for(let j=0;j<14;j++){
            const f=(z*.071+n*.5+j*.011)%1, q=1-j/14;
            const [u,v]=geometry.orbit(f,n);
            disc(g,u,v,(.002+.009*q)*r,rgba(n?cream:brass,.3+.65*q));
          }
        }
      } else if(art==='fleet'||art==='leaves'){
        const pin=marks[view.idx];
        if(pin && art==='fleet'){
          const end=focusPoint();
          if(preview!==null){
            // Pull a gold thread from the hinge along the highlighted rib.
            const dx=pin[0]-x,dy=pin[1]-y;
            for(let i=0;i<7;i++){
              const u=(z*.33+i/7)%1;
              const k=sin(u*PI);
              const x1=x+dx*u,y1=y+dy*u;
              spot(g,x1,y1,r*.145,r*.145,brass,.33*k);
              disc(g,x1,y1,1.12+2.28*k,cream);
            }
            line(g,x,y,...pin,rgba(brass,.8),3.7);
          }
          g.save();g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(lerp(x,end[0],.43),lerp(y,end[1],.62),...end);
          g.strokeStyle=rgba(cream,.86);g.lineWidth=1.7;g.stroke();
          ring(g,pin[0],pin[1],max(10,.052*r),p.accent,1.15);
          g.restore();
        } else {
          for(let j=0;j<marks.length*settle;j++){
            const [xx,yy]=marks[j];disc(g,xx,yy,(1.7+sin(z*.7+j*.37)*.7),p.accent);
          }
        }
      } else if(art==='hours'||art==='months'){
        const [px,py]=focusPoint();
        g.save();
        if(preview!==null) {
          // Only the halo eases. The selected sample always matches the type above.
          const strip=max(10,min(w*.022,26));
          g.fillStyle=Printmaking.gradient(g,px-strip,0,px+strip,0,[
            [0,rgba(cream,0)],[.5,rgba(cream,.36)],[1,rgba(cream,0)]
          ]);
          g.fillRect(px-strip,py,strip*2,h*.90-py);
          line(g,px,py,px,h*(geometry.short?.81:.868),cream,1.45);
        }
        g.setLineDash([2,4]);
        line(g,px,py-r*.5,px,h*(geometry.short?.81:.868),rgba(cream,.93),1.17);g.restore();
        ring(g,px,py,10+.91*sin(z),p.accent,1);
        disc(g,px,py,7,cream);
        disc(g,px,py,4,p.accent);
      } else if(art==='petals'){
        const burst=1-reacted;
        for(let j=0;j<marks.length;j++){
          const [a,b]=marks[j], side=a<w*.5?0:w;
          const strength=clamp(1-hypot(px-a,py-b)/(r*1.3))*pull;
          const u=.9+.07*sin(z*.87+j*1.18)-burst*.53;
          const v=lerp(side,a,u)+strength*(px-a)*.23;
          const q=b+.008*r*cos(z+j)+strength*(py-b)*.29;
          spot(g,v,q,r*.13,r*.13,brass,.16+strength*.3);
          disc(g,v,q,1.56+strength*2.7,brass);
        }
      } else if(art==='rift'){
        const k=view.flipped?reacted: (still?1:ease((a-.6)/2.1));
        const path=marks.slice(0,Math.ceil(k*marks.length));
        filament(g,path,rgba(cream,.92),1.15);
        for(let i=0;i<path.length;i++){
          const [xx,yy]=path[i];
          const bowed=yy-22*pull*Math.exp(-pow((xx-px)/(w*.09),2));
          if(Math.abs(bowed-yy)>.8){
            line(g,xx,yy,xx,bowed,rgba(brass,.78),.93);disc(g,xx,bowed,2.4,cream);
          }
          disc(g,xx,yy,(1.45+sin(z*.8-i*.16)*.6),brass);
          line(g,xx,yy,xx,yy+(h*.03+.02*h*sin(i*.159))*(view.flipped?1:.47),rgba(cream,.52),.78);
        }
        if(path.length)light(g,...path.at(-1),4.2,brass);
      } else if(art==='voices'){
        for(let j=0;j<2;j++){
          const active=Boolean(j)===view.flipped, shade=j?'#acf8ef':'#ffd980';
          const power=active?.48+.52*min(settle,reacted):.18;
          const points=geometry.points[j];
          for(let i=0;i<points.length;i++){
            const [a,b]=points[i];
            const lift=clamp(1-hypot(px-a,py-b)/(r*.59))*pull;
            const angle=i*.73+j;
            const shift=.007*r*sin(z+angle);
            const cx=a+shift+lift*(px-a)*.32;
            const cy=b+lift*(py-b)*.48;
            const bright=.7+.3*sin(i*.7+j+z*1.8);
            if(lift>.13)line(g,a,b,cx,cy,rgba(shade,lift*.66),.87);
            disc(g,cx,cy,(.86+r*.004)*bright*(1+lift*1.9),rgba(shade,power));
            if(i%5===0||lift>.2)spot(g,cx,cy,10+lift*8,10+lift*8,shade,power*bright*.32);
          }
          const [u,v]=geometry.centres[j];
          spot(g,u,v,r*.39,r*.39,shade,power*.23);
          const progress=z*(j?.084:-.062)+.088*pull*(drift[0]-.5)+.22*j;
          for(let i=0;i<16;i++){
            const [a,b]=geometry.orbit(j,progress+(j?-1:1)*i*.005,1.07);
            const k=(1-i/16);
            disc(g,a,b,k*(2+r*.007),rgba(cream,power*k));
          }
        }
      } else if(art==='moon'||art==='lights'){
        const moon=art==='moon';
        const k=view.flipped?reacted: (still?1:ease((a-.21)/2.42));
        const spark=moon?marks.length:min(120,sc.values[1]);
        for(let j=0;j<marks.length;j++){
          const [px,py]=marks[j];
          const wave=sin(z*.7+j*.47);
          if(moon){
            if(j+1<=Math.ceil(k*marks.length))light(g,px,py,(.0094*r+1.25)*(.78+.21*wave),brass);
          } else {
            const q = ((z*.145+j*.17)%1);
            const fall = q*q;
            const breeze=pull*(drift[0]-.5)*.47;
            const xx=px+r*(-.14+breeze)*fall, yy=lerp(py,lineY,fall);
            if(fall>.75) {
              g.beginPath();g.ellipse(xx,lineY,r*(fall-.74)*.28,r*(fall-.74)*.05,0,0,tau);
              g.strokeStyle=rgba(cream,(1-fall)*2.1);g.lineWidth=.81;g.stroke();
            }
            line(g,xx,yy,xx+r*(.019-.13*breeze),yy-.08*r,rgba('#a1dbef',.35+.15*wave),1.14);
            disc(g,xx,yy,1.5,'#d0f4ff');
          }
        }
        for(let j=0;j<spark*k;j++){
          const u=(j+.5)/spark, wave=sin(z*.72+j*1.7);
          const px=x+(u-.5)*r*(moon?.73:2)+pull*(drift[0]-.5)*r*.26;
          const py=lineY+r*((moon?.035:-.10)+.056*sin(u*2.5*PI)+.018*wave);
          if(!moon){
            const size=r*.018+1.43+.82*wave;
            spot(g,px,py,6*size,6*size,'#ffb539',.53);
            sail(g,px,py,2.24*size,-.25+.06*wave,cream);
          }
          for(let v=0;v<6;v++){
            const d=py+r*(.076+v*.026+.008*wave);
            const xx=px+r*.022*sin(z*.65+v*17.3+j*12);
            line(g,xx-r*.023,d,xx+r*.02,d,rgba(brass,.76-v*.112),1.6-v*.18);
          }
        }
      }
      if(!still && pull>.015 && !cam.active) {
        // A broken gold line follows the hand. It lives below the text and does
        // not replace the native cursor or the selected data point.
        const nib=chart()?focusPoint():[px,py];
        if(over && (!chart() || !trail.length || trail.at(-1)[0]!==nib[0] || trail.at(-1)[1]!==nib[1]))trail.push([...nib,z]);
        while(trail.length&&trail[0][2]<z-.42)trail.shift();
        const tip=nib;
        const tone=p.night?brass:p.accent;
        if(trail.length>1){
          for(let j=1;j<trail.length;j++){
            const f=j/trail.length,pt=trail[j-1],q=trail[j];
            line(g,pt[0],pt[1],q[0],q[1],rgba(j%5?tone:brass,pull*f*.63),.55+2.55*f);
          }
        }
        const size=min(w,h);
        spot(g,tip[0],tip[1],size*.142,size*.142,brass,pull*.28);
        if(!chart()){
          ring(g,px,py,11+sin(z*2)*2,rgba(tone,pull*.76),1.08,-z*.74,-z*.74+4.8);
          disc(g,px,py,2.9,rgba(tone,pull*.9));
        }
        if(art==='curl'||art==='orbit'||art==='petals'||art==='leaves'||(world==='bloom'&&art==='cover')){
          for(const q of marks){
            const rate=clamp(1-hypot(q[0]-px,q[1]-py)/(.75*r));
            if(rate>.03){
              const u=pull*rate;
              const pt=[lerp(q[0],px,.38*u),lerp(q[1],py,.38*u)];
              line(g,q[0],q[1],...pt,rgba(brass,.87*u),.9+u);
              disc(g,...pt,1.4+3.6*u,rgba(p.accent,u));
              ring(g,...pt,3.8+10*u,rgba(brass,u),1);
            }
          }
        }
      }
      // All specks use the same unsteady breeze and near-pointer displacement.
      for(const [u,v,b,k] of dust){
        const shift=sin(z*.31+k*tau)*.027;
        let dx=w*(u+shift*.46), dy=h*(v+shift*.78+.018*sin(z*.36+u*tau));
        if(mobile && dy<geometry.floor+8)continue;
        if(!mobile && abs(dx-x)>.26*w && sc.art!=='coda')continue;
        const dist=hypot(dx-drift[0]*w,dy-drift[1]*h)/max(1,min(w,h));
        const away=pull*.11*pow(max(0,1-dist*3),2);
        dx+=(dx-drift[0]*w)*away;
        dy+=(dy-drift[1]*h)*away;
        disc(g,dx,dy,(b*.92+.59)*arc,rgba(b>.6?brass:cream,.32+.38*k));
      }
      if(ripple && !still){
        const u=clamp((t-ripple.at)/1.26);
        if(u===1)ripple=null;
        else for(let i=0;i<3;i++){
          const rad=pow(max(0,u-i*.09),.71)*min(w,h)*.15;
          if(rad>0)ring(g,ripple.x,ripple.y,rad,rgba(i===1?cream:p.accent,(1-u)*.71),1.15);
        }
      }
    }

    function frame(p) {
      if(!ready || !geometry || ((modal.open || document.hidden) && !motion.matches))return;
      const now=performance.now(), still=motion.matches;
      const dt=still?0:clamp((now-last)*.001,0,.064);
      last=now;t+=dt;age+=dt;
      drift=drift.map((v,i)=>lerp(v,attraction[i],1-Math.exp(-dt*12.2)));
      pull=still?0:lerp(pull,over?1:0,1-Math.exp(-dt*7.5));
      const g=p.drawingContext;
      const focus=focusPoint();
      g.save();g.drawImage(buf,0,0,w,h);breathe(g);
      if(voyage){
        flip=still?Number(view.flipped):lerp(flip,Number(view.flipped),1-Math.exp(-dt*6.5));
        const [u,v,size]=voyage.draw(g,w,h,sc,geometry,D.script.poem,{
          t:still?0:t,age,dir:direction,dx:pull*(drift[0]-.5)*2,dy:pull*(drift[1]-.5)*2,
          idx:view.idx,flip,focus,still
        });
        const position=[u,v,size].map(Math.round).join(',');
        if(pool.dataset.position!==position)pool.dataset.position=position;
      }else if(!still)cam.render(g,w,h);
      g.restore();
      const pt=focus.slice(0,2);
      if(pull>.02 && !cam.active && !still) {
        const free=!chart() && !['cover','coda'].includes(sc.art);
        if(free){
          const u=drift[0]*w, v=drift[1]*h;
          pt[0]=lerp(pt[0],u,pull*.83);pt[1]=lerp(pt[1],v,pull*.83);
        }
      }
      const atText=sc.art==='cover'||sc.art==='coda';
      if(!atText && !still && sc.art!=='hours' && sc.art!=='months'){
        pt[0]+=2.35*sin(t*.85);pt[1]+=3.5*cos(t*.71);
      }
      if(flying && !still){
        const k=ease(age/.85);
        pt[0]=lerp(flying[0],pt[0],k);pt[1]=lerp(flying[1],pt[1],k)-h*.105*sin(k*PI);
        if(k===1)flying=null;
      }
      // Do not drag the last plate's halo through the new page's text.
      lead.step([...pt,cam.active?17:10],snap?0:dt,still||snap,(l,st)=>{
        const color=geometry.p.accent;
        const size=atText?(sc.art==='cover'?min(w,h)*.0082:min(w,h)*.008):min(w,h)*.0068;
        if(st.trail.length>1 && st.speed>14){
          const trail=st.trail.slice(-26);
          for(let i=1;i<trail.length;i++){
            const [x0,y0]=trail[i-1], [x1,y1]=trail[i], f=i/trail.length;
            line(l,x0,y0,x1,y1,rgba(color,.76*f*f),max(.5,size*f*.91));
          }
        }
        if(atText && !cam.active && !flying){
          disc(l,st.x,st.y,max(2,size*.64),color);
        } else {
          light(l,st.x,st.y,max(3.7,size+.53*sin(t)),color,sc.mood==='night');
          if(st.speed>35)sail(l,st.x,st.y,1.85*size,st.angle,cream);
        }
      });
      snap=false;
      if(pool.dataset.ready!==sc.id)pool.dataset.ready=sc.id;
    }
    function pointer(x,y,tap) {
      if(!ready||!geometry||modal.open)return;
      const {marks=[],mobile,floor}=geometry;
      const text=el.querySelector('.passage,.intro,.finale').getBoundingClientRect();
      const inside=x>=text.left-5&&x<=text.right+5&&y>=text.top-4&&y<=text.bottom+4;
      if((inside && !['hours','months'].includes(sc.art)) || (mobile&&sc.art!=='cover'&&sc.art!=='coda'&&
          (sc.art==='curl'?y>text.top:y<floor))){
        leave();return;
      }
      const was=over;
      attraction=[x/w,y/h];
      if(!tap){
        if(!was)drift=attraction.slice();
        over=true;
      }else if(!motion.matches){
        ripple={x,y,at:t};
      }
      if(!el.querySelector('[data-explore]'))return;
      if(chart() && marks.length){
        if(inside){leave();return;}
        if(sc.art!=='fleet'){
          const lower=h*.93, upper=Math.min(...marks.map(q=>q[1]))-geometry.r*.85;
          if(y<upper || y>lower || x<marks[0][0]-w*.045 || x>marks.at(-1)[0]+w*.045){
            leave();return;
          }
        }
        const nearest=marks.reduce((best,pt,i)=>{
          const d=sc.art==='fleet'?hypot(x-pt[0],y-pt[1]):abs(x-pt[0]);
          return d<best[0]?[d,i]:best;
        },[Infinity,0]);
        const [distance,index]=nearest;
        if(sc.art==='fleet' && distance>geometry.r*.88){leave();return;}
        if(tap){use(index);return;}
        if(preview!==null && index===view.idx)return;
        if(preview===null)preview=view.idx;
        el.dataset.preview=String(index);
        jump=null;
        if(index!==view.idx){view.idx=index;refreshStory();}
        redraw();
      }else if(tap)use();
    }
    new p5(p=>{
      p5view=p;
      p.setup=()=>{
        viewport(p,true);p.frameRate(48);
        if(motion.matches)p.noLoop();
        motion.addEventListener('change',()=>{
          cam.cancel();flying=jump=ripple=null;age=8;last=performance.now();
          if(motion.matches){p.noLoop();p.redraw();}else p.loop();
        });
        document.fonts.ready.then(()=>{reprint();redraw();});
      };
      p.windowResized=()=>{viewport(p,false);redraw();};
      p.draw=()=>frame(p);
    });
    return {enter,pointer,leave};
  }

  function paintBrush(g,pts) {
    if(!pts?.length)return;
    g.save();
    const ink=Theatre.data.script.theme.accent;
    if(pts.length>1){
      filament(g,pts,rgba(cream,.6),11);
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i], k=i/pts.length;
        const wide=1.6+7*pow(sin(PI*k),.66);
        line(g,...a,...b,rgba(ink,.93),wide);
        line(g,a[0],a[1]+6,b[0],b[1]+6,rgba(brass,.93),1.4);
      }
    }
    disc(g,...pts.at(-1),6,ink);
    g.restore();
  }
  function renderCard(out,withStats,brushPoints,persona,D) {
    const g=out.getContext('2d',{alpha:false,willReadFrequently:true});
    const W=1080,H=1620, {world,theme,poem,ending}=D.script;
    const serif='Silk,"Songti SC","Noto Serif CJK SC",serif', latin='Cut,Georgia,serif';
    const sans='"PingFang SC","Microsoft YaHei",sans-serif';
    const k=persona.keyword;
    const color=theme.ink;
    const text=(s,x,y,size,f,col=color,align='left',limit=920)=>{
      g.font='400 '+size+'px '+f;g.fillStyle=col;g.textAlign=align;g.textBaseline='alphabetic';
      g.fillText(s,x,y,limit);
    };
    g.save();g.fillStyle=theme.paper;g.fillRect(0,0,W,H);
    const cover=D.script.scenes[0];
    const box=plate(g,W,H,cover,theme,world,{portrait:true,poster:true,seed:seedOf(D),effect:poem.effect,boat:poem.traveller==='junk'});
    if(D.script.edition==='multiverse')Voyage.poster(g,W,H,cover,box,poem);
    text(String(D.year),82,122,60,latin);
    g.strokeStyle=color;g.lineWidth=.75;g.strokeText(String(D.year),82,122);
    line(g,247,99,314,99,theme.accent,2);
    text('我和 AI 的这一年',342,111,30,serif);
    text('年度回声',998,111,27,serif,theme.ink,'right');
    line(g,82,164,998,164,rgba(theme.main,.35),1.6);
    text('我 的 年 度 关 键 字',84,249,27,sans,theme.accent);
    const fs=k.length===1?314:229;
    text(k,66,554,fs,serif,theme.main);
    ring(g,82+fs*k.length+19,519,16,theme.accent,3.4);
    disc(g,82+fs*k.length+19,519,7,theme.accent);
    ending.forEach((s,i)=>text(s,85,666+i*68,44,serif,theme.ink,'left',625));
    g.save();
    const quote=[...poem.excerpt];
    quote.forEach((s,i)=>text(s,966,258+i*42,32,serif,theme.ink,'center'));
    line(g,969,275+quote.length*42,969,333+quote.length*42,theme.accent,2);
    g.restore();
    if(withStats){
      const summary=persona.stats.map(([n,noun])=>nf(n)+' '+noun).join('   ·   ');
      text(summary,82,1528,32,sans,cream);
    } else {
      text(poem.author+'　《'+poem.name+'》',82,1528,31,serif,cream);
    }
    paintBrush(g,brushPoints);
    g.restore();
  }
  return {mount,paintBrush,renderCard};
})();
