// Navigation, accessible stage changes, audio and local PNG export for both readers.
const Theatre = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const D = JSON.parse($('#data').textContent);
  const script = D.script;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const nf = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n));
  const visuals = () => (typeof StoryVisuals !== 'undefined' ? StoryVisuals : window.StoryVisuals || null);

  let scenes = [];
  let current = 0;
  let lastMove = 0;
  let visualCtrl = null;
  let toastClock = 0;
  let showStats = true;
  let brushPoints = [];
  // Keep a bounded, tab-local cache of clean PNGs. Removing a stroke, undoing
  // a verse or restoring statistics should give back the same impression.
  const cleanPrints = new Map();

  function notify(msg) {
    const n = $('#notice');
    if (!n) return;
    n.textContent = msg;
    n.classList.add('seen');
    clearTimeout(toastClock);
    toastClock = setTimeout(() => n.classList.remove('seen'), 2400);
  }

  function sceneMeta(idx) {
    const el = scenes[idx];
    const id = el?.dataset.scene || '';
    return script.scenes.find((s) => s.id === id) || script.scenes[idx] || { id, title: '', music: 'postmark' };
  }

  function reflectSound() {
    const btn = $('#sound');
    if (!btn) return;
    const on = Score.active();
    const song = sceneMeta(current).music || 'postmark';
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? `关闭音乐 · ${Score.name(song)}` : '打开音乐';
    btn.setAttribute('aria-label', btn.title);
  }

  async function startSound() {
    if (Score.muted()) return;
    const song = sceneMeta(current).music || 'postmark';
    const ok = await Score.play(song);
    if (ok) Score.change(song);
    reflectSound();
  }

  function updateChrome() {
    const meta = sceneMeta(current);
    const el = scenes[current];
    document.body.dataset.scene = meta.id;
    const mood = (el && el.dataset.mood) || meta.mood || 'paper';
    document.body.dataset.mood = mood;
    if(script.edition==='multiverse'){
      Impressions.typeset(meta);
      if(['cover','coda'].includes(meta.art))document.querySelector('meta[name="theme-color"]').content=script.theme.paper;
    }
    // Allow each scene to shift paper tint & accent color harmoniously (multi-tone exhibition rooms)
    const bs = document.body.style;
    if (mood === 'night') {
      bs.removeProperty('--wash');
      bs.removeProperty('--mark');
    } else {
      if (el && el.dataset.paper) bs.setProperty('--wash', el.dataset.paper);
      else bs.removeProperty('--wash');
      if (el && el.dataset.accent) bs.setProperty('--mark', el.dataset.accent);
      else bs.removeProperty('--mark');
    }
    const foot = $('.chrome-foot');
    const isFirst = current === 0;
    const isLast = current === scenes.length - 1;
    if (foot) foot.hidden = isFirst || isLast;
    const nextMeta = sceneMeta(current + 1);
    const nextLbl = $('#next-label');
    if (nextLbl && nextMeta) nextLbl.textContent = nextMeta.art==='coda' ? '揭晓年度字' : nextMeta.title || '继续';
    $$('#progress button').forEach((b, i) => {
      if (i === current) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
  }

  function canTurn(dir) {
    const sec = scenes[current];
    if (!sec) return true;
    if (sec.scrollHeight <= sec.clientHeight + 4) return true;
    return dir < 0 ? sec.scrollTop < 4 : sec.scrollTop + sec.clientHeight >= sec.scrollHeight - 4;
  }

  // GPU-composited directional & staggered theatrical stage choreography synchronized with Canvas camera cuts
  function choreographEntrance(sec, cutMode, dir, overlap = 0) {
    if (motion.matches || !sec) return;
    const easeIn = 'cubic-bezier(0.22, 1.0, 0.36, 1)';
    const easeStamp = 'cubic-bezier(0.18, 0.89, 0.32, 1.18)';
    let dx = 0, dy = dir * 24, sc0 = 1;
    if (cutMode === 'dolly-pan') { dx = dir * 34; dy = 0; }
    else if (cutMode === 'tilt-up' || cutMode === 'crane-rise') { dx = 0; dy = dir * 30; }
    else if (cutMode === 'match-cut' || cutMode === 'zoom-dive') { dx = 0; dy = dir * 12; sc0 = 0.965; }
    else if (cutMode === 'pull-out') { dx = 0; dy = -dir * 10; sc0 = 1.035; }
    else if (cutMode === 'iris-frame') { dx = 0; dy = 14; sc0 = 0.975; }

    // Container gentle settle
    sec.animate(
      [
        { opacity: 0, transform: `translate3d(${dx * 0.45}px, ${dy * 0.45}px, 0) scale(${sc0})` },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { id: 'turn', duration: 640, delay: 95 + overlap, easing: easeIn, fill: 'backwards' },
    );

    // Beat-by-beat theatrical reveal for typography, focal numerals, seals, and stage cues
    const beats = [
      { sel: '.masthead, .folio, [data-beat="1"]', delay: 130, dur: 520, mult: 0.7 },
      { sel: '.stage-watermark, .updraft-hero, .night-badge, .spiral-stamp, .cleft-time, [data-beat="2"]', delay: 195, dur: 640, mult: 1.05 },
      { sel: 'h1, h2, .cover-title, .scene-title, .persona-title, [data-beat="3"]', delay: 255, dur: 680, mult: 1.0 },
      { sel: '.cover-en, .persona-en, .essay, .persona-tagline, .persona-tags, [data-beat="4"]', delay: 345, dur: 640, mult: 0.85 },
      { sel: '.ink-cta, .ghost-link, .quiet-meta, .persona-colophon, .cover-date, .whisper-cue, .poem-corner, [data-beat="5"]', delay: 430, dur: 620, mult: 0.65 },
    ];
    const seen = new Set();
    beats.forEach((b) => {
      $$(b.sel, sec).forEach((el, idx) => {
        if (seen.has(el)) return;
        seen.add(el);
        const extraPause = Number(el.dataset.pause || 0);
        const stepDelay = overlap + b.delay + Math.min(idx, 3) * 55 + extraPause;
        el.animate(
          [
            { opacity: 0, transform: `translate3d(${dx * b.mult * 0.5}px, ${dy * b.mult * 0.65 + (dy === 0 ? 10 : 0)}px, 0)` },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          { id: 'turn', duration: b.dur, delay: stepDelay, easing: easeIn, fill: 'backwards' },
        );
      });
    });

    // Optional live interruption choreography (v0.6.0 millisecond-synced strikethrough + resume echo)
    $$('[data-strike]', sec).forEach((el) => {
      el.animate(
        [{ textDecorationColor: 'transparent' }, { textDecorationColor: 'var(--mark)' }],
        { id: 'turn', duration: 280, delay: 560, fill: 'backwards' },
      );
    });
    $$('[data-resume]', sec).forEach((el) => {
      el.animate(
        [
          { opacity: 0, transform: 'translate3d(-16px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { id: 'turn', duration: 520, delay: 1120, easing: easeIn, fill: 'backwards' },
      );
    });

    // Tactile vermilion seal stamp settle last
    $$('.seal', sec).forEach((seal) => {
      seal.animate(
        [
          { opacity: 0, transform: 'scale(1.26) translate3d(0, -6px, 0)' },
          { opacity: 1, transform: 'scale(1) translate3d(0, 0, 0)' },
        ],
        { id: 'turn', duration: 480, delay: 470, easing: easeStamp, fill: 'backwards' },
      );
    });
  }

  function go(index, audio = true) {
    if (index === current || index < 0 || index >= scenes.length || $('#share-modal')?.open) return;
    lastMove = performance.now();
    const prev = scenes[current];
    const next = scenes[index];
    const dir = Math.sign(index - current);
    current = index;

    for (const s of scenes) {
      s.getAnimations({ subtree: true })
        .filter((a) => a.id === 'turn')
        .forEach((a) => a.cancel());
      s.hidden = s !== prev && s !== next;
    }
    prev.inert = true;
    next.hidden = false;
    next.inert = false;
    next.scrollTop = 0;

    updateChrome();
    const meta = sceneMeta(current);
    let cutHint = next.dataset.cut || '';
    if (visualCtrl && visualCtrl.enter) {
      const ret = visualCtrl.enter(meta.id, current, dir);
      if (typeof ret === 'string') cutHint = ret;
      else if (ret && ret.mode) cutHint = ret.mode;
    }

    if (motion.matches || script.edition === 'multiverse') {
      prev.hidden = true;
    } else {
      // GPU-composited directional exit + choreographed multi-beat entrance synced with canvas camera cut
      const easeOut = 'cubic-bezier(0.32, 0.0, 0.2, 1)';
      let ox = 0, oy = -dir * 22;
      if (cutHint === 'dolly-pan') { ox = -dir * 32; oy = 0; }
      else if (cutHint === 'tilt-up' || cutHint === 'crane-rise') { ox = 0; oy = -dir * 28; }
      const out = prev.animate(
        [
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          { opacity: 0, transform: `translate3d(${ox}px, ${oy}px, 0)` },
        ],
        { id: 'turn', duration: 320, easing: easeOut, fill: 'forwards' },
      );
      out.onfinish = () => {
        if (prev.inert) prev.hidden = true;
        out.cancel();
      };
      if(script.world && !$('.chrome-foot').hidden){
        const foot=$('.chrome-foot');
        foot.getAnimations().forEach(a=>a.cancel());
        foot.animate([{opacity:0},{opacity:1}],{id:'turn',duration:310,delay:545,fill:'backwards'});
      }
      choreographEntrance(next, cutHint, dir, script.world ? 385 : 0);
    }

    next.focus({ preventScroll: true });
    if (Score.active()) {
      Score.change(meta.music || 'postmark');
      reflectSound();
    } else if (audio) {
      startSound();
    }
  }

  // Museum-grade fine-art 1080×1620 Persona Print (zero rounded boxes, zero pill bubbles, pure Xuan-paper letterpress)
  function drawPersonaCard(canvas, bgPlate, persona, withStats, points) {
    const W = 1080, H = 1620;
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d', { alpha: false });
    const t = script.theme || {};
    const paper = (t.posters && t.posters[0]) || t.paper || '#f6f3eb';
    const ink = t.ink || '#16282a';
    const accent = t.accent || '#c8432b';
    const dim = t.dim || '#526366';
    const serif = 'Silk,"Songti SC","STSong",serif';
    const latin = 'Cut,"Times New Roman",serif';
    const sans = '-apple-system,"PingFang SC",sans-serif';

    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    if (bgPlate) g.drawImage(bgPlate, 0, 0, W, H);
    if (typeof Mineral !== 'undefined') {
      Mineral.paperAtmosphere(g, W, H, paper, t.main || ink, false);
    }
    const vis = visuals();
    if (points && points.length && vis && vis.paintBrush) {
      vis.paintBrush(g, points);
    }

    const txt = (s, x, y, size, font = serif, col = ink, align = 'left', maxW = 920) => {
      g.textAlign = align;
      g.fillStyle = col;
      g.font = `${size}px ${font}`;
      g.fillText(String(s), x, y, maxW);
    };

    const hairline = (x1, y1, x2, y2, col = ink, alpha = 0.24, width = 1.2) => {
      g.save();
      g.strokeStyle = col;
      g.globalAlpha = alpha;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
      g.restore();
    };

    // Masthead (exact v0.6.0 editorial proportions)
    txt(String(D.year), 80, 114, 52, latin, ink);
    hairline(214, 72, 214, 118, ink, 0.32, 1.4);
    txt('我和 AI 的这一年', 238, 108, 27, serif, ink);
    txt(`《${script.poem.name}》`, 1000, 108, 25, serif, dim, 'right', 320);

    // Eyebrow + Monumental Silk Title + Vermilion Seal
    txt(persona.archetype, 82, 224, 24, sans, accent, 'left', 760);
    const titleSize = Math.min(132, Math.floor(880 / Math.max(4, persona.title.length)));
    txt(persona.title, 76, 370, titleSize, serif, ink, 'left', 880);

    // Crisp hand-stamped vertical seal on top-right of title (never truncate mid-phrase)
    const sealLabel = persona.seal
      || (persona.tags && persona.tags.find((tg) => tg.length >= 2 && tg.length <= 4))
      || (persona.title && persona.title.length <= 4 ? persona.title : '年度回声');
    g.save();
    g.translate(972, 286);
    g.rotate(0.045);
    g.strokeStyle = accent;
    g.lineWidth = 1.8;
    const sealH = sealLabel.length * 26 + 22;
    g.strokeRect(-22, -sealH / 2, 44, sealH);
    g.fillStyle = accent;
    g.textAlign = 'center';
    g.font = `22px ${serif}`;
    [...sealLabel].forEach((ch, idx) => {
      g.fillText(ch, 0, -sealH / 2 + 30 + idx * 26);
    });
    g.restore();

    // Distilled philosophical tagline (max 2 bare lines on Xuan paper)
    const parts = persona.tagline.match(/[^。！？；]+[。！？；]?/g) || [persona.tagline];
    parts.slice(0, 2).forEach((ln, i) => {
      const s = i === 1 ? parts.slice(1).join('') : ln;
      txt(s, 82, 464 + i * 62, 41, serif, ink, 'left', 916);
    });

    // Editorial fine-print index tags separated by delicate middots (zero plastic pills)
    const tagLine = (persona.tags || []).slice(0, 4).join('   ·   ');
    hairline(82, 578, 152, 578, accent, 0.65, 1.5);
    txt(tagLine, 174, 586, 25, sans, dim, 'left', 826);

    // Lower gallery plate: bare vernier hairline scales + optional Cut Bodoni numbers
    // No opaque/frosted card box — typography floats directly over the open lower canvas
    const dims = (persona.dimensions || []).slice(0, 4);
    const dimStartY = withStats ? 1110 : 1210;
    hairline(82, dimStartY - 46, 998, dimStartY - 46, ink, 0.18, 1);

    dims.forEach((d, i) => {
      const y = dimStartY + i * 56;
      txt(d.label, 82, y, 25, serif, ink, 'left', 190);
      const x0 = 286, x1 = 876, w = x1 - x0;
      const vx = x0 + (w * Math.max(4, Math.min(100, d.score))) / 100;
      // Full-span whisper hairline + active ink segment + luminous vernier point
      hairline(x0, y - 9, x1, y - 9, ink, 0.18, 1.1);
      hairline(x0, y - 9, vx, y - 9, i === 0 ? accent : ink, 0.78, 2.2);
      g.save();
      g.fillStyle = i === 0 ? accent : ink;
      g.beginPath();
      g.arc(vx, y - 9, i === 0 ? 5.5 : 4.2, 0, Math.PI * 2);
      g.fill();
      if (i === 0) {
        g.strokeStyle = accent;
        g.globalAlpha = 0.45;
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(vx, y - 9, 12, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
      txt(String(d.score), 998, y, 30, latin, i === 0 ? accent : ink, 'right', 90);
    });

    if (withStats && persona.stats) {
      const statY = dimStartY + dims.length * 56 + 22;
      hairline(82, statY - 30, 998, statY - 30, ink, 0.18, 1);
      persona.stats.slice(0, 3).forEach(([val, lbl], i) => {
        const cx = 230 + i * 310;
        txt(nf(val), cx, statY + 42, 54, latin, ink, 'center', 270);
        txt(lbl, cx, statY + 80, 22, serif, dim, 'center', 270);
      });
    }

    // Colophon
    txt(`${script.poem.excerpt}  ·  AGENT YEARBOOK ${D.year}`, 540, 1564, 21, sans, dim, 'center', 900);

    // Tactile Xuan-paper grain multiply
    const pulp = $('#plate-pulp');
    if (pulp && pulp.complete && pulp.naturalWidth > 0) {
      g.save();
      g.globalAlpha = 0.085;
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(pulp, 'repeat');
      g.fillRect(0, 0, W, H);
      g.restore();
    }
    return canvas;
  }

  async function openShareModal() {
    const modal = $('#share-modal');
    if (!modal) return;
    if (!modal.open) {
      $('#poster-image').removeAttribute('src');
      $('#share-status').textContent = script.world
        ? '侧写和信只留在年报里。分享前可以隐藏统计。' : '请先预览海报，可以选择隐藏统计。';
      $('#caption-box').hidden = true;
      modal.showModal();
    }
    await Promise.all([
      ...[...$$('#plates img')].map((img) => img.decode().catch(() => {})),
      ...['Silk', 'Cut'].map((f) => document.fonts.load('64px ' + f).catch(() => {})),
    ]);
    renderSharePreview();
  }

  function renderSharePreview() {
    const img = $('#poster-image');
    const toggleBtn = $('#brush-toggle');
    const status = $('#share-status');
    const box = $('#caption-box');
    const persona = script.persona;
    const key = script.world && !brushPoints.length
      ? [script.world, script.poem.id, showStats].join('/') : null;
    let url = key && cleanPrints.get(key);
    if (!url) {
      const out = document.createElement('canvas');
      out.width = 1080;
      out.height = 1620;
      const vis = visuals();
      if (vis && vis.renderCard) {
        vis.renderCard(out, showStats, brushPoints, persona, D);
      } else {
        const bg = vis && vis.plate ? vis.plate() : null;
        drawPersonaCard(out, bg, persona, showStats, brushPoints);
      }
      url = out.toDataURL('image/png');
    }
    if (key) {
      cleanPrints.delete(key);
      cleanPrints.set(key, url);
      if (cleanPrints.size > 3) cleanPrints.delete(cleanPrints.keys().next().value);
    }
    const kw = persona.keyword || persona.title;
    const tagStr = (persona.tags || []).length ? `（${persona.tags.map((t) => '#' + t).join(' ')}）` : '';
    const caption = persona.keyword
      ? `${D.year}，我的年度关键字是「${kw}」——${persona.tagline}`
      : `${D.year}，我的年度 AI 人格是「${persona.title}」——${persona.tagline}${tagStr}`;
    img.src = url;
    img.alt = caption;
    if (toggleBtn) toggleBtn.textContent = brushPoints.length ? '清除光迹' : '添一笔';
    if (status && script.world) status.textContent = showStats
      ? '侧写和信只留在年报里。分享前可以隐藏统计。'
      : '已隐藏统计，只保留年度字、落款和诗画。';
    if (box) box.hidden = true;

    $('#save-png').onclick = () => {
      const a = document.createElement('a');
      a.href = url;
      a.download = `Agent-Yearbook-${D.year}-${persona.keyword ? 'Keyword' : 'Persona'}.png`;
      document.body.append(a);
      a.click();
      a.remove();
      if (status) status.textContent = '已保存高清 PNG，可直接分享。';
    };

    $('#copy-caption').onclick = async () => {
      try {
        await navigator.clipboard.writeText(caption);
        if (status) status.textContent = '已复制分享文案：' + caption;
      } catch {
        if (box) {
          box.value = caption;
          box.hidden = false;
          box.select();
        }
        if (status) status.textContent = '请手动复制下方文案。';
      }
    };
  }

  function wireShareBrush() {
    const wrap = $('#card-wrap');
    const brush = $('#brush');
    if (!wrap || !brush) return;
    const g = brush.getContext('2d');
    let activeStroke = null;

    const toPt = (e) => {
      const r = brush.getBoundingClientRect();
      return [
        Math.max(40, Math.min(1040, ((e.clientX - r.left) * 1080) / r.width)),
        Math.max(40, Math.min(1580, ((e.clientY - r.top) * 1620) / r.height)),
      ];
    };

    wrap.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      wrap.setPointerCapture(e.pointerId);
      activeStroke = [toPt(e)];
      Score.drop(3);
    };
    wrap.onpointermove = (e) => {
      if (!activeStroke || !wrap.hasPointerCapture(e.pointerId)) return;
      const pt = toPt(e);
      const prev = activeStroke.at(-1);
      if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 16) return;
      if (activeStroke.length < 220) activeStroke.push(pt);
      g.clearRect(0, 0, 1080, 1620);
      const vis = visuals();
      if (vis && vis.paintBrush) {
        vis.paintBrush(g, activeStroke);
      }
    };
    const finish = () => {
      if (!activeStroke) return;
      brushPoints = activeStroke;
      activeStroke = null;
      g.clearRect(0, 0, 1080, 1620);
      renderSharePreview();
    };
    wrap.onpointerup = finish;
    wrap.onpointercancel = () => {
      activeStroke = null;
      g.clearRect(0, 0, 1080, 1620);
    };

    $('#brush-toggle').onclick = () => {
      brushPoints = brushPoints.length
        ? []
        : Array.from({ length: 24 }, (_, i) => [120 + i * 36, 860 + Math.sin(i * 0.35) * 90]);
      renderSharePreview();
    };
    $('#stats-check').onchange = (e) => {
      showStats = e.target.checked;
      renderSharePreview();
    };
    $('#share-close').onclick = () => $('#share-modal').close();
    $('#share-modal').onclick = (e) => {
      if (e.target !== $('#share-modal')) return;
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        $('#share-modal').close();
      }
    };
  }

  function applyTheme(t) {
    const rootStyle = document.documentElement.style;
    for (const [k, cssVar] of [
      ['paper', '--paper'], ['ink', '--ink'], ['accent', '--accent'], ['dim', '--dim'],
      ['main', '--main'], ['nightBg', '--night-bg'], ['nightInk', '--night-ink'], ['nightAccent', '--night-accent'],
    ]) {
      if (t[k]) rootStyle.setProperty(cssVar, t[k]);
    }

    document.querySelector('meta[name="theme-color"]').content=t.paper;
  }

  function boot() {
    if (script.tracks && Score.rename) Score.rename(script.tracks);
    applyTheme(script.theme || {});
    scenes = $$('#stage > .scene');
    scenes.forEach((sec, i) => {
      // Give even the hidden sheets their own type metrics for offstage layout.
      if (script.edition === 'multiverse') sec.dataset.medium = script.scenes[i].medium;
      sec.tabIndex = -1;
      sec.hidden = i !== 0;
      sec.inert = i !== 0;
    });

    motion.addEventListener('change', () => {
      if (!motion.matches) return;
      document.getAnimations().filter(a => a.id==='turn').forEach(a=>a.cancel());
      scenes.forEach((s, i) => {
        s.hidden = i !== current;
      });
    });
    const rail = $('#progress');
    if (rail) {
      rail.replaceChildren(...scenes.map((s,i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.go = String(i);
        const meta = sceneMeta(i);
        b.title = meta.art==='coda' ? '揭晓年度字' : meta.title;
        b.setAttribute('aria-label', '第 ' + (i + 1) + ' 幕，' + b.title);
        return b;
      }));
    }

    // Mount bespoke StoryVisuals (passing dedicated #glow unbroken comet canvas as 5th argument!)
    const pool = $('#pool');
    const glow = $('#glow');
    const modal = $('#share-modal');
    const vis = visuals();
    if (vis && vis.mount) {
      visualCtrl = vis.mount(pool, motion, modal, D, glow);
      if (visualCtrl && visualCtrl.enter) visualCtrl.enter(sceneMeta(0).id, 0, 0);
    }

    updateChrome();
    reflectSound();
    wireShareBrush();
    if (!motion.matches && scenes[0]) {
      choreographEntrance(scenes[0], 'pull-out', 1);
    }

    // Navigation wiring
    $('#home-btn').onclick = () => go(0, false);
    $('#next').onclick = () => go(current + 1);
    $('#share').onclick = () => openShareModal();
    $('#sound').onclick = () => {
      if (Score.active()) {
        Score.pause();
        reflectSound();
        notify('音乐已关闭');
      } else {
        Score.unmute();
        startSound().then(() => {
          if (Score.active()) notify('正在播放 · ' + Score.name(sceneMeta(current).music || 'postmark'));
        });
      }
    };

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-go],[data-open-share],#start');
      if (!btn) return;
      if (btn.id === 'start') go(1);
      else if (btn.dataset.openShare !== undefined) openShareModal();
      else if (btn.dataset.go !== undefined) go(Number(btn.dataset.go));
    });

    // Wheel & Touch & Keyboard pagination
    let wheelSum = 0, wheelAt = 0, wheelTurn = 0;
    window.addEventListener('wheel', (e) => {
      if ($('#share-modal')?.open || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const dir = Math.sign(e.deltaY);
      if (!canTurn(dir)) return;
      e.preventDefault();
      const now = performance.now();
      const gap = now - wheelAt;
      wheelAt = now;
      // Treat a trackpad's decaying tails as one gesture, but allow the next
      // deliberate stroke as soon as the reader is ready for another cut.
      const instant = script.edition === 'multiverse';
      if (instant && wheelTurn === dir && gap < 84) return;
      wheelTurn = 0;
      if (now - lastMove < (motion.matches ? 220 : instant ? 310 : 760) && lastMove) return;
      if (gap > 160 || Math.sign(wheelSum) !== dir) wheelSum = 0;
      wheelSum += e.deltaY * (e.deltaMode ? 32 : 1);
      if (Math.abs(wheelSum) >= 42) {
        wheelSum = 0;
        wheelTurn = dir;
        go(current + dir, false);
      }
    }, { passive: false });

    let swipe = null;
    $('#stage').addEventListener('touchstart', (e) => {
      swipe = null;
      if (e.touches.length !== 1 || e.target.closest('input,button,[data-interactive]')) return;
      const a = e.touches[0];
      swipe = [a.clientX, a.clientY, canTurn(-1), canTurn(1), performance.now()];
    }, { passive: true });
    $('#stage').addEventListener('touchend', (e) => {
      if (!swipe || e.touches.length || $('#share-modal')?.open) return;
      const a = e.changedTouches[0];
      const dy = swipe[1] - a.clientY, dx = swipe[0] - a.clientX;
      if (performance.now() - swipe[4] < 780 && Math.abs(dy) > 44 && Math.abs(dy) > Math.abs(dx) * 1.25 && swipe[dy > 0 ? 3 : 2]) {
        go(current + Math.sign(dy));
      }
      swipe = null;
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      if ($('#share-modal')?.open || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === ' ' && e.target.closest('button,input')) return;
      const dir = ['ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0;
      if (dir && canTurn(dir)) {
        e.preventDefault();
        if (!e.repeat) go(current + dir);
      }
      if (e.key === 'Home') go(0);
      if (e.key === 'End') go(scenes.length - 1);
    });

    // Wait for release so that a swipe never flips the evidence it started over.
    const stage = $('#stage');
    let down = null;
    const eligible = e => !modal.open && e.isPrimary && !e.target.closest(
      'header,footer,#progress,dialog,button,input,textarea,select,a,[data-interactive]');
    stage.addEventListener('pointerdown', e => {
      down = eligible(e) && e.button===0 ? [e.pointerId, e.clientX, e.clientY, current] : null;
    });
    stage.addEventListener('pointermove', e => {
      if (down && Math.hypot(e.clientX-down[1],e.clientY-down[2])>10) down=null;
      if(e.pointerType!=='touch'){
        if(eligible(e))visualCtrl?.pointer?.(e.clientX,e.clientY,false,sceneMeta(current).id);
        else visualCtrl?.leave?.();
      }
    });
    stage.addEventListener('pointerleave', () => visualCtrl?.leave?.());
    window.addEventListener('blur', () => visualCtrl?.leave?.());
    stage.addEventListener('pointercancel', () => { down=null; });
    stage.addEventListener('touchcancel', () => { swipe=null; down=null; });
    stage.addEventListener('pointerup', e => {
      const start=down;
      down=null;
      if (!start || start[0]!==e.pointerId || start[3]!==current || !eligible(e) ||
          Math.hypot(e.clientX-start[1],e.clientY-start[2])>10) return;
      visualCtrl?.pointer?.(e.clientX,e.clientY,true,sceneMeta(current).id);
      if (!script.world) Score.drop(Math.floor((e.clientX / Math.max(1, innerWidth)) * 9));
    });
  }

  return {
    boot,
    applyTheme,
    go,
    openShareModal,
    drawPersonaCard,
    notify,
    data: D,
    currentIndex: () => current,
    sceneCount: () => scenes.length,
  };
})();
