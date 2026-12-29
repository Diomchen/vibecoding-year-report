/* A medium owns the entire sheet. Its type, stock and illustration share
   inks, while the original layout still supplies the data and live anchors. */
const Impressions = (() => {
  const {sin,cos,abs,hypot,min,max,round,floor}=Math;
  const {gradient,clamp,disc,line,rgba,mix}=Printmaking;
  const cream='#fff8df';

  const sets={
    // stock, text, display, mark, deep, shadow, base, bright, pale, sun
    paper:    ['#ac281e','#fff3d8','#ffeac1','#ffce85','#64211b','#972616','#f0c38c','#fff2cb','#fff9eb','#fc642d'],
    geometry: ['#edece4','#191f2a','#1647b8','#c13920','#192433','#143aa3','#184ec2','#e5a329','#192433','#e24a2c'],
    ascii:    ['#091b20','#d2f7df','#a3ffd3','#ffaa77','#89ffcc','#3ea085','#57d39d','#7df4c2','#d4ffe2','#ff975c'],
    oil:      ['#f3e6c4','#302f34','#284468','#983c29','#162e48','#244c61','#327375','#89a367','#edd485','#f57831'],
    comic:    ['#151729','#fff5de','#ffd246','#ffcc42','#101327','#152343','#284b86','#f56638','#fff1ca','#ef532a'],
    wash:     ['#f9f1ed','#503643','#893952','#a5413c','#40182f','#8e3761','#d66f84','#e9a98a','#f5d1bd','#dc4d32'],
    ink:      ['#161b21','#f1e9d7','#f9efd2','#ffc496','#0f1418','#343e45','#4f6168','#8fa19a','#c8cfbf','#e36033'],
    wood:     ['#e9dfbc','#292b22','#263c32','#9e3320','#122720','#233a34','#385549','#7c8858','#dad197','#bd421d']
  };
  function palette(m,p){
    if(!sets[m])return p;
    const [paper,ink,main,accent,deep,shadow,base,bright,pale,sun]=sets[m];
    return {paper,ink,main,accent,deep,shadow,base,bright,pale,sun,night:['ascii','comic','ink'].includes(m)};
  }
  function typeset(sc){
    const m=sc.medium, p=palette(m,{});
    document.body.dataset.medium=m;
    if(!sets[m])return;
    const ink={sheet:p.paper,text:p.ink,display:p.main,spot:p.accent,muted:mix(p.ink,p.paper,.19)};
    for(const [name,value] of Object.entries(ink)){
      document.body.style.setProperty('--v-'+name,value);
    }
    document.querySelector('meta[name="theme-color"]').content=p.paper;
  }

  function ground(g,w,h,p,m,rng){
    if(!sets[m])return false;
    g.fillStyle=p.paper;g.fillRect(0,0,w,h);
    if(m==='ascii'||m==='geometry')return true;
    if(m==='paper'){
      g.fillStyle=gradient(g,0,0,w,h,[[0,'#9d231c'],[.51,'#b73224'],[1,'#a41f19']]);g.fillRect(0,0,w,h);
      // Soft falloff where the folded paper catches less light.
      Printmaking.spot(g,.73*w,.44*h,w*.59,h*.67,'#e94b24',.23);
    }else if(m==='oil'){
      g.fillStyle=gradient(g,0,0,w*.16,h,[[0,'#aac4ca'],[.32,'#e7e2c9'],[.63,'#f4d091'],[1,'#d78b53']]);
      g.fillRect(0,0,w,h);
      Printmaking.spot(g,.49*w,.21*h,w*.53,h*.68,'#fff4d8',.78);
    }else if(m==='comic'){
      g.fillStyle=gradient(g,0,h,w,0,[[0,'#101225'],[.53,'#181c37'],[1,'#24325d']]);g.fillRect(0,0,w,h);
    }else if(m==='ink'){
      g.fillStyle=gradient(g,0,0,w*.46,h,[[0,'#10161b'],[.5,'#2a3031'],[1,'#13181a']]);g.fillRect(0,0,w,h);
      Printmaking.spot(g,w*.3,h*.44,.5*w,.64*h,'#e1dfc8',.19);
    }else if(m==='wash'){
      Printmaking.spot(g,.35*w,.68*h,w*.43,h*.63,'#ffcab2',.28);
      Printmaking.spot(g,.68*w,.23*h,w*.47,h*.73,'#cca6bf',.21);
    }
    return true;
  }

  function cut(g,shape,p,L,a,shard){
    // Two folded wings with small rice-grain apertures. The original paper
    // and any other wing underneath remain visible through the cuts.
    const lace = new Path2D(shape);
    if(!shard){
      for(let j=0;j<5;j++){
        const x=.21+j*.112,span=.072+.054*sin(j*.84);
        const y=(.15+.22*sin(j*.72))*a;
        lace.moveTo(x,y);
        lace.quadraticCurveTo(x+span*.38,y+a*.31,x+span,y+a*.29);
        lace.quadraticCurveTo(x+span*.81,y+a*.08,x,y);
        lace.closePath();
      }
    }
    g.save();
    g.shadowColor=rgba(p.deep,.25);
    g.shadowBlur=L*.031;g.shadowOffsetX=-L*.007;g.shadowOffsetY=L*.025;
    g.fillStyle=p.base;g.fill(lace,'evenodd');
    g.restore();g.save();g.clip(lace,'evenodd');
    g.fillStyle=gradient(g,0,0,1,-a*.2,[[0,p.shadow],[.68,p.base],[1,p.bright]]);
    g.fillRect(-.04,-a*1.63,1.16,a*3.5);
    g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(.44,a*.32,1,-a*.12);
    g.lineTo(1,-2*a);g.lineTo(0,-2*a);g.closePath();
    g.fillStyle=mix(p.bright,p.pale,.22);g.fill();
    g.strokeStyle=rgba(cream,.91);g.lineWidth=1.25/L;g.stroke();
    if(!shard){
      for(const i of [.13,.22,.29]){
        g.beginPath();g.moveTo(.16,-a*i);
        g.quadraticCurveTo(.68,-a*(i+1.2),.96,-a*(i+.17));
        g.strokeStyle=rgba(cream,.76);g.lineWidth=.007;g.stroke();
      }
    }
    g.restore();
    g.strokeStyle=rgba(cream,.89);g.lineWidth=1/L;g.stroke(lace);
  }

  // Two graphic planets, two independent counts. Keep all dots and the
  // moving vessel on the same analytical orbits as the original plot.
  function planets(g,w,h,p,rng,box,centres,orbit,values){
    const {x,y,r,mobile}=box, dark='#090e20', gold='#ffd155';
    const peak=max(...values),points=[];
    g.save();
    g.lineJoin='round';
    // A restrained patch of screen tone between the two colour separations.
    const unit=clamp(r*.024,3.6,8.5);
    for(let j=-45;j<45;j++)for(let i=-55;i<55;i++){
      const a=(i+(j%2)*.5)*unit, b=j*unit;
      const edge=clamp(1-hypot(a*.86,b+.18*a)/r);
      if(edge)disc(g,x+a,y+b,unit*.34*edge,'#5f75a6');
    }
    for(let j=0;j<22;j++){
      const u=rng(), v=rng();
      const x0=x+(u-.53)*r*2.27, y0=y+(v-.55)*r*1.94;
      if(abs(y0-y+(x0-x)*.5)<.49*r)continue;
      const span=r*(.03+.21*rng());
      line(g,x0,y0,x0+span,y0-span*.53,rgba(cream,.12+.52*rng()),max(.8,r*.004));
    }
    for(let j=0;j<10;j++){
      const u=rng()*.98+.01, phi=u*6.283;
      const sx=x+r*1.16*cos(phi),sy=y+r*.89*sin(phi);
      const size=r*(.015+.025*rng());
      g.save();g.translate(sx,sy);g.scale(size,size);
      g.fillStyle=j%2?cream:gold;
      g.fill(new Path2D('M0 -1.5L.18 -.16L1 0L.17 .14L0 1.5L-.14 .13L-1 0L-.13 -.18Z'));
      g.restore();
    }
    for(let i=0;i<2;i++){
      const [cx,cy]=centres[i];
      const rad=r*(.115+.188*Math.sqrt(values[i]/peak)), body=i?'#fbd265':'#f55d35';
      const edge=max(2,r*.015);
      const rail=(mult,from,to,color,width)=>{
        g.beginPath();
        for(let j=0;j<=96;j++)g.lineTo(...orbit(i,from+(to-from)*j/96,mult));
        g.strokeStyle=color;g.lineWidth=width;g.stroke();
      };
      rail(1.16,0,1,dark,edge*1.25);rail(1.16,0,1,i?gold:cream,edge*.46);
      rail(1.08,.38,.91,'#769ed2',edge*.27);
      rail(.84,.73,1.25,rgba(cream,.64),edge*.24);
      disc(g,cx,cy,rad,body);
      g.save();g.beginPath();g.arc(cx,cy,rad,0,6.284);g.clip();
      disc(g,cx+rad*.38,cy+rad*.38,rad*.97,i?'#ec872d':'#bf2729');
      const gap=max(2.5,rad*.071);
      for(let j=-16;j<=16;j++)for(let k=-16;k<=16;k++){
        const a=(k+j%2*.5)*gap,b=j*gap;
        const weight=clamp((a+b)/rad+.14);
        if(weight)disc(g,cx+a,cy+b,.49*gap*weight,dark);
      }
      Printmaking.ring(g,cx,cy,rad*.82,cream,edge*1.35,3.46,4.55);
      g.restore();
      Printmaking.ring(g,cx,cy,rad,dark,edge);
      // A slanted ring, in front of just the lower hemisphere.
      g.save();g.translate(cx,cy);g.rotate(-.42);
      for(const [color,lw] of [[dark,edge*3],[i?cream:gold,edge*1.55]]){
        g.beginPath();g.ellipse(0,0,rad*1.48,rad*.31,0,-.73,3.83);
        g.strokeStyle=color;g.lineWidth=lw;g.stroke();
      }
      g.restore();
      const n=min(240,values[i]);
      points.push(Array.from({length:n},(_,j)=>orbit(i,(j+.5)/n,1.28)));
    }
    // Only the lower margin is inked. Broad shapes leave the copy untouched.
    const lip=min(.932*h,y+1.11*r);
    for(const [k,col] of [[0,'#415788'],[1,'#11142b']]){
      const path=new Path2D();
      path.moveTo(-1,h+1);
      const steps=mobile?12:21;
      for(let i=0;i<=steps;i++){
        const t=i/steps, a=r*(.056*sin(i*1.51+k*1.44)+.055*(rng()-.5));
        const b=lip+r*(k*.164+.09-.26*(t-.48)**2);
        path.lineTo(t*w,b+a);
      }
      path.lineTo(w+1,h+1);path.closePath();
      g.fillStyle=col;g.fill(path);
      g.strokeStyle=dark;g.lineWidth=max(2,.019*r);g.stroke(path);
      if(!k){
        g.save();g.clip(path);
        for(let j=0;j<380;j++){
          const u=rng()*w,v=lip+r*rng()*.35;
          line(g,u,v,u+r*.087,v-r*.065,dark,r*.0034);
        }
        g.restore();
      }
    }
    g.restore();
    return {x,y,r,centres,orbit,points,mobile};
  }

  // Ink rubbed into damp paper. Separate dry mountain ridges from the long
  // horizontal strokes of water, leaving an unprinted moon between them.
  function moonwash(g,w,h,p,rng,box,scene){
    const {x,y,r,mobile}=box,moon=scene.art==='moon';
    const lineY=y+.36*r, cx=x-.048*r,cy=y-.224*r;
    const marks=[],n=min(180,scene.values[0]);
    const dark='#0e161a', pearl='#fff3d3';
    const span=mobile?w*.7:r*1.56;
    g.save();
    Printmaking.spot(g,cx,cy,span,r*1.42,'#dbdec9',moon?.55:.31);
    if(moon){
      disc(g,cx,cy,r*.61,pearl);
      g.save();g.beginPath();g.arc(cx,cy,r*.61,0,6.29);g.clip();
      for(let j=0;j<65;j++){
        const xx=cx+r*(rng()-.5), yy=cy+r*(rng()-.5);
        Printmaking.spot(g,xx,yy,r*(.03+.19*rng()),r*(.07+.1*rng()),'#ad9372',rng()*.14);
      }
      g.restore();
    }
    // Build the valley in three passes, following a different broken brush
    // line for each bank. A narrow path down the centre meets the hull.
    const bank=(side,k,ink)=>{
      const path=new Path2D(), start=x+side*r*(.074+.163*k);
      const bottom=lineY+r*(.027+.064*k);
      const count=max(48,round(span*.81));
      let u=0;
      path.moveTo(start,bottom);
      for(let i=0;i<=count;i++){
        const f=i/count, a=side>0?.37:.73;
        u=start+side*f*span;
        const top=(.19+.108*k+.25*sin(3.7*f+a)**2+.31*sin(f*10.7+side*k)**4);
        const height=r*top*min(f*2.5,1)*(.57+.17*k);
        const rough=r*(sin(f*68+side)*.015+sin(f*151+k)*.009+.013*(rng()-.5));
        const v=bottom-height+rough;
        path.lineTo(u,v);
        if(rng()<.6){
          const l=min(r*(.024+rng()*.15),height);
          line(g,u,v,u+side*l*.24,v+l,rgba(ink,rng()*.47),.7+1.1*rng());
        }
      }
      path.lineTo(u,bottom+r*.21);path.lineTo(start,bottom);path.closePath();
      g.fillStyle=gradient(g,x,bottom-r*.7,x,bottom+r*.045,
        [[0,rgba(ink,.96)],[.74,rgba(ink,k===0?.61:.94)],[1,rgba(ink,.11)]]);
      g.fill(path);
      g.save();g.clip(path);
      for(let j=0;j<135;j++){
        const a=x+side*span*rng(),v=bottom-r*rng()*.74;
        const l=r*(.03+.19*rng());
        line(g,a,v,a+side*l,v-l*(.61+.23*rng()),rgba(cream,rng()*.094),.5+rng()*1.5);
      }
      g.restore();
    };
    for(let k=0;k<3;k++){
      for(const side of [-1,1])bank(side,k,['#848980','#435154','#1b2c30'][k]);
      Printmaking.spot(g,x,lineY+r*(.08*k-.067),span,r*.12,'#e3dfcb',k===2?.09:.32);
    }
    g.fillStyle=gradient(g,0,lineY,0,h,[[0,rgba(dark,0)],[.38,rgba(dark,.88)],[1,dark]]);
    g.fillRect(0,lineY,w,h-lineY);
    const depth=h-lineY;
    for(let j=0;j<440;j++){
      const t=rng()**1.7, v=lineY+r*.09+t*depth;
      const a=(rng()-.5)*(j%4?r*(.73+t*.41):span*2.3);
      const length=r*(.008+.22*rng()**1.45)*(.7+t);
      const brightness=clamp(1-abs(a)/(.42*r+.4*r*t))**2;
      line(g,x+a-length,v,x+a+length,v,rgba(pearl,(.12+.63*brightness)*rng()*(1-t)),.5+rng()*1.43);
    }
    // A few wisps cross the moon and die away before the text column.
    for(let j=0;j<4;j++){
      const b=cy+r*(.12+j*.083);
      Printmaking.spot(g,x-.49*r,b,r*.78,r*.031,'#efe7d2',.22);
      line(g,x-.94*r,b,x-(.13+rng()*.23)*r,b,rgba(cream,.44),.7);
    }
    for(let i=0;i<n;i++){
      const phi=Math.PI*(1.02+.96*(i+.5)/n);
      marks.push(moon?[cx+cos(phi)*r*.78,cy+sin(phi)*r*.83]:
        [cx+cos(phi)*r*(.81+.35*rng()),lineY+sin(phi)*r*(.85+.39*rng())]);
    }
    // Protect the measure on the far side of the spread.
    if(!mobile){
      const fog=gradient(g,w*.424,0,w*.578,0,moon?
        [[0,rgba(p.paper,0)],[1,rgba(p.paper,.85)]]:[[0,rgba(p.paper,.85)],[1,rgba(p.paper,0)]]);
      g.fillStyle=fog;g.fillRect(0,0,w,h);
    }
    g.restore();
    return {x,y,r,marks,lineY,mobile};
  }

  function wash(g,shape,p,L,a,rng,hot){
    // A line of darker pigment dries against the outline. Pale openings
    // between adjacent petals keep the grain of the unpainted sheet.
    const tint=hot?p.sun:p.base, dark=hot?p.accent:p.shadow;
    g.save();
    g.globalAlpha=.87;
    g.fillStyle=gradient(g,0,0,.87,-.32*a,[[0,dark],[.56,tint],[1,mix(tint,p.paper,.71)]]);
    g.fill(shape);g.clip(shape);
    for(let i=0;i<75;i++){
      const x=rng(),y=(rng()-.52)*a*1.67;
      disc(g,x,y,.015+.085*rng(),rgba(i%3?dark:cream,.018+.067*rng()));
    }
    for(let j=-3;j<=3;j++){
      g.beginPath();g.moveTo(0,0);
      g.bezierCurveTo(.14,a*(.12+j*.08),.65,a*(j*.28+.04),.96,a*(j*.17-.15));
      g.strokeStyle=rgba(cream,j===0?.73:.29);g.lineWidth=(j===0?1.1:.6)/L;g.stroke();
    }
    g.restore();
    g.strokeStyle=rgba(tint,.69);g.lineWidth=.85/L;g.stroke(shape);
  }

  function interlock(g,shape,p,x,y,r,n){
    // Solid arcs share their centre line with the two active orbits.
    g.save();g.clip(shape);
    g.fillStyle=n?p.base:p.shadow;g.fill(shape);
    g.translate(x,y);g.rotate(-.55);
    g.fillStyle=n?p.pale:p.bright;
    g.fillRect(-r*1.45,-r*1.3,2.9*r,r*1.24);
    g.fillStyle=n?p.bright:p.base;
    g.fillRect(n?.55*r:-.59*r,-r*1.4,r*.25,r*2.8);
    for(let j=0;j<11;j++){
      const u=(n?.58:-.91)*r+j*.024*r;
      line(g,u,.05*r,u+r*.28,-.8*r,rgba(cream,.77),r*.004);
    }
    g.restore();
    g.strokeStyle=p.paper;g.lineWidth=1.65;g.stroke(shape);
  }

  // Sample a low-resolution guide. It comes from the report, never a stock
  // image. The numerical axis and all text live outside this pass.
  function proof(g,w,h,cell){
    const c=document.createElement('canvas');
    const width=c.width=max(1,round(w/cell)),height=c.height=max(1,round(h/cell));
    const z=c.getContext('2d',{willReadFrequently:true});
    z.drawImage(g.canvas,0,0,width,height);
    const a=z.getImageData(0,0,width,height).data;
    const at=(x,y)=>4*(clamp(y,0,height-1)*width+clamp(x,0,width-1));
    const l=k=>.25*a[k]+.62*a[k+1]+.13*a[k+2];
    const col=(k,q=0)=>'rgb('+(a[k]+q)+','+(a[k+1]+q)+','+(a[k+2]+q)+')';
    return {width,height,at,l,col,a};
  }

  function letters(g,w,h,p,box,small=false){
    // Only occupied cells receive type. In particular, white paper stays white.
    const cell=small?5.5:clamp(min(w,h)*.008,4,9.5);
    const {width,height,at,l,col,a}=proof(g,w,h,cell);
    const dx=w/width,dy=h/height;
    const base=p.night?19:243;
    const chars='..:+-=xo*%#@';
    if(small)g.clearRect(0,0,w,h);
    else{
      g.fillStyle=p.paper;g.fillRect(0,0,w,h);
    }
    g.textAlign='center';g.textBaseline='middle';
    g.font='600 '+(dx*1.55)+'px Menlo,Consolas,monospace';
    const rows=max(1,floor(height/2));
    for(let j=0;j<rows;j++){
      for(let i=0;i<width;i++){
        const k=at(i,j*2);
        if(small&&a[k+3]<102)continue;
        const amount=abs(base-l(k));
        if(!small && amount<21)continue;
        const id=clamp(floor((amount+7*sin(i*.711+j*.91))/18),small?6:0,chars.length-1);
        const escarpment=l(at(i+1,2*j))-l(at(i-1,2*j));
        const ch=abs(escarpment)>48?(escarpment<0?'/':'\\'):chars[id];
        // Keep even pale paper moons legible at the scale of a single glyph.
        g.fillStyle=small && amount<83 ? p.main : a[k]>a[k+1]+27?p.sun:col(k,p.night?23:-18);
        g.fillText(ch,(i+.5)*dx,(j*2+1)*dy);
      }
    }
    g.textAlign='start';g.textBaseline='alphabetic';
  }

  function oil(g,w,h,p,rng,small=false){
    const cell=small?1.47:clamp(min(w,h)/258,2.1,5);
    const {width,height,at,l,col,a}=proof(g,w,h,cell);
    const dx=w/width,dy=h/height;
    // Short, broken strokes follow the local normal of the data landscape.
    // Keep the paper out of the brush and preserve the peaks to within a cell.
    g.save();g.lineCap='round';
    for(const step of [2,1]){
      for(let j=0;j<height;j+=step)for(let i=0;i<width;i+=step){
        const k=at(i,j);
        if(small?a[k+3]<198:p.night?l(k)<28:l(k)>215)continue;
        const u=l(at(i+2,j))-l(at(i-2,j));
        const v=l(at(i,j+2))-l(at(i,j-2));
        const weight=clamp(hypot(u,v)/56);
        const a1=Math.atan2(u,-v);
        const a0=.32*sin(i*.12+j*.17)+.22*sin(j*.32);
        const a2=a0+Math.asin(sin(a1-a0))*weight+.51*(rng()-.5);
        const x=dx*(i+.27+.55*rng()),y=dy*(j+rng());
        const length=cell*step*(.7+rng()*.81)*(1-weight*.66);
        const ax=length*cos(a2),ay=length*sin(a2);
        const lift=(rng()-.5)*27;
        const thickness=cell*step*(.57+.61*rng());
        g.globalAlpha=step===2?.63:.5;
        line(g,x-ax,y-ay,x+ax,y+ay,col(k,round(lift)),thickness);
        g.globalAlpha=.44;
        line(g,x-ax,y-ay-thickness*.43,x+ax*.74,y+ay*.74-thickness*.38,
             col(k,round(lift+32)),thickness*.16);
      }
    }
    g.restore();
  }

  function tone(g,w,h,p,box,small){
    const cell=small?4.25:clamp(min(w,h)*.0069,3.8,8);
    const {width,height,at,l,col,a}=proof(g,w,h,cell);
    const dx=w/width,dy=h/height;
    if(!small){
      g.fillStyle=p.night?rgba(p.deep,.14):rgba(p.paper,.21);
      g.fillRect(0,0,w,h);
    }
    for(let j=0;j<height;j++){
      const offset=j%2*.5;
      for(let i=0;i<width;i++){
        const k=at(i,j);
        if(a[k+3]<115)continue;
        const q=small?1-l(k)/255:p.night?(l(k)-22)/207:(226-l(k))/201;
        if(q<.11)continue;
        if(!small){
          const dist=hypot((i+offset)*dx-box.x,j*dy-box.y)/box.r;
          const fade=clamp((1.55-dist)*2.6);
          if(!fade)continue;
          g.globalAlpha=fade*.61;
        }
        const ink=small?rgba(p.deep,.71):col(k,p.night?21:-20);
        disc(g,(i+offset)*dx,j*dy,cell*(.08+.388*clamp(q)**.59),ink);
      }
    }
  }

  function fibre(g,w,h,p,medium,rng,box,small){
    const ink=medium==='ink', wood=medium==='wood';
    const cell=small?1.45:clamp(min(w,h)*.0031,1.6,4.2);
    const {width,height,l,at,col,a}=proof(g,w,h,cell);
    const dx=w/width,dy=h/height;
    g.save();
    if(!small&&!wood&&!ink){
      g.fillStyle=rgba(p.paper,.18);g.fillRect(0,0,w,h);
    }
    for(let j=0;j<height;j++){
      for(let i=0;i<width;i++){
        const k=at(i,j);
        if(small?a[k+3]<174:p.night?(l(k)<34||l(k)>212):l(k)>218)continue;
        const x=i*dx,y=j*dy;
        const edge=abs(l(at(i+1,j))-l(at(i-1,j)))+abs(l(at(i,j+1))-l(at(i,j-1)));
        if(wood){
          if((i+j)%5 || rng()<.51)continue;
          const width=1.6+1.8*rng(),tilt=sin(.057*i+.021*j);
          line(g,x,y,x+width*dx,y-(width*.47+tilt*.17)*dy,rgba(cream,.15+.27*rng()),.45*cell);
        }else if(ink){
          if(!small && box.lineY && y<box.lineY-.19*box.r)continue;
          if(edge<12&&rng()<.94)continue;
          const span=cell*(.47+rng()*2.7);
          const tilt=.23*sin(i*.14)+.31*cos(j*.12);
          line(g,x-span,y-tilt*span,x+span,y+tilt*span,col(k),dy*(.25+.74*rng()));
        }else{
          if(edge<21&&rng()<.89)continue;
          g.globalAlpha=rng()*(small?.16:.21);
          disc(g,x,y,cell*(1+(small?2.4:5)*rng()),col(k));
        }
      }
    }
    g.restore();
  }

  // A custom order can leave no double ring for the geometric plate.
  // Keep the contours, sample the actual hills and cut their fill into planes.
  function valley(g,w,h,points,p,level){
    const pigments=['#dac9a7','#dfa643','#4468b3','#153e9a','#162941'];
    const base=pigments[level],step=w/(points.length-1);
    const outline=new Path2D();outline.moveTo(-1,h+1);
    for(let i=0;i<points.length;i++)outline.lineTo(i*step,h*points[i]);
    outline.lineTo(w+1,h+1);outline.closePath();
    g.save();g.fillStyle=base;g.fill(outline);g.clip(outline);
    for(let i=1;i<points.length;i++){
      const x=i*step,y=points[i]*h;
      const v=points[i-1]*h;
      const dark=(v-y)*(i*2>points.length?-1:1)>0;
      g.fillStyle=mix(base,dark?p.deep:p.paper,dark?.24:.16);
      g.beginPath();g.moveTo(x,y);g.lineTo(x-step,v);
      g.lineTo(x+step*(i%2?.68:-.73),max(y,v)+h*.23);g.closePath();g.fill();
    }
    g.restore();
  }

  function facets(g,w,h,p){
    const {width,height,at,l,col}=proof(g,w,h,clamp(min(w,h)/26,12,48));
    const dx=w/width,dy=h/height;
    g.globalAlpha=.67;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      const x=i*dx,y=j*dy;
      for(const d of [0,1]){
        const k=at(i+d,j+d);
        if(p.night?l(k)<44:l(k)>213)continue;
        g.fillStyle=col(k,d?-8:9);
        g.beginPath();g.moveTo(x+dx,y);g.lineTo(x,y+dy);
        g.lineTo(x+dx*d,y+dy*d);g.closePath();g.fill();
      }
    }
  }

  function finish(g,w,h,p,scene,box,rng,small=false){
    const medium=scene.medium;
    g.save();
    if(medium==='geometry' && !small && !['orbit','rift'].includes(scene.art))facets(g,w,h,p);
    else if(medium==='ascii')letters(g,w,h,p,box,small);
    else if(medium==='oil')oil(g,w,h,p,rng,small);
    else if(medium==='comic' && (small||scene.art!=='voices'))tone(g,w,h,p,box,small);
    else if(['ink','wash','wood'].includes(medium) && !(medium==='wash'&&scene.art==='petals'&&!small))
      fibre(g,w,h,p,medium,rng,box,small);
    g.restore();
  }
  return {palette,typeset,ground,cut,interlock,wash,finish,planets,moonwash,valley};
})();
