// Story-first fallback stage.
// It is intentionally one continuous moving mark plus its environment, not the
// historical pond / fish / point-field template. A custom Stage can replace it
// after reading the same seventh `context` argument.
const Stage = (() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = (value) => {
    let h = 2166136261;
    for (const ch of String(value || 'subject')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967296;
  };
  const palette = {
    paper: '#f4f0e8',
    ink: '#273a3d',
    accent: '#c87932',
    dim: '#778786',
    nightBg: '#142a2b',
    nightInk: '#f4eee0',
    nightAccent: '#e7bd72',
    posters: ['#f4f0e8', '#eff1ec', '#ece8df'],
  };

  function live(pool, media, modal, days = [], glow, agentCount = 1, context = {}) {
    const ctx = context || {}, narrative = ctx.narrative || {}, plans = ctx.scenes || {};
    const colors = { ...palette, ...(ctx.motif?.palette || {}) };
    const subjectSeed = hash(narrative.cursorSubject || narrative.subject || 'subject');
    const paper = pool.getContext('2d');
    const light = glow.getContext('2d');
    let w = 1, h = 1, dpr = 1, key = 'cover', detail = 0, selected = -1;
    let now = 0, frame = 0, last = 0, active = false, reduced = media.matches;
    let target = null, pulse = null, lamp = false, nodes = [];
    let subject = { x: 0, y: 0, tx: 0, ty: 0, angle: 0, size: 1 };

    function resize() {
      w = Math.max(1, innerWidth);
      h = Math.max(1, innerHeight);
      dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3024000 / (w * h)));
      for (const c of [pool, glow]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        c.style.width = w + 'px';
        c.style.height = h + 'px';
      }
      paper.setTransform(dpr, 0, 0, dpr, 0, 0);
      light.setTransform(dpr, 0, 0, dpr, 0, 0);
      makeNodes();
      setPose(true);
      paint();
      sync();
    }

    function plan() { return plans[key] || {}; }
    function layout() { return plan().layout || (key === 'cover' ? 'hero' : 'split'); }

    function makeNodes() {
      const count = Math.max(1, days.length);
      const cx = w * 0.34, cy = h * 0.49, radius = Math.min(w, h) * 0.27;
      nodes = days.map((value, i) => {
        const a = -Math.PI * 0.82 + (i / Math.max(1, count - 1)) * Math.PI * 1.64;
        return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius, r: 5 + 17 * Math.sqrt(clamp(value)), i };
      });
    }

    function basePose() {
      const t = now * 0.001;
      const l = layout(), p = plan();
      const drift = Math.sin(t * 0.44 + subjectSeed * 12) * Math.min(w, h) * 0.025;
      let x = w * 0.72, y = h * 0.47, size = Math.min(w, h) * 0.12, angle = -0.15;
      if (l === 'hero') [x, y, size, angle] = [w * 0.72, h * 0.40 + drift, Math.min(w, h) * 0.17, -0.42];
      if (l === 'split') [x, y, size, angle] = [w * 0.72, h * 0.52 + drift, Math.min(w, h) * 0.105, 0.12];
      if (l === 'orbit') {
        const a = t * 0.45 + detail * 0.5;
        [x, y, size, angle] = [w * 0.31 + Math.cos(a) * w * 0.16, h * 0.46 + Math.sin(a) * h * 0.20, Math.min(w, h) * 0.09, a + 0.7];
      }
      if (l === 'timeline') [x, y, size, angle] = [w * (0.18 + ((t * 0.025 + detail * 0.08) % 0.65)), h * 0.34 + drift, Math.min(w, h) * 0.075, 0.15];
      if (l === 'stack') [x, y, size, angle] = [w * 0.48 + drift, h * 0.34, Math.min(w, h) * 0.13, -0.7];
      if (l === 'field') [x, y, size, angle] = [w * 0.27, h * 0.61 + drift, Math.min(w, h) * 0.085, 0.9];
      if (l === 'quiet') [x, y, size, angle] = [w * 0.70, h * 0.68 + drift, Math.min(w, h) * 0.065, -0.25];
      if (l === 'coda') [x, y, size, angle] = [w * 0.79, h * 0.34 + drift, Math.min(w, h) * 0.055, -0.9];
      if (key === 'days' && selected >= 0 && nodes[selected]) {
        ({ x, y } = nodes[selected]);
        size = Math.max(24, nodes[selected].r * 3.8);
        angle = -0.35;
      }
      if (key === 'hours') {
        const a = ((detail / 24) * TAU) - Math.PI / 2;
        x = w * 0.52 + Math.cos(a) * Math.min(w, h) * 0.20;
        y = h * 0.46 + Math.sin(a) * Math.min(w, h) * 0.20;
        angle = a + Math.PI / 2;
      }
      if (lamp) { size *= 1.12; y -= Math.min(w, h) * 0.025; }
      return { x, y, size, angle, p };
    }

    function setPose(force = false) {
      const pose = basePose();
      if (!subject.size || force) {
        subject = { x: pose.x, y: pose.y, tx: pose.x, ty: pose.y, angle: pose.angle, size: pose.size };
      } else if (!target) {
        subject.tx = pose.x; subject.ty = pose.y; subject.angle = lerp(subject.angle, pose.angle, 0.15); subject.size = lerp(subject.size, pose.size, 0.15);
      }
      if (target) { subject.tx = target.x; subject.ty = target.y; }
    }

    function path(ctx, alpha = 0.22) {
      const l = layout(), t = now * 0.001;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = key === 'failed' ? colors.nightAccent : colors.dim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (l === 'timeline') {
        ctx.moveTo(w * 0.10, h * 0.34);
        ctx.bezierCurveTo(w * 0.34, h * 0.29, w * 0.60, h * 0.44, w * 0.90, h * 0.29);
      } else if (l === 'orbit') {
        ctx.ellipse(w * 0.32, h * 0.46, w * 0.23, h * 0.25, -0.18 + Math.sin(t * 0.12) * 0.04, 0, TAU);
      } else if (l === 'stack') {
        for (let i = 0; i < 4; i++) {
          ctx.moveTo(w * (0.26 + i * 0.03), h * (0.22 + i * 0.035));
          ctx.bezierCurveTo(w * 0.44, h * (0.13 + i * 0.03), w * 0.65, h * (0.42 + i * 0.03), w * (0.82 - i * 0.02), h * (0.27 + i * 0.03));
        }
      } else if (l === 'quiet') {
        ctx.moveTo(w * 0.63, h * 0.70);
        ctx.quadraticCurveTo(w * 0.74, h * 0.53, w * 0.92, h * 0.52);
      } else if (l === 'coda') {
        ctx.moveTo(w * 0.11, h * 0.57);
        ctx.bezierCurveTo(w * 0.38, h * 0.62, w * 0.58, h * 0.30, w * 0.82, h * 0.34);
      } else {
        ctx.moveTo(w * 0.09, h * 0.60);
        ctx.bezierCurveTo(w * 0.32, h * 0.22, w * 0.64, h * 0.78, w * 0.91, h * 0.38);
      }
      ctx.stroke();
      ctx.restore();
    }

    function subjectKind() {
      const name = String(narrative.cursorSubject || narrative.subject || '').toLowerCase();
      if (/纸鸢|风筝|kite/.test(name)) return 'kite';
      if (/鱼|fish/.test(name)) return 'fish';
      if (/梅|plum/.test(name)) return 'plum';
      if (/燕|swallow/.test(name)) return 'swallow';
      if (/鹤|crane/.test(name)) return 'crane';
      if (/灯|火|lamp|light/.test(name)) return 'lamp';
      return 'abstract';
    }
    function drawSubject(ctx, x, y, size, angle, alpha = 1) {
      // The seed chooses one subject. This fallback gives common subjects a
      // recognizable primitive instead of silently reverting to a generic pet.
      const dark = key === 'failed';
      const hot = dark ? colors.nightAccent : colors.accent;
      const ink = dark ? colors.nightInk : colors.ink;
      const kind = subjectKind();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ink;
      ctx.fillStyle = hot + 'd6';
      ctx.lineWidth = Math.max(1, size * 0.018);
      if (kind === 'kite') {
        ctx.beginPath();
        ctx.moveTo(0, -size); ctx.quadraticCurveTo(size * .64, -size * .34, size * .74, 0);
        ctx.quadraticCurveTo(size * .38, size * .68, 0, size);
        ctx.quadraticCurveTo(-size * .40, size * .67, -size * .74, 0);
        ctx.quadraticCurveTo(-size * .62, -size * .34, 0, -size); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = dark ? colors.nightBg : colors.dim; ctx.lineWidth = Math.max(.8, size * .012);
        ctx.beginPath(); ctx.moveTo(0, -size * .91); ctx.lineTo(0, size * .92); ctx.moveTo(-size * .65, 0); ctx.lineTo(size * .65, 0); ctx.stroke();
        ctx.strokeStyle = ink; ctx.beginPath(); ctx.moveTo(0, size * .92); ctx.bezierCurveTo(size * .3, size * 1.45, -size * .3, size * 1.75, size * .06, size * 2.35); ctx.bezierCurveTo(size * .42, size * 2.75, -size * .35, size * 3.05, size * .06, size * 3.55); ctx.stroke();
      } else if (kind === 'fish') {
        ctx.beginPath(); ctx.moveTo(-size * .72, 0); ctx.bezierCurveTo(-size * .20, -size * .62, size * .48, -size * .48, size * .70, 0); ctx.bezierCurveTo(size * .36, size * .48, -size * .22, size * .62, -size * .72, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(size * .68, 0); ctx.lineTo(size * 1.06, -size * .34); ctx.lineTo(size * 1.06, size * .34); ctx.closePath(); ctx.stroke();
        ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(-size * .38, -size * .12, Math.max(1.5, size * .05), 0, TAU); ctx.fill();
      } else if (kind === 'plum') {
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, size * .025); ctx.beginPath(); ctx.moveTo(-size * .54, size * .64); ctx.quadraticCurveTo(-size * .1, size * .18, 0, -size * .28); ctx.stroke();
        ctx.fillStyle = hot + 'd8'; ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; const px = Math.cos(a) * size * .42; const py = Math.sin(a) * size * .42; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (kind === 'swallow') {
        ctx.beginPath(); ctx.moveTo(-size * 1.08, size * .04); ctx.quadraticCurveTo(-size * .34, -size * .72, 0, -size * .03); ctx.quadraticCurveTo(size * .34, -size * .72, size * 1.08, size * .04); ctx.quadraticCurveTo(size * .36, size * .08, 0, size * .48); ctx.quadraticCurveTo(-size * .36, size * .08, -size * 1.08, size * .04); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (kind === 'crane') {
        ctx.beginPath(); ctx.moveTo(-size * .82, size * .18); ctx.quadraticCurveTo(-size * .24, -size * .32, size * .46, -size * .04); ctx.quadraticCurveTo(size * .06, size * .26, -size * .82, size * .18); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(size * .28, size * .04); ctx.quadraticCurveTo(size * .72, -size * .56, size * .84, -size * .84); ctx.stroke();
      } else if (kind === 'lamp') {
        ctx.beginPath(); ctx.moveTo(0, -size * .85); ctx.bezierCurveTo(size * .52, -size * .28, size * .36, size * .54, 0, size * .82); ctx.bezierCurveTo(-size * .36, size * .54, -size * .52, -size * .28, 0, -size * .85); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = colors.nightInk; ctx.beginPath(); ctx.arc(0, size * .15, size * .12, 0, TAU); ctx.fill();
      } else {
        ctx.beginPath(); ctx.moveTo(-size * .76, size * .06); ctx.bezierCurveTo(-size * .30, -size * .60, size * .42, -size * .58, size * .76, 0); ctx.bezierCurveTo(size * .33, size * .32, -size * .18, size * .50, -size * .76, size * .06); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-size * .88, size * .08); ctx.quadraticCurveTo(-size * 1.35, size * .12, -size * 1.65, size * .34); ctx.stroke();
      }
      ctx.restore();
    }

    function drawNodes(ctx) {
      if (key !== 'days') return;
      ctx.save();
      ctx.strokeStyle = colors.dim + '52'; ctx.lineWidth = 1;
      ctx.beginPath();
      nodes.forEach((n, i) => i ? ctx.lineTo(n.x, n.y) : ctx.moveTo(n.x, n.y));
      ctx.stroke();
      nodes.forEach((n) => {
        ctx.globalAlpha = n.i === selected ? 1 : 0.36;
        ctx.strokeStyle = n.i === selected ? colors.accent : colors.ink;
        ctx.beginPath(); ctx.moveTo(n.x - n.r, n.y); ctx.lineTo(n.x + n.r, n.y); ctx.stroke();
      });
      ctx.restore();
    }

    function paint(dt = 0) {
      now += dt * 1000;
      setPose();
      subject.x = lerp(subject.x, subject.tx, 1 - Math.exp(-dt * 5.6));
      subject.y = lerp(subject.y, subject.ty, 1 - Math.exp(-dt * 5.6));
      paper.clearRect(0, 0, w, h);
      paper.fillStyle = key === 'failed' ? colors.nightBg : colors.paper;
      paper.fillRect(0, 0, w, h);
      path(paper, key === 'failed' ? 0.30 : 0.20);
      drawNodes(paper);
      if (key === 'stack') {
        paper.save(); paper.globalAlpha = 0.10; paper.strokeStyle = colors.ink;
        for (let i = 0; i < 6; i++) {
          paper.beginPath(); paper.arc(subject.x, subject.y, subject.size * (0.9 + i * 0.28), -1.0, 1.7); paper.stroke();
        }
        paper.restore();
      }
      drawSubject(paper, subject.x, subject.y, subject.size, subject.angle, 0.94);
      if (pulse) {
        const age = (performance.now() - pulse) / 1000;
        if (age < 1.4) {
          paper.save(); paper.globalAlpha = 1 - age / 1.4; paper.strokeStyle = colors.accent;
          paper.beginPath(); paper.arc(subject.x, subject.y, subject.size * (0.7 + age * 2.2), 0, TAU); paper.stroke(); paper.restore();
        } else pulse = null;
      }
      light.clearRect(0, 0, w, h);
      const halo = light.createRadialGradient(subject.x, subject.y, 0, subject.x, subject.y, subject.size * 1.7);
      halo.addColorStop(0, (key === 'failed' ? colors.nightAccent : colors.accent) + '66');
      halo.addColorStop(1, (key === 'failed' ? colors.nightAccent : colors.accent) + '00');
      light.fillStyle = halo; light.beginPath(); light.arc(subject.x, subject.y, subject.size * 1.7, 0, TAU); light.fill();
      drawSubject(light, subject.x, subject.y, subject.size * 0.82, subject.angle, 0.46);
      if (target && !target.locked && performance.now() - target.at > 1400) target = null;
    }

    function tick(ts) {
      const dt = Math.min(0.06, Math.max(0, (ts - last) / 1000)); last = ts;
      paint(dt); frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      active = !reduced && !document.hidden && !modal.open;
      if (active) { last = performance.now(); frame = requestAnimationFrame(tick); }
    }
    function pick(x, y) {
      let best = -1, distance = Infinity;
      nodes.forEach((n) => { const d = Math.hypot(x - n.x, y - n.y); if (d < Math.max(20, n.r * 1.8) && d < distance) { best = n.i; distance = d; } });
      return best;
    }
    function select(i) { selected = Number.isInteger(i) ? i : -1; setPose(); paint(); }
    function point(x, y, tap = false) { target = { x, y, at: performance.now(), locked: tap }; if (tap) { pulse = performance.now(); } paint(); }
    function anchor(v) { if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) target = { x: v.x, y: v.y, at: performance.now(), locked: false }; paint(); }
    function scene(name, index = 0) { key = name || 'cover'; detail = index || 0; selected = key === 'days' ? selected : -1; target = null; setPose(true); paint(); }
    function wake(on) { lamp = !!on; setPose(); paint(); }
    window.addEventListener('resize', resize);
    media.addEventListener('change', () => { reduced = media.matches; resize(); });
    document.addEventListener('visibilitychange', sync);
    new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['open'] });
    resize();
    return { pick, select, light: wake, anchor, scene, point };
  }

  function reportPalette() {
    try {
      const data = document.getElementById('data');
      const motif = data ? JSON.parse(data.textContent).story?.motif?.palette : null;
      return { ...palette, ...(motif || {}) };
    } catch {
      return { ...palette };
    }
  }
  function glyph(g, x, y, size, angle, colors = reportPalette()) {
    let subject = '';
    try { subject = JSON.parse(document.getElementById('data')?.textContent || '{}').story?.narrative?.subject || ''; } catch {}
    g.save(); g.translate(x, y); g.rotate(angle); g.globalAlpha = .95; g.lineJoin = 'round';
    g.strokeStyle = colors.ink; g.fillStyle = colors.accent + 'd6'; g.lineWidth = Math.max(2, size * .022);
    if (/纸鸢|风筝|kite/i.test(subject)) {
      g.beginPath(); g.moveTo(0,-size); g.quadraticCurveTo(size*.64,-size*.34,size*.74,0); g.quadraticCurveTo(size*.38,size*.68,0,size); g.quadraticCurveTo(-size*.40,size*.67,-size*.74,0); g.quadraticCurveTo(-size*.62,-size*.34,0,-size); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = colors.dim; g.lineWidth = Math.max(1, size*.014); g.beginPath(); g.moveTo(0,-size*.91); g.lineTo(0,size*.92); g.moveTo(-size*.65,0); g.lineTo(size*.65,0); g.stroke();
      g.strokeStyle = colors.ink; g.beginPath(); g.moveTo(0,size*.92); g.bezierCurveTo(size*.3,size*1.42,-size*.28,size*1.72,size*.05,size*2.15); g.bezierCurveTo(size*.42,size*2.57,-size*.43,size*2.85,size*.1,size*3.3); g.stroke();
    } else {
      g.beginPath(); g.moveTo(-size*.76,0); g.bezierCurveTo(-size*.2,-size*.62,size*.48,-size*.48,size*.76,0); g.bezierCurveTo(size*.28,size*.38,-size*.26,size*.46,-size*.76,0); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-size*.85,0); g.quadraticCurveTo(-size*1.45,size*.22,-size*1.8,size*.44); g.stroke();
    }
    g.restore();
  }
  function plate(kind = 'badge') {
    const colors = reportPalette();
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1620;
    const g = c.getContext('2d'); g.fillStyle = colors.posters[{ badge: 0, quote: 1, clock: 2 }[kind] ?? 0]; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = colors.ink + '52'; g.lineWidth = 2; g.beginPath(); g.moveTo(120, 1110); g.bezierCurveTo(350, 700, 760, 1260, 980, 560); g.stroke();
    glyph(g, kind === 'clock' ? 540 : 730, kind === 'badge' ? 1110 : 980, kind === 'quote' ? 170 : 210, -0.35, colors);
    return c;
  }
  function trail(g, points) {
    if (!points || !points.length) return;
    const colors = reportPalette();
    g.save(); g.strokeStyle = colors.accent + 'b8'; g.lineWidth = 3; g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
    const [x, y] = points[points.length - 1], [px, py] = points[Math.max(0, points.length - 4)] || [x - 1, y];
    glyph(g, x, y, 130, Math.atan2(y - py, x - px), colors); g.restore();
  }
  return { live, plate, trail, palette: () => reportPalette() };
})();
