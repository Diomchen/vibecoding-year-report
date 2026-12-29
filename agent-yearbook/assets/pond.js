// Point field for the title, calendar and public prints. Bodies are just
// coloured traces; it is their collective motion that suggests a school.
const Pond = (() => {
  const TAU = Math.PI * 2,
    { sin, cos, abs, hypot, sqrt } = Math;
  const clamp = (v, l = 0, h = 1) => Math.min(h, Math.max(l, v)),
    mix = (a, b, k) => a + (b - a) * k;
  const smooth = (t) => t * t * (3 - 2 * t);
  function seeded(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
  }
  function circle(g, x, y, r, color) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }
  function haze(g, x, y, r, c) {
    const z = g.createRadialGradient(x, y, 0, x, y, r);
    z.addColorStop(0, c);
    z.addColorStop(1, 'transparent');
    g.fillStyle = z;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const pigments = ['#086c65', '#00a789', '#163b38', '#339a9d', '#99c03a', '#006c6c', '#72b49f'];
  function stamp(i, floral) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.translate(64, 64);
    const ink = floral ? ['#de3825', '#eb5a33', '#eb8957', '#f07863', '#ed3840'][i % 5] : pigments[i % 7];
    if (i % 4 === 0 || floral) haze(g, 0, 0, 64, ink + '68');
    const z = g.createLinearGradient(0, -44, 0, 44);
    z.addColorStop(0, ink);
    z.addColorStop(1, ink + (floral ? '30' : '0b'));
    if (i % 5 !== 3 || floral) circle(g, 0, 0, 42, i % 4 === 2 ? ink : z);
    if (i % 3 === 1 || i % 5 === 3 || floral) {
      g.beginPath();
      g.arc(0, 0, 51, 0, TAU);
      g.strokeStyle = ink + 'b9';
      g.lineWidth = 1.7;
      g.stroke();
    }
    if (floral) circle(g, 0, 0, 14, '#ffeed6');
    return c;
  }
  let green, rose;
  function palette() {
    if (!green) {
      green = Array.from({ length: 21 }, (_, i) => stamp(i, false));
      rose = Array.from({ length: 5 }, (_, i) => stamp(i, true));
    }
  }
  function print(g, im, x, y, r, b, alpha) {
    if (alpha < 0.016 || r < 0.32) return;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(b);
    g.drawImage(im, -r, -r, r * 2, r * 2);
    g.restore();
  }
  // Art direction in fractions of the frame. A bed is either a circular shoal
  // (radius measured on the short side), or a cubic current of varying width.
  function setting(id, p, W, H) {
    const m = Math.min(W, H),
      S = (path, width = 1, density = 1) => ({ path, width, density });
    const O = (x, y, r, w = 1, start = 0, arc = TAU) => ({ x, y, r, w, start, arc });
    const specs = {
      cover: p
        ? O(0.737, Math.max(0.777, 0.5 + (0.5 * m) / H), 0.449, 1.14, -1.07, -3.74)
        : O(0.738, 0.518, 0.379, 1.12, -1.12, -3.91),
      days: p ? O(0.5, 0.328, 0.322, 0.76) : O(0.302, 0.49, 0.321, 1.03),
      badge: O(0.5, 0.715, 0.368, 0.93),
      quote: S([-0.18, 0.73, 0.29, 1.11, 0.78, 0.42, 1.1, 0.56], 1.2),
      clock: O(0.5, 0.635, 0.379, 0.91),
    };
    const a = specs[id];
    // Stencil quiet areas for type. The gradients are in paper coordinates, so
    // the reader can still draw the school across a line without hiding the words.
    const shelter =
      {
        cover: p
          ? [
              [0, 0.08, 0.65, 0.51],
              [0, 0.46, 0.42, 0.59],
            ]
          : [[0, 0.13, 0.417, 0.79]],
        days: p ? [[0, 0.578, 1, 1]] : [[0.59, 0.2, 1, 0.78]],
        badge: [
          [0, 0, 1, 0.392],
          [0.297, 0.604, 0.711, 0.773],
        ],
        quote: [[0, 0, 1, 0.461]],
        clock: [[0, 0, 1, 0.24]],
      }[id] || [];
    if (!['badge', 'quote', 'clock'].includes(id))
      shelter.push([0, 0, p ? 0.39 : 0.24, 0.099], [p ? 0.621 : 0.845, 0, 1, 0.091]);
    function clarity(x, y) {
      let opacity = 1;
      for (const [l, top, r, b] of shelter) {
        const d = Math.max(l * W - x, x - r * W, top * H - y, y - b * H, 0);
        opacity = Math.min(opacity, 0.044 + 0.956 * smooth(clamp(d / (m * 0.12))));
      }
      return opacity;
    }
    function at(t) {
      if (!a.path) {
        const b = a.start + t * a.arc;
        return [W * a.x + a.r * m * cos(b), H * a.y + a.r * m * sin(b)];
      }
      const u = 1 - t,
        k = a.path;
      return [0, 1].map(
        (j) =>
          (j ? H : W) *
          (u * u * u * k[j] + 3 * u * u * t * k[j + 2] + 3 * u * t * t * k[j + 4] + t * t * t * k[j + 6]),
      );
    }
    // Offset along the normal of the curve, so a shoal always follows its banks.
    function river(t, off = 0) {
      let [x, y] = at(t),
        [xx, yy] = at(t + 0.001),
        b = Math.atan2(yy - y, xx - x);
      return [x - sin(b) * m * off, y + cos(b) * m * off, b];
    }
    return { ...a, river, m, clarity };
  }
  function bedFor(id, p, W, H, count, days) {
    const a = setting(id, p, W, H),
      r = seeded(48175),
      m = a.m;
    const leaves = [];
    for (let i = 0; i < count; i++) {
      const t = (i + r()) / count,
        k = i % 7,
        dis = r() + r() + r() - 1.5,
        wave = sin(t * 17) * 0.034 + cos(t * 28) * 0.023;
      const wide = a.width || a.w;
      let off = dis * (a.path ? 0.235 : 0.131) * wide + wave * wide;
      if (a.path) {
        off += (off > 0 ? 0.06 : -0.057) * wide;
        if (k === 1) off *= 0.46;
      } else if (id === 'cover') off = dis * 0.082 + 0.035 * sin(t * 8.2) + 0.022 * cos(t * 14);
      else off = Math.min(off, a.r * 0.235);
      const [x, y, b] = a.river(t, off);
      let z = 0.0016 + 0.009 * r() ** 3;
      if (i % 17 === 0) z = 0.016 + r() * 0.018;
      if (i % 73 === 0) z = 0.032 + r() * 0.019;
      const scale = clamp(1.52 - (3.9 * abs(off)) / wide, 0.29, 1);
      const flower = i % 61 === 0;
      const c = {
        x,
        y,
        r: z * m * scale,
        b,
        opacity: clamp((0.63 + r() * 0.48) * scale, 0.14, 0.99),
        bloom: flower ? 1 : 0,
      };
      if (id === 'days') {
        // One pad per active date, ordered clockwise from the top. The radius
        // increases with the square root of that day's share of peak activity.
        const j = Math.floor((i * days.length) / count),
          visible = i === Math.ceil((j * count) / days.length);
        if (visible) {
          const angle = (TAU * (j + 0.5)) / days.length - Math.PI * 0.5,
            gap = 0.246 + 0.143 * ((j * 0.618 + 0.38) % 1);
          const weight = sqrt(days[j]);
          c.day = j;
          c.x = W * a.x + m * gap * cos(angle);
          c.y = H * a.y + m * gap * sin(angle) * (p ? Math.min(1, (H / W) * 0.52) : 1);
          c.r = m * (0.011 + weight * 0.038) * clamp(sqrt(153 / days.length), 0.66, 1.6);
          c.bloom = days[j] === 1 ? 1 : 0;
          c.opacity = 0.94;
        } else {
          c.r = 0;
          c.opacity = 0;
        }
      }
      leaves.push(c);
    }
    // Nudge neighbouring prints apart, without resorting to a regular lattice.
    const cell = m * 0.071;
    for (let pass = 0; pass < 2; pass++) {
      const grid = new Map();
      for (const l of leaves) {
        if (!l.r) continue;
        let u = Math.floor(l.x / cell),
          v = Math.floor(l.y / cell);
        for (let x = u - 1; x <= u + 1; x++)
          for (let y = v - 1; y <= v + 1; y++) {
            const bucket = grid.get(x + 10000 * y);
            if (!bucket) continue;
            for (const o of bucket) {
              const dx = l.x - o.x,
                dy = l.y - o.y,
                d2 = dx * dx + dy * dy,
                lim = 0.74 * (l.r + o.r);
              if (d2 >= lim * lim) continue;
              const d = sqrt(d2) || 1,
                mag = ((lim - d) * 0.405) / d;
              l.x += mag * dx;
              l.y += mag * dy;
              o.x -= mag * dx;
              o.y -= mag * dy;
            }
          }
        const key = u + 10000 * v;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(l);
      }
    }
    for (const l of leaves) l.opacity *= a.clarity(l.x, l.y);
    return { a, leaves };
  }
  // A taper and a point. The collision grid uses exactly the same tail equation.
  function fish(g, x, y, b, L, t, style, alpha = 1) {
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(b);
    g.scale(L, L);
    const tail = sin(t) * 0.129 * 1.43,
      ink = ['#ec4221', '#ed6233', '#fff6cf', '#04473e'][style];
    const wash = g.createLinearGradient(-0.65, 0, 0.1, 0);
    wash.addColorStop(0, ink + '00');
    wash.addColorStop(0.7, ink + 'aa');
    wash.addColorStop(1, ink);
    g.fillStyle = wash;
    g.beginPath();
    g.moveTo(0.09, -0.07);
    g.bezierCurveTo(-0.19, -0.08, -0.31, tail, -0.647, tail);
    g.bezierCurveTo(-0.28, tail + 0.02, -0.14, 0.084, 0.09, 0.07);
    g.fill();
    circle(g, 0.08, 0, 0.076, ink);
    g.restore();
  }
  function ripple(g, x, y, d, p) {
    g.save();
    g.translate(x, y);
    g.scale(1, 0.83);
    g.strokeStyle = '#377b70';
    for (let i = 0; i < 3; i++) {
      let q = p - 0.136 * i;
      if (q < 0 || q > 1) continue;
      g.globalAlpha = 0.42 * (1 - q);
      g.lineWidth = Math.max(0.64, d * 0.006);
      g.beginPath();
      g.arc(0, 0, d * (0.07 + 0.95 * q), 0.06 * i, TAU - 0.13 * i);
      g.stroke();
    }
    g.restore();
  }
  // The school has a guide path and individual lag; repulsion and local alignment
  // keep it moving as a group even when the reader changes direction mid-stroke.
  function make(canvas, flat = false, days = []) {
    palette();
    const g = canvas.getContext('2d');
    let W,
      H,
      m,
      P,
      R,
      bed,
      leaves,
      shoal,
      id = 'cover',
      previous = '',
      picked = -1,
      arrival = 0,
      clock = 0,
      aim = null,
      marks = [],
      snap = true;
    function size(w, h, dpr = 1) {
      W = w;
      H = h;
      R = dpr;
      m = Math.min(w, h);
      P = w / h <= 1.1;
      canvas.width = Math.round(w * R);
      canvas.height = Math.round(h * R);
      g.setTransform(R, 0, 0, R, 0, 0);
      g.imageSmoothingQuality = 'medium';
      const r = seeded(1298);
      const N = flat ? 357 : P ? 435 : 494;
      leaves = Array.from({ length: N }, (_, i) => ({
        index: i,
        phase: r() * TAU,
        twist: r() * TAU,
        pigment: Math.floor(r() * green.length),
        heat: 0,
        lag: r() * 0.14,
        ro: r() - 0.5,
        petal: i % 5,
      }));
      shoal = Array.from({ length: 34 }, (_, i) => ({
        i,
        lag: i === 0 ? 0 : r(),
        dx: r() - 0.5,
        dy: r() - 0.5,
        size: i === 0 ? 0.145 : i === 1 ? 0.092 : i === 2 ? 0.069 : 0.017 + r() ** 1.5 * 0.03,
        ink: i % 11 === 5 ? 3 : i % 3,
        phase: r() * TAU,
      }));
      marks = [];
      aim = null;
      change(id, true);
    }
    function change(name, still = false) {
      if (name !== id) picked = -1;
      previous = id;
      id = name;
      arrival = clock;
      snap = still;
      aim = null;
      const { a, leaves: targets } = bedFor(id, P, W, H, leaves.length, days);
      bed = a;
      leaves.forEach((l, i) => {
        const o = targets[i];
        l.old = still ? o : { ...l.now };
        l.next = o;
        l.now = { ...l.old };
        l.heat = still ? 0 : l.heat * 0.61;
        if (still) l.petalOpen = 0;
      });
      if (still) {
        for (const f of shoal) f.tip = null;
        shoal.forEach((f) => {
          let [x, y, b] = goal(f);
          f.x = x;
          f.y = y;
          f.b = b;
          f.vx = cos(b) * m * 0.065;
          f.vy = sin(b) * m * 0.065;
        });
      }
    }
    function goal(f) {
      const k = f.i,
        q = f.lag,
        t = clock;
      const path = bed.path,
        scroll = t * 0.177,
        near = 0.55 + 0.212 * sin(scroll + 0.83),
        lag = k === 1 ? 0.085 : k === 2 ? 0.135 : q * 0.365;
      let n = path ? near - lag : t * 0.021 - 0.08 - lag;
      if (id === 'cover') n = 0.565 + 0.106 * sin(t * 0.32 + 0.29) - lag * 0.62;
      if (id === 'badge' || id === 'clock') n = 0.21 - lag;
      if (id === 'quote') n = 0.68 - lag;
      const offset =
        (path ? -0.005 : 0.018) +
        (k === 0 ? 0 : f.dx * (0.099 + q * 0.15)) +
        0.022 * sin(f.phase + 2.9 * n + 1.33 * t);
      let [x, y, b] = bed.river(n, offset);
      if (P && id === 'cover') y = Math.min(y, H * 0.931);
      if (aim) {
        let d = clamp((3.8 - (clock - aim.at)) / 0.95);
        x = mix(x, aim.x + f.dx * m * (0.08 + 0.27 * q), d);
        y = mix(y, aim.y + f.dy * m * (0.08 + 0.28 * q), d);
      }
      return [x, y, b];
    }
    function move(f, dt) {
      const [tx, ty] = goal(f);
      let ax = tx - f.x,
        ay = ty - f.y,
        neighbors = 0,
        cx = 0,
        cy = 0,
        dx = 0,
        dy = 0;
      for (const v of shoal) {
        if (v === f) continue;
        let x = f.x - v.x,
          y = f.y - v.y,
          d2 = x * x + y * y;
        if (d2 > m * m * 0.0144) continue;
        const lim = m * (0.018 + 0.28 * (v.size + f.size));
        if (d2 < lim * lim) {
          const z = lim / Math.max(sqrt(d2), 0.01) - 1;
          ax += x * z * 1.76;
          ay += y * z * 1.76;
        }
        cx -= x;
        cy -= y;
        dx += v.vx;
        dy += v.vy;
        neighbors++;
      }
      if (neighbors) {
        ax += (0.21 * cx) / neighbors;
        ay += (0.21 * cy) / neighbors;
      }
      const speed = hypot(ax, ay),
        angle = speed > m * 0.01 ? Math.atan2(ay, ax) : f.b + 0.72 * dt;
      const v = clamp(speed * 2.49, m * 0.032, m * (clock - arrival < 1.64 ? 1.4 : 0.82)),
        k = 1 - Math.exp(-dt * (6.4 - f.lag * 2));
      const c = neighbors ? 0.12 / neighbors : 0;
      f.vx = mix(f.vx, v * cos(angle) + c * dx, k);
      f.vy = mix(f.vy, v * sin(angle) + c * dy, k);
      f.x += dt * f.vx;
      f.y += dt * f.vy;
      const delta = Math.atan2(f.vy, f.vx) - f.b;
      f.b += Math.atan2(sin(delta), cos(delta)) * Math.min(1, dt * 9);
    }
    function touch(x, y, tap = false) {
      if (tap || !aim || clock - aim.ring > 0.31) {
        marks.push({ x, y, at: clock });
        aim = { x, y, at: clock, ring: clock };
      } else {
        aim.x = x;
        aim.y = y;
        aim.at = clock;
      }
    }
    // Index swept tail segments (not fish centres). A fast turn must not skip
    // a pad between two frames. The query radius also covers a large selected day.
    function tails(t) {
      const grid = new Map(),
        cell = m * 0.083;
      for (const f of shoal) {
        const L = f.size * m,
          swing = sin(f.phase + t * (4.86 + f.lag * 2.3)) * 0.129 * 1.43;
        const x = f.x - L * (0.647 * cos(f.b) + swing * sin(f.b)),
          y = f.y + L * (swing * cos(f.b) - 0.647 * sin(f.b));
        const start = f.tip || { x, y },
          dx = x - start.x,
          dy = y - start.y,
          r = 0.005 * m + 0.092 * L;
        const sweep = { ...start, dx, dy, d: dx * dx + dy * dy || 1, r };
        f.tip = { x, y };
        for (
          let i = Math.floor((Math.min(x, start.x) - r) / cell);
          i <= Math.floor((Math.max(x, start.x) + r) / cell);
          i++
        )
          for (
            let j = Math.floor((Math.min(y, start.y) - r) / cell);
            j <= Math.floor((Math.max(y, start.y) + r) / cell);
            j++
          ) {
            const k = i + j * 10000;
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(sweep);
          }
      }
      return (x, y, r) => {
        for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
          for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) {
            const bucket = grid.get(i + j * 10000);
            if (!bucket) continue;
            for (const f of bucket) {
              const a = x - f.x,
                b = y - f.y,
                q = clamp((a * f.dx + b * f.dy) / f.d);
              if ((a - q * f.dx) ** 2 + (b - q * f.dy) ** 2 < (r + f.r) ** 2) return true;
            }
          }
        return false;
      };
    }
    function draw(dt = 0) {
      clock += dt;
      const run = clock - arrival,
        ratio = snap ? 1 : clamp(run / 1.25),
        t = clock;
      g.clearRect(0, 0, W, H);
      if (id !== 'days' || !snap) {
        const cover =
          id === 'cover'
            ? previous === 'cover'
              ? 1
              : smooth(ratio)
            : id === 'days' && previous === 'cover'
              ? 1 - smooth(ratio)
              : 0;
        if (cover > 0) Landscape.tide(g, W, H, 'cover', t, cover);
      }
      if (flat) Landscape.tide(g, W, H, id, t, 1);
      if (dt) for (const f of shoal) move(f, dt);
      const hit = dt && !flat && !snap ? tails(t) : null;
      for (const l of leaves) {
        const o = l.old,
          a = l.next,
          u = l.now,
          phase = l.phase;
        const q = smooth(clamp((ratio - l.lag) / 0.86)),
          push = sin(q * Math.PI) * m * 0.093;
        u.x = mix(o.x, a.x, q) + push * cos(a.b);
        u.y = mix(o.y, a.y, q) + push * sin(a.b);
        u.r = mix(o.r, a.r, q);
        u.b = mix(o.b, a.b, q);
        u.opacity = mix(o.opacity, a.opacity, q);
        u.bloom = mix(o.bloom, a.bloom, q);
        const drift = sin(t * 0.58 + phase),
          current = flat ? 0 : Landscape.noise((u.x / m) * 3 + t * 0.21, (u.y / m) * 3 - t * 0.17),
          sway = sin(t * 0.83 + (u.x / m) * 6 + (u.y / m) * 4);
        l.x = u.x + ((sway + drift) * 0.006 + current * 0.024) * m;
        l.y = u.y + m * (0.007 * cos(phase + t * 0.41) + 0.004 * drift - current * 0.014);
        l.radius = u.r * (1 + 0.069 * drift);
        l.angle = l.twist + drift * 0.2 + l.ro * t * 0.106 + current * 0.32;
        if (hit && u.opacity > 0.01) {
          if ((id !== 'days' || ratio > 0.9) && hit(l.x, l.y, l.radius * 0.82))
            l.heat = id === 'days' ? 0.51 : 1.12;
          else l.heat = Math.max(0, l.heat - dt * (id === 'days' ? 0.74 : 0.37));
        }
        l.petalOpen = mix(l.petalOpen || 0, l.heat, 1 - Math.exp(-dt * 7));
        const selected = id === 'days' && a.day === picked;
        if (selected) {
          g.beginPath();
          g.arc(l.x, l.y, l.radius * 1.14 + 2, 0, TAU);
          g.strokeStyle = '#b63616';
          g.lineWidth = 1.45;
          g.stroke();
        }
        l.open = selected ? 1 : clamp(Math.max(l.petalOpen, u.bloom));
        print(g, green[l.pigment], l.x, l.y, l.radius, l.angle, u.opacity * (1 - 0.82 * l.open));
        if (l.open > 0.02)
          print(
            g,
            rose[l.petal],
            l.x,
            l.y,
            l.radius * (0.58 + l.open * 0.68),
            l.angle + 0.46 * l.open,
            l.open * u.opacity,
          );
      }
      // A small amount of grain follows the field, never an extra date.
      for (let i = 0; id !== 'days' && i < leaves.length; i += 2) {
        const l = leaves[i];
        let x = l.x + m * 0.087 * cos(l.phase),
          y = l.y + m * 0.09 * sin(l.phase);
        circle(g, x, y, m * (0.00073 + 0.0015 * (l.ro + 0.5)), i % 8 ? '#50945073' : '#cf901fa8');
      }
      for (let i = shoal.length - 1; i >= 0; i--) {
        if (i === 0 && !flat) continue;
        const f = shoal[i];
        const opacity = aim ? 1 : mix(0.31, 1, bed.clarity(f.x, f.y));
        fish(
          g,
          f.x,
          f.y,
          f.b,
          m * f.size * (flat ? 1.29 : 1),
          f.phase + t * (4.86 + f.lag * 2.3),
          f.ink,
          opacity,
        );
      }
      if (!flat) {
        const p = (t * 0.276 + 0.34) % 1.26;
        const f = shoal[0];
        ripple(g, f.x + cos(f.b) * m * 0.04, f.y + sin(f.b) * m * 0.04, m * 0.125, p);
      }
      marks = marks.filter((k) => t - k.at < 2.12);
      for (const k of marks) ripple(g, k.x, k.y, m * 0.215, (t - k.at) * 0.62);
      if (aim && clock - aim.at > 3.8) aim = null;
    }
    function pick(x, y) {
      let j = -1,
        best = Infinity;
      for (const l of leaves) {
        if (l.next.day === undefined) continue;
        const d = hypot(x - l.x, y - l.y);
        if (d < Math.max(20, l.radius * 1.13) && d < best) {
          j = l.next.day;
          best = d;
        }
      }
      return j;
    }
    function select(j) {
      picked = j;
    }
    function focus() {
      const f = shoal[0];
      if (id === 'days' && picked >= 0) {
        const l = leaves.find((a) => a.next.day === picked);
        if (l) return [l.x, l.y, 0.012];
      }
      return [f.x, f.y, id === 'cover' ? 0.022 : 0.0115];
    }
    return { size, draw, change, touch, pick, select, focus };
  }
  function live(canvas, media, modal, days, glow, sceneCount = 8) {
    const pond = make(canvas, false, days),
      scenery = Landscape.make(canvas, sceneCount),
      pulse = Landscape.pulse(glow);
    const pool = () => key === 'cover' || key === 'days';
    function paint(dt = 0) {
      if (pool()) {
        pond.draw(dt);
        scenery.unroll(dt);
      } else scenery.draw(dt);
      pulse.ink((pool() ? pond : scenery).focus(), dt, media.matches, key);
    }
    let key = 'cover',
      v = 0,
      req = 0,
      prior = 0;
    function tick(t) {
      let dt = Math.min(0.062, (t - prior) / 1000);
      if (dt >= 0.0155) {
        paint(dt);
        prior = t;
      }
      req = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(req);
      prior = performance.now();
      if (!media.matches && !document.hidden && !modal.open) req = requestAnimationFrame(tick);
    }
    function reset() {
      pond.size(
        innerWidth,
        innerHeight,
        Math.min(devicePixelRatio, 2, Math.sqrt(3024000 / (innerWidth * innerHeight))),
      );
      pulse.resize(canvas);
      scenery.resize();
      scenery.start(key, v, true);
      if (pool()) pond.change(key, true);
      paint();
      if (!media.matches) {
        if (pool()) pond.change(key, false);
        else scenery.start(key, v, false);
      }
      sync();
    }
    window.addEventListener('resize', reset);
    media.addEventListener('change', reset);
    document.addEventListener('visibilitychange', sync);
    new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['open'] });
    reset();
    return {
      pick: pond.pick,
      select(j) {
        pond.select(j);
        if (pool()) paint();
      },
      light(on) {
        scenery.light(on);
        paint();
      },
      anchor(v) {
        scenery.anchor(v);
        if (key === 'reply') paint();
      },
      scene(name, n = 0) {
        const wasPond = pool();
        key = name;
        v = n;
        if (!pool() || !wasPond) scenery.start(name, n, media.matches);
        if (pool()) pond.change(name, media.matches);
        paint();
      },
      point(x, y, tap) {
        if (!media.matches) (pool() ? pond : scenery).touch(x, y, tap);
      },
    };
  }
  function plate(id) {
    const c = document.createElement('canvas'),
      pond = make(c, true);
    pond.size(1080, 1620);
    pond.change(id, true);
    pond.draw();
    return c;
  }
  function trail(g, points) {
    if (!points.length) return;
    let last;
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      if (last && hypot(last[0] - x, last[1] - y) < 47) continue;
      print(g, rose[i % rose.length], x, y, 25 + 13 * (1 + sin(i * 2)), i * 0.71, 0.93);
      last = points[i];
    }
    const [x, y] = points.at(-1),
      a = points.at(-5) || points[0];
    const b = Math.atan2(y - a[1], x - a[0]);
    fish(g, x, y, b, 251, 2.1, 0);
    haze(g, x, y, 73, '#f85c334f');
    circle(g, x, y, 23, '#dc3e21');
  }
  return { live, plate, trail };
})();
