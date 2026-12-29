/* A poem gives the book one traveller. All coordinates come from the current
   spread. A cut changes the perspective and the brush, never the statistic. */
const Voyage = (() => {
  const {PI,sin,cos,abs,min,max,exp,round}=Math;
  const {line,disc,ring,rgba,clamp,lerp,gradient,mix,random}=Printmaking;
  const paper='#fff6d9', gold='#e1b46c';
  const cache=new Map();

  // Draw in a 180-unit square. The waterline of each boat lies at y=143.
  // A single cinnabar sail ties these distinct views of a very small boat.
  function boat(g,m,p) {
    const red=p.night?'#f17a42':p.sun;
    const deep=p.night?'#072033':p.deep, rust=p.night?'#d55321':'#ab321c';
    const shape=(d,c)=>{g.fillStyle=c;g.fill(new Path2D(d));};
    const pen=(d,c,w)=>{g.strokeStyle=c;g.lineWidth=w;g.stroke(new Path2D(d));};
    if(m==='ascii'){
      const glyphs=[
        '       |\\','     .:|#\\','    .:#|##\\  |\\','   .###|###\\ |#\\',
        '  .####|####\\|##\\','      _|_    |','\\____/___\\___|___/',
        ' \\______________/','   ~  --  -  ~  '
      ];
      g.font='bold 15px Menlo,Consolas,monospace';g.textAlign='center';
      for(const [j,str] of glyphs.entries()){
        for(const [i,c] of [...str].entries()){
          g.fillStyle=j<5?(c==='|'?p.ink:p.sun):j===8?p.bright:p.main;
          g.fillText(c,14+i*8.85,34+j*15);
        }
      }
      return;
    }
    if(m==='geometry'){
      shape('M8 118H174L137 143H40Z',deep);
      shape('M80 118H174L137 143Z',p.pale);
      line(g,9,118,173,118,paper,2.4);
      shape('M79 22V110H20Z',rust);
      shape('M79 22V110L47 72Z',red);
      shape('M89 53L149 110H89Z',red);
      disc(g,107,95,9,paper);
      line(g,84,15,84,125,deep,2.1);
      return;
    }
    if(m==='paper'){
      shape('M8 108L171 99L133 142L42 142Z',p.shadow);
      shape('M8 108L90 105L42 142Z',p.bright);
      shape('M92 105L171 99L133 142Z',deep);
      shape('M34 100Q24 53 86 16L90 102Z',rust);
      shape('M34 100L86 16Q102 55 90 102Z',red);
      shape('M96 46Q140 58 149 97L96 99Z',p.base);
      shape('M96 46L149 97L96 99Z',p.bright);
      for(let i=0;i<3;i++){
        const y=54+16*i;
        pen('M'+(56-6*i)+' '+(y+6)+'Q75 '+y+' 84 '+(y-9),paper,2.5);
      }
      for(let j=0;j<4;j++)disc(g,69+13*j,122,3,paper);
      return;
    }
    if(m==='ink'||m==='line'){
      const ink=m==='line'?p.main:deep;
      if(m==='ink'){
        shape('M8 128 Q76 139 172 115 Q164 128 133 140 Q43 150 8 128Z',ink);
        shape('M32 127 Q39 99 58 99 Q83 98 90 130Z',ink);
        pen('M13 129Q101 139 172 115',paper,1.55);
        line(g,93,26,97,131,deep,2.9);
        shape('M87 34Q65 43 52 54Q31 79 37 110L93 99Z',red);
        shape('M55 57Q51 84 38 110L55 107Z',rust);
        pen('M57 53L89 39 M46 74L91 59 M39 92L93 82',rgba(paper,.84),1.6);
        line(g,98,53,153,124,ink,1.3);
        disc(g,119,101,4,ink);line(g,118,101,122,129,ink,5);
        line(g,121,109,152,146,ink,2.25);
      }else{
        pen('M12 125Q81 143 168 119L144 140Q72 149 12 125M83 116L83 22 M83 33Q31 72 28 113L83 107',ink,3);
        shape('M89 58Q132 77 140 108L90 107Z',red);
        pen('M83 25L49 28 M20 147L115 147',ink,2.2);
      }
      return;
    }
    if(m==='oil'){
      // Seen obliquely from above, the port rail disappears under the ochre deck.
      shape('M19 107Q55 146 165 95L130 137L64 145Z',deep);
      shape('M26 106L164 94L135 114L67 127Z',gold);
      line(g,62,30,83,133,deep,3);
      shape('M64 30Q9 72 42 110L93 98Z',rust);
      shape('M65 31Q109 43 100 99L65 95Z',red);
      shape('M105 55Q130 55 148 94L110 103Z',p.paper);
      pen('M32 108L70 129L152 104',paper,3.4);
      return;
    }
    if(m==='comic'){
      const stroke=(d,c)=>{shape(d,c);pen(d,deep,3.1);};
      stroke('M16 111Q68 129 169 85Q142 149 75 146Z',paper);
      shape('M37 125Q108 134 163 97Q146 138 77 145Z',deep);
      stroke('M46 47L80 19Q115 36 110 91L51 108Q36 79 46 47Z',red);
      stroke('M102 30Q129 39 142 79L117 90Z',paper);
      pen('M75 11L90 115 M47 67L105 44 M48 88L111 68 M34 117L42 47',deep,2.6);
      return;
    }
    // Gouache and engraved versions retain the bowed contour of the v6 ridges.
    const sail=gradient(g,41,32,113,112,[[0,'#f89c55'],[.54,red],[1,rust]]);
    shape('M9 116Q74 139 172 107Q161 132 135 141Q109 146 47 142Q17 136 9 116',deep);
    shape('M108 119Q112 96 124 96Q138 96 146 113Z',p.base);
    pen('M14 120Q85 140 168 111',gold,2.9);
    line(g,87,18,91,129,deep,2.3);
    shape('M83 25Q28 47 23 113Q48 106 87 109Z',sail);
    shape('M94 49Q135 65 149 100L95 106Z',m==='wash'?gold:p.bright);
    shape('M83 25L87 109Q66 104 50 109Q43 62 83 25',rgba(rust,.28));
    for(let j=0;j<5;j++){
      const y=49+j*13;
      pen('M'+(44-4*j)+' '+(y+8)+'Q63 '+y+' 85 '+(y-8),rgba(paper,.62),1.32);
    }
    disc(g,27,112,3.4,gold);
  }

  function icon(g,role,m,p){
    // Distil each image down to two or three shapes, in the book's own inks.
    const accent=p.night?'#ffa05a':p.sun, base=p.night?'#f1d3a4':p.shadow;
    const deep=p.night?'#ffe6bc':p.deep;
    const silk=m==='mineral'||m==='wash';
    const geom=m==='geometry',ink=m==='ink'||m==='line',cut=m==='paper';
    const vermilion=silk?gradient(g,63,49,107,141,[[0,'#f79849'],[1,'#b23321']]):accent;
    const leaf=silk?gradient(g,41,49,139,141,[[0,p.bright],[1,base]]):base;
    const shape=(d,c)=>{
      const path=new Path2D(d);
      g.fillStyle=c;g.fill(path);
      if(ink||m==='comic'){
        g.strokeStyle=m==='comic'?p.deep:deep;g.lineWidth=m==='comic'?3.4:1.6;g.stroke(path);
      }
    };
    const ray=(n,draw)=>{
      g.save();g.translate(90,89);
      for(let i=0;i<n;i++){draw(i);g.rotate(PI*2/n);}
      g.restore();
    };
    const aperture=(x,y,r)=>{
      g.save();g.globalCompositeOperation='destination-out';disc(g,x,y,r,'#000');g.restore();
    };
    switch(role){
      case 'crane':
      case 'bird':{
        const long=role==='crane';
        shape(geom?'M12 24L98 90L68 106Z':'M11 27Q61 32 102 93L63 108Q36 94 11 27',leaf);
        shape(geom?'M73 93L132 26L104 103Z':'M74 91Q87 43 133 22Q131 73 101 109Z',vermilion);
        shape(long?'M7 143L65 97Q86 85 130 85L151 78L176 85L154 89Q137 92 104 101Q91 121 70 113Z':
          'M7 141L62 98Q97 78 139 77L171 87L148 91Q121 116 67 114L30 158L44 122Z',deep);
        if(long){line(g,80,105,27,151,base,2.7);line(g,76,105,16,150,base,2.1);}
        disc(g,144,80,6,accent);
        if(cut||silk)for(let i=0;i<3;i++)line(g,31+8*i,47+5*i,60+11*i,98,paper,1.7);
        break;
      }
      case 'moon':case 'sun':{
        const moon=role==='moon';
        const glow=moon?mix('#fff5ca',p.pale,.41):vermilion;
        if(geom&&!moon){
          ray(8,()=>shape('M0 1L-25 -60L25 -60Z',glow));
        }else disc(g,90,90,61,glow);
        if(moon){
          ring(g,90,90,61,base,ink||geom?3.1:1.6);
          aperture(113,67,53);
          if(cut)for(let j=0;j<5;j++)aperture(42+3*j*j,84+20*j-2*j*j,4);
          if(geom)shape('M109 70L119 37L136 68Z',accent);
          else disc(g,121,55,8,accent);
        }else if(cut||geom){
          for(let j=0;j<4;j++)line(g,33,101+j*9,148,101+j*9,p.paper,3.1);
        }
        break;
      }
      case 'drop':
        shape(geom?'M90 16L141 104L90 161L39 103Z':'M90 15C86 49 35 72 41 116C47 171 139 172 142 111C141 73 109 47 90 15',leaf);
        shape('M88 56Q78 103 115 133Q41 136 88 56',p.bright);
        disc(g,77,106,19,vermilion);disc(g,68,98,6,paper);
        break;
      case 'hill':
        shape(geom?'M7 122L73 22L103 78L128 51L173 122Z':'M6 122Q38 105 64 33Q76 1 101 80Q123 33 140 78Q153 117 176 122Z',p.bright);
        shape('M7 125L80 76L108 104L132 81L174 120Q103 167 7 125Z',leaf);
        disc(g,124,38,19,accent);
        line(g,24,130,156,126,gold,1.35);break;
      case 'cloud':
        if(geom)shape('M19 104L39 64L60 64L81 35L127 72L139 72L152 104Z',leaf);
        else for(const [x,y,r] of [[51,92,28],[83,77,38],[122,94,26]])disc(g,x,y,r,leaf);
        shape('M10 122Q82 106 166 112Q137 137 10 122Z',base);
        ring(g,82,78,22,paper,3,.28,PI*1.87);
        line(g,46,103,162,102,paper,2);
        disc(g,132,55,14,accent);break;
      case 'leaf':
        shape(geom?'M28 146L62 46L155 22L119 115Z':'M24 144Q27 36 158 22Q131 157 24 144',vermilion);
        shape('M24 144L158 22Q120 149 24 144',base);
        for(let j=0;j<4;j++)line(g,55+19*j,115-j*17,57+j*19,73-11*j,paper,2.5);
        line(g,11,159,151,27,gold,2.7);break;
      case 'blossom':
        ray(5,i=>{
          shape(geom?'M0 -4L-30 -48L0 -71L29 -47Z':'M0 3C-63 -41 -22 -80 0 -65C36 -84 48 -37 0 3',i%2?accent:vermilion);
          if(cut)aperture(0,-42,8);
        });
        disc(g,90,89,17,base);
        ray(9,()=>{line(g,0,0,0,-24,paper,1.5);disc(g,0,-23,2.8,paper);});break;
      case 'lotus':
        g.save();g.translate(90,136);
        for(let j=3;j>=0;j--)for(const d of j?[1,-1]:[1]){
          g.save();g.rotate(d*j*.41);
          shape(geom?'M0 0L-22 -51L0 -104L24 -51Z':'M0 0Q-53 -35 0 -107Q49 -46 0 0',j<2?(j?accent:vermilion):j===2?p.bright:base);
          line(g,0,0,0,-84,paper,1.6);g.restore();
        }
        g.restore();line(g,31,143,146,143,base,2);break;
      case 'kite':
        shape('M23 49L101 16L150 75L65 121Z',vermilion);
        shape('M101 16L93 60L23 49Z M150 75L93 60L65 121Z',base);
        g.beginPath();g.moveTo(65,120);g.bezierCurveTo(39,124,82,150,18,161);
        g.strokeStyle=deep;g.lineWidth=2.8;g.stroke();
        line(g,64,123,100,18,paper,1.6);line(g,23,49,150,75,paper,1.6);break;
      case 'butterfly':
        for(const d of [1,-1]){
          g.save();g.translate(90,99);g.scale(d,1);
          shape(geom?'M0 0L62 -64L75 3Z':'M1 3Q77 27 70 -63Q10 -53 1 3Z',vermilion);
          shape('M0 3C94 -13 40 84 0 3Z',base);
          disc(g,43,-25,11,paper);
          line(g,0,-9,14,-43,deep,2.7);
          g.restore();
        }
        line(g,90,84,90,124,deep,6);break;
      case 'star':
        ray(4,i=>shape('M0 0L-19 -14L0 -73L19 -14Z',i%2?base:accent));
        disc(g,90,89,14,paper);break;
      case 'lantern':
        shape(geom?'M72 14H108L147 64L116 123H65L32 64Z':'M72 14H108Q174 70 117 123H63Q7 68 72 14Z',vermilion);
        for(const j of [0,1,2])line(g,56+29*j,35,70+20*j,121,paper,1.55);
        line(g,71,15,111,15,deep,6);line(g,65,123,117,123,deep,6);
        line(g,90,127,86,165,accent,4);
        disc(g,87,142,5,base);break;
      case 'flake':
        ray(6,()=>{
          line(g,0,0,0,-71,base,5);
          for(const d of [-1,1])line(g,0,-34,d*21,-54,base,5);
        });
        disc(g,90,89,14,accent);break;
      case 'duck':
        shape(geom?'M12 81L98 90L116 48H149V104L111 141H55Z':'M15 79Q62 107 99 80Q96 49 127 47Q155 44 149 83Q150 146 73 140Q24 133 15 79',leaf);
        shape('M21 92Q82 74 102 111Q68 127 21 92',p.bright);
        shape('M144 64L175 75L146 81Z',accent);
        disc(g,131,63,5,paper);break;
      case 'bridge':
        shape(geom?'M9 129L9 89L89 44L171 89V129H140L90 77L40 129Z':
          'M9 132V93Q90 2 171 93V132H142C129 61 51 61 38 132Z',leaf);
        line(g,8,138,170,138,base,3);
        disc(g,88,36,18,vermilion);
        for(let i=0;i<5;i++)line(g,25+i*32,75-17*sin(i*PI/4),25+i*32,97-17*sin(i*PI/4),paper,2.4);
        break;
      case 'seed':
        shape(geom?'M90 91L23 68L37 23L74 40Z':'M90 88Q23 90 24 23Q79 22 90 88',leaf);
        shape(geom?'M93 80L111 27L158 24L141 68Z':'M91 85Q93 27 156 25Q149 87 91 85',p.bright);
        line(g,64,50,105,110,base,2.9);
        shape('M58 94C21 105 32 156 84 152C134 148 148 77 107 75C82 73 88 104 58 94',vermilion);
        line(g,53,109,73,106,paper,4.5);
        break;
      case 'cup':
        shape(geom?'M21 76H159L111 135H69Z':'M21 76H159Q147 134 90 136Q33 134 21 76',leaf);
        shape('M61 136L116 136L124 145H55Z',base);
        line(g,30,85,150,85,paper,3);
        disc(g,90,107,11,vermilion);
        for(const d of [-1,1]){
          g.beginPath();g.moveTo(90+d*16,62);g.bezierCurveTo(65+d*16,40,114+d*16,47,90+d*16,22);
          g.strokeStyle=accent;g.lineWidth=4;g.stroke();
        }break;
      case 'vase':
        shape(geom?'M63 25H117L111 64L149 102L129 146H51L31 102L69 64Z':
          'M64 24H116Q94 59 127 71Q170 101 124 146H56Q10 101 53 71Q86 59 64 24',leaf);
        shape('M125 79Q159 84 172 48L154 51Q149 74 118 67Z',base);
        line(g,61,26,119,26,accent,6);
        disc(g,89,106,17,vermilion);disc(g,83,100,6,paper);
        break;
      case 'tower':
        for(let j=0;j<3;j++){
          g.save();g.translate(90,125-36*j);g.scale(1-j*.128,1);
          shape('M-29 12L-27 -19H28L30 12Z',base);
          shape('M-63 -23Q-24 -19 0 -51Q23 -19 63 -23L40 -11H-39Z',vermilion);
          for(const dx of [-14,0,14])line(g,dx,6,dx,-5,paper,5);
          g.restore();
        }
        line(g,90,5,90,29,deep,3);break;
      default:throw Error('Unknown traveller '+role);
    }
    if(cut&&!['moon','blossom','crane','bird','sun'].includes(role)){
      for(let j=0;j<4;j++)aperture(69+14*j,94,3.2);
    }
  }

  function make(sc,poem,p) {
    const m=sc.medium;
    const key=[m,poem.traveller,p.main,p.night].join('/');
    if(cache.has(key))return cache.get(key);
    const c=document.createElement('canvas');c.width=c.height=288;
    const g=c.getContext('2d',{willReadFrequently:true});
    g.scale(1.6,1.6);
    const isBoat=poem.traveller==='junk';
    if(isBoat)boat(g,m,p);
    else icon(g,poem.traveller,m,p);
    if(!(isBoat&&m==='ascii'))Impressions.finish(g,180,180,p,sc,{},random(179),true);
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(key,c);
    return c;
  }

  function location(w,h,sc,box,poem,s){
    const {art}=sc,{x,y,r,mobile,short,poster,marks,lineY}=box;
    const {t,dx,dy,flip,idx,age,still,dir}=s;
    const k=still?0:1,ph=sin(.413*t)*k;
    const entry=still||poster?0:exp(-age*2.6)*(dir===-1?-1:1);
    const drift=ph*.46+dx*.89-entry;
    const scale=min(w,h);
    let u=x,v=y,size=scale*.119,roll=.024*ph;
    switch(art){
      case 'cover':{
        const bloom=!box.crest;
        const tx=box.inlet?.mid ?? (bloom?(mobile?.41:.567):(mobile?.45:.643));
        const travel=box.inlet?box.inlet.width*.38:mobile?.113:.091;
        const f=clamp(tx+travel*drift,mobile?.325:.43,mobile?.73:.817);
        u=f*w;
        size=scale*(mobile?.195:.138)*(1+.077*ph);
        v=bloom?h*(mobile?.835:.79):h*box.crest(f)+size*.009;
        if(mobile&&!poster)v=max(v,box.floor+size*.84);
        if(poster){u=w*(bloom?.38:.438);v=h*(bloom?.795:.77);size=w*.189;}
        v=min(v,h*.895);
        break;
      }
      case 'fleet':{
        const current=marks[idx]||[x,y];
        u=x+(current[0]-x)*.22+r*.217*drift;
        v=y+.522*r+dy*.057*r;
        size=r*.54;
        break;
      }
      case 'orbit':{
        const theta=.264-.117*dx+.044*ph-.063*entry;
        const q=box.orbit(theta,0),z=box.orbit(theta+.16,1);
        u=lerp(q[0],z[0],flip);v=lerp(q[1],z[1],flip);
        size=r*.443;
        roll=-.14+ph*.047;
        break;
      }
      case 'leaves':
        u=x+r*(.5*drift+(flip-.5)*.41);v=y+r*(.836+.063*dy);
        size=r*.733;roll=0;break;
      case 'hours':case 'months':{
        const [a,b]=s.focus||marks[idx]||[x,y];
        size=clamp(scale*.094,35,mobile?54:98);
        v=b-9;
        if(!short&&v-size*.76<box.floor+8)v=b+size*.75+11;
        u=clamp(a,.51*size,w-.51*size);
        break;
      }
      case 'voices':{
        const q=box.orbit(0,.223+.068*drift,1.2);
        const z=box.orbit(1,.31+.078*drift,1.17);
        u=lerp(q[0],z[0],flip);v=lerp(q[1],z[1],flip);
        size=.43*r;roll=-.2+.13*ph;break;
      }
      case 'petals':
        size=min(.41*r,scale*.124);
        u=mobile?w*(.47+.211*drift):max(w*.687+size*.48,w*(.817+.066*drift-.044*flip));
        v=h*(mobile?.82:short?.895:.733)+.118*r*dy;
        break;
      case 'moon':case 'lights':
        size=r*.435;u=x+r*(.51*drift+.48*flip-.123);v=lineY+r*(.18+.089*dy);break;
      case 'curl':{
        const q=box.spiral(.6+.193*drift+.1*flip,.04);
        u=box.center[0]+q[0]*r;v=box.center[1]+q[1]*r;
        size=r*.47;roll=.17*ph;break;
      }
      case 'rift':{
        const q=marks[round(clamp(.41+.18*drift+.26*flip)*(marks.length-1))];
        u=q[0];v=q[1]+9;size=min(scale*.105,r*1.25);
        break;
      }
      case 'coda':
        u=w*(short?.076:mobile?.168:.165)+w*(short?.013:mobile?.052:.056)*drift;
        v=h*(mobile?.921:short?.876:.857)+dy*h*.028;
        size=scale*(mobile?.114:.081);break;
    }
    size=clamp(size,scale<355?25:35,max(42,scale*.225));
    if(poem.traveller!=='junk'){
      v-=size*.23;
      if(['bird','crane','kite','butterfly'].includes(poem.traveller)){
        roll+=sin(t*.51)*.159*k;
        v+=size*(.12*ph-.157);
      }
      if(['flake','blossom','leaf'].includes(poem.traveller))roll+=.46*ph;
    }
    const bob=sin(t*1.63)*.016*size*k;
    u=clamp(u,.49*size,w-.49*size);
    v=clamp(v+bob,.75*size,h-.1*size);
    return {u,v,size,roll:roll+dx*.043};
  }

  function draw(g,w,h,sc,box,poem,s){
    const {u,v,size,roll}=location(w,h,sc,box,poem,s);
    const ink=make(sc,poem,box.p);
    const sail=poem.traveller==='junk';
    const type=sc.medium==='ascii';
    g.save();
    g.translate(u,v);g.rotate(type?0:roll);
    if(sail&&type){
      g.font='600 '+size*.084+'px Menlo,Consolas,monospace';
      g.textBaseline='middle';g.textAlign='center';
      for(let j=0;j<3;j++){
        const t=s.t*(.13+j*.037);
        const step=size*.079;
        const span=min(w*.28,size*(1.27-.25*j));
        for(let i=-13;i<=13;i++){
          const x=i*step-size*.07+sin(t*3+j*.74)*step;
          if(abs(x)>span||!j&&abs(x)<size*.48)continue;
          const freq=sin(i*.65+t*4+j);
          if(freq<-.533)continue;
          g.fillStyle=rgba(box.p.main,.65-j*.14);
          g.fillText(freq>.48?'~':j?'.':'-',x,j*step);
        }
      }
    }
    if(sail&&sc.art==='fleet'){
      const ax=box.x-u,ay=box.y-v;
      for(const d of [-1,1]){
        g.beginPath();g.moveTo(ax,ay+box.r*.085);
        g.quadraticCurveTo(ax*.47+d*size*.205,ay*.46,d*.38*size,-.186*size);
        g.strokeStyle=rgba(box.p.base,.72);g.lineWidth=.8;g.stroke();
      }
    }
    if(sail&&!type&&sc.medium!=='geometry'&&sc.art!=='fleet'){
      const ripple=box.p.night?gold:box.p.main;
      for(let i=0;i<5;i++){
        const n=(i+1)/5;
        const shift=sin(i*.31+s.t*1.22)*.067*size;
        const a=size*(.55-.34*n),y=size*n*.105;
        const stroke=box.crest&&i<3?paper:ripple;
        line(g,shift-a,y,shift+a*.72,y,rgba(stroke,.58-n*.36),.67+.52*(i%2));
      }
    }
    g.drawImage(ink,-size*.5,-size*(sail?.793:.61),size,size);
    if(sail&&box.crest){
      // A tapering lip of reflected paper hides the keel as it crosses each crest.
      g.beginPath();g.moveTo(-size*.86,size*.023);
      g.quadraticCurveTo(-.22*size,-.033*size,.56*size,-.016*size);
      g.quadraticCurveTo(.03*size,.031*size,-.86*size,size*.023);
      g.fillStyle=rgba(paper,.85);g.fill();
    }
    g.restore();
    return [u,v,size];
  }

  function poster(g,w,h,sc,box,poem){
    draw(g,w,h,sc,box,poem,{t:0,age:10,dx:0,dy:0,flip:0,idx:0,still:true});
  }
  return {draw,poster};
})();
