/* Print plates. Work in logical pixels, then redraw the same edition at poster resolution.
   Every mark has a seeded position. Moving light, water, and page turns live in folio.js. */
const Printmaking = (() => {
  const { PI, sin, cos, abs, max, min, sqrt, pow, hypot } = Math, tau = 2 * PI;
  const clamp = (x, l = 0, h = 1) => max(l, min(h, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const mix = Mineral.mixHex, rgba = Mineral.rgba;
  const random = seed => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gold = '#d4a65a', milk = '#fff9df';
  function gradient(g, x0, y0, x1, y1, stops) {
    const p = g.createLinearGradient(x0, y0, x1, y1);
    for (const [k, col] of stops) p.addColorStop(k, col);
    return p;
  }
  function line(g, x, y, u, v, col, weight = 1) {
    g.strokeStyle = col; g.lineWidth = weight;
    g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke();
  }
  function disc(g, x, y, r, col) {
    g.beginPath(); g.arc(x, y, r, 0, tau); g.fillStyle = col; g.fill();
  }
  function ring(g, x, y, r, col, w = 1, a = 0, b = tau) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.arc(x, y, r, a, b); g.stroke();
  }
  function spot(g, x, y, rx, ry, col, depth) {
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const p = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    p.addColorStop(0, rgba(col, depth));
    p.addColorStop(.54, rgba(col, depth * .34));
    p.addColorStop(1, rgba(col, 0));
    g.fillStyle = p; g.fillRect(-1, -1, 2, 2); g.restore();
  }
  function grain(g, w, h, rng, alpha) {
    const t = document.createElement('canvas');
    t.width = t.height = 192;
    const z = t.getContext('2d'), sheet = z.createImageData(192, 192);
    for (let i = 0; i < sheet.data.length; i += 4) {
      const v = rng() < .52 ? 20 : 250;
      sheet.data[i] = sheet.data[i+1] = sheet.data[i+2] = v;
      sheet.data[i+3] = rng() * alpha;
    }
    z.putImageData(sheet, 0, 0);
    g.save();
    g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, w, h); g.restore();
  }
  function palette(world, theme, night, medium='classic') {
    const main = theme.main, ink = theme.ink;
    const pigment = {
      tide: ['#092a40','#054a62','#107083','#43a7a2','#a4d5bf','#e85528'],
      ridge: ['#102f2c','#0e4c40','#25735c','#72a782','#c1d3aa','#de5427'],
      bloom: ['#42162d','#792539','#b74a4b','#db8267','#f8c594','#ed813b'],
    }[world];
    const [deep, shadow, base, bright, pale, sun] = pigment;
    const colors={deep,shadow,base,bright,pale,sun,main,ink,paper:theme.paper,
      accent:night?theme.nightAccent:theme.accent,night};
    return medium==='classic'?colors:Impressions.palette(medium,colors);
  }
  // Interpolated ridgelines with offset lithographic impressions. The irregular edge
  // is shared between the pigment fill, narrow white keyline, and the engraved strokes.
  function spline(points, seed, rough) {
    return function(t) {
      const n = points.length - 1, f = clamp(t) * n, i = min(n - 1, Math.floor(f)), u = f - i;
      const a = points[max(0,i-1)], b = points[i], c = points[i+1], d = points[min(n,i+2)];
      const h = b + .5 * u * ((c-a) + u * ((2*a-5*b+4*c-d) + u * (3*b-3*c+d-a)));
      return h + rough * (.46*sin(t*34+seed)+.24*sin(t*79-seed)+.16*sin(t*128+seed)+
        .085*sin(t*271+seed)+.037*sin(t*512-seed)+.021*sin(t*1314));
    };
  }
  function layer(g, w, h, points, colors, rng, options = {}) {
    const { rough = .003, lines = 14, span = .23, gild = false, density = .65, opacity = 1 } = options;
    const seed = rng() * 99, curve = spline(points, seed, rough), pieces = max(128, Math.round(w/3));
    // Leave just enough calm water for a hull. All of the original contour
    // lines follow this small inlet, so the near bank and the keel meet.
    const {inlet}=options;
    const y = !inlet ? curve : t=>{
      const f=(t-inlet.mid)/inlet.width;
      const k=clamp((1-abs(f))*1.61);
      return lerp(curve(t),inlet.level-.004*f+.0016*sin(9*f),k*k*(3-2*k));
    };
    const top = min(...points);
    function trace(v, k, restless = 0) {
      const drift = .047 * sin(v*4 + seed) * v;
      const path = new Path2D();
      for (let i = 0; i <= pieces; i++) {
        const a = i/pieces, shift = drift * sin(PI*a);
        let d = y(a + shift) + v*span * (1 + .36*sin(a*4+seed+v*1.6)) + k;
        if (restless) d += restless * (rng()-.5);
        if (i === 0) path.moveTo(-1, d*h);
        else path.lineTo(a*(w+2)-1, d*h);
      }
      return path;
    }
    const border = trace(0, 0), mass = new Path2D(border);
    mass.lineTo(w+1, h+1); mass.lineTo(-1, h+1); mass.closePath();
    g.save(); g.globalAlpha *= opacity;
    const stops = colors.map((c,i)=>[i/(colors.length-1), c]);
    g.fillStyle = gradient(g, w*.64, top*h, w*.68, max(h, h*(top+span*.73)), stops);
    g.fill(mass); g.clip(mass);
    // Soft light inside the mass, then pools of darker pigment.
    const hi = points.indexOf(top)/(points.length-1) * w;
    spot(g, hi, top*h, .28*w, max(.19*h,40), milk, .21);
    for (let j=0;j<10;j++) {
      const x = rng();
      spot(g, x*w, (y(x)+rng()*.14)*h, (.04+rng()*.20)*w, (.04+rng()*.15)*h,
        j%2 ? colors[0] : colors.at(-1), .19);
    }
    for (let i=1;i<=lines;i++) {
      const v = pow(i/lines, 1.55);
      g.lineWidth = (i%7 === 2 ? 1.2 : .55) * clamp(w/1200,.72,1.4);
      const ink = i%9===0 ? gold : milk;
      const op = density * (.14+rng()*.37) * (1-.62*v);
      g.strokeStyle = gradient(g,0,0,w,0,[[0,rgba(ink,op*.32)],[.42,rgba(ink,op*.82)],[.78,rgba(ink,op)],[1,rgba(ink,op*.12)]]);
      g.stroke(trace(v, .001, .00075));
    }
    for (let j=0;j<w*1.6*density;j++) {
      const u = rng(), v = pow(rng(),2.4)*span;
      const r = (.4+rng()*1.6)*min(1.5,w/670+.2);
      g.fillStyle = rgba(j%5 ? milk : gold, (.1+(.38*rng()))*(1-v/span));
      g.fillRect(u*w, h*(y(u)+v), r, .5+rng()*1.3);
    }
    g.restore();
    g.save(); g.globalAlpha *= opacity;
    g.lineWidth = gild ? 1.5 : .8;
    g.strokeStyle = rgba(gild ? gold : milk,gild?.86:.76);
    g.stroke(border);
    if (gild) {
      g.lineWidth = .7; g.strokeStyle = rgba(milk,.85); g.stroke(trace(.024,0));
    }
    g.restore();
    return y;
  }

  function sun(g,x,y,r,p,rng,moon=false) {
    spot(g,x,y,r*2.6,r*2.6,moon ? '#f7c981' : p.sun, moon?.24:.14);
    const col = moon ? ['#ffffef','#fff2cb','#f4c67c'] : ['#f68047',p.sun,'#ba3026'];
    const gl = gradient(g,x,y-r,x-r*.25,y+r,[[0,col[0]],[.62,col[1]],[1,col[2]]]);
    disc(g,x,y,r,gl);
    g.save(); g.beginPath(); g.arc(x,y,r,0,tau); g.clip();
    for(let i=0;i<220;i++){
      const v = rng()*2-1, a = rng(), l = .1+rng();
      line(g,x-r+a*r*1.7,y+v*r,x-r+a*r*1.7+r*l,y+v*r,rgba(milk,.07+.18*rng()),rng()*.86);
    }
    for(let i=0;i<920;i++){
      g.fillStyle=rgba(milk,.18+rng()*.52);
      g.fillRect(x+(rng()-.5)*2*r,y+(rng()-.5)*2*r,rng()*1.6+.2,rng()*1.08+.2);
    }
    g.restore();
    ring(g,x,y,r+.8,rgba(milk,.73),.8);
    ring(g,x,y,r*1.125,rgba(moon ? '#efc781' : gold,.73),.78,PI*.82,PI*1.86);
    ring(g,x,y,r*1.16,rgba(moon ? milk : p.accent,.34),.6,PI*.93,PI*1.6);
  }

  function sky(g,w,h,p,rng) {
    const col = p.night ? ['#071326',p.deep,'#135067'] : [mix(p.paper,p.pale,.14),p.paper,mix(p.paper,'#ffd89c',.28)];
    g.fillStyle = gradient(g,0,0,w*.14,h,[[0,col[0]],[.52,col[1]],[1,col[2]]]); g.fillRect(0,0,w,h);
    spot(g,w*.28,h*.28,w*.64,h*.69,p.night?p.shadow:'#fffdf0',p.night?.31:.64);
    if(p.night){
      for(let i=0;i<Math.ceil(w*h/1800);i++){
        const x=rng()*w, y=rng()*h;
        disc(g,x,y,.22+pow(rng(),3)*1.14,rgba(i%4 ? milk:'#ffd578',.17+rng()*.6));
        if(i%24===0) spot(g,x,y,6,6,gold,.36);
      }
    }
  }
  function horizon(g,w,h,p,rng,scene,box,world) {
    const {mobile, end, poster, short,effect} = box;
    const ridge = world === 'ridge';
    const cy = end?.82:mobile?.54:.40;
    const clear=(box.floor+min(w,h)*.164+12)/h;
    const sy = end?.85 : poster?.575 : mobile?min(.70,max(clear,ridge?.50:cy)):ridge?.32:cy;
    const cx = end ? .17 : poster?.703:mobile?.65:.746;
    const radius = (end?.071:mobile?.155:.119)*min(w,h*1.42);
    if(!end) {
      const lunar=effect==='stars'||effect==='snow';
      if(lunar){
        spot(g,w*cx,h*sy,radius*1.8,radius*1.8,p.sun,.46);
        disc(g,w*cx-2,h*sy+3,radius*1.04,mix(p.sun,'#e98436',.43));
      }
      sun(g,w*cx,h*sy,radius,p,rng, lunar && world==='ridge');
      if(lunar){
        ring(g,w*cx,h*sy,radius*1.23,rgba(gold,.67),.83,.97*PI,2.06*PI);
        for(let j=0;j<16;j++){
          const a=PI*(.94+j*.069),rad=radius*1.226;
          disc(g,w*cx+cos(a)*rad,h*sy+sin(a)*rad,(j%4===1?1.66:.83),p.accent);
        }
      }
    }
    const far = end ? [.69,.72,.85,.94,.96,.89,.82,.73,.61] :
      ridge ? [.81,.84,.8,.67,.70,.51,.61,.34,.48,.28,.44] : [.75,.79,.80,.74,.73,.68,.57,.61,.54,.49,.55];
    const mid = end ? [.81,.78,.93,.98,1,.97,.88,.81,.75] :
      ridge ? [.89,.76,.85,.79,.82,.7,.51,.64,.46,.61,.44] : [.84,.86,.83,.81,.76,.59,.68,.67,.70,.68,.43];
    const front = end ? [.78,.87,.95,1,1.04,1,.96,.92,.83] :
      ridge ? [.82,.9,.83,.88,.77,.79,.69,.57,.67,.44,.31] : [.86,.8,.84,.88,.85,.76,.66,.51,.47,.62,.69];
    const crest = end ? [.91,.96,1.06,1.02,1.07,1.01,.98,.94,.86] :
      ridge ? [.96,.91,.98,.9,.88,.76,.75,.66,.65,.55,.62] : [.93,.91,.88,.9,.83,.83,.81,.76,.72,.64,.51];
    const profile = a => a.map((v,i)=> {
      const t=i/(a.length-1);
      if(end) return mobile ? 1-(1-v)*.69 : v;
      const swell = .026 * sin(t*13+scene.intensity*9)*sin(t*PI);
      const framing = short ? (.10*max(0,(.6-t)/.6)):0;
      if (mobile) {
        // Cut a fresh vertical plate rather than stretching the landscape.
        return .63 + (v-.46)*.635 + swell*.62 + (ridge?.075:0)*sin(PI*t);
      }
      return v + swell + framing;
    });
    const rough = ridge?.035:.006;
    layer(g,w,h,profile(far), [mix(p.pale,p.bright,.3),mix(p.pale,p.paper,.3),p.paper],rng,
      {rough,lines:12,density:.55,opacity:.82});
    layer(g,w,h,profile(mid), [p.bright,mix(p.base,p.bright,.66),p.pale],rng,
      {rough:rough*.75,lines:19,span:.26,density:.86});
    const inlet=box.boat && !end ? (mobile
      ? {mid:.443,width:.256,level:poster?.763:.808}
      : {mid:.617,width:.145,level:ridge?.686:.643}) : null;
    const shape=layer(g,w,h,profile(front), [p.shadow,p.base,p.bright,p.pale],rng,
      {rough:rough*.54,lines:30,span:.38,gild:true,density:1.14,inlet});
    layer(g,w,h,profile(crest), [p.base,p.shadow,p.deep],rng,
      {rough:rough*.85,lines:34,span:.40,gild:true,density:1.05});
    const near = end ? [.91,.98,1.03,1.08,1.1,1.1,1.02,.98,.95] :
      ridge ? [.97,1.0,.99,.96,.86,.92,.76,.72,.78] : [.995,.98,.94,.90,.88,.78,.79,.85,.77,.72,.62];
    const nearY=layer(g,w,h,profile(near).map(v=>end?v:min(v,.925)),  [p.shadow,p.deep,mix(p.deep,'#050d1e',.34)],rng,
      {rough:rough*.31,lines:20,gild:false,span:.27,density:.92});
    if (!end) {
      // Scattered flecks lift off the crest in the direction of travel.
      for(let i=0;i<220;i++){
        const a=pow(rng(),1.6), u=.52+.44*a, s=shape(u)-pow(rng(),2)*.089;
        const r=rng()*.95+.22;
        disc(g,w*u,h*s,r,rgba(i%3?gold:p.base,.22+rng()*.56));
      }
    }
    return {x:w*cx,y:h*sy,r:radius,crest:shape,water:nearY,poster,inlet};
  }

  function curl(g,box,p,rng,scene) {
    const {x,y,r} = box, [after,total] = scene.values;
    const share = after / max(total,1), extent = 1.54 + .34*share;
    spot(g,x,y,r*1.44,r*1.39,p.bright,.19);
    g.save(); g.translate(x,y); g.scale(r,r);
    const a0 = .53*PI;
    function spiral(u,v) {
      const a = a0 + extent * tau * u + .19*sin(PI*u);
      const width = .47*pow(sin(u*PI),.76) * (.45+.9*u);
      const ro = (1.07 - u*.92) + v*width;
      return [cos(a)*ro - .16*u, sin(a)*ro*.97 + .035 - u*.13];
    }
    function curlPath(path, v, backwards, first) {
      for (let j=0;j<=235;j++) {
        const u=backwards?1-j/235:j/235;
        const [x,y]=spiral(u,v);
        if(!j && first) path.moveTo(x,y);
        else path.lineTo(x,y);
      }
      return path;
    }
    for (const [a,b,grad] of [
      [-.67,.79,[p.pale,p.bright,p.pale]],
      [-.58,.59,[p.base,p.bright,p.shadow]],
      [-.53,.35,[p.deep,p.shadow,p.bright]],
      [-.31,.17,[p.shadow,p.base,p.pale]],
    ]) {
      const shape=curlPath(new Path2D(),a,false,true);
      curlPath(shape,b,true,false); shape.closePath();
      g.fillStyle = gradient(g,-.9,-.72,.76,.8,grad.map((v,i)=>[i/(grad.length-1),v]));
      g.fill(shape);
      g.lineWidth=.004; g.strokeStyle=rgba(milk,.84); g.stroke(shape);
    }
    for(let j=0;j<94;j++){
      const v = (j/94-.5)*1.4 + .04;
      const path=curlPath(new Path2D(),v,false,true);
      g.lineWidth=(j%9===0?1.35:.52)/r;
      g.strokeStyle=rgba(j%9===0?gold:milk,j%9===0?.9:.08+.3*rng()); g.stroke(path);
    }
    for(let i=0;i<3000;i++){
      const u=rng(),v=(rng()-.5)*1.54, [x,y]=spiral(u,v);
      disc(g,x,y,(.2+rng()*.79)/r,rgba(rng()>.49?milk:p.deep,rng()*.6));
    }
    const [cx,cy]=spiral(1,0);
    g.restore();
    sun(g,x+cx*r,y+cy*r,.091*r,p,rng);
    const marks=[], n=min(1300,total);
    for(let i=0;i<n;i++){
      // One ring of marks for the two sides of the count. No sampled values reach the labels.
      const a = a0 + tau*(i/n), rr = r * (1.122 + (i%4)*.024);
      const px=x+cos(a)*rr, py=y+sin(a)*rr;
      const left=i/n<share;
      disc(g,px,py, max(.48,r*.0039),rgba(left?p.base:p.accent,left?.7:.86));
      if(i%4===0) marks.push([px,py,left]);
    }
    ring(g,x,y,r*1.237,rgba(p.base,.33),.69,PI*.75,PI*2.31);
    return {x:x+cx*r,y:y+cy*r,r,marks,spiral,center:[x,y]};
  }

  // A fan printed from one curved copper plate. Shape, ribs and veins are drawn
  // from the same two Bezier edges so the fine lines never spill out of a leaf.
  function blade(g,x,y,angle,L,width,p,rng,hot=false,shard=false,medium) {
    g.save(); g.translate(x,y); g.rotate(angle); g.scale(L,L);
    const a=width;
    const silhouette=new Path2D();
    silhouette.moveTo(0,0);
    if(shard){
      silhouette.bezierCurveTo(.2,-a*.32,.52,-a*.29,.97,-a);
      silhouette.quadraticCurveTo(1.04,-a*.04,.95,a*.78);
      silhouette.bezierCurveTo(.76,a*.12,.39,a*.82,0,0);
    } else {
      silhouette.bezierCurveTo(.26,-a,.84,-a*1.31,1,-a*.12);
      silhouette.bezierCurveTo(.97,a*.88,.47,a,0,0);
    }
    silhouette.closePath();
    if(medium==='wash'){
      Impressions.wash(g,silhouette,p,L,a,rng,hot);
      g.restore();return;
    }
    if(medium==='paper'){
      Impressions.cut(g,silhouette,p,L,a,shard);
      g.restore();return;
    }
    const colors=hot ? ['#9f281d',p.sun,'#faae62','#ffdda0']:[p.deep,p.shadow,p.bright,p.pale];
    g.fillStyle=gradient(g,0,.05,1,-.10,[[0,colors[0]],[.29,colors[1]],[.74,colors[2]],[1,colors[3]]]);
    g.fill(silhouette); g.save(); g.clip(silhouette);
    const mid=new Path2D();
    mid.moveTo(0,0); mid.quadraticCurveTo(.57,.19*a,1,-a*.12);
    mid.lineTo(1,-a*1.4);mid.lineTo(0,-a); mid.closePath();
    g.fillStyle=gradient(g,0,0,.97,-.9*a,[[0,rgba(colors[2],.2)],[1,rgba(colors[1],.92)]]);
    g.fill(mid);
    for(let i=-29;i<30;i++){
      const d=i/30;
      g.beginPath();g.moveTo(0,0);
      g.quadraticCurveTo(.62, a*(.18+d*(shard?.29:.95)),1.1,a*(-.2+d*1.21));
      g.strokeStyle=rgba(i%8?milk:gold, i%8?.12+rng()*.27:.65);
      g.lineWidth=(i%8?.45:1.04)/L;g.stroke();
    }
    for(let j=0;j<190;j++){
      const u=rng();
      disc(g,u,(rng()-.52)*2*a,(rng()+.35)/L,rgba(milk,.48*rng()));
    }
    g.restore(); g.strokeStyle=rgba(milk,.78); g.lineWidth=.94/L;g.stroke(silhouette);
    g.beginPath();g.moveTo(0,0); g.quadraticCurveTo(.57,.19*a,1,-a*.12);
    g.strokeStyle=rgba(gold,.93); g.lineWidth=1.1/L;g.stroke();
    g.restore();
  }
  // Two strips of engraved paper meet at a joint. The same curves locate the moving lights.
  function orbitPlate(g,box,p,rng,scene) {
    const {x,y,r}=box;
    const angle=-.55, sl=sin(angle),cl=cos(angle);
    const narrow=.62+.08*Math.sin(scene.values[0]);
    const orbit=(u,k,v=0)=>{
      const a=tau*u, d=k===0?-1:1;
      const radius=1+v*(.36+.135*sin(a*2+d))+.033*sin(a*3+d);
      const nx=.64*radius*cos(a)+d*.391, ny=narrow*radius*sin(a);
      return [x+r*(nx*cl-ny*sl),y+r*(ny*cl+nx*sl)];
    };
    function strip(k,from,to) {
      const path=new Path2D();
      for(const side of [1,-1]){
        for(let j=0;j<=144;j++){
          const t=lerp(from,to,side===1?j/144:1-j/144);
          path.lineTo(...orbit(t,k,side*.5));
        }
      }
      path.closePath();
      if(scene.medium==='geometry'){
        Impressions.interlock(g,path,p,x,y,r,k);return;
      }
      g.fillStyle=gradient(g,x-r*.8,y-r,x+r*.82,y+r,
        (k?[p.pale,p.bright,p.shadow,p.main]:[p.main,p.deep,p.bright,p.pale]).map((c,i)=>[i/3,c]));
      g.fill(path);g.strokeStyle=milk;g.lineWidth=1;g.stroke(path);
      g.save();g.clip(path);
      for(let j=0;j<50;j++){
        g.beginPath();
        for(let i=0;i<=155;i++)g.lineTo(...orbit(lerp(from,to,i/155),k,(j-25)/50));
        g.lineWidth=j%9?.55:1.23;
        g.strokeStyle=j%9?rgba(milk,.14+.23*rng()):rgba(gold,.78);
        g.stroke();
      }
      for(let j=0;j<1100;j++){
        const pt=orbit(lerp(from,to,rng()),k,rng()-.5);
        disc(g,...pt,.3+.65*rng(),rgba(milk,.57*rng()));
      }
      g.restore();
    }
    if(scene.medium!=='geometry')spot(g,x,y,r*1.44,r*1.3,p.bright,.23);
    ring(g,x,y,r*1.215,rgba(gold,.7),.95,.49,PI*1.64);
    ring(g,x,y,r*1.27,rgba(p.main,.46),.63,3.7,6.8);
    strip(0,0,1);strip(1,0,1);strip(0,.66,1);
    if(scene.medium==='geometry')disc(g,x,y,r*.118,p.sun);
    else sun(g,x,y,r*.118,p,rng);
    return {x,y,r,orbit};
  }

  function fan(g,box,p,rng,scene) {
    const {x,y,r} = box, vals=scene.values, count = min(vals.length,32);
    const peak=max(1,...vals);
    const pins=[];
    const ox=x+r*.075, oy=y+r*.49;
    spot(g,x,y,r*1.22,r*1.1,p.bright,.17);
    for(let i=0;i<4;i++) {
      ring(g,ox,oy,r*(.78+i*.24),rgba(i%2?p.base:gold,.43),.73,-PI*1.11,-.068);
    }
    const spread=count<=2?.36:.76;
    const angle = i => -PI*.478 + (count===1 ? 0 : spread*(i/(count-1)-.5))*PI;
    if(count<=2){
      // Blind-emboss the empty portion of the sheet for small collections.
      for(let j=0;j<31;j++){
        const a=PI*(-.925+j*.028), len=r*(1.08+.16*sin(j*.51));
        line(g,ox,oy,ox+len*cos(a),oy+len*sin(a),rgba(p.base,.18),.95);
        disc(g,ox+len*cos(a),oy+len*sin(a),1.4,rgba(gold,.8));
      }
    }
    for(let i=count-1;i>=0;i--) {
      const s = pow(vals[i]/peak,.36);
      const a=angle(i), length=r*(.57+.84*s);
      const wid = min(.36,1.4/max(4,count));
      blade(g,ox,oy,a,length,wid,p,rng,false,count>2,scene.medium);
      const tx=ox+cos(a)*length, ty=oy+sin(a)*length;
      const px=ox+cos(a)*(length+.1*r),py=oy+sin(a)*(length+.1*r);
      line(g,tx,ty,px,py,rgba(p.main,.7),.78);
      disc(g,px,py,max(1.8,r*.011),p.base);
      pins.push([px,py]);
    }
    pins.reverse();
    for(let i=0;i<71;i++){
      const a=(-1+rng())*PI;
      const l=r*(1.04+.58*rng());
      disc(g,ox+cos(a)*l,oy+sin(a)*l,.45+1.05*rng(),rgba(gold,.8));
    }
    sun(g,ox,oy,r*.1,p,rng);
    return {x:ox,y:oy,r,marks:pins,center:[ox,oy]};
  }
  function book(g,box,p,rng,scene) {
    const {x,y,r}=box, n=min(scene.values[0],42);
    g.save(); g.translate(x,y);
    const typed=scene.medium==='ascii';
    if(typed){g.translate(0,-.284*r);g.scale(1,.79);}
    const step = .61*PI/max(n-1,1);
    const marks=[];
    ring(g,0,.6*r,1.46*r,rgba(gold,.65),1,-.9*PI,-.035*PI);
    for(let i=0;i<n;i++){
      const a=-.8*PI+i*step;
      g.save();g.translate(0,r*.6); g.rotate(a);
      const path=new Path2D();
      path.moveTo(0,0);path.bezierCurveTo(r*.61,-r*.46,r*.72,-r*.19,r*1.27,-r*.34);
      path.lineTo(r*1.23,r*.11);path.bezierCurveTo(r*.44,r*.25,r*.24,-r*.09,0,0);
      const hot = i===n-1;
      g.fillStyle=gradient(g,0,0,r*1.22,-.2*r,[[0,hot?p.accent:p.deep],[.58,hot?p.sun:mix(p.shadow,p.bright,i/n)],[1,hot?'#ffe09c':p.pale]]);
      g.fill(path);g.strokeStyle=rgba(milk,.95);g.lineWidth=1;g.stroke(path);
      g.restore();
      const v=.6*r+r*1.46*sin(a);
      marks.push([x+r*1.46*cos(a),y+(typed?.79*v-.284*r:v)]);
    }
    g.restore();
    return {x,y,r,marks};
  }

  function petals(g,w,h,p,rng,scene,box) {
    const {mobile,short,poster} = box;
    const floral = scene.art==='cover' || poster;
    const scale=mobile ? min(w*.49,h*.205) : min(h*.425,w*.293);
    const origins = floral ? [[w*.82,h*(mobile?.805:.69),scale*1.11,-1.65],[w*.13,h*1.13,scale*.81,-1.26]] :
      short ? [[w*.82,h*.66,scale,-1.38]] : [[w*(mobile?.125:.015),h*(mobile?.77:.66),scale*.90,-.95],
      [w*.97,h*(mobile?.735:.498),scale*.86,-2.65]];
    if(floral){
      sun(g,w*.642,h*(mobile?.6:.38),scale*.29,p,rng);
      layer(g,w,h,[.88,.86,.91,.83,.86,.79,.82,.7,.62],[p.pale,p.bright,p.shadow],rng,{gild:true,density:.9});
      layer(g,w,h,[.94,.95,.92,.91,.8,.75,.85,.78,.71],[p.base,p.deep],rng,{lines:21,gild:true});
    }
    const marks=[];
    origins.forEach(([x,y,r,a],idx)=>{
      spot(g,x,y,r*1.3,r,p.pale,.4);
      for(let i=0;i<10;i++){
        const k = i/9, angle = a+(k-.5)*3.47;
        const len = (.54+rng()*.52)*r;
        blade(g,x,y,angle,len,.195+rng()*.145,p,rng, i===3 && idx===0,false,scene.medium);
        marks.push([x+len*cos(angle),y+len*sin(angle)]);
      }
      for(let j=0;j<50;j++){
        const angle=a+(rng()-.5)*4, l=r*(.045+pow(rng(),2)*.35);
        const px=x+l*cos(angle),py=y+l*sin(angle);
        line(g,x,y,px,py,rgba(gold,.68),.72);
        disc(g,px,py,1.1+rng()*2,gold);
      }
      disc(g,x,y,r*.055,p.deep);
      ring(g,x,y,r*.07,rgba(milk,.64),.73);
    });
    return {x:origins[0][0],y:origins[0][1],r:scale,marks};
  }

  function hours(g,w,h,p,rng,scene,box) {
    const {mobile,short,floor} = box;
    const vals=scene.values, peak=max(...vals,1), nx=vals.length;
    const a=short?.602:mobile?.068:.064, b=mobile?.91:.935;
    const low=h*(short?.76:mobile?.817:.814);
    const radius=min(.085*w,.072*h);
    const room=low-floor-max(10,h*.017);
    const r=short?radius:min(radius,max(8,room*.4));
    const amp=short?.49*h:max(.037*h,min(h*(mobile?.276:.245),room-r*1.16));
    const marks = vals.map((n,i)=>[w*lerp(a,b,i/max(1,nx-1)),low-amp*n/peak]);
    const u0=marks[scene.index];
    if(scene.medium==='oil') {
      const wash=gradient(g,u0[0],u0[1]-r,u0[0],u0[1]+r,[[0,'#fce7b9'],[1,'#efad66']]);
      disc(g,u0[0],u0[1],r,wash);
      ring(g,u0[0],u0[1],r*1.09,rgba(gold,.61),.69,-3.54,.19);
    }else sun(g,u0[0],u0[1],r,p,rng);
    // The samples are on equally spaced hour or month boundaries. Shift the whole engraving,
    // so that the middle impression lands on the actual samples.
    g.save();
    if(short){g.beginPath();g.rect(w*.5,0,w*.5,h);g.clip();}
    g.translate(w*a,0);
    const wu=w*(b-a),pad=wu/max(1,nx-1);
    const edge=max(1,Math.ceil(max(w*a,w*(1-b))/pad)+1);
    const top=marks.map(([,y])=>y/h);
    const points=[...Array(edge).fill(top[0]),...top,...Array(edge).fill(top.at(-1))];
    g.translate(-pad*edge,0);
    const width=wu+2*pad*edge;
    layer(g,width,h,points.map((n,i)=>n-.023*(1.1+sin(i*1.35))),[p.pale,p.bright,p.paper],rng,{rough:.003,lines:14});
    layer(g,width,h,points,[p.bright,p.base,p.shadow],rng,{rough:0,lines:30,span:.4,density:1.2,gild:true});
    layer(g,width,h,points.map((n,i)=>lerp(n,.91,.47)+.015*sin(i*1.7)),[p.base,p.shadow,p.deep],rng,
      {rough:.002,lines:18,span:.27,density:.75});
    layer(g,width,h,points.map((n,i)=>lerp(n,.976,.68)+.017*sin(i*.9)),[p.shadow,p.deep],rng,
      {rough:.002,lines:12,density:.62});
    g.restore();
    if(scene.medium)Impressions.finish(g,w,h,p,scene,box,rng);
    const cadence=scene.art==='months' ? max(1,Math.ceil(43/pad)) : (mobile||short?6:3);
    g.font = (mobile?'12':'14')+'px ui-monospace, Menlo, monospace';
    g.textAlign='center';
    const foot=low+.074*h;
    for(let i=0;i<nx;i++){
      const [x,y]=marks[i];
      line(g,x,y,x,foot-9,rgba(milk,.34),.72);
      ring(g,x,y,mobile?2.25:3.85,milk,1);
      disc(g,x,y,mobile?1.6:2.7,p.main);
      if(i%cadence===0){
        g.fillStyle=milk;
        g.fillText(scene.art==='months'?scene.names[i]:String(i).padStart(2,'0')+'时',x,foot+9);
      }
    }
    return {marks,x:u0[0],y:u0[1],r};
  }

  function gate(g,w,h,p,rng,scene,box) {
    const {mobile,short,floor}=box, x0=w*(short?.76:.50);
    // The engraved rim clears the last line, even with a two-line title and a note.
    const baseline = h*(mobile?.76:.695), radius=min(w*.102,h*.117);
    const clear = floor+max(10,h*.022);
    const y0=short?baseline:clamp(clear+radius*1.16,baseline,h*(mobile?.83:.79));
    const r=short?radius:min(radius,max(.037*h,(y0-clear)/1.16));
    const dip=(y0-baseline)/h;
    if(scene.medium==='geometry')disc(g,x0,y0,r,p.sun);
    else sun(g,x0,y0,r,p,rng);
    const segs = [
      [.27,.34,.49,.45,.56,.68,.76,.71,.54,.61,.41,.22,.31],
      [.36,.50,.53,.64,.67,.74,.85,.78,.74,.57,.61,.42,.31],
      [.55,.57,.67,.68,.78,.83,.89,.82,.71,.68,.56,.53,.45],
      [.69,.82,.79,.81,.88,.91,.938,.92,.85,.71,.64,.67,.52],
      [.87,.82,.92,.93,.94,.98,.986,.95,.94,.85,.75,.79,.70]
    ];
    const tones=[p.pale,mix(p.pale,p.bright,.56),p.bright,p.base,p.shadow,p.deep];
    g.save();
    if(short){g.translate(w*.5,0);w*=.5;}
    segs.forEach((series,i)=>{
      const points = series.map((v,j)=>{
        const e = j/12;
        const depth = mobile?.49:short?.97:1;
        const val = 1-(1-v)*depth;
        const bank=max(val,.34+max(0,.54-abs(e-.5))*0.61);
        return bank+dip*pow(sin(PI*e),4)*min(.92,(1-bank)*4.6);
      });
      if(scene.medium==='geometry')Impressions.valley(g,w,h,points,p,i);
      else layer(g,w,h,points,[tones[i],tones[i+1]],rng,{rough:.019,density:.98,lines:19,gild:i===2});
    });
    g.restore();
    const n = min(180,max(24,scene.values[1])), marks=[];
    for(let i=0;i<n;i++){
      const k=(i+.5)/n;
      const x=x0+(k-.5)*w*.83;
      const y=y0+h*.07-h*(mobile?.3:.58)*pow(k-.5,2);
      marks.push([x,y]);
    }
    return {x:x0,y:y0,r,marks};
  }

  // Each ring records an independent opening phrase. No line implies that one followed the other.
  function voices(g,w,h,p,rng,scene,box) {
    const {x,y,r,mobile}=box;
    const counts=scene.values, peak=max(...counts);
    const centres=[[x-r*.305,y+r*.26],[x+r*.501,y-r*.31]];
    const orbit=(i,u,s=1)=>{
      const a=tau*u, [cx,cy]=centres[i];
      const rad=(i?.675:.835)*r*s;
      const xx=cos(a)*rad,yy=sin(a)*rad*.645;
      return [cx+.824*xx+.566*yy, cy-.566*xx+.824*yy];
    };
    if(scene.medium==='comic')return Impressions.planets(g,w,h,p,rng,box,centres,orbit,counts);
    const points=[];
    spot(g,x,y,r*1.46,r*1.38,'#287d8f',.35);
    for(let i=0;i<2;i++){
      const [cx,cy]=centres[i];
      const ink=i?'#8bddd7':'#f5bd6e';
      for(let j=-6;j<=8;j++){
        g.beginPath();
        for(let k=0;k<=128;k++)g.lineTo(...orbit(i,k/128,1+j*.042));
        g.strokeStyle=rgba(ink,j===0?.82:j%4===0?.4:.16);
        g.lineWidth=j===0?1.05:.65; g.stroke();
      }
      for(let j=0;j<790;j++){
        const [u,v]=orbit(i,rng(),.64+rng()*.80);
        disc(g,u,v,.15+rng()*.85,rgba(ink,rng()*.49));
      }
      const size=r*(.082+.135*sqrt(counts[i]/peak));
      spot(g,cx,cy,size*2.78,size*2.78,ink,.52);
      sun(g,cx,cy,size,p,rng,i===1);
      const n=min(counts[i],240);
      points.push(Array.from({length:n},(_,j)=>orbit(i,(j+.5)/n,1.28)));
    }
    const low=(y+.97*r)/h;
    layer(g,w,h,[low+.08,low+.01,low-.01,low+.04,low+.08,low,low-.024,low+.06,low-.05,low-.11],
      ['#16516a','#0a263b','#071426'],rng,{rough:.013,lines:16,density:.58,gild:true});
    layer(g,w,h,[low+.11,low+.09,low+.13,low+.11,low+.09,low+.07,low+.13,low+.085,low+.033,low-.042],
      ['#155268','#0a233d','#07182b'],rng,{rough:.012,lines:13,opacity:.9});
    return {x,y,r,centres,orbit,points,mobile};
  }

  function nocturne(g,w,h,p,rng,scene,box) {
    if(scene.medium==='ink')return Impressions.moonwash(g,w,h,p,rng,box,scene);
    const {x,y,r,mobile} = box, moon=scene.art==='moon';
    const lineY = y+.37*r;
    if(moon){
      sun(g,x,y-.2*r,r*.63,p,rng,true);
      for(let i=0;i<4;i++){
        ring(g,x,y-.2*r,r*(.74+i*.079),rgba('#ffd387',.18+.055*i),.8,.92*PI+i*.42,1.79*PI+i*.19);
      }
    } else {
      spot(g,x,y,r*1.22,r*1.3,'#2987a2',.31);
      for(let i=0;i<3;i++){
        ring(g,x,y+.34*r,r*(.79+.12*i),rgba('#92e0ef',.29),.73,PI*1.045,PI*1.95);
      }
    }
    const low=lineY/h;
    g.save();
    layer(g,w,h,[low+.033,low-.008,low-.054,low+.014,low+.019,low+.002,low-.066,low-.022,low+.026,low-.062],
      ['#216079','#0b3048','#06162c'],rng,{rough:.009,lines:20,span:.27,opacity:.76});
    layer(g,w,h,[low+.034,low+.007,low+.048,low+.036,low+.022,low+.04,low-.025,low+.043,low+.021,low-.042],
      ['#0e3a53','#071931','#061225'],rng,{rough:.005,lines:3,span:.17});
    if(!mobile){
      const a=moon?.46:.43, b=moon?.59:.59;
      g.fillStyle=gradient(g,w*a,0,w*b,0,moon?[[0,rgba('#06182e',0)],[1,rgba('#06182e',.81)]]:[[0,rgba('#06182e',.81)],[1,rgba('#06182e',0)]]);
      g.fillRect(0,0,w,h);
    }
    g.restore();
    const marks = [], n=min(180,scene.values[0]);
    for(let j=0;j<550;j++){
      const u=rng(), v=pow(rng(),1.7), yy=lineY+r*.02+max(0,(h-lineY))*v;
      const dx = (u-.5)*r*(moon?.22+v:2.2);
      const len = r*.15*rng()*(1+v);
      const col = moon ? (j%4===0?milk:'#ffc265'):'#62adc1';
      line(g,x+dx-len*.5,yy,x+dx+len*.5,yy,rgba(col,rng()*(1-v)*.75),.25+1.6*rng());
    }
    for(let i=0;i<n;i++){
      const a = (i+.5)/n, phi = PI*(1.02+.96*a);
      if(moon){
        marks.push([x+cos(phi)*r*.84, y-.05*r+sin(phi)*r*.94]);
      } else {
        const x0=x+cos(phi)*r*(.85+.24*rng()), y0=y+.34*r+sin(phi)*r*(.83+.43*rng());
        line(g,x0,y0,x0+r*.06,y0-.17*r,rgba('#e2f4f8',.10+.28*rng()),.7);
        marks.push([x0,y0]);
      }
    }
    return {x,y,r,marks,lineY,mobile};
  }

  function plate(g,w,h,scene,theme,world,options={}) {
    const {art}=scene;
    const night=scene.mood==='night', p=palette(world,theme,night,scene.medium || 'classic');
    const mobile = options.portrait ?? ((w<=760 || w/h<=.8) && !(w>h && h<=540));
    const short = h<=540 && w>h;
    const floor = options.floor || 0;
    const reverse=mobile && art==='curl';
    const top = reverse?max(60,h*.085):max(h*.455, floor+11), bottom=reverse?(options.copyTop||h*.52)-9:h*.91;
    const end = art==='coda', poster=options.poster;
    const left=['curl','moon','leaves'].includes(art);
    const x = mobile ? w*.5 : w*(left?.296:.726);
    const y = mobile ? (top+bottom)*.5 : h*(art==='voices'?.485:night?.44:.5);
    const r = mobile ? max(24,min(w*(art==='fleet'||art==='voices'?.31:.35),(bottom-top)*.395)) : min(w*.195, h*(short?.294:.328));
    const box={mobile,short,end,poster,x,y,r,floor,effect:options.effect,boat:options.boat};
    const seed=options.seed || 187;
    const rng=random(seed);
    g.save(); Mineral.smoothCtx(g);
    if(!scene.medium || !Impressions.ground(g,w,h,p,scene.medium,rng))sky(g,w,h,p,rng);
    // Keep an exact strip of the unprinted sky. A flat overlay would leave a seam.
    let skyMargin;
    if(short && ['hours','months','rift'].includes(art)){
      skyMargin=document.createElement('canvas');
      const width=Math.ceil(g.canvas.width*.58);
      skyMargin.width=width;skyMargin.height=g.canvas.height;
      const m=skyMargin.getContext('2d');
      m.drawImage(g.canvas,0,0);
      m.globalCompositeOperation='destination-in';
      m.fillStyle=gradient(m,.5*g.canvas.width,0,width,0,[
        [0,'#fff'],[.38,rgba('#ffffff',.69)],[1,rgba('#ffffff',0)]
      ]);
      m.fillRect(0,0,width,skyMargin.height);
    }
    let meta;
    const subject = {...scene,intensity: ((seed%247)/247)};
    if (art==='cover' && world==='bloom') meta=petals(g,w,h,p,rng,subject,box);
    else if(art==='cover'||end) meta=horizon(g,w,h,p,rng,subject,box,world);
    else if(art==='curl') meta=curl(g,box,p,rng,scene);
    else if(art==='orbit') meta=orbitPlate(g,box,p,rng,scene);
    else if(art==='fleet') meta=fan(g,box,p,rng,scene);
    else if(art==='leaves') meta=book(g,box,p,rng,scene);
    else if(art==='petals') meta=petals(g,w,h,p,rng,scene,box);
    else if(art==='hours'||art==='months') meta=hours(g,w,h,p,rng,scene,box);
    else if(art==='rift') meta=gate(g,w,h,p,rng,scene,box);
    else if(art==='voices') meta=voices(g,w,h,p,rng,scene,box);
    else if(night) meta=nocturne(g,w,h,p,rng,scene,box);
    else throw new Error('Unknown plate '+art);
    if(scene.medium && art!=='hours' && art!=='months'){
      Impressions.finish(g,w,h,p,scene,{...box,...meta},rng);
    }
    if(skyMargin){
      g.save();g.resetTransform();g.drawImage(skyMargin,0,0);g.restore();
    }
    if(art==='cover' || (art==='rift'&&!short)){
      const bottom=poster?.815:.865;
      g.fillStyle=gradient(g,0,h*bottom,0,h,[
        [0,rgba(p.deep,0)],[.4,rgba(p.deep,.24)],[.73,rgba(p.deep,.71)],[1,rgba(p.deep,.91)]
      ]);
      g.fillRect(0,h*bottom,w,h*(1-bottom)+1);
    }
    const grainAmount={geometry:3,ascii:3,paper:19,comic:8,oil:22,ink:14,wash:18,wood:23};
    grain(g,w,h,rng,grainAmount[scene.medium] || (night?16:15));
    g.restore();
    return {...box,...meta,p};
  }
  return { plate, random, spot, ring, disc, line, gradient, mix, rgba, clamp, lerp };
})();
