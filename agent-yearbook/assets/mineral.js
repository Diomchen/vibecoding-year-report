// Palette-agnostic, motif-agnostic Museum Mineral Pigment, Cinematography & Wind Physics Engine (v2.0.0).
// Combines rich woodblock/Xuan-paper mineral rendering (`Mineral`) with divergence-free Curl-Noise
// wind fields, traveling intermittent gusts, Verlet soft filaments, aerodynamic drifters (`Wind`),
// shelter text-zone masking, power-law jewel stipple, 6-mode camera transitions (`createCameraTransition`),
// multi-angle scenery primitives (`drawGorge`, `drawMoonGate`, `drawOverheadPool`, `drawIsometricStone`,
// `drawDistantHamlet`), 5 calligraphic protagonists (`Mineral.protagonist`), and kink-free stream bundles (`P5FX`).

const Wind = (() => {
  const { sin, cos, abs, hypot, min, max, exp, PI } = Math;
  const TAU = PI * 2;
  const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
  const smoothstep = (e0, e1, x) => {
    const u = clamp((x - e0) / (e1 - e0));
    return u * u * (3 - 2 * u);
  };

  // Fast, smooth 2D gradient noise (no external dependency, deterministic, zero tiling artifacts)
  const PERM = new Uint8Array(512);
  const GRADS = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
  ];
  (() => {
    const p = Array.from({ length: 256 }, (_, i) => i);
    let s = 20261223;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      const j = (s >>> 0) % (i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  })();

  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function noise2(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = PERM[PERM[X] + Y] % 12;
    const ab = PERM[PERM[X] + Y + 1] % 12;
    const ba = PERM[PERM[X + 1] + Y] % 12;
    const bb = PERM[PERM[X + 1] + Y + 1] % 12;
    const dot = (g, dx, dy) => g[0] * dx + g[1] * dy;
    const x1 = dot(GRADS[aa], xf, yf) + u * (dot(GRADS[ba], xf - 1, yf) - dot(GRADS[aa], xf, yf));
    const x2 = dot(GRADS[ab], xf, yf - 1) + u * (dot(GRADS[bb], xf - 1, yf - 1) - dot(GRADS[ab], xf, yf - 1));
    return x1 + v * (x2 - x1);
  }

  // 2-octave fBm potential (non-periodic, smooth)
  function fbm(x, y) {
    return noise2(x, y) * 0.66 + noise2(x * 2.03 + 19.7, y * 2.03 - 11.3) * 0.34;
  }

  // 1. Divergence-free 2D Curl Noise (Bridson): fluid, non-clumping, never repeats
  function curl(x, y, t, scale = 0.0022, timeSpeed = 0.045) {
    const eps = 0.015;
    const nx = x * scale + t * timeSpeed * 0.65;
    const ny = y * scale - t * timeSpeed * 0.32;
    const pY1 = fbm(nx, ny + eps);
    const pY0 = fbm(nx, ny - eps);
    const pX1 = fbm(nx + eps, ny);
    const pX0 = fbm(nx - eps, ny);
    return [(pY1 - pY0) / (2 * eps), -(pX1 - pX0) / (2 * eps)];
  }

  // 2. Intermittent Traveling Gust Field (一阵清风来、拂过画面、缓缓归静，绝不机械往复)
  function createField(opts = {}) {
    const baseAngle = opts.angle ?? -0.14; // default gentle rightward-upward spring breeze
    const baseStrength = opts.strength ?? 14; // px/s gentle ambient drift
    const gustStrength = opts.gustStrength ?? 26; // px/s peak passing gust
    const curlStrength = opts.curlStrength ?? 16; // px/s organic eddy swirl
    const spatialScale = opts.scale ?? 0.0021;
    const waveSpeed = opts.waveSpeed ?? 52; // px/s speed a gust travels across the screen
    const wakes = []; // interactive pointer wakes [{x, y, vx, vy, energy}]

    function stir(x, y, vx, vy, energy = 1) {
      if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;
      const spd = hypot(vx, vy);
      if (spd < 1) return;
      const cap = min(spd, 95);
      wakes.push({ x, y, vx: (vx / spd) * cap, vy: (vy / spd) * cap, energy: clamp(energy, 0.2, 1.4) });
      if (wakes.length > 14) wakes.shift();
    }

    function step(dt) {
      if (dt <= 0) return;
      for (let i = wakes.length - 1; i >= 0; i--) {
        wakes[i].energy *= exp(-dt * 1.15);
        wakes[i].x += wakes[i].vx * dt * 0.22;
        wakes[i].y += wakes[i].vy * dt * 0.22;
        if (wakes[i].energy < 0.02) wakes.splice(i, 1);
      }
    }

    // Irrational-frequency gust envelope (takes ~9-18 seconds per natural breath, never repeats identically)
    function gustEnvelope(x, y, t) {
      const dirX = cos(baseAngle), dirY = sin(baseAngle);
      const proj = x * dirX + y * dirY;
      // Traveling wavefront phase along wind axis
      const wavePhase = (proj - t * waveSpeed) * 0.0024;
      const macro = 0.5 + 0.5 * noise2(t * 0.071 + 3.1, t * 0.043 - 7.4);
      const wave = 0.5 + 0.5 * noise2(wavePhase + 11.2, t * 0.057 + 2.3);
      // Shaped with smoothstep so there are genuine quiet lulls between soft gusts
      return smoothstep(0.32, 0.88, macro * 0.58 + wave * 0.42);
    }

    function sample(x, y, t) {
      // Slowly wandering breeze angle (+-18 deg over ~25s)
      const ang = baseAngle + noise2(t * 0.037, 5.7) * 0.32;
      const gust = gustEnvelope(x, y, t);
      const [cx, cy] = curl(x, y, t, spatialScale, 0.042);

      let vx = cos(ang) * (baseStrength + gustStrength * gust) + cx * curlStrength;
      let vy = sin(ang) * (baseStrength + gustStrength * gust) + cy * curlStrength;

      // Blend gentle interactive pointer breeze wakes
      for (let i = 0; i < wakes.length; i++) {
        const w = wakes[i];
        const dx = x - w.x, dy = y - w.y;
        const d2 = dx * dx + dy * dy;
        const r2 = 210 * 210;
        if (d2 < r2) {
          const falloff = (1 - d2 / r2) ** 2 * w.energy;
          vx += w.vx * falloff * 0.85;
          vy += w.vy * falloff * 0.85;
        }
      }
      return [vx, vy, gust];
    }

    return { sample, stir, step, gustEnvelope };
  }

  // 3. Coupled Verlet Soft Filament (for hanging silk, reeds, bamboo tips, kite tails, smoke ribbons)
  // Root stays anchored; traveling wind waves ripple gently down the chain with realistic lag & soft return.
  function createFilament(rootX, rootY, segments, segLen, opts = {}) {
    const restAngle = opts.restAngle ?? PI * 0.5; // downward by default
    const stiffness = opts.stiffness ?? 0.055; // gentle restoring elasticity
    const damping = opts.damping ?? 0.92; // silky air resistance
    const drag = opts.drag ?? 0.22; // wind coupling strength
    const gravity = opts.gravity ?? 8; // soft downward weight
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const x = rootX + cos(restAngle) * segLen * i;
      const y = rootY + sin(restAngle) * segLen * i;
      pts.push({ x, y, ox: x, oy: y });
    }

    function update(field, t, dt) {
      if (dt <= 0) return pts;
      const sdt = min(dt, 0.04);
      pts[0].x = rootX;
      pts[0].y = rootY;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        const u = i / (pts.length - 1);
        const flex = u * u; // tip bends smoothly while root holds poise
        const vx = (p.x - p.ox) * damping;
        const vy = (p.y - p.oy) * damping;
        p.ox = p.x;
        p.oy = p.y;

        const [wx, wy] = field.sample(p.x, p.y, t);
        const restX = rootX + cos(restAngle) * segLen * i;
        const restY = rootY + sin(restAngle) * segLen * i;

        const ax = wx * drag * (0.25 + flex * 1.1) + (restX - p.x) * stiffness * (1.2 - u * 0.7);
        const ay = wy * drag * (0.25 + flex * 1.1) + gravity * (0.4 + u * 0.6) + (restY - p.y) * stiffness * (1.2 - u * 0.7);

        p.x += vx + ax * sdt;
        p.y += vy + ay * sdt;
      }
      // 3-iteration distance constraint for supple inextensible silk
      for (let iter = 0; iter < 3; iter++) {
        pts[0].x = rootX;
        pts[0].y = rootY;
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1], cur = pts[i];
          const dx = cur.x - prev.x, dy = cur.y - prev.y;
          const d = hypot(dx, dy) || 1;
          const diff = (d - segLen) / d;
          if (i === 1) {
            cur.x -= dx * diff;
            cur.y -= dy * diff;
          } else {
            prev.x += dx * diff * 0.25;
            prev.y += dy * diff * 0.25;
            cur.x -= dx * diff * 0.75;
            cur.y -= dy * diff * 0.75;
          }
        }
      }
      return pts;
    }

    function setRoot(x, y) {
      rootX = x;
      rootY = y;
    }

    return { pts, update, setRoot };
  }

  // 4. Aerodynamic Silk Drifter (for petals, pollen, snow, leaves, floating sparks)
  // Glides, lifts, tilts, and slows down softly in lulls — never mechanical circles or fast zipping.
  function stepDrifter(d, field, t, dt, bounds) {
    if (dt <= 0) return;
    const sdt = min(dt, 0.045);
    const [wx, wy, gust] = field.sample(d.x, d.y, t);
    // Gentle non-periodic aerodynamic lift/flutter perpendicular to fall
    const tiltNoise = noise2(d.seed + t * 0.24, d.seed * 0.7 - t * 0.13);
    const liftX = tiltNoise * (d.lift ?? 14);
    const fallY = (d.gravity ?? 7) * (1 - gust * 0.35) + noise2(d.seed * 1.3, t * 0.19) * 4;
    const follow = 1 - exp(-sdt * (d.inertia ?? 1.8));
    d.vx += (wx * (d.windScale ?? 0.65) + liftX - d.vx) * follow;
    d.vy += (wy * (d.windScale ?? 0.65) + fallY - d.vy) * follow;
    // Silk-slow speed cap (never frantic)
    const maxSpd = d.maxSpeed ?? 34;
    const spd = hypot(d.vx, d.vy);
    if (spd > maxSpd) {
      d.vx = (d.vx / spd) * maxSpd;
      d.vy = (d.vy / spd) * maxSpd;
    }
    d.x += d.vx * sdt;
    d.y += d.vy * sdt;
    // Smooth organic pitch/angle following glide + gentle tilt
    const targetAng = Math.atan2(d.vy, d.vx) + tiltNoise * 0.45;
    d.angle = d.angle == null ? targetAng : d.angle + Math.atan2(sin(targetAng - d.angle), cos(targetAng - d.angle)) * min(1, sdt * 2.5);

    if (bounds) {
      const pad = bounds.pad ?? 42;
      if (d.x > bounds.w + pad) d.x = -pad;
      if (d.x < -pad) d.x = bounds.w + pad;
      if (d.y > bounds.h + pad) {
        d.y = -pad;
        d.x = ((d.x + bounds.w * 0.37) % (bounds.w + pad * 2)) - pad;
      }
      if (d.y < -pad) d.y = bounds.h + pad;
    }
  }

  return { noise2, fbm, curl, createField, createFilament, stepDrifter };
})();

const Mineral = (() => {
  const { sin, cos, abs, hypot, min, max, PI } = Math;
  const TAU = PI * 2;

  // Balanced crisp anti-aliasing & locked 60fps: >=1.5x–2x SSAA with 4.2M-pixel cap so Retina/4K displays never stutter
  function idealDpr(w, h) {
    const native = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 2;
    const areaCap = Math.sqrt(4200000 / max(1, (w || 1440) * (h || 900)));
    return min(2, max(1.5, native), max(1.35, areaCap));
  }

  // Fast per-scene static backdrop cache: renders heavy washes/contours ONCE on scene change or resize,
  // then blits in <0.4ms each frame so live particles & cursor stay locked at 60fps!
  function createBackdropCache() {
    const buf = document.createElement('canvas');
    const bctx = buf.getContext('2d', { alpha: false });
    let lastKey = '';
    function render(ctx, w, h, dpr, key, drawStatic) {
      const pw = max(1, Math.round(w * dpr));
      const ph = max(1, Math.round(h * dpr));
      const fullKey = `${key}|${pw}x${ph}`;
      if (fullKey !== lastKey) {
        buf.width = pw;
        buf.height = ph;
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        smoothCtx(bctx);
        drawStatic(bctx, w, h);
        lastKey = fullKey;
      }
      ctx.drawImage(buf, 0, 0, w, h);
    }
    function invalidate() { lastKey = ''; }
    return { render, invalidate };
  }

  function smoothCtx(ctx) {
    if (!ctx) return ctx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    return ctx;
  }

  function hexRgb(hex) {
    const clean = String(hex || '#1d5c50').replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [29, 92, 80];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, alpha) {
    const [r, g, b] = hexRgb(hex);
    return `rgba(${r},${g},${b},${max(0, min(1, alpha))})`;
  }

  function mixHex(hexA, hexB, k) {
    const a = hexRgb(hexA), b = hexRgb(hexB);
    const r = Math.round(a[0] + (b[0] - a[0]) * k);
    const g = Math.round(a[1] + (b[1] - a[1]) * k);
    const bl = Math.round(a[2] + (b[2] - a[2]) * k);
    return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
  }

  function hash(i) {
    let x = Math.imul((i | 0) + 728719, 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  // 1. Subtle sunlit Xuan-paper ambient depth (prevents flat sterile background)
  function paperAtmosphere(ctx, w, h, paperHex, tintHex, night = false) {
    ctx.save();
    if (night) {
      const g = ctx.createRadialGradient(w * 0.52, h * 0.42, min(w, h) * 0.06, w * 0.5, h * 0.5, max(w, h) * 0.85);
      g.addColorStop(0, rgba(tintHex || '#1c5a52', 0.24));
      g.addColorStop(0.55, rgba(paperHex || '#0b1c19', 0.08));
      g.addColorStop(1, 'rgba(3, 9, 10, 0.42)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      const g = ctx.createRadialGradient(w * 0.32, h * 0.34, min(w, h) * 0.1, w * 0.5, h * 0.5, max(w, h) * 0.9);
      g.addColorStop(0, 'rgba(255, 253, 247, 0.22)');
      g.addColorStop(0.65, rgba(paperHex || '#f6f3eb', 0));
      g.addColorStop(1, rgba(tintHex || '#3a4f49', 0.065));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // 2. Rich multi-stop mineral pigment wash (saturated dark core -> luminous midtone -> feathered paper bleed)
  function pigmentCloud(ctx, x, y, rx, ry, mainHex, intensity = 0.85, midHex = null) {
    const mid = midHex || mixHex(mainHex, '#e9dfc2', 0.36);
    const a = max(0.12, min(1, intensity));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(max(1, rx), max(1, ry));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, rgba(mainHex, 0.46 * a));
    g.addColorStop(0.42, rgba(mainHex, 0.26 * a));
    g.addColorStop(0.72, rgba(mid, 0.12 * a));
    g.addColorStop(1, rgba(mid, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  // 3. Flowing organic Mineral Mist / Wind Silk Ribbon (tapered calligraphic ends — never blunt caps)
  function mistRibbon(ctx, pts, width, mainHex, accentHex, opts = {}) {
    if (!pts || pts.length < 3) return;
    const strands = opts.strands || 9;
    const deep = mixHex(mainHex, '#081b18', 0.25);
    const night = !!opts.night;
    const alpha = opts.alpha ?? 1;
    const n = pts.length;
    const p0 = pts[0], pN = pts[n - 1];

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const taperedStroke = (color, baseAlpha) => {
      const grad = ctx.createLinearGradient(p0[0], p0[1], pN[0], pN[1]);
      grad.addColorStop(0, rgba(color, 0));
      grad.addColorStop(0.18, rgba(color, baseAlpha * 0.78));
      grad.addColorStop(0.5, rgba(color, baseAlpha));
      grad.addColorStop(0.82, rgba(color, baseAlpha * 0.78));
      grad.addColorStop(1, rgba(color, 0));
      return grad;
    };

    const drawPath = (shiftX, shiftY) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + shiftX, pts[0][1] + shiftY);
      for (let i = 1; i < n - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5 + shiftX;
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5 + shiftY;
        ctx.quadraticCurveTo(pts[i][0] + shiftX, pts[i][1] + shiftY, mx, my);
      }
      ctx.lineTo(pN[0] + shiftX, pN[1] + shiftY);
    };

    // Soft feathered mineral wash body along the curve (fades smoothly to 0 at both ends)
    drawPath(0, 0);
    ctx.lineWidth = width;
    ctx.strokeStyle = taperedStroke(mainHex, night ? 0.14 : 0.12);
    ctx.stroke();

    drawPath(0, -width * 0.08);
    ctx.lineWidth = width * 0.44;
    ctx.strokeStyle = taperedStroke(deep, night ? 0.16 : 0.13);
    ctx.stroke();

    // Fine parallel silk-engraving threads + Xuan-white sheen (also feathering softly at ends)
    for (let s = 0; s < strands; s++) {
      const f = strands === 1 ? 0 : s / (strands - 1) - 0.5;
      const off = f * width * 0.82;
      drawPath(-off * 0.24, off);
      const isWhite = s === Math.floor(strands * 0.35);
      const isAccent = accentHex && s === strands - 1;
      ctx.lineWidth = isWhite ? 0.95 : 0.55;
      ctx.strokeStyle = isWhite
        ? (night ? taperedStroke(accentHex || mainHex, 0.48) : taperedStroke('#fffdf6', 0.76))
        : isAccent
          ? taperedStroke(accentHex, night ? 0.46 : 0.38)
          : taperedStroke(deep, night ? 0.2 : 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Sculpted multi-layer conic pigment veil with even-odd negative space & crisp white+ink copperplate grooves
  // Use sparingly (at most once on cover or poster — avoid stamping multiple overlapping circles).
  function sculptedVeil(ctx, x, y, r, angle, primaryHex, secondaryHex, accentHex, opts = {}) {
    const layers = opts.layers || 3;
    const dx = opts.dx || 0;
    const dy = opts.dy || 0;
    const innerScale = opts.innerScale ?? 0.72;
    const cutX = opts.cutX ?? 0.23;
    const cutY = opts.cutY ?? -0.07;
    const alpha = opts.alpha ?? 1;
    const deep = mixHex(primaryHex, '#081b18', 0.28);
    const light = secondaryHex || mixHex(primaryHex, '#d6dfa8', 0.48);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);

    pigmentCloud(ctx, -r * 0.44 + dx, -r * 0.18, r * 1.05, r * 0.92, primaryHex, 0.9, light);
    if (accentHex) {
      pigmentCloud(ctx, r * 0.22, r * 0.36 + dy, r * 0.82, r * 0.68, accentHex, 0.65);
    }

    for (let i = 0; i < layers; i++) {
      const outer = 0.96 + i * 0.1;
      const holeR = r * max(0.32, innerScale - i * 0.04);
      const hx = r * (cutX + i * 0.06) + dx;
      const hy = r * (cutY - i * 0.04) + dy;
      ctx.beginPath();
      ctx.arc(0, 0, r * outer, 0, TAU);
      ctx.moveTo(hx + holeR, hy);
      ctx.arc(hx, hy, holeR, 0, TAU);
      if (ctx.createConicGradient) {
        const cg = ctx.createConicGradient(-0.28 + i * 0.18, 0, 0);
        const peak = [0.68, 0.42, 0.22][i] || 0.16;
        cg.addColorStop(0, rgba(light, 0));
        cg.addColorStop(0.2, rgba(light, 0.12));
        cg.addColorStop(0.46, rgba(deep, peak));
        cg.addColorStop(0.64, rgba(primaryHex, peak * 0.72));
        cg.addColorStop(0.78, rgba(accentHex || light, 0.2));
        cg.addColorStop(1, rgba(light, 0));
        ctx.fillStyle = cg;
      } else {
        ctx.fillStyle = rgba(primaryHex, [0.32, 0.2, 0.12][i] || 0.1);
      }
      ctx.fill('evenodd');
    }

    if (opts.engrave !== false) {
      engraveArcs(ctx, 0, 0, r, opts.arcCount || 44, opts.seed || 7, deep, accentHex || primaryHex, {
        dx: dx * 0.5,
        dy: dy * 0.5,
        start: opts.arcStart ?? 1.1,
        span: opts.arcSpan ?? 2.75,
        whiteHighlight: opts.whiteHighlight !== false,
      });
    }
    ctx.restore();
  }

  // 5. Museum copperplate hairline arcs (deep ink + accent + crisp Xuan-white highlight grooves)
  function engraveArcs(ctx, x, y, r, count, seed, inkHex, accentHex, opts = {}) {
    const start = opts.start ?? 0.9;
    const span = opts.span ?? 2.9;
    const dx = opts.dx || 0;
    const dy = opts.dy || 0;
    const white = opts.whiteHighlight !== false;
    const night = !!opts.night;

    ctx.save();
    smoothCtx(ctx);
    ctx.translate(x, y);
    for (let i = 0; i < count; i++) {
      const f = i / max(1, count - 1);
      const r0 = hash(seed * 97 + i * 19 + 3);
      const r1 = hash(seed * 53 + i * 31 + 11);
      const rad = r * (0.72 + f * 0.42);
      const a0 = start + r0 * 0.72;
      const a1 = a0 + span * (0.72 + r1 * 0.45);
      ctx.beginPath();
      ctx.arc(f * r * 0.28 + dx * f, dy * f - f * r * 0.06, rad, a0, a1);
      const isHighlight = white && i % 6 === 0;
      const isAccent = !isHighlight && i % 9 === 0;
      ctx.lineWidth = isHighlight ? 1.15 : 0.9 + r0 * 0.35;
      ctx.strokeStyle = isHighlight
        ? (night ? rgba(accentHex, 0.52) : 'rgba(255, 253, 246, 0.72)')
        : isAccent
          ? rgba(accentHex, night ? 0.38 : 0.3)
          : rgba(inkHex, night ? 0.16 : 0.18);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Layered Qinglu-Shanshui / Wave / Ribbon Mineral Contour Wash from any control-point curve
  function contourMountain(ctx, points, baseY, primaryHex, accentHex, opts = {}) {
    if (!points || points.length < 3) return;
    const layers = opts.washLayers || 3;
    const lines = opts.contourLines || 22;
    const deep = mixHex(primaryHex, '#091f1b', 0.26);
    const pale = mixHex(primaryHex, '#c8d8a8', 0.52);

    const trace = (scale, dy) => {
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const [px, py] = points[i];
        const y = baseY - (baseY - py) * scale + dy;
        if (i === 0) ctx.moveTo(px, y);
        else {
          const [ox, oyRaw] = points[i - 1];
          const oy = baseY - (baseY - oyRaw) * scale + dy;
          ctx.quadraticCurveTo(ox, oy, (ox + px) * 0.5, (oy + y) * 0.5);
        }
      }
      const last = points[points.length - 1];
      ctx.lineTo(last[0], baseY - (baseY - last[1]) * scale + dy);
    };

    let minY = baseY;
    for (const [, py] of points) if (py < minY) minY = py;

    const palette = [
      { sc: 1.04, dy: -6, col: rgba(deep, 0.44) },
      { sc: 0.84, dy: 8, col: rgba(primaryHex, 0.34) },
      { sc: 0.62, dy: 20, col: rgba(pale, 0.28) },
    ];
    for (let k = 0; k < min(layers, palette.length); k++) {
      const L = palette[k];
      trace(L.sc, L.dy);
      ctx.lineTo(points[points.length - 1][0], baseY + 34);
      ctx.lineTo(points[0][0], baseY + 34);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, minY, 0, baseY + 30);
      grad.addColorStop(0, L.col);
      grad.addColorStop(1, rgba(primaryHex, 0));
      ctx.fillStyle = grad;
      ctx.fill();
    }

    smoothCtx(ctx);
    for (let k = 0; k < lines; k++) {
      const f = k / max(1, lines - 1);
      trace(0.2 + f * 0.84, (1 - f) * 16 - 6);
      const isCrest = k === lines - 1;
      const isWhite = !isCrest && k % 6 === 0;
      ctx.lineWidth = isCrest ? 1.45 : isWhite ? 1.05 : 0.92;
      ctx.strokeStyle = isCrest
        ? rgba(accentHex || deep, 0.68)
        : isWhite
          ? 'rgba(255, 253, 245, 0.58)'
          : rgba(deep, 0.06 + f * 0.13);
      ctx.stroke();
    }
  }

  // 7. Multi-scale mineral stipple dust & gold/accent flecks
  function stipple(ctx, items, primaryHex, accentHex, night = false) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.r || 1.6, 0, TAU);
      const a = it.a ?? (it.accent ? (night ? 0.78 : 0.74) : (night ? 0.44 : 0.5));
      ctx.fillStyle = it.accent ? rgba(accentHex, a) : rgba(primaryHex, a);
      ctx.fill();
    }
  }

  // 8. Silk-slow breathing luminous focal core with quadratic calligraphy tail (6-8s calm breath cadence)
  function luminousCore(ctx, x, y, r, t, accentHex, opts = {}) {
    const night = !!opts.night;
    const trail = opts.trail;
    // Slow meditative breathing (~7s cycle instead of fast pulsing)
    const pulse = 1 + sin(t * 0.85) * 0.065;

    ctx.save();
    if (trail && trail.length > 2) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < trail.length - 1; i++) {
        const f = i / trail.length;
        const [x0, y0] = trail[i - 1];
        const [x1, y1] = trail[i];
        const [x2, y2] = trail[i + 1];
        const mx0 = (x0 + x1) * 0.5, my0 = (y0 + y1) * 0.5;
        const mx1 = (x1 + x2) * 0.5, my1 = (y1 + y2) * 0.5;
        ctx.beginPath();
        ctx.moveTo(mx0, my0);
        ctx.quadraticCurveTo(x1, y1, mx1, my1);
        ctx.strokeStyle = rgba(accentHex, f * f * (night ? 0.52 : 0.42));
        ctx.lineWidth = max(0.35, f * f * r * 0.42);
        ctx.stroke();
      }
    }

    const haloR = r * (night ? 8.2 : 6.2) * pulse;
    const g = ctx.createRadialGradient(x, y, 0, x, y, haloR);
    g.addColorStop(0, rgba(accentHex, night ? 0.6 : 0.46));
    g.addColorStop(0.38, rgba(accentHex, night ? 0.2 : 0.14));
    g.addColorStop(1, rgba(accentHex, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, TAU);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, r * (1.85 + 0.16 * sin(t * 0.92)), 0, TAU);
    ctx.strokeStyle = rgba(accentHex, 0.54);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, r * pulse, 0, TAU);
    ctx.fillStyle = accentHex;
    ctx.fill();

    if (night) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.48, 0, TAU);
      ctx.fillStyle = '#fff9e0';
      ctx.fill();
    }
    ctx.restore();
  }

  // 9. Shelter Masking (distilled from v0.6.0 pond.js clarity()): smoothstep feathering around protected text rects
  // rects: [{x0, y0, x1, y1}] in pixels; returns fn(x, y) -> [0..1] (0 inside text, 1 in open visual stage)
  function createShelter(rects = [], feather = 72) {
    const f = max(12, feather);
    return function clarity(x, y) {
      let c = 1;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const dx = max(r.x0 - x, 0, x - r.x1);
        const dy = max(r.y0 - y, 0, y - r.y1);
        const d = Math.hypot(dx, dy);
        const u = max(0, min(1, d / f));
        const s = u * u * (3 - 2 * u);
        if (s < c) c = s;
      }
      return c;
    };
  }

  // 10. Power-Law Jewel Stipple (v0.6.0 r^6 size hierarchy + soft watercolor halo + optional shelter fade)
  // Prevents flat noisy dots: mostly whisper-fine dust + a rare handful of crisp glowing jewel flecks.
  function jewelStipple(ctx, items, mainHex, accentHex, opts = {}) {
    const night = !!opts.night;
    const shelter = opts.shelter || null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const cl = shelter ? shelter(it.x, it.y) : 1;
      if (cl < 0.04) continue;
      const baseA = (it.a ?? (it.accent ? (night ? 0.82 : 0.76) : (night ? 0.46 : 0.48))) * cl;
      const r = it.r || 1.4;
      const col = it.accent ? accentHex : mainHex;
      if (it.halo || (it.accent && r >= 1.9)) {
        ctx.beginPath();
        ctx.arc(it.x, it.y, r * 2.5, 0, TAU);
        ctx.fillStyle = rgba(col, baseA * (night ? 0.28 : 0.22));
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(it.x, it.y, r, 0, TAU);
      ctx.fillStyle = rgba(col, baseA);
      ctx.fill();
    }
  }

  // 11. Authentic Canvas-Snapshot Crossfade Transition (v0.6.0 Landscape.start + unroll)
  // Captures the previous scene's pixels and smoothly glides/dissolves it while the new scene rises in.
  function createSnapshotTransition() {
    const off = document.createElement('canvas');
    const octx = off.getContext('2d');
    let active = false;
    let progress = 1;
    let duration = 0.82;
    let dir = 1;

    function capture(sourceCanvas, direction = 1, dur = 0.82) {
      if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return;
      if (off.width !== sourceCanvas.width || off.height !== sourceCanvas.height) {
        off.width = sourceCanvas.width;
        off.height = sourceCanvas.height;
      }
      smoothCtx(octx);
      octx.clearRect(0, 0, off.width, off.height);
      octx.drawImage(sourceCanvas, 0, 0);
      active = true;
      progress = 0;
      dir = direction >= 0 ? 1 : -1;
      duration = max(0.35, dur);
    }

    function step(dt) {
      if (!active) return 1;
      if (dt > 0) progress = min(1, progress + dt / duration);
      if (progress >= 1) active = false;
      return progress;
    }

    // Returns smooth cubic ease [0..1] for the incoming new scene
    function ease() {
      const u = max(0, min(1, progress));
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    }

    // Draw the dissolving outgoing canvas over the incoming scene (call BEFORE protagonist layer!)
    function drawOutgoing(ctx, cssW, cssH) {
      if (!active) return;
      const e = ease();
      const alpha = 1 - e;
      if (alpha <= 0.008) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, -dir * e * min(cssW, cssH) * 0.048);
      ctx.drawImage(off, 0, 0, cssW, cssH);
      ctx.restore();
    }

    return {
      get active() { return active; },
      get progress() { return progress; },
      capture,
      step,
      ease,
      drawOutgoing,
      cancel() { active = false; progress = 1; },
    };
  }

  // 11b. Cinematographic Camera-Motivated Transition Engine (v2.5.0 — "真锚点图形匹配 × 云雾过场帘 × 零残影")
  // Supports 7 silky 60fps film camera moves with interpolated paper base (ZERO ghosting / contrast dip),
  // coordinate-locked Graphic Match-Cut morphing, and feathered directional mist-veil sweeps:
  //   'zoom-dive'  (wide -> macro dive-in)       | 'tilt-up'   (water/ground -> sky upward tilt)
  //   'iris-frame' (Chinese garden moon-gate)    | 'dolly-pan' (horizontal lateral dolly tracking)
  //   'crane-rise' (ground -> aerial lift-off)   | 'pull-out'  (macro/night -> serene wide pull-out)
  //   'match-cut'  (true anchor-locked morphing from A[x0,y0,r0] seamlessly into B[x1,y1,r1]!)
  function createCameraTransition() {
    const off = document.createElement('canvas');
    const octx = off.getContext('2d');
    let active = false;
    let progress = 1;
    let duration = 0.96;
    let dir = 1;
    let mode = 'dolly-pan';
    let focusX = 0.5;
    let focusY = 0.5;
    let fromPaper = '#f6f3eb';
    let toPaper = '#f6f3eb';
    let veilColor = '#e6decb';
    let matchAnchor = null; // { from:[x,y,r], to:[x,y,r], shape:'disc'|'beam', color:'#...' }

    function capture(sourceCanvas, opts = {}) {
      if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return;
      // Downscale snapshot cleanly to <=1600px wide for 4x lower transition memory bandwidth (60fps silk!)
      const maxDim = 1600;
      const scale = min(1, maxDim / max(sourceCanvas.width, sourceCanvas.height));
      const tw = max(1, Math.round(sourceCanvas.width * scale));
      const th = max(1, Math.round(sourceCanvas.height * scale));
      if (off.width !== tw || off.height !== th) {
        off.width = tw;
        off.height = th;
      }
      smoothCtx(octx);
      octx.clearRect(0, 0, tw, th);
      octx.drawImage(sourceCanvas, 0, 0, tw, th);
      active = true;
      progress = 0;
      dir = (opts.dir ?? 1) >= 0 ? 1 : -1;
      duration = max(0.45, opts.duration ?? 0.72);
      mode = opts.mode || 'dolly-pan';
      focusX = opts.fx ?? 0.5;
      focusY = opts.fy ?? 0.5;
      fromPaper = opts.fromPaper || '#f6f3eb';
      toPaper = opts.toPaper || fromPaper;
      veilColor = opts.veilColor || mixHex(fromPaper, toPaper, 0.5);
      matchAnchor = opts.match || null;
    }

    function step(dt) {
      if (!active) return 1;
      if (dt > 0) progress = min(1, progress + dt / duration);
      if (progress >= 1) active = false;
      return progress;
    }

    function ease() {
      const u = max(0, min(1, progress));
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3.4) / 2;
    }

    function drawAtmosphereVeil(ctx, W, H, e) {
      const peak = Math.pow(sin(e * PI), 1.25);
      if (peak < 0.02) return;
      ctx.save();
      if (mode === 'dolly-pan') {
        const sweepX = W * (dir > 0 ? (1.15 - e * 1.3) : (-0.15 + e * 1.3));
        const g = ctx.createLinearGradient(sweepX - W * 0.28, 0, sweepX + W * 0.28, 0);
        g.addColorStop(0, rgba(veilColor, 0));
        g.addColorStop(0.5, rgba(veilColor, peak * 0.34));
        g.addColorStop(1, rgba(veilColor, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      } else if (mode === 'tilt-up' || mode === 'crane-rise') {
        const sweepY = H * (dir > 0 ? (1.15 - e * 1.3) : (-0.15 + e * 1.3));
        const g = ctx.createLinearGradient(0, sweepY - H * 0.30, 0, sweepY + H * 0.30);
        g.addColorStop(0, rgba(veilColor, 0));
        g.addColorStop(0.5, rgba(veilColor, peak * 0.32));
        g.addColorStop(1, rgba(veilColor, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      } else if (mode === 'zoom-dive' || mode === 'pull-out') {
        const cx = W * focusX, cy = H * focusY;
        const maxR = Math.hypot(W, H) * 0.62;
        const g = ctx.createRadialGradient(cx, cy, maxR * 0.12, cx, cy, maxR);
        g.addColorStop(0, rgba(veilColor, 0));
        g.addColorStop(0.65, rgba(veilColor, peak * 0.14));
        g.addColorStop(1, rgba(veilColor, peak * 0.28));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    // Renders zero-ghosting choreographed camera transition + true anchor-locked Match-Cut + atmospheric mist veil.
    function render(ctx, W, H, drawIncoming) {
      smoothCtx(ctx);
      if (!active) {
        drawIncoming(ctx);
        return;
      }
      const e = ease();
      const inv = 1 - e;
      const cx = W * focusX;
      const cy = H * focusY;

      // Always ground the canvas with smoothly interpolated Xuan paper first -> ZERO previous-frame ghosting!
      ctx.fillStyle = mixHex(fromPaper, toPaper, e);
      ctx.fillRect(0, 0, W, H);

      if (mode === 'iris-frame') {
        ctx.save();
        ctx.globalAlpha = 1 - Math.pow(e, 1.35) * 0.72;
        const outSc = 1 + e * 0.085 * dir;
        ctx.translate(cx, cy);
        ctx.scale(outSc, outSc);
        ctx.translate(-cx, -cy);
        ctx.drawImage(off, 0, 0, W, H);
        ctx.restore();

        const maxR = Math.hypot(max(cx, W - cx), max(cy, H - cy)) * 1.06;
        const rad = max(16, maxR * Math.pow(e, 0.88));
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, TAU);
        ctx.clip();
        ctx.globalAlpha = min(1, e * 1.38);
        drawIncoming(ctx);
        ctx.restore();

        if (e > 0.03 && e < 0.94) {
          const rimA = sin(e * PI);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, TAU);
          ctx.strokeStyle = rgba('#dca244', rimA * 0.68);
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, max(4, rad - 8), 0, TAU);
          ctx.strokeStyle = rgba('#fffdf6', rimA * 0.45);
          ctx.lineWidth = 1.0;
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      // True Coordinate-Aligned Graphic Match-Cut: both outgoing & incoming hero anchors lock onto (mx, my, mr)!
      if (mode === 'match-cut' && matchAnchor && matchAnchor.from && matchAnchor.to) {
        const [x0, y0, r0] = matchAnchor.from;
        const [x1, y1, r1] = matchAnchor.to;
        const safeR0 = max(12, r0), safeR1 = max(12, r1);
        const mx = x0 + (x1 - x0) * e;
        const my = y0 + (y1 - y0) * e;
        const mr = safeR0 + (safeR1 - safeR0) * e;
        const outSc = max(0.45, min(2.2, mr / safeR0));
        const inSc = max(0.45, min(2.2, mr / safeR1));
        const col = matchAnchor.color || '#dca244';

        // Outgoing scene pinned to moving anchor -> glides and dissolves smoothly
        if (inv > 0.008) {
          ctx.save();
          ctx.globalAlpha = Math.pow(inv, 0.88);
          ctx.translate(mx, my);
          ctx.scale(outSc, outSc);
          ctx.translate(-x0, -y0);
          ctx.drawImage(off, 0, 0, W, H);
          ctx.restore();
        }

        // Incoming scene rises anchored to the EXACT same moving coordinate -> zero double-vision!
        if (e > 0.008) {
          ctx.save();
          ctx.globalAlpha = Math.pow(e, 0.82);
          ctx.translate(mx, my);
          ctx.scale(inSc, inSc);
          ctx.translate(-x1, -y1);
          drawIncoming(ctx);
          ctx.restore();
        }

        // Luminous calligraphic morph aura sealing the seam at mid-transition
        const bridgeAlpha = Math.pow(sin(e * PI), 1.1) * 0.82;
        if (bridgeAlpha > 0.02) {
          ctx.save();
          if (matchAnchor.shape === 'beam') {
            pigmentCloud(ctx, mx, my, mr * 0.72, 26, col, bridgeAlpha * 0.52);
            ctx.strokeStyle = rgba(col, bridgeAlpha * 0.88);
            ctx.lineWidth = 2.1;
            ctx.beginPath();
            ctx.moveTo(mx - mr, my);
            ctx.lineTo(mx + mr, my);
            ctx.stroke();
          } else {
            pigmentCloud(ctx, mx, my, mr * 1.45, mr * 1.45, col, bridgeAlpha * 0.44);
            ctx.beginPath();
            ctx.arc(mx, my, mr * 1.04, 0, TAU);
            ctx.strokeStyle = rgba(col, bridgeAlpha * 0.84);
            ctx.lineWidth = 1.55;
            ctx.stroke();
          }
          ctx.restore();
        }
        return;
      }

      // Draw outgoing base FIRST at full strength, then blend incoming smoothly over it -> zero 25% contrast dip!
      if (inv > 0.008) {
        ctx.save();
        ctx.globalAlpha = min(1, inv * 1.15);
        if (mode === 'zoom-dive') {
          const outSc = dir > 0 ? (1 + 0.20 * e) : (1 - 0.16 * e);
          ctx.translate(cx, cy); ctx.scale(outSc, outSc); ctx.translate(-cx, -cy);
        } else if (mode === 'pull-out') {
          const outSc = dir > 0 ? (1 - 0.18 * e) : (1 + 0.22 * e);
          ctx.translate(cx, cy); ctx.scale(outSc, outSc); ctx.translate(-cx, -cy);
        } else if (mode === 'tilt-up') {
          ctx.translate(0, dir * e * H * 0.11);
        } else if (mode === 'dolly-pan') {
          ctx.translate(-dir * e * W * 0.095, 0);
        } else if (mode === 'crane-rise') {
          const outSc = 1 - 0.09 * e;
          ctx.translate(W * 0.5, H * 0.5 - dir * e * H * 0.065);
          ctx.scale(outSc, outSc);
          ctx.translate(-W * 0.5, -H * 0.5);
        }
        ctx.drawImage(off, 0, 0, W, H);
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = Math.pow(e, 0.88);
      if (mode === 'zoom-dive') {
        const inSc = dir > 0 ? (0.91 + 0.09 * e) : (1.10 - 0.10 * e);
        ctx.translate(cx, cy); ctx.scale(inSc, inSc); ctx.translate(-cx, -cy);
      } else if (mode === 'pull-out') {
        const inSc = dir > 0 ? (1.12 - 0.12 * e) : (0.90 + 0.10 * e);
        ctx.translate(cx, cy); ctx.scale(inSc, inSc); ctx.translate(-cx, -cy);
      } else if (mode === 'tilt-up') {
        ctx.translate(0, -dir * inv * H * 0.11);
      } else if (mode === 'dolly-pan') {
        ctx.translate(dir * inv * W * 0.095, 0);
      } else if (mode === 'crane-rise') {
        const inSc = 1.07 - 0.07 * e;
        ctx.translate(W * 0.5, H * 0.5 + dir * inv * H * 0.065);
        ctx.scale(inSc, inSc);
        ctx.translate(-W * 0.5, -H * 0.5);
      }
      drawIncoming(ctx);
      ctx.restore();

      drawAtmosphereVeil(ctx, W, H, e);
    }

    return {
      get active() { return active; },
      get progress() { return progress; },
      get mode() { return mode; },
      capture,
      step,
      ease,
      render,
      cancel() { active = false; progress = 1; },
    };
  }

  // 11d. Protagonist Curved Transition Swoop Controller (smooth quadratic Bezier flight across scene cuts)
  function createFlightSwoop() {
    let active = false;
    let prog = 1;
    let dur = 1.05;
    let p0 = [0, 0], pc = [0, 0], p1 = [0, 0];

    function launch(fromX, fromY, toX, toY, dir = 1, duration = 1.05) {
      p0 = [fromX, fromY];
      p1 = [toX, toY];
      const mx = (fromX + toX) * 0.5;
      const my = (fromY + toY) * 0.5;
      const dx = toX - fromX, dy = toY - fromY;
      const dist = Math.hypot(dx, dy);
      const lift = max(90, min(220, dist * 0.34));
      pc = [mx - (dy / max(1, dist)) * lift * 0.35 * dir, my - lift * 0.72];
      dur = max(0.55, duration);
      prog = 0;
      active = true;
    }

    function step(dt) {
      if (!active) return null;
      if (dt > 0) prog = min(1, prog + dt / dur);
      const u = prog < 0.5 ? 4 * prog * prog * prog : 1 - Math.pow(-2 * prog + 2, 3) / 2;
      const inv = 1 - u;
      const x = inv * inv * p0[0] + 2 * inv * u * pc[0] + u * u * p1[0];
      const y = inv * inv * p0[1] + 2 * inv * u * pc[1] + u * u * p1[1];
      const vx = 2 * inv * (pc[0] - p0[0]) + 2 * u * (p1[0] - pc[0]);
      const vy = 2 * inv * (pc[1] - p0[1]) + 2 * u * (p1[1] - pc[1]);
      if (prog >= 1) active = false;
      return { x, y, angle: Math.atan2(vy, vx), speed: Math.hypot(vx, vy) / dur, progress: u };
    }

    return {
      get active() { return active; },
      launch,
      step,
      cancel() { active = false; prog = 1; },
    };
  }

  // 11c. Damped Physical Brass Steelyard Balance ("戥子天平") — intuitive philosophical metaphor for weighing details vs status!
  function createSpringBalance(initialAngle = -0.22) {
    let angle = initialAngle;
    let vel = 0;
    let target = initialAngle;

    function setTarget(rad) {
      target = max(-0.34, min(0.34, rad));
    }

    function nudge(impulse) {
      vel += impulse;
    }

    function step(dt) {
      if (dt <= 0) return angle;
      const sdt = min(dt, 0.04);
      const force = (target - angle) * 26;
      vel = (vel + force * sdt) * Math.exp(-sdt * 3.4);
      angle += vel * sdt;
      return angle;
    }

    return {
      get angle() { return angle; },
      get level() { return abs(angle) < 0.028 && abs(target) < 0.02; },
      setTarget,
      nudge,
      step,
    };
  }

  // 12. Zero-Seam Layered Mineral Mountain Range + Real-Time Water Mirror (Wang Ximeng Qinglü / Ink / Dusk)
  // Guarantees smooth edge fading on left, right, and bottom so there is NEVER a hard rectangular cut line.
  function drawGorge(ctx, cfg) {
    const x0 = cfg.x0 ?? 0;
    const x1 = cfg.x1 ?? 1200;
    const horizonY = cfg.horizonY ?? 560;
    const maxH = cfg.maxH ?? 280;
    const waterBottom = cfg.waterBottom ?? (horizonY + maxH * 0.85);
    const t = cfg.t ?? 0;
    const rm = cfg.rm || { paper: '#f7f3e8', ink: '#122926', main: '#0f6458', azurite: '#1d5d72', warm: '#e59a34' };
    const night = !!rm.night;
    const fadeLeft = !!cfg.fadeLeft;
    const fadeRight = !!cfg.fadeRight;
    const drawMirror = cfg.drawMirror !== false;
    const layers = cfg.layers || (night ? [
      { f1: 2.5, f2: 4.6, p1: 0.2, p2: 1.4, h: 1.04, lift: 22, top: 'rgba(18, 86, 80, 0.52)', mid: 'rgba(10, 52, 52, 0.34)', engrave: 7, gilded: true },
      { f1: 3.7, f2: 6.3, p1: 2.0, p2: 0.6, h: 0.72, lift: 0, top: 'rgba(8, 48, 46, 0.74)', mid: 'rgba(5, 28, 32, 0.5)', engrave: 8, gilded: true },
    ] : [
      { f1: 2.9, f2: 5.1, p1: 0.3, p2: 1.1, h: 1.1, lift: 46, top: rgba(rm.azurite || rm.main, 0.4), mid: rgba(rm.main, 0.22), engrave: 0 },
      { f1: 3.6, f2: 6.4, p1: 1.4, p2: 2.4, h: 0.94, lift: 28, top: rgba(rm.main, 0.56), mid: rgba(rm.light || rm.main, 0.32), engrave: 9, gilded: true },
      { f1: 4.4, f2: 7.9, p1: 2.7, p2: 0.7, h: 0.76, lift: 10, top: rgba(mixHex(rm.main, '#081b18', 0.18), 0.72), mid: rgba(rm.main, 0.4), engrave: 13, gilded: true },
      { f1: 5.5, f2: 9.2, p1: 4.0, p2: 3.1, h: 0.54, lift: 0, top: rgba(mixHex(rm.main, '#061513', 0.34), 0.82), mid: rgba(rm.main, 0.44), engrave: 10 },
    ]);

    const sm = (e0, e1, x) => {
      const u = max(0, min(1, (x - e0) / (e1 - e0)));
      return u * u * (3 - 2 * u);
    };

    const drawPeaks = (isMirror) => {
      smoothCtx(ctx);
      for (let li = 0; li < layers.length; li++) {
        const L = layers[li];
        const pts = [];
        const steps = 96;
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = x0 + (x1 - x0) * u;
          const lm = fadeLeft ? sm(0.01, 0.26, u) : 1;
          const rmk = fadeRight ? sm(0.01, 0.22, 1 - u) : 1;
          const edgeMask = lm * rmk;
          const env = sin(u * PI) * edgeMask;
          // C-infinity smooth soft-peaked harmonics (eliminates all C0 V-kinks from max(0, sin)!)
          const h1 = Math.pow(0.5 + 0.5 * sin(u * L.f1 + L.p1), 1.65);
          const h2 = Math.pow(0.5 + 0.5 * cos(u * L.f2 - L.p2), 1.65);
          const ridge =
            0.54 * h1 +
            0.34 * h2 +
            0.20 * (0.5 + 0.5 * Wind.noise2(u * 3.6 + L.p1, li * 2.1 + t * 0.012));
          const y = horizonY - ridge * maxH * L.h * (0.34 + 0.78 * env) * edgeMask - (L.lift || 0) * edgeMask;
          pts.push([x, y]);
        }
        ctx.beginPath();
        ctx.moveTo(x0, horizonY + 4);
        for (let s = 0; s < pts.length; s++) {
          if (s === 0) ctx.lineTo(pts[s][0], pts[s][1]);
          else {
            const o = pts[s - 1], c = pts[s];
            ctx.quadraticCurveTo(o[0], o[1], (o[0] + c[0]) * 0.5, (o[1] + c[1]) * 0.5);
          }
        }
        ctx.lineTo(x1, horizonY + 4);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, horizonY - maxH * 1.15, 0, horizonY + 4);
        grad.addColorStop(0, L.top);
        grad.addColorStop(0.58, L.mid || L.top);
        grad.addColorStop(1, L.bot || rgba(rm.paper, 0.02));
        ctx.fillStyle = grad;
        ctx.fill();

        if (!isMirror && L.engrave) {
          for (let k = 0; k < L.engrave; k++) {
            const f = k / max(1, L.engrave - 1);
            const sc = 0.28 + f * 0.72;
            ctx.beginPath();
            for (let s = 0; s < pts.length; s++) {
              const py = horizonY - (horizonY - pts[s][1]) * sc;
              if (s === 0) ctx.moveTo(pts[s][0], py);
              else {
                const o = pts[s - 1];
                const oy = horizonY - (horizonY - o[1]) * sc;
                ctx.quadraticCurveTo(o[0], oy, (o[0] + pts[s][0]) * 0.5, (oy + py) * 0.5);
              }
            }
            const isCrest = k === L.engrave - 1;
            const isWhite = !isCrest && k % 3 === 0;
            const baseCol = isCrest
              ? (L.gilded ? rgba(rm.warm || rm.accent, night ? 0.58 : 0.72) : rgba(rm.ink, 0.36))
              : isWhite
                ? (night ? 'rgba(246, 194, 96, 0.20)' : 'rgba(255, 253, 246, 0.68)')
                : rgba(rm.main, 0.14);
            ctx.lineWidth = isCrest ? 1.45 : isWhite ? 1.05 : 0.92;
            if (fadeLeft || fadeRight) {
              const hg = ctx.createLinearGradient(x0, 0, x1, 0);
              hg.addColorStop(0, fadeLeft ? 'rgba(0,0,0,0)' : baseCol);
              if (fadeLeft) hg.addColorStop(0.26, baseCol);
              if (fadeRight) hg.addColorStop(0.76, baseCol);
              hg.addColorStop(1, fadeRight ? 'rgba(0,0,0,0)' : baseCol);
              ctx.strokeStyle = hg;
            } else {
              ctx.strokeStyle = baseCol;
            }
            ctx.stroke();
          }
        }
      }
    };

    drawPeaks(false);

    if (drawMirror) {
      const wH = max(16, waterBottom - horizonY);
      // 100% continuous analytical radial/elliptical feathered water wash (ZERO vertical band stripes!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, horizonY, x1 - x0, wH);
      ctx.clip();
      if (fadeLeft || fadeRight) {
        const cxW = fadeLeft && !fadeRight ? x0 + (x1 - x0) * 0.64 : (!fadeLeft && fadeRight ? x0 + (x1 - x0) * 0.36 : (x0 + x1) * 0.5);
        const rxW = (x1 - x0) * (fadeLeft && fadeRight ? 0.52 : 0.62);
        ctx.save();
        ctx.translate(cxW, horizonY);
        ctx.scale(max(1, rxW), max(1, wH * 0.96));
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        rg.addColorStop(0, rgba(rm.main, night ? 0.24 : 0.13));
        rg.addColorStop(0.55, rgba(rm.azurite || rm.main, night ? 0.13 : 0.065));
        rg.addColorStop(1, rgba(rm.paper, 0));
        ctx.fillStyle = rg;
        ctx.fillRect(-1, 0, 2, 1);
        ctx.restore();
      } else {
        const wg = ctx.createLinearGradient(0, horizonY, 0, waterBottom);
        wg.addColorStop(0, rgba(rm.main, night ? 0.22 : 0.12));
        wg.addColorStop(0.55, rgba(rm.azurite || rm.main, night ? 0.12 : 0.055));
        wg.addColorStop(1, rgba(rm.paper, 0));
        ctx.fillStyle = wg;
        ctx.fillRect(x0, horizonY, x1 - x0, wH);
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, horizonY, x1 - x0, wH);
      ctx.clip();
      ctx.globalAlpha = night ? 0.48 : 0.4;
      ctx.translate(0, horizonY);
      ctx.scale(1, -0.52);
      ctx.translate(0, -horizonY);
      drawPeaks(true);
      ctx.restore();

      const lines = 18;
      for (let i = 0; i < lines; i++) {
        const f = i / (lines - 1);
        const y = Math.round(horizonY + 6 + Math.pow(f, 1.32) * max(18, wH - 14)) + 0.5;
        const shift = Wind.noise2(i * 0.68, t * 0.11) * 32;
        const inset = (1 - f) * 24;
        const lx0 = x0 + inset + shift;
        const lx1 = x1 - inset + shift * 0.6;
        const lineCol = i % 3 === 0
          ? (night ? 'rgba(246, 206, 126, 0.18)' : 'rgba(255, 253, 246, 0.64)')
          : rgba(rm.main, night ? 0.19 : 0.12);
        const lg = ctx.createLinearGradient(x0, 0, x1, 0);
        lg.addColorStop(0, 'rgba(0,0,0,0)');
        lg.addColorStop(fadeLeft ? 0.28 : 0.12, lineCol);
        lg.addColorStop(fadeRight ? 0.74 : 0.88, lineCol);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = lg;
        ctx.lineWidth = 0.92 + f * 0.36;
        ctx.beginPath();
        ctx.moveTo(lx0, y);
        ctx.lineTo(lx1, y);
        ctx.stroke();
      }
    }
  }

  // 13. Song-Dynasty Abstract Distant Hamlet / Shore Lanterns (replaces cartoon boxy houses!)
  // Evokes 水村山郭 / 枫桥渔火 via misty shore wash + shimmering water-reflected warm lights.
  function drawDistantHamlet(ctx, lights, horizonY, t, rm) {
    const night = !!rm.night;
    const warm = rm.warm || '#f2b857';
    const accent = rm.accent || '#cf4222';
    for (let i = 0; i < lights.length; i++) {
      const ln = lights[i];
      const ly = ln.y ?? (horizonY + 6);
      const sz = ln.r ?? 3.2;
      const flicker = 0.85 + 0.15 * sin(t * 2.1 + (ln.seed || i * 1.7));
      // Subtle misty ink shore bank smudge beneath light (NO square boxes or cartoon roofs!)
      if (ln.shore !== false) {
        pigmentCloud(ctx, ln.x, horizonY - 2, sz * 12, sz * 3.2, night ? rm.main : rm.ink, night ? 0.34 : 0.2);
      }
      // Warm lantern halo
      pigmentCloud(ctx, ln.x, ly, sz * 9.5 * flicker, sz * 7 * flicker, warm, night ? 0.78 : 0.48);
      // Shimmering vertical water reflection bars
      const bars = night ? 10 : 5;
      for (let b = 0; b < bars; b++) {
        const bf = b / max(1, bars - 1);
        const ry = ly + 5 + bf * (night ? 58 : 26);
        const sway = Wind.noise2((ln.seed || i) + b * 0.7, t * 0.38) * (night ? 8 : 4);
        const rw = sz * (2.3 - bf * 1.4) * flicker;
        ctx.strokeStyle = rgba(night ? warm : accent, (1 - bf) * (night ? 0.44 : 0.24));
        ctx.lineWidth = max(0.5, 1.15 - bf * 0.55);
        ctx.beginPath();
        ctx.moveTo(ln.x - rw + sway, ry);
        ctx.lineTo(ln.x + rw + sway, ry);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(ln.x, ly, sz, 0, TAU);
      ctx.fillStyle = night ? warm : accent;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ln.x, ly, sz * 0.46, 0, TAU);
      ctx.fillStyle = '#fff9df';
      ctx.fill();
    }
  }

  // 13b. Classical Chinese Garden Circular Moon-Gate Aperture ("框景" Kuangjing)
  // Clips drawInside(ctx) cleanly inside a circular garden frame with subtle double ink+gold hairline trim.
  function drawMoonGate(ctx, cx, cy, R, rm, drawInside) {
    smoothCtx(ctx);
    const ink = rm?.ink || '#202a27';
    const warm = rm?.warm || '#e49c36';
    pigmentCloud(ctx, cx, cy, R * 1.16, R * 1.16, warm, rm?.night ? 0.34 : 0.22);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.clip();
    if (typeof drawInside === 'function') drawInside(ctx);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.strokeStyle = rgba(ink, rm?.night ? 0.5 : 0.44);
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R + 7, 0, TAU);
    ctx.strokeStyle = rgba(warm, 0.34);
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }

  // 13c. 90° Bird's-Eye Top-Down Watercolor Pool / Pond Basin (pure overhead circular geometry, zero side ellipses)
  function drawOverheadPool(ctx, cx, cy, R, rm) {
    smoothCtx(ctx);
    const main = rm?.main || '#3f5951';
    const azurite = rm?.azurite || main;
    const light = rm?.light || '#9fb4a8';
    const warm = rm?.warm || '#e59a38';
    const accent = rm?.accent || '#c93b24';
    pigmentCloud(ctx, cx, cy, R * 1.26, R * 1.15, main, 0.5, light);
    pigmentCloud(ctx, cx - R * 0.14, cy - R * 0.1, R * 0.86, R * 0.78, azurite, 0.34, warm);
    pigmentCloud(ctx, cx + R * 0.15, cy + R * 0.14, R * 0.62, R * 0.58, warm, 0.32);
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      ctx.beginPath();
      ctx.arc(cx, cy, R * (0.32 + f * 0.68), 0, TAU);
      ctx.strokeStyle = k === 0 ? rgba(accent, 0.25) : rgba(main, 0.08 + (1 - f) * 0.07);
      ctx.lineWidth = k === 0 ? 1.1 : 0.95;
      ctx.stroke();
    }
    engraveArcs(ctx, cx, cy, R * 0.74, 16, 29, main, accent, { start: -0.9, span: 3.4 });
  }

  // 13d. 45° Isometric Oblique Flagstone / Stepping-Stone / Wooden Bridge Plank (soft ambient shadow + porcelain anti-aliased edge)
  function drawIsometricStone(ctx, x, y, w, h, rot, dip, warmAmt, rm, stamped = false) {
    smoothCtx(ctx);
    const ink = rm?.ink || '#24211c';
    const main = rm?.main || '#44534d';
    const azurite = rm?.azurite || '#6a5d4f';
    const warm = rm?.warm || '#e29238';
    const accent = rm?.accent || '#be4424';
    const sy = y + (dip || 0);
    if (warmAmt > 0.08) {
      pigmentCloud(ctx, x, sy, w * 1.42, h * 2.05, warm, warmAmt * 0.64, accent);
    }
    ctx.save();
    ctx.translate(x, sy);
    ctx.rotate(rot || -0.22);
    const hw = w * 0.5, hh = h * 0.5, rad = min(hw, hh) * 0.45;
    const trace = (dy) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-hw, -hh + dy, w, h, rad);
      else ctx.rect(-hw, -hh + dy, w, h);
    };
    // Soft feathered ambient shadow (eliminates sharp diagonal shadow stair-stepping!)
    ctx.save();
    ctx.shadowColor = rgba(ink, 0.14);
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5 - (dip || 0) * 0.35;
    trace(3.4);
    ctx.fillStyle = rgba(warmAmt > 0.25 ? azurite : main, 0.32 + warmAmt * 0.18);
    ctx.fill();
    ctx.restore();

    trace(0);
    ctx.fillStyle = warmAmt > 0.2
      ? rgba(mixHex('#ede5d6', warm, warmAmt * 0.35), 0.94)
      : 'rgba(234, 228, 217, 0.92)';
    ctx.fill();
    ctx.strokeStyle = warmAmt > 0.3 ? rgba(accent, 0.52) : rgba(ink, 0.22);
    ctx.lineWidth = warmAmt > 0.3 ? 1.25 : 1.05;
    ctx.stroke();
    if (stamped) {
      ctx.beginPath();
      ctx.arc(hw - 10, 0, 3.2, 0, TAU);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.restore();
  }

  // 14. Museum-Grade Calligraphic Living Protagonists (ZERO beaks, ZERO dot eyes, ZERO stick legs!)
  const protagonist = (() => {
    function drawWake(ctx, wakePts, s, rm, spreadMul = 18) {
      if (!wakePts || wakePts.length < 3) return;
      const night = !!rm.night;
      for (let i = 1; i < wakePts.length; i++) {
        const f = i / wakePts.length;
        const [wx, wy, wh] = wakePts[i];
        const spread = (1 - f) * spreadMul * s;
        const nx = -sin(wh), ny = cos(wh);
        ctx.fillStyle = night ? `rgba(246, 194, 96, ${f * f * 0.38})` : `rgba(255, 253, 246, ${f * f * 0.68})`;
        ctx.beginPath(); ctx.arc(wx + nx * spread, wy + ny * spread, 0.9 + (1 - f) * 1.2, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(wx - nx * spread, wy - ny * spread, 0.9 + (1 - f) * 1.2, 0, TAU); ctx.fill();
        if (i % 2 === 0) {
          ctx.fillStyle = night ? `rgba(110, 196, 180, ${f * f * 0.26})` : rgba(rm.accent, f * f * 0.26);
          ctx.beginPath(); ctx.arc(wx + nx * (spread + 2.4), wy + ny * (spread + 2.4), 0.78, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.arc(wx - nx * (spread + 2.4), wy - ny * (spread + 2.4), 0.78, 0, TAU); ctx.fill();
        }
      }
    }

    function drawTrail(ctx, wakePts, s, colHex, alphaMax = 0.44) {
      if (!wakePts || wakePts.length < 3) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < wakePts.length - 1; i++) {
        const f = i / wakePts.length;
        const [x0, y0] = wakePts[i - 1], [x1, y1] = wakePts[i], [x2, y2] = wakePts[i + 1];
        ctx.beginPath();
        ctx.moveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5);
        ctx.quadraticCurveTo(x1, y1, (x1 + x2) * 0.5, (y1 + y2) * 0.5);
        ctx.strokeStyle = rgba(colHex, f * f * alphaMax);
        ctx.lineWidth = max(0.4, f * f * 3.0 * s);
        ctx.stroke();
      }
      ctx.restore();
    }

    // (a) Calligraphic Dawn-Red Lone Skiff (轻舟)
    function skiff(ctx, x, y, heading, scale, t, rm, wakePts, showReflection = true) {
      const night = !!rm.night, s = scale || 1;
      drawWake(ctx, wakePts, s, rm, 19);
      if (showReflection) {
        const bars = night ? 16 : 7;
        for (let k = 0; k < bars; k++) {
          const f = k / max(1, bars - 1);
          const ry = y + (5 + f * (night ? 120 : 28)) * s;
          const sway = Wind.noise2(k * 0.9, t * 0.34) * (night ? 14 : 5.5) * (0.4 + f);
          const rw = (14.5 * (1 - f * 0.55) + sin(t * 0.95 + k) * 1.8) * s;
          ctx.strokeStyle = night ? `rgba(246, 194, 96, ${(1 - f) * 0.5})` : rgba(rm.accent, (1 - f) * 0.28);
          ctx.lineWidth = night ? 1.6 - f * 0.7 : 0.95;
          ctx.beginPath(); ctx.moveTo(x - rw + sway, ry); ctx.lineTo(x + rw + sway, ry); ctx.stroke();
        }
      }
      const gentleTilt = max(-0.22, min(0.22, sin(heading) * 0.16));
      const flipX = cos(heading) < -0.15 ? -1 : 1;
      const bob = Wind.noise2(t * 0.22, 4.7) * 1.5;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(flipX, 1);
      ctx.rotate(gentleTilt * flipX);
      pigmentCloud(ctx, 2 * s, -2 * s, 32 * s, 22 * s, night ? rm.accent : (rm.warm || rm.accent), night ? 0.92 : 0.62);
      ctx.beginPath();
      ctx.moveTo(-19 * s, -0.5 * s);
      ctx.quadraticCurveTo(0, 6.8 * s, 21 * s, -1.4 * s);
      ctx.quadraticCurveTo(3 * s, 1.5 * s, -19 * s, -0.5 * s);
      ctx.fillStyle = night ? '#f2ebd6' : rm.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6.5 * s, 0.7 * s);
      ctx.quadraticCurveTo(1 * s, -9.2 * s, 9 * s, 0.5 * s);
      ctx.closePath();
      ctx.fillStyle = rm.accent;
      ctx.fill();
      ctx.strokeStyle = night ? '#fff8d4' : 'rgba(255, 242, 206, 0.75)';
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath(); ctx.moveTo(-4 * s, -1 * s); ctx.quadraticCurveTo(1 * s, -7.2 * s, 6.5 * s, -1 * s); ctx.stroke();
      ctx.beginPath(); ctx.arc(9.2 * s, -1.2 * s, (night ? 2.6 : 1.9) * s, 0, TAU);
      ctx.fillStyle = night ? '#fff9d8' : '#ffecd0'; ctx.fill();
      ctx.strokeStyle = night ? 'rgba(246, 232, 202, 0.6)' : rgba(rm.ink, 0.56);
      ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(-11.5 * s, 1 * s); ctx.lineTo(-18 * s, 5.6 * s); ctx.stroke();
      ctx.restore();
    }

    // (b) Calligraphic Double-Wing Songbird / Swallow / Wild Goose (黄莺 / 归雁 / 新燕)
    // Pure tapered ink-and-gold calligraphic wing sweep — ZERO cartoon beaks, eyes, or stick legs!
    function bird(ctx, x, y, heading, scale, t, rm, wakePts) {
      const night = !!rm.night, s = scale || 1;
      const warm = rm.warm || '#e4a432';
      drawTrail(ctx, wakePts, s, night ? warm : rm.accent, 0.36);

      // Keep bird gracefully poised horizontally/diagonally — NEVER upside down or vertical stick-figure!
      const flipX = cos(heading) < -0.15 ? -1 : 1;
      const tilt = max(-0.28, min(0.28, sin(heading) * 0.26));
      const flap = sin(t * 3.1) * 5.2 * s;
      const bob = Wind.noise2(t * 0.28, 3.3) * 2.0 * s;

      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(flipX, 1);
      ctx.rotate(tilt * flipX);

      // Soft warm poetic aura
      pigmentCloud(ctx, 0, 0, 26 * s, 20 * s, night ? rm.accent : warm, night ? 0.85 : 0.62);

      // Rear subtle golden-cinnabar wing echo
      ctx.beginPath();
      ctx.moveTo(-14 * s, -2 * s - flap * 0.65);
      ctx.quadraticCurveTo(-3 * s, -9 * s - flap * 0.35, 6 * s, -1 * s);
      ctx.quadraticCurveTo(-2 * s, -3 * s - flap * 0.18, -14 * s, -2 * s - flap * 0.65);
      ctx.fillStyle = rgba(night ? rm.accent : rm.accent, 0.72);
      ctx.fill();

      // Primary fluid tapered calligraphy double-wing arc (classic Chinese ink-wash bird silhouette)
      ctx.beginPath();
      ctx.moveTo(-17 * s, 3.5 * s + flap * 0.8);
      ctx.quadraticCurveTo(-4 * s, -7.5 * s + flap * 0.12, 13 * s, -2.5 * s - flap * 0.35);
      ctx.quadraticCurveTo(1 * s, -1.2 * s + flap * 0.08, -17 * s, 3.5 * s + flap * 0.8);
      ctx.fillStyle = night ? '#f7f0db' : rm.ink;
      ctx.fill();

      // Luminous sunlit gold throat/breast accent crescent (abstract, NOT a cartoon eye/beak)
      ctx.beginPath();
      ctx.arc(2.5 * s, -0.5 * s, 3.2 * s, 0, TAU);
      ctx.fillStyle = warm;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3.2 * s, -1.0 * s, 1.3 * s, 0, TAU);
      ctx.fillStyle = '#fff9df';
      ctx.fill();
      ctx.restore();
    }

    // (c) Luminous Bamboo Firefly (流萤)
    function firefly(ctx, x, y, heading, scale, t, rm, wakePts) {
      const night = !!rm.night, s = scale || 1;
      const glowCol = night ? (rm.accent || '#f6c864') : (rm.warm || rm.accent || '#d98a2b');
      drawTrail(ctx, wakePts, s, glowCol, night ? 0.55 : 0.42);
      luminousCore(ctx, x, y, 3.8 * s, t, glowCol, { night });
    }

    // (d) Floating Cinnabar Maple Leaf / Plum Petal (霜叶 / 梅瓣)
    function leaf(ctx, x, y, heading, scale, t, rm, wakePts) {
      const s = scale || 1;
      const col = rm.accent || '#c94326';
      drawTrail(ctx, wakePts, s, rm.warm || col, 0.32);
      const flutter = Wind.noise2(t * 0.45, 7.1) * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(heading * 0.4 + flutter);
      pigmentCloud(ctx, 0, 0, 24 * s, 18 * s, rm.warm || col, 0.55);
      ctx.beginPath();
      ctx.moveTo(-11 * s, 0);
      ctx.quadraticCurveTo(0, -7.2 * s, 12 * s, 0);
      ctx.quadraticCurveTo(0, 7.2 * s, -11 * s, 0);
      ctx.fillStyle = rgba(col, 0.88);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 244, 218, 0.7)';
      ctx.lineWidth = 0.75 * s;
      ctx.beginPath(); ctx.moveTo(-8 * s, 0); ctx.lineTo(8 * s, 0); ctx.stroke();
      ctx.restore();
    }

    // (e) Translucent Mineral Butterfly (彩墨戏蝶 — pure wash wings, zero cartoon body)
    function butterfly(ctx, x, y, heading, scale, t, rm, wakePts) {
      const s = scale || 1;
      const warm = rm.warm || '#e5a438';
      drawTrail(ctx, wakePts, s, warm, 0.34);
      const beat = 0.52 + 0.48 * abs(sin(t * 2.4));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(max(-0.35, min(0.35, sin(heading) * 0.3)));
      pigmentCloud(ctx, 0, 0, 26 * s, 22 * s, warm, 0.55);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side * beat, 1);
        ctx.beginPath();
        ctx.ellipse(7.5 * s, -3 * s, 8.5 * s, 5.5 * s, -0.35, 0, TAU);
        ctx.fillStyle = rgba(rm.accent, 0.72);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(5.5 * s, 4.5 * s, 5.8 * s, 3.8 * s, 0.32, 0, TAU);
        ctx.fillStyle = rgba(warm, 0.78);
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 1.8 * s, 0, TAU);
      ctx.fillStyle = rm.night ? '#fff7d6' : rm.ink; ctx.fill();
      ctx.restore();
    }

    // (f) Song-Dynasty White Crane with Vermilion Crown (丹顶白鹤 — graceful double-wing spread, ink tips, vermilion crown; ZERO cartoon beaks/eyes/legs!)
    function crane(ctx, x, y, heading, scale, t, rm, wakePts) {
      const night = !!rm.night, s = scale || 1;
      const warm = rm.warm || '#e4a432';
      drawTrail(ctx, wakePts, s * 1.15, night ? warm : (rm.warm || rm.accent), night ? 0.54 : 0.44);

      const flipX = cos(heading) < -0.15 ? -1 : 1;
      const tilt = max(-0.24, min(0.24, sin(heading) * 0.22));
      const flap = sin(t * 2.55) * 6.5 * s;
      const bob = Wind.noise2(t * 0.25, 6.1) * 1.8 * s;

      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(flipX, 1);
      ctx.rotate(tilt * flipX);

      // Luminous golden-mist aura
      pigmentCloud(ctx, 0, 0, 34 * s, 26 * s, warm, night ? 0.72 : 0.46);

      // Upper soaring far wing (arched calligraphic sweep)
      ctx.beginPath();
      ctx.moveTo(-4 * s, -1.5 * s);
      ctx.quadraticCurveTo(-14 * s, -16.5 * s - flap * 0.65, -22 * s, -12.5 * s - flap * 0.85);
      ctx.quadraticCurveTo(-11 * s, -6.5 * s - flap * 0.25, 4 * s, -2.5 * s);
      ctx.closePath();
      ctx.fillStyle = night ? rgba(rm.light || '#8db4e0', 0.56) : rgba(rm.main || '#234a7c', 0.36);
      ctx.fill();

      // Slender curved crane body & outstretched graceful neck
      ctx.beginPath();
      ctx.moveTo(-18 * s, 3.5 * s);
      ctx.quadraticCurveTo(-4 * s, -3.5 * s, 18.5 * s, -5.2 * s - flap * 0.14);
      ctx.quadraticCurveTo(4 * s, 1.8 * s, -18 * s, 3.5 * s);
      ctx.fillStyle = night ? '#fff9eb' : '#fffdf8';
      ctx.fill();
      ctx.strokeStyle = night ? rgba(warm, 0.55) : rgba(rm.ink || '#152338', 0.44);
      ctx.lineWidth = 0.9 * s;
      ctx.stroke();

      // Near sweeping white primary wing with ink-dipped trailing feather edge
      ctx.beginPath();
      ctx.moveTo(4 * s, -1.5 * s);
      ctx.quadraticCurveTo(-6 * s, -11.5 * s + flap * 0.45, -21 * s, 4.5 * s + flap * 0.78);
      ctx.quadraticCurveTo(-8 * s, 2.2 * s + flap * 0.25, 4 * s, -1.5 * s);
      ctx.fillStyle = night ? '#fffaf0' : '#fffef9';
      ctx.fill();
      ctx.strokeStyle = night ? rgba(warm, 0.45) : rgba(rm.ink || '#152338', 0.36);
      ctx.lineWidth = 0.85 * s;
      ctx.stroke();

      // Ink-black trailing wingtips & tail accent (Song-dynasty crane ink feathers)
      ctx.beginPath();
      ctx.moveTo(-21 * s, 4.5 * s + flap * 0.78);
      ctx.quadraticCurveTo(-14 * s, 1.5 * s + flap * 0.42, -9 * s, 2.4 * s + flap * 0.22);
      ctx.quadraticCurveTo(-14 * s, 5.8 * s + flap * 0.52, -21 * s, 4.5 * s + flap * 0.78);
      ctx.fillStyle = night ? rgba(warm, 0.88) : rgba(rm.ink || '#152338', 0.88);
      ctx.fill();

      // Delicate vermilion crown jewel (丹顶一点红)
      ctx.beginPath();
      ctx.arc(14.2 * s, -5.0 * s - flap * 0.12, 2.3 * s, 0, TAU);
      ctx.fillStyle = night ? '#f2704b' : (rm.accent || '#cf3f28');
      ctx.fill();
      ctx.restore();
    }

    return { skiff, bird, firefly, leaf, butterfly, crane };
  })();

  // 15. Motif-Agnostic Unbroken #glow Upper Stage Layer (distilled principle: ONE continuous living protagonist
  // flying with exponential momentum & tapered luminous wind-silk trail across every page cut — NEVER freezes, ghosts, or flips upside down!)
  function createLeadLayer(glowCanvas) {
    const g = glowCanvas ? glowCanvas.getContext('2d') : null;
    let w = innerWidth, h = innerHeight, m = min(w, h);
    let x = null, y = null, angle = -0.22, facing = 1, bankAngle = -0.06, t = 0;
    let trail = [];

    function resize(refCanvas) {
      if (!glowCanvas || !g || !refCanvas) return;
      glowCanvas.width = refCanvas.width;
      glowCanvas.height = refCanvas.height;
      w = innerWidth;
      h = innerHeight;
      m = min(w, h);
      g.setTransform(glowCanvas.width / max(1, w), 0, 0, glowCanvas.height / max(1, h), 0, 0);
      x = null;
      trail = [];
    }

    function step(target, dt, still, renderHero) {
      if (!g || !target) return;
      const [X, Y, rate = 6.2] = target;
      const freeze = still || x == null;
      const k = freeze ? 1 : 1 - Math.exp(-dt * rate);
      const prevX = x ?? X, prevY = y ?? Y;
      x = freeze ? X : x + (X - x) * k;
      y = freeze ? Y : y + (Y - y) * k;
      const vx = dt > 0.001 ? (x - prevX) / dt : 0;
      const vy = dt > 0.001 ? (y - prevY) / dt : 0;
      const speed = Math.hypot(vx, vy);
      if (!freeze && speed > 12) {
        const want = Math.atan2(vy, vx);
        let diff = want - angle;
        while (diff > PI) diff -= TAU;
        while (diff < -PI) diff += TAU;
        angle += diff * min(1, dt * 6.5);
        if (Math.abs(vx) > 22) facing = vx >= 0 ? 1 : -1;
        const wantBank = max(-0.28, min(0.28, (vy / max(220, Math.abs(vx) + 180)) * facing));
        bankAngle += (wantBank - bankAngle) * min(1, dt * 6.0);
      } else if (target[3] != null) {
        let diff = target[3] - angle;
        while (diff > PI) diff -= TAU;
        while (diff < -PI) diff += TAU;
        angle += diff * (freeze ? 1 : min(1, dt * 3.0));
        const wantBank = max(-0.28, min(0.28, target[3]));
        bankAngle += (wantBank - bankAngle) * (freeze ? 1 : min(1, dt * 3.0));
      }
      if (!still) t += dt;
      if (freeze) trail = [];
      else if (dt > 0) trail.push([x, y, t]);
      while (trail.length && trail[0][2] < t - 0.84) trail.shift();

      g.clearRect(0, 0, w, h);
      g.save();
      smoothCtx(g);
      const dist = Math.hypot(x - X, y - Y);
      if (typeof renderHero === 'function') {
        renderHero(g, {
          x,
          y,
          angle,
          facing,
          bankAngle,
          t,
          trail,
          speed,
          arrived: dist < 18,
          state: target[4] || 'glide',
          w,
          h,
          m,
        });
      }
      g.restore();
    }

    return { resize, step, get pos() { return [x, y]; } };
  }

  // 16. Pre-Rendered 4-Layer Sunlit 3D Translucent Mineral Stamps (optical principle: watercolor halo +
  // overhead directional light gradient + fine crisp contour ring + luminous warm core)
  function createGemStamps(pigments, blooms) {
    const baseCols = pigments && pigments.length ? pigments : ['#124670', '#256c94', '#1d5e66', '#3d8aa0', '#c89b44', '#2a5a82', '#6ea2b4'];
    const bloomCols = blooms && blooms.length ? blooms : ['#d44226', '#e66c38', '#e59a3a', '#c93822', '#f0864e'];

    function makeStamp(hex, i, isBloom) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.translate(64, 64);
      if (i % 4 === 0 || isBloom) {
        const hz = g.createRadialGradient(0, 0, 0, 0, 0, 64);
        hz.addColorStop(0, rgba(hex, 0.44));
        hz.addColorStop(1, rgba(hex, 0));
        g.fillStyle = hz;
        g.fillRect(-64, -64, 128, 128);
      }
      const z = g.createLinearGradient(0, -44, 0, 44);
      z.addColorStop(0, hex);
      z.addColorStop(1, rgba(hex, isBloom ? 0.24 : 0.06));
      if (i % 5 !== 3 || isBloom) {
        g.beginPath();
        g.arc(0, 0, 42, 0, TAU);
        g.fillStyle = i % 4 === 2 && !isBloom ? hex : z;
        g.fill();
      }
      if (i % 3 === 1 || i % 5 === 3 || isBloom) {
        g.beginPath();
        g.arc(0, 0, 51, 0, TAU);
        g.strokeStyle = rgba(hex, 0.72);
        g.lineWidth = 1.75;
        g.stroke();
      }
      if (isBloom) {
        g.beginPath();
        g.arc(0, 0, 14, 0, TAU);
        g.fillStyle = '#fff1d6';
        g.fill();
      }
      return c;
    }

    const body = Array.from({ length: 21 }, (_, i) => makeStamp(baseCols[i % baseCols.length], i, false));
    const accent = Array.from({ length: 5 }, (_, i) => makeStamp(bloomCols[i % bloomCols.length], i, true));

    function draw(ctx, img, x, y, r, angle, alpha) {
      if (alpha < 0.016 || r < 0.4) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.drawImage(img, -r, -r, r * 2, r * 2);
      ctx.restore();
    }

    return { body, accent, draw };
  }

  // 17. Motif-Agnostic 3D Volumetric Mineral Ridge/Cloud Shader
  // Applies high-saturation dark-core-to-zero optical shading + sunlit Xuan-white contour ribs + optional
  // flattened perspective ground shadow to ANY arbitrary smooth polyline profile `pts = [[x,y], ...]`.
  function drawVolumetricMass(ctx, pts, baseY, cfg = {}) {
    if (!pts || pts.length < 4) return;
    const coreHex = cfg.coreHex || '#124670';
    const midHex = cfg.midHex || '#2c7696';
    const rimHex = cfg.rimHex || '#e2a23b';
    const alpha = cfg.alpha ?? 0.92;
    const ribs = cfg.ribs ?? 16;
    const shadow = !!cfg.shadow;
    const fadeLeft = !!cfg.fadeLeft;
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
    let minY = baseY;
    for (let i = 0; i < pts.length; i++) if (pts[i][1] < minY) minY = pts[i][1];

    const trace = (scale, dy) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0];
        const py = baseY - (baseY - pts[i][1]) * scale + dy;
        if (i === 0) ctx.moveTo(px, py);
        else {
          const ox = pts[i - 1][0];
          const oy = baseY - (baseY - pts[i - 1][1]) * scale + dy;
          ctx.quadraticCurveTo(ox, oy, (ox + px) * 0.5, (oy + py) * 0.5);
        }
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], baseY - (baseY - last[1]) * scale + dy);
    };

    ctx.save();
    smoothCtx(ctx);
    // High-saturation directional 3D volume fill (deep core at ridge -> luminous translucent mid -> 0% feather into paper!)
    trace(1, 0);
    ctx.lineTo(x1, baseY + 6);
    ctx.lineTo(x0, baseY + 6);
    ctx.closePath();
    const grad = ctx.createLinearGradient(x0 + (x1 - x0) * 0.25, minY, x0 + (x1 - x0) * 0.58, baseY + 10);
    grad.addColorStop(0, rgba(coreHex, alpha));
    grad.addColorStop(0.52, rgba(midHex, alpha * 0.54));
    grad.addColorStop(1, rgba(midHex, 0.02));
    ctx.fillStyle = grad;
    ctx.fill();

    // Sunlit copperplate inner ribs (alternating Xuan-white paper highlights & deep mineral grooves)
    for (let k = 0; k < ribs; k++) {
      const f = k / max(1, ribs - 1);
      trace(0.28 + f * 0.72, (1 - f) * 14);
      const isCrest = k === ribs - 1;
      const isWhite = !isCrest && k % 3 === 0;
      const strokeCol = isCrest
        ? rgba(rimHex, 0.82)
        : isWhite
          ? 'rgba(255, 253, 244, 0.72)'
          : rgba(coreHex, 0.14 + f * 0.16);
      ctx.lineWidth = isCrest ? 1.55 : isWhite ? 1.05 : 0.9;
      if (fadeLeft) {
        const hg = ctx.createLinearGradient(x0, 0, x1, 0);
        hg.addColorStop(0, 'rgba(0,0,0,0)');
        hg.addColorStop(0.22, strokeCol);
        hg.addColorStop(1, strokeCol);
        ctx.strokeStyle = hg;
      } else {
        ctx.strokeStyle = strokeCol;
      }
      ctx.stroke();
    }

    // Real flattened 3D grounding shadow directly beneath the horizon (anchors volume in 3D space!)
    if (shadow) {
      const midX = (x0 + x1) * 0.5;
      const rx = (x1 - x0) * 0.44;
      const ry = max(14, (baseY - minY) * 0.14);
      ctx.save();
      ctx.translate(midX, baseY + 2);
      ctx.scale(1, ry / max(1, rx));
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      sg.addColorStop(0, rgba(coreHex, 0.34));
      sg.addColorStop(0.6, rgba(midHex, 0.12));
      sg.addColorStop(1, rgba(midHex, 0));
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 18. Live DOM-to-Canvas Anchor Query (v4.0.0 — lets #glow protagonist & Canvas physics lock directly onto DOM punctuation/seals!)
  function anchorOf(selector, fallback) {
    const scope = document.querySelector('#stage > .scene:not([hidden]):not([inert])') || document;
    const el = scope.querySelector(selector);
    if (!el) return fallback || null;
    const r = el.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return fallback || null;
    return [r.left + r.width * 0.5, r.top + r.height * 0.5, r];
  }

  // 19. Universal Figurative-Geometric Abstraction Shader (v4.0.0 — crisp iconic geometric silhouette +
  // 92%-to-0% directional/conic translucent mineral glaze + clipped copperplate internal lines + flattened perspective shadow!)
  function drawSculptedPlane(ctx, tracePath, cfg = {}) {
    const {
      x0 = 0,
      y0 = 0,
      x1 = 100,
      y1 = 100,
      coreHex = '#15546a',
      midHex = '#388694',
      rimHex = '#fffdf5',
      alpha = 0.92,
      fillRule = 'nonzero',
      conic = null, // optional [cx, cy, startAngle] for radial/conic 3D sheen
      ribs = 0, // count of fine clipped internal copperplate ribs
      ribAngle = -0.32,
      ribColor = '#fffdf5',
      ribAlpha = 0.34,
      rimWidth = 1.25,
      rimAlpha = 0.72,
      shadow = null, // optional { x, y, rx, ry, alpha }
    } = cfg;

    ctx.save();
    if (shadow) {
      ctx.save();
      ctx.translate(shadow.x, shadow.y);
      ctx.scale(1, (shadow.ry || 14) / max(1, shadow.rx || 60));
      const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, shadow.rx || 60);
      sh.addColorStop(0, rgba(coreHex, shadow.alpha ?? 0.28));
      sh.addColorStop(0.62, rgba(midHex, (shadow.alpha ?? 0.28) * 0.36));
      sh.addColorStop(1, rgba(midHex, 0));
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.arc(0, 0, shadow.rx || 60, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.beginPath();
    tracePath(ctx);
    let fillStyle;
    if (conic && ctx.createConicGradient) {
      const [cx, cy, ang = -0.2] = conic;
      const cg = ctx.createConicGradient(ang, cx, cy);
      cg.addColorStop(0.0, rgba(midHex, 0.04));
      cg.addColorStop(0.28, rgba(midHex, alpha * 0.56));
      cg.addColorStop(0.56, rgba(coreHex, alpha));
      cg.addColorStop(0.80, rgba(midHex, alpha * 0.42));
      cg.addColorStop(1.0, rgba(midHex, 0.04));
      fillStyle = cg;
    } else {
      const lg = ctx.createLinearGradient(x0, y0, x1, y1);
      lg.addColorStop(0.0, rgba(coreHex, alpha));
      lg.addColorStop(0.54, rgba(midHex, alpha * 0.64));
      lg.addColorStop(1.0, rgba(midHex, 0.02));
      fillStyle = lg;
    }
    ctx.fillStyle = fillStyle;
    ctx.fill(fillRule);

    if (ribs > 0) {
      ctx.save();
      ctx.clip(fillRule);
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      const span = max(hypot(x1 - x0, y1 - y0), 60) * 1.2;
      ctx.translate(cx, cy);
      ctx.rotate(ribAngle);
      for (let i = 0; i < ribs; i++) {
        const u = ribs === 1 ? 0 : (i / (ribs - 1)) * 2 - 1;
        const ry = u * span * 0.46;
        ctx.beginPath();
        ctx.moveTo(-span * 0.65, ry);
        ctx.quadraticCurveTo(0, ry - span * 0.04 * (1 - abs(u)), span * 0.65, ry);
        ctx.strokeStyle = i % 3 === 0 ? rgba(ribColor, ribAlpha) : rgba(coreHex, ribAlpha * 0.46);
        ctx.lineWidth = i % 3 === 0 ? 1.05 : 0.95;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (rimWidth > 0 && rimAlpha > 0) {
      ctx.beginPath();
      tracePath(ctx);
      ctx.strokeStyle = rgba(rimHex, rimAlpha);
      ctx.lineWidth = max(0.95, rimWidth);
      ctx.stroke();
    }
    ctx.restore();
  }

  return {
    idealDpr,
    smoothCtx,
    hexRgb,
    rgba,
    mixHex,
    hash,
    paperAtmosphere,
    pigmentCloud,
    mistRibbon,
    sculptedVeil,
    engraveArcs,
    contourMountain,
    stipple,
    luminousCore,
    createShelter,
    jewelStipple,
    createBackdropCache,
    createSnapshotTransition,
    createCameraTransition,
    createFlightSwoop,
    createSpringBalance,
    createLeadLayer,
    createGemStamps,
    drawVolumetricMass,
    drawSculptedPlane,
    anchorOf,
    drawGorge,
    drawDistantHamlet,
    drawMoonGate,
    drawOverheadPool,
    drawIsometricStone,
    protagonist,
  };
})();

// Full p5.js Generative Particle & Special-Effects Toolkit (v1.4.0).
// Unleashes p5.createGraphics persistent silk trails, p5.Vector multi-mode particle swarms,
// 2D elastic spring-mass lattices, and 1D damped harmonic plucked strings — all tuned to silk-slow gentleness.
const P5FX = (() => {
  const { sin, cos, abs, hypot, min, max, exp, PI } = Math;
  const TAU = PI * 2;
  const clamp = (v, a = 0, b = 1) => max(a, min(b, v));

  // 1. Persistent transparent p5.Graphics ink-in-water silk trail buffer (soft destination-out decay)
  function createSilkTrail(p, w, h, fadeAlpha = 0.045) {
    let pg = p.createGraphics(max(1, Math.floor(w)), max(1, Math.floor(h)));
    pg.pixelDensity(min(window.devicePixelRatio || 1, 2));
    pg.clear();

    function resize(nw, nh) {
      pg.remove();
      pg = p.createGraphics(max(1, Math.floor(nw)), max(1, Math.floor(nh)));
      pg.pixelDensity(min(window.devicePixelRatio || 1, 2));
      pg.clear();
    }

    function clear() {
      pg.clear();
    }

    // Gently dissolves older trails into transparency so ink ribbons float harmoniously without muddying paper
    function decay(amount = fadeAlpha) {
      const ctx = pg.drawingContext;
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0,0,0,${clamp(amount, 0.008, 0.25)})`;
      ctx.fillRect(0, 0, pg.width, pg.height);
      ctx.restore();
    }

    function strokeSegment(x0, y0, x1, y1, hex, alpha, weight = 0.85) {
      const ctx = pg.drawingContext;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = Mineral.rgba(hex, alpha);
      ctx.lineWidth = weight;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    function composite(targetCtx) {
      targetCtx.drawImage(pg.canvas, 0, 0, pg.width, pg.height);
    }

    return { get pg() { return pg; }, resize, clear, decay, strokeSegment, composite };
  }

  // 2. Multi-mode p5.Vector Silk Particle Swarm (flow | converge | flock | rise)
  function createSwarm(p, count, w, h, seed = 17) {
    const items = Array.from({ length: count }, (_, i) => {
      const u = Mineral.hash(seed * 97 + i * 13 + 3);
      const v = Mineral.hash(seed * 53 + i * 19 + 7);
      const x = u * w, y = v * h;
      return {
        pos: p.createVector(x, y),
        prev: p.createVector(x, y),
        vel: p.createVector(0, 0),
        home: p.createVector(x, y),
        size: 0.7 + Mineral.hash(seed * 31 + i * 23 + 1) * 2.1,
        seed: i * 1.37 + seed,
        accent: i % 11 === 0,
        group: i % 8,
        life: Mineral.hash(seed * 71 + i * 29 + 5),
      };
    });

    function respawn(pt, x, y) {
      pt.pos.set(x, y);
      pt.prev.set(x, y);
      pt.vel.set(0, 0);
    }

    function stepFlow(wind, t, dt, bounds, opts = {}) {
      const sdt = min(dt, 0.045);
      const maxSpd = opts.maxSpeed ?? 26;
      const ptr = opts.pointer;
      const avoidRect = opts.avoid; // optional quiet reading zone {x, y, w, h}
      for (let i = 0; i < items.length; i++) {
        const pt = items[i];
        pt.prev.set(pt.pos);
        const [wx, wy] = wind.sample(pt.pos.x, pt.pos.y, t);
        const follow = 1 - exp(-sdt * 1.9);
        let tvx = wx * 0.78;
        let tvy = wy * 0.78;
        if (ptr && ptr.active) {
          const dx = pt.pos.x - ptr.x, dy = pt.pos.y - ptr.y;
          const d = hypot(dx, dy) || 1;
          if (d < 150) {
            const k = (1 - d / 150) ** 2;
            // Gentle tangential swirl + parting around pointer
            tvx += (-dy / d * 24 + dx / d * 18) * k;
            tvy += (dx / d * 24 + dy / d * 18) * k;
          }
        }
        if (avoidRect && pt.pos.x > avoidRect.x && pt.pos.x < avoidRect.x + avoidRect.w && pt.pos.y > avoidRect.y && pt.pos.y < avoidRect.y + avoidRect.h) {
          tvx += 14;
        }
        pt.vel.x += (tvx - pt.vel.x) * follow;
        pt.vel.y += (tvy - pt.vel.y) * follow;
        const spd = pt.vel.mag();
        if (spd > maxSpd) pt.vel.mult(maxSpd / spd);
        pt.pos.x += pt.vel.x * sdt;
        pt.pos.y += pt.vel.y * sdt;

        pt.life += sdt * 0.055;
        if (pt.life > 1 || pt.pos.x < -20 || pt.pos.x > bounds.w + 20 || pt.pos.y < -20 || pt.pos.y > bounds.h + 20) {
          pt.life = 0;
          respawn(pt, Mineral.hash(Math.floor(t * 60) + i * 17) * bounds.w, Mineral.hash(Math.floor(t * 43) + i * 31) * bounds.h);
        }
      }
    }

    // Converge mode: soft curl haze on left -> pulled through pivotX into serene parallel laminar streams on right
    function stepConverge(wind, t, dt, bounds, pivotX, bandTop, bandBottom) {
      const sdt = min(dt, 0.045);
      for (let i = 0; i < items.length; i++) {
        const pt = items[i];
        pt.prev.set(pt.pos);
        const lane = bandTop + ((i % 24) / 23) * (bandBottom - bandTop);
        let tvx, tvy;
        if (pt.pos.x < pivotX) {
          const k = clamp((pivotX - pt.pos.x) / max(1, pivotX));
          const [cx, cy] = Wind.curl(pt.pos.x, pt.pos.y, t, 0.0026, 0.036);
          tvx = 24 + cx * 14 * k;
          tvy = (lane - pt.pos.y) * 0.14 * (1 - k * 0.65) + cy * 20 * k;
        } else {
          const gust = wind.gustEnvelope(pt.pos.x, pt.pos.y, t);
          tvx = 34 + gust * 10;
          tvy = clamp((lane - pt.pos.y) * 0.35, -14, 14);
        }
        const follow = 1 - exp(-sdt * 2.2);
        pt.vel.x += (tvx - pt.vel.x) * follow;
        pt.vel.y += (tvy - pt.vel.y) * follow;
        pt.pos.x += pt.vel.x * sdt;
        pt.pos.y += pt.vel.y * sdt;

        if (pt.pos.x > bounds.w + 16) {
          respawn(pt, -10 - Mineral.hash(i * 19 + Math.floor(t * 10)) * 40, bounds.h * (0.12 + Mineral.hash(i * 41 + 3) * 0.76));
        }
      }
    }

    // Flock mode: gentle harmonic orbits around weighted data attractors [{x, y, r, weight}]
    function stepOrbitSwarm(attractors, wind, t, dt, ptr) {
      const sdt = min(dt, 0.045);
      if (!attractors || !attractors.length) return;
      for (let i = 0; i < items.length; i++) {
        const pt = items[i];
        pt.prev.set(pt.pos);
        // Assign particle to attractor proportionally by cumulative weight
        const u = (i + 0.5) / items.length;
        let host = attractors[0];
        for (let a = 0; a < attractors.length; a++) {
          if (u <= attractors[a].cum) { host = attractors[a]; break; }
        }
        const dx = pt.pos.x - host.x, dy = pt.pos.y - host.y;
        const d = hypot(dx, dy) || 1;
        const targetR = host.r * (0.38 + Mineral.hash(i * 29 + 5) * 0.74);
        // Gentle orbital tangent + soft radial spring + curl breath
        const dir = host.idx % 2 === 0 ? 1 : -1;
        const [cx, cy] = Wind.curl(pt.pos.x, pt.pos.y, t, 0.003, 0.035);
        let tvx = (-dy / d) * dir * (14 + host.r * 0.09) + ((targetR - d) * (dx / d)) * 0.55 + cx * 8;
        let tvy = (dx / d) * dir * (14 + host.r * 0.09) + ((targetR - d) * (dy / d)) * 0.55 + cy * 8;
        if (ptr && ptr.active) {
          const pdx = pt.pos.x - ptr.x, pdy = pt.pos.y - ptr.y;
          const pd = hypot(pdx, pdy) || 1;
          if (pd < 120) {
            const push = (1 - pd / 120) * 26;
            tvx += (pdx / pd) * push;
            tvy += (pdy / pd) * push;
          }
        }
        const follow = 1 - exp(-sdt * 2.1);
        pt.vel.x += (tvx - pt.vel.x) * follow;
        pt.vel.y += (tvy - pt.vel.y) * follow;
        pt.pos.x += pt.vel.x * sdt;
        pt.pos.y += pt.vel.y * sdt;
        pt.hostIdx = host.idx;
      }
    }

    return { items, respawn, stepFlow, stepConverge, stepOrbitSwarm };
  }

  // 3. 2D Elastic Spring-Mass Ledger Lattice (Hooke's Law fabric softened by warm gaze / pointer)
  function createSpringLattice(x0, y0, w, h, cols, rows) {
    const nodes = [];
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const hx = x0 + (c / cols) * w;
        const hy = y0 + (r / rows) * h;
        nodes.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0, warm: 0 });
      }
    }

    function update(focusX, focusY, radius, dt) {
      const sdt = min(dt, 0.04);
      const damp = exp(-sdt * 3.8);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const dx = n.x - focusX, dy = n.y - focusY;
        const d = hypot(dx, dy) || 1;
        const prox = clamp(1 - d / radius);
        n.warm += (prox - n.warm) * min(1, sdt * 3.2);
        // Gentle radial bloom push + Hooke's law elastic return
        const push = prox * prox * 36;
        const fx = (n.hx - n.x) * 14 + (dx / d) * push;
        const fy = (n.hy - n.y) * 14 + (dy / d) * push;
        n.vx = (n.vx + fx * sdt) * damp;
        n.vy = (n.vy + fy * sdt) * damp;
        n.x += n.vx * sdt;
        n.y += n.vy * sdt;
      }
    }

    function draw(ctx, inkHex, accentHex) {
      const idx = (c, r) => r * (cols + 1) + c;
      ctx.lineWidth = 0.68;
      // Soft perimeter feathering so the elastic ledger breathes organically into Xuan paper (no hard box outline)
      const hGrad = ctx.createLinearGradient(x0, 0, x0 + w, 0);
      hGrad.addColorStop(0, Mineral.rgba(inkHex, 0));
      hGrad.addColorStop(0.12, Mineral.rgba(inkHex, 0.14));
      hGrad.addColorStop(0.88, Mineral.rgba(inkHex, 0.14));
      hGrad.addColorStop(1, Mineral.rgba(inkHex, 0));

      const vGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
      vGrad.addColorStop(0, Mineral.rgba(inkHex, 0));
      vGrad.addColorStop(0.12, Mineral.rgba(inkHex, 0.14));
      vGrad.addColorStop(0.88, Mineral.rgba(inkHex, 0.14));
      vGrad.addColorStop(1, Mineral.rgba(inkHex, 0));

      for (let r = 0; r <= rows; r++) {
        const edgeFade = sin((r / max(1, rows)) * PI);
        if (edgeFade < 0.05) continue;
        ctx.save();
        ctx.globalAlpha = 0.35 + 0.65 * edgeFade;
        ctx.beginPath();
        for (let c = 0; c <= cols; c++) {
          const n = nodes[idx(c, r)];
          if (c === 0) ctx.moveTo(n.x, n.y);
          else ctx.lineTo(n.x, n.y);
        }
        ctx.strokeStyle = hGrad;
        ctx.stroke();
        ctx.restore();
      }
      for (let c = 0; c <= cols; c++) {
        const edgeFade = sin((c / max(1, cols)) * PI);
        if (edgeFade < 0.05) continue;
        ctx.save();
        ctx.globalAlpha = 0.35 + 0.65 * edgeFade;
        ctx.beginPath();
        for (let r = 0; r <= rows; r++) {
          const n = nodes[idx(c, r)];
          if (r === 0) ctx.moveTo(n.x, n.y);
          else ctx.lineTo(n.x, n.y);
        }
        ctx.strokeStyle = vGrad;
        ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.warm < 0.04) continue;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 1.3 + n.warm * 2.8, 0, TAU);
        ctx.fillStyle = Mineral.rgba(accentHex, 0.18 + n.warm * 0.68);
        ctx.fill();
      }
    }

    return { nodes, update, draw };
  }

  // 4. 1D Damped Harmonic Plucked String (guqin resonance for pause / continuity scenes)
  function createPluckedString(x0, y0, x1, y1, count = 60) {
    const disp = new Float32Array(count);
    const vel = new Float32Array(count);

    function pluck(normPos, amp = 16) {
      const center = clamp(normPos, 0.05, 0.95) * (count - 1);
      for (let i = 1; i < count - 1; i++) {
        const d = abs(i - center) / (count * 0.18);
        if (d < 1) vel[i] += amp * (1 + cos(d * PI)) * 0.5;
      }
    }

    function update(dt) {
      const sdt = min(dt, 0.032);
      const damp = exp(-sdt * 1.45);
      for (let i = 1; i < count - 1; i++) {
        const lap = disp[i - 1] - 2 * disp[i] + disp[i + 1];
        vel[i] = (vel[i] + lap * 42 * sdt - disp[i] * 6 * sdt) * damp;
      }
      for (let i = 1; i < count - 1; i++) disp[i] += vel[i] * sdt * 8;
    }

    function draw(ctx, inkHex, accentHex, ticks = true) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const x = x0 + (x1 - x0) * u;
        const y = y0 + (y1 - y0) * u + disp[i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = Mineral.rgba(inkHex, 0.62);
      ctx.lineWidth = 1.1;
      ctx.stroke();

      if (ticks) {
        for (let i = 0; i < count; i++) {
          const u = i / (count - 1);
          const x = x0 + (x1 - x0) * u;
          const y = y0 + (y1 - y0) * u + disp[i];
          const energy = clamp(abs(disp[i]) / 12);
          const th = (i % 10 === 0 ? 15 : 6.5) + energy * 10;
          ctx.beginPath();
          ctx.moveTo(x, y - th);
          ctx.lineTo(x, y + th);
          ctx.lineWidth = i % 10 === 0 ? 1.05 : 0.55;
          ctx.strokeStyle = i % 10 === 0 || energy > 0.25
            ? Mineral.rgba(accentHex, 0.45 + energy * 0.48)
            : Mineral.rgba(inkHex, 0.24);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    return { disp, pluck, update, draw };
  }

  // 5. Continuous Potential-Flow Stream Bundle (distilled from v0.6.0 landscape.js stream() + Tyler Hobbs ribbons)
  // Renders ONE cohesive, silk-smooth river bundle of continuous full-span curves that gracefully part
  // around interactive circular obstacles (e.g. comma-shoals, islands, stones) — ZERO messy detached dashes!
  function drawStreamBundle(ctx, cfg) {
    const x0 = cfg.x0 ?? 0;
    const x1 = cfg.x1 ?? 1200;
    const centerY = cfg.centerY ?? 450;
    const halfBand = cfg.halfBand ?? 140;
    const strands = cfg.strands ?? 64;
    const samples = cfg.samples ?? 128;
    const obstacles = cfg.obstacles || []; // [{x, y, r}]
    const t = cfg.t ?? 0;
    const mainHex = cfg.mainHex || '#16665b';
    const accentHex = cfg.accentHex || '#cf4222';
    const warmHex = cfg.warmHex || '#e59a34';
    const night = !!cfg.night;
    const shelter = cfg.shelter || null;
    const pearls = cfg.pearls ?? 28;

    const deep = Mineral.mixHex(mainHex, '#081b18', 0.25);
    const spanX = max(1, x1 - x0);

    // Exact smooth 2D potential-flow deflection around every obstacle + gentle non-periodic river undulation
    function evalY(u, laneNorm, strandIdx) {
      const x = x0 + spanX * u;
      // Subtle graceful S-curve bed so the stream feels alive and painterly, never ruler-straight
      const bedCurve = sin(u * PI * 1.15 - 0.35) * halfBand * 0.22
        + Wind.noise2(u * 1.8 + 3.1, t * 0.045) * halfBand * 0.14;
      // Slight gentle pinching & breathing across the width
      const pinch = 0.84 + 0.24 * sin(u * PI + 0.4);
      let y = centerY + bedCurve + laneNorm * halfBand * pinch;
      y += Wind.noise2(u * 2.6 + strandIdx * 0.13, t * 0.055 + strandIdx * 0.07) * 9;

      // Exact kink-free smooth 2D potential-flow deflection around every obstacle
      const baseY = y;
      for (let k = 0; k < obstacles.length; k++) {
        const ob = obstacles[k];
        const dx = x - ob.x;
        const dy0 = baseY - ob.y;
        const r = ob.r || 60;
        const d2 = dx * dx + dy0 * dy0;
        const reach = r * 2.6;
        if (d2 < reach * reach) {
          // Smooth tanh sign based on unperturbed baseY prevents ANY mid-streamline flip/kink!
          const smoothSign = abs(dy0) < 0.01
            ? (strandIdx % 2 === 0 ? 1 : -1)
            : Math.tanh(dy0 / (r * 0.28));
          const fall = Math.exp(-d2 / (r * r * 1.48));
          const push = r * 1.06 * fall * (0.52 + 0.48 * min(1, abs(dy0) / (r * 0.65) + 0.25));
          y += smoothSign * push;
        }
      }
      return y;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Soft feathered mineral river-wash bed underneath the hairline silk strands
    const washGrad = ctx.createLinearGradient(x0, 0, x1, 0);
    washGrad.addColorStop(0, Mineral.rgba(mainHex, 0));
    washGrad.addColorStop(0.18, Mineral.rgba(mainHex, night ? 0.13 : 0.09));
    washGrad.addColorStop(0.55, Mineral.rgba(mainHex, night ? 0.17 : 0.12));
    washGrad.addColorStop(0.88, Mineral.rgba(mainHex, night ? 0.11 : 0.08));
    washGrad.addColorStop(1, Mineral.rgba(mainHex, 0));

    ctx.beginPath();
    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      const x = x0 + spanX * u;
      const y = evalY(u, -1.04, 0);
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let s = samples; s >= 0; s--) {
      const u = s / samples;
      const x = x0 + spanX * u;
      const y = evalY(u, 1.04, strands - 1);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = washGrad;
    ctx.fill();

    // 2. Continuous full-span silk streamlines (tapered alpha at left/right margins + shelter respect)
    const pivotX = obstacles.length ? obstacles[0].x : (x0 + spanX * 0.45);
    const pivotU = clamp((pivotX - x0) / spanX, 0.15, 0.85);
    for (let i = 0; i < strands; i++) {
      const lane = strands === 1 ? 0 : (i / (strands - 1)) * 2 - 1;
      const edgeFade = 1 - 0.65 * lane * lane;
      const isWhite = i % 7 === 3;
      const isAccent = !isWhite && i % 11 === 5;
      const isWarm = !isWhite && !isAccent && i % 13 === 2;

      const col = isWhite
        ? (night ? warmHex : '#fffdf6')
        : isAccent
          ? accentHex
          : isWarm
            ? warmHex
            : (i % 2 === 0 ? mainHex : deep);

      const baseAlpha = isWhite
        ? (night ? 0.34 : 0.68)
        : isAccent
          ? 0.44 * edgeFade
          : isWarm
            ? 0.3 * edgeFade
            : (0.14 + 0.18 * edgeFade);

      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, Mineral.rgba(col, 0));
      grad.addColorStop(0.12, Mineral.rgba(col, baseAlpha * 0.62));
      grad.addColorStop(pivotU, Mineral.rgba(col, baseAlpha * 0.92));
      grad.addColorStop(min(0.92, pivotU + 0.24), Mineral.rgba(col, baseAlpha * 1.12));
      grad.addColorStop(1, Mineral.rgba(col, 0));

      ctx.beginPath();
      let prevX = x0, prevY = evalY(0, lane, i);
      ctx.moveTo(prevX, prevY);
      for (let s = 1; s <= samples; s++) {
        const u = s / samples;
        const x = x0 + spanX * u;
        const y = evalY(u, lane, i);
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
        prevX = x;
        prevY = y;
      }
      ctx.lineTo(prevX, prevY);
      ctx.lineWidth = isWhite ? 1.1 : isAccent ? 1.15 : 0.92 + 0.22 * edgeFade;
      ctx.strokeStyle = grad;
      ctx.stroke();
    }

    // 3. Power-law jewel water pearls gliding strictly INSIDE the stream bundle (never straying into empty sky!)
    if (pearls > 0) {
      const pearlItems = [];
      for (let pIdx = 0; pIdx < pearls; pIdx++) {
        const h1 = Mineral.hash(pIdx * 37 + 11);
        const h2 = Mineral.hash(pIdx * 53 + 29);
        const h3 = Mineral.hash(pIdx * 71 + 7);
        const speed = 0.022 + h1 * 0.024;
        const u = (h2 + t * speed) % 1;
        const strandIdx = Math.floor(h3 * strands);
        const lane = strands === 1 ? 0 : (strandIdx / (strands - 1)) * 2 - 1;
        const x = x0 + spanX * u;
        const y = evalY(u, lane, strandIdx);
        // Power-law size distribution (v0.6.0 secret: mostly fine, rare crisp jewels)
        const r = 0.95 + 3.1 * Math.pow(Mineral.hash(pIdx * 97 + 3), 3.6);
        const env = sin(u * PI);
        pearlItems.push({
          x,
          y,
          r,
          a: env * (pIdx % 5 === 0 ? 0.82 : 0.56),
          accent: pIdx % 4 === 0,
          halo: pIdx % 5 === 0,
        });
      }
      Mineral.jewelStipple(ctx, pearlItems, mainHex, accentHex, { night, shelter });
    }
    ctx.restore();
  }

  return { createSilkTrail, createSwarm, createSpringLattice, createPluckedString, drawStreamBundle };
})();
