// A point, a ring, and a fading trace. Nothing is a literal illustration.
// One independent point keeps its momentum even if the reader reverses the scroll.
const Landscape = (() => {
  const { sin, cos, abs, PI } = Math,
    T = 2 * PI;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b)),
    mix = (x, y, k) => x + (y - x) * k;
  const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
  const noise = (() => {
    const p = Array.from({ length: 256 }, (_, i) => i);
    let seed = 7727;
    for (let i = 255; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const j = (seed >>> 0) % (i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    const vectors = p.map((n) => [cos((n * T) / 256), sin((n * T) / 256)]);
    const grad = (i, j, x, y) => {
      const a = vectors[(p[i & 255] + j) & 255];
      return x * a[0] + y * a[1];
    };
    const fade = (x) => x * x * x * (10 + x * (-15 + 6 * x));
    return (x, y) => {
      let i = Math.floor(x),
        j = Math.floor(y);
      x -= i;
      y -= j;
      return mix(
        mix(grad(i, j, x, y), grad(i + 1, j, x - 1, y), fade(x)),
        mix(grad(i, j + 1, x, y - 1), grad(i + 1, j + 1, x - 1, y - 1), fade(x)),
        fade(y),
      );
    };
  })();
  const rand = (i) => {
    let x = Math.imul(i + 728719, 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  function tools(g) {
    function line(x, y, X, Y, ink, sw = 1) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(X, Y);
      g.lineWidth = sw;
      g.strokeStyle = ink;
      g.stroke();
    }
    function oval(x, y, a, b, color, angle = 0) {
      g.beginPath();
      g.ellipse(x, y, a, b, angle, 0, T);
      g.fillStyle = color;
      g.fill();
    }
    function dot(x, y, r, ink) {
      oval(x, y, r, r, ink);
    }
    function ring(x, y, r, ink, sw = 1, a = 0, b = T) {
      g.beginPath();
      g.arc(x, y, r, a, b);
      g.lineWidth = sw;
      g.strokeStyle = ink;
      g.stroke();
    }
    function fog(x, y, a, b, color) {
      g.save();
      g.translate(x, y);
      g.scale(a, b);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, color);
      grad.addColorStop(1, color.slice(0, 7) + '00');
      g.fillStyle = grad;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    function wash(x, y, X, Y, ...colors) {
      const a = g.createLinearGradient(x, y, X, Y);
      colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c));
      return a;
    }
    function sweep(x, y, angle, ...colors) {
      if (!g.createConicGradient) return wash(x - 180, y, x + 180, y, ...colors);
      const a = g.createConicGradient(angle, x, y);
      colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c));
      return a;
    }
    return { line, oval, dot, ring, fog, wash, sweep };
  }
  // A cut-out circle intersected by a second, translucent arc of ink.
  // The palette and placement change on public prints, never the user's private text.
  function tide(g, w, h, kind, t, alpha) {
    const { dot, ring, fog, wash, sweep } = tools(g),
      m = Math.min(w, h),
      p = w / h <= 1.1;
    const [x, y, r, spin] = {
      cover: p
        ? [0.737 * w, Math.max(0.777 * h, 0.5 * h + 0.5 * m), 0.449 * m, 0]
        : [0.738 * w, 0.518 * h, 0.379 * m, 0.26],
      badge: [0.5 * w, 0.715 * h, 0.376 * m, -0.69],
      clock: [0.5 * w, 0.635 * h, 0.391 * m, 0.77],
      quote: [0.68 * w, 0.918 * h, 0.556 * m, 0.7],
    }[kind];
    const dx = sin(t * 0.331) * r * 0.042,
      dy = cos(t * 0.328) * r * 0.027;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(spin + 0.067 * sin(t * 0.222));
    const warm = kind === 'quote',
      c = warm ? '#d64a30' : '#006960',
      b = warm ? '#ed8150' : '#0ba891';
    fog(-0.73 * r + dx, -0.45 * r, r * 0.85, r * 0.81, b + '4b');
    fog(-0.72 * r + dx, 0.21 * r + dy, r * 0.72, r * 0.83, c + '5b');
    fog(0.42 * r, 0.72 * r + dy, 0.86 * r, 0.71 * r, '#e6a34654');
    // Even-odd cuts keep the negative space transparent when the page turns.
    for (let i = 0; i < 3; i++) {
      const a = 1 + i * 0.09;
      g.beginPath();
      g.arc(0, 0, r * a, 0, T);
      g.moveTo(r * (1 + i * 0.051) + dx, -r * 0.08 + dy);
      g.arc(r * (0.205 + i * 0.089) + dx, -r * (0.08 + i * 0.064) + dy, r * (0.795 - i * 0.038), 0, T);
      g.fillStyle = sweep(
        0,
        0,
        -0.17,
        '#ffffff00',
        b + '04',
        '#c5d46417',
        b + '42',
        c + ['c9', '81', '45'][i],
        b + '48',
        b + '00',
        '#ffffff00',
      );
      g.fill('evenodd');
    }
    for (let i = 0; i < 42; i++) {
      const q = i / 41,
        a = rand(i * 14 + 7),
        v = q * 0.255;
      ring(
        v * r * 0.42,
        dy * q,
        r * (0.826 + v),
        i % 5 ? '#164d4924' : '#fffdf1b8',
        m * (0.00046 + 0.00053 * a),
        1.21 + a * 0.75,
        4.17 + 0.98 * rand(i + 421),
      );
    }
    ring(0, 0, r * 1.29, c + '70', m * 0.0011, 1.39, 4.66);
    ring(0.172 * r + dx, -0.125 * r, r * 0.962, c + '77', 0.75, 1.405, 4.67);
    ring(0.1 * r, -0.1 * r, r * 0.798, '#c08c389c', 0.76, 1.95, 5.24);
    for (let j = 0; j < 126; j++) {
      const a = 1.46 + j * 0.0245 + 0.034 * sin(t * 0.5 + j * 0.022),
        d = r * (1.265 + 0.018 * sin(5 * a + t * 0.54));
      dot(d * cos(a), d * sin(a), m * (0.0007 + 0.0011 * rand(j)), j % 6 ? c + '86' : '#cf893a');
    }
    g.restore();
  }
  // The leading mark has its own transparent layer. The old field can be lifted
  // away without leaving a second frozen copy of this point in the transition.
  function pulse(c) {
    const g = c.getContext('2d'),
      { dot, fog, ring } = tools(g);
    let w,
      h,
      m,
      x,
      y,
      t = 0,
      r,
      trail = [];
    function resize(canvas) {
      c.width = canvas.width;
      c.height = canvas.height;
      w = innerWidth;
      h = innerHeight;
      m = Math.min(w, h);
      g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
      x = null;
      trail = [];
    }
    function ink([X, Y, R = 0.014, hook = 0], dt, still, key) {
      const freeze = still || x == null,
        k = freeze ? 1 : 1 - Math.exp(-dt * (key === 'cover' || key === 'style' ? 25 : 7.2));
      x = mix(x ?? X, X, k);
      y = mix(y ?? Y, Y, k);
      t += dt;
      r = mix(r ?? R * m, R * m, k);
      if (freeze) trail = [];
      if (dt > 0) trail.push([x, y, t]);
      while (trail.length && trail[0][2] < t - 0.77) trail.shift();
      g.clearRect(0, 0, w, h);
      g.save();
      const dark = key === 'failed',
        lamp = key === 'letter',
        hot = dark ? '#ffb442' : '#e63d1b';
      for (let j = 1; j < trail.length; j++) {
        const [a, b, t0] = trail[j - 1],
          [A, B] = trail[j],
          strength = clamp(1 - (t - t0) / 0.77);
        g.globalAlpha = 0.57 * strength ** 2;
        g.beginPath();
        g.moveTo(a, b);
        g.lineTo(A, B);
        g.lineWidth = Math.max(0.3, r * strength ** 2 * 1.19);
        g.lineCap = 'round';
        g.strokeStyle = hot;
        g.stroke();
      }
      g.globalAlpha = 1;
      const b = 1 + sin(t * 2.4) * 0.085;
      if (dark || lamp) fog(x, y, r * 9, r * 9, '#ff922e75');
      fog(x, y, r * 4 * b, r * 4 * b, hot + '8c');
      ring(x, y, r * (1.43 + 0.19 * sin(t * 2.6)), hot + 'a1', 0.75);
      if (hook) {
        g.save();
        g.translate(x, y);
        g.scale(r, r);
        g.beginPath();
        g.moveTo(0.98, 0);
        g.bezierCurveTo(1, 1.52, -0.32, 2.79, -1.19, 2.92);
        g.bezierCurveTo(-0.39, 2.14, 0.21, 1.77, 0.11, 0.24);
        g.fillStyle = hot;
        g.fill();
        g.restore();
      }
      dot(x, y, r * b, hot);
      if (dark || lamp) dot(x, y, r * 0.57, '#fff6ce');
      g.restore();
    }
    return { resize, ink };
  }
  function make(c, countHint = 8) {
    const g = c.getContext('2d'),
      { line, oval, dot, ring, fog, wash, sweep } = tools(g);
    let punctuation,
      w,
      h,
      m,
      P,
      key = '',
      time = 0,
      age = 0,
      detail = 0,
      offset = 0,
      wind = 0,
      aim,
      rings = [],
      lights = 0,
      fire = 0,
      still = false,
      old,
      transition = 1,
      focus,
      detailCount = Math.max(2, Math.min(8, Math.round(countHint || 8)));
    function reach() {
      return aim ? ease(1 - (time - aim.at - 0.63) / 1.36) : 0;
    }
    function dial() {
      const x = w * (P ? 0.5 : 0.704),
        y = h * (P ? 0.349 : 0.49),
        R = P ? Math.min(w * 0.42, h * 0.24) : m * 0.365;
      const day = clamp(0.5 - 0.54 * cos(((detail - 1) * T) / 24)),
        a = (offset * T) / 24 - PI / 2;
      const c = day < 0.4 ? '#3a879b' : '#f2a423',
        b = day < 0.4 ? '#a4cccb' : '#ffe28e';
      fog(x, y, R * 1.37, R * 1.37, b + '81');
      const solar = sweep(x, y, a, c + 'c7', c + '16', b + '36', c + '00', c + '12', c + 'c7');
      dot(x, y, R * 0.82, solar);
      dot(x, y, R * 0.665, wash(x, y - R * 0.67, x, y + R * 0.61, '#faf9f3', '#faf9f3b3', '#faf9f3ef'));
      ring(x, y, R * 1.02, c + '85', 0.7);
      ring(x, y, R * 0.884, c + '61', 0.6);
      ring(x, y, R * 0.551, c + 'a7', 0.76, a + 0.27, a + 3.6);
      for (let i = 0; i < 115; i++) {
        const v = i / 114,
          b = a - v * PI * 0.64,
          d = R * (1.09 + 0.031 * noise(time * 0.41, v * 3));
        dot(
          x + d * cos(b),
          y + d * sin(b),
          R * (0.0017 + 0.007 * rand(i) ** 3),
          i % 6 ? c + '85' : '#386868ac',
        );
      }
      const X = x + R * 0.923 * cos(a),
        Y = y + R * 0.923 * sin(a);
      fog(X, Y, R * 0.522, R * 0.522, c + 'b8');
      line(x + R * 0.5 * cos(a), y + R * 0.5 * sin(a), X, Y, '#c13d21ad', m * 0.00163);
      return [X, Y, 0.016];
    }
    // Three work angles: the same overlapping discs rearrange; only their
    // intersections are sharply defined. Mountains exist in the spaces between.
    function folds() {
      const X = P ? w * 0.5 : w * 0.257,
        y = h * (P ? 0.422 : 0.831),
        L = P ? w : Math.min(w * 0.55, h * 1.05),
        H = P ? Math.min(h * 0.173, w * 0.38) : h * 0.341;
      const side = reach() * (aim ? aim.x / w - 0.5 : 0),
        phase = 0.034 * sin(0.3 * time) + 0.11 * side;
      const c = ['#a7cb89', '#599fb3', '#068977', '#073e42'];
      const shift = [
        [-0.31, -0.065, 0.125, 0.31],
        [-0.27, 0.18, -0.051, 0.258],
        [-0.204, 0.309, -0.312, 0.05],
        [0.15, -0.2, 0.32, -0.014],
      ];
      const i = clamp(Math.floor(offset), 0, 3),
        j = Math.min(i + 1, 3);
      let anchor;
      for (let k = 0; k < 4; k++) {
        let u = mix(shift[i][k], shift[j][k], offset - i) + phase * (k % 2 ? 1 : -1),
          r = H * ([0.55, 0.795, 0.945, 0.421][k] + 0.029 * sin(time * 0.61 + k));
        const x = X + u * L,
          Y = y + r * 0.055;
        g.save();
        g.beginPath();
        g.rect(0, 0, w, y);
        g.clip();
        if (k === 2) fog(x, y - r * 0.46, r * 1.22, r, c[k] + '35');
        dot(x, Y, r, wash(x - r * 0.33, Y - r, x + r * 0.46, Y, c[k] + 'f9', c[k] + '86', c[k] + '08'));
        ring(x, Y, r * 1.073, c[k] + '8e', 0.64, PI, 2 * PI);
        for (let b = 0; b < 22; b++) {
          let a = (0.9 + 0.0042 * b) * r;
          ring(x, Y, a, c[k] + '49', 0.56, PI + 0.06, PI * (1.5 + 0.021 * b));
        }
        g.restore();
        if (k === 2) {
          g.save();
          g.translate(x, y);
          g.scale(1, 0.136);
          dot(0, 0, r, wash(0, 0, 0, r, c[k] + '89', c[k] + '00'));
          g.restore();
        }
        if (k === 1) anchor = [x - r * 0.49, y - r * 0.74, 0.024];
      }
      line(
        X - L * 0.49,
        y,
        X + L * 0.493,
        y,
        wash(X - L * 0.49, 0, X + L * 0.493, 0, '#446d5400', '#4568659a', '#3c656500'),
        0.78,
      );
      for (let k = 0; k < 95; k++) {
        let a = rand(k) * 0.93 - 0.462;
        dot(
          X + L * a,
          y + H * (0.047 + 0.076 * rand(k * 27)),
          m * 0.003 * rand(k + 28),
          k % 2 ? '#165c5c88' : '#bd78259e',
        );
      }
      return anchor;
    }
    // 《送杜少府之任蜀州》不画送别的人，画一支临时乐队：
    // 一颗主音在中间，几种不同的速度围着它各自找到位置。
    function ensemble() {
      const count = detailCount,
        selected = ((Math.floor(detail) % count) + count) % count,
        cx = w * (P ? 0.5 : 0.53),
        cy = h * (P ? 0.36 : 0.47),
        base = P ? Math.min(w * 0.19, h * 0.12) : m * 0.13,
        span = P ? Math.min(w * 0.36, h * 0.205) : Math.min(w * 0.275, h * 0.23),
        colors = ['#087f79', '#2b8ca0', '#7aa66d', '#c18a43', '#4f718c', '#5c9e89', '#b86a43', '#8d9175'];
      let anchor = [cx, cy, 0.016];
      fog(cx, cy, base * 2.7, base * 2.7, '#f1d08c53');
      for (let i = 0; i < count; i++) {
        const q = count === 1 ? 0.5 : i / (count - 1),
          phase = i * 2.317 + 0.21,
          rx = span * (0.58 + 0.11 * (i % 3) + 0.05 * q),
          ry = span * (0.34 + 0.1 * ((i + 1) % 3) + 0.04 * q),
          tilt = -0.56 + 1.13 * q,
          speed = 0.22 + 0.026 * (i % 4),
          hot = i === selected,
          col = hot ? '#d34c2f' : colors[i % colors.length],
          opacity = hot ? '9b' : '52';
        g.save();
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, tilt, 0, T);
        g.lineWidth = hot ? 1.15 : 0.62;
        g.strokeStyle = col + opacity;
        g.stroke();
        g.beginPath();
        g.ellipse(cx, cy, rx * 1.045, ry * 1.045, tilt, phase * 0.22, phase * 0.22 + 3.34);
        g.lineWidth = hot ? 1.55 : 0.58;
        g.strokeStyle = col + (hot ? 'c2' : '35');
        g.stroke();
        g.restore();

        const point = (a) => {
          const localX = rx * cos(a),
            localY = ry * sin(a),
            X = cx + localX * cos(tilt) - localY * sin(tilt),
            Y = cy + localX * sin(tilt) + localY * cos(tilt);
          return [X, Y];
        };
        const a = time * speed + phase + 0.12 * sin(time * 0.41 + i),
          [X, Y] = point(a);
        if (i % 2 === 0 || hot) line(cx, cy, X, Y, col + (hot ? '52' : '1d'), hot ? 0.92 : 0.48);
        for (let j = 6; j >= 0; j--) {
          const [tx, ty] = point(a - j * 0.14);
          dot(tx, ty, m * (hot ? 0.0039 : 0.0023) * (1 - j / 9), col + (hot ? '72' : '36'));
        }
        const radius = m * (hot ? 0.018 : 0.0105);
        fog(X, Y, radius * (hot ? 4.5 : 3.1), radius * (hot ? 4.5 : 3.1), col + (hot ? '66' : '2e'));
        dot(X, Y, radius, col);
        ring(X, Y, radius * (hot ? 1.72 : 1.35), col + (hot ? 'b2' : '61'), hot ? 1.05 : 0.56);
        if (hot) anchor = [X, Y, radius / m];
      }
      // The center is not a ranking. It is the bit of intention that made all
      // those different speeds belong to one year.
      dot(
        cx,
        cy,
        base * 0.34,
        wash(cx - base, cy - base, cx + base, cy + base, '#fff1bf', '#d69c4c', '#217c72'),
      );
      fog(cx, cy, base * 1.35, base * 1.35, '#f0cc7557');
      ring(cx, cy, base * 0.71, '#fff0bb92', 0.83);
      ring(cx, cy, base * 1.07, '#d3984b48', 0.66, 0.41, 5.36);
      return anchor;
    }
    // 《再游玄都观》借“今又来”的动作做一条回环：不是回到原点，
    // 而是同一件事换一口气，再从另一侧经过。
    function returning() {
      const left = [w * (P ? 0.22 : 0.27), h * (P ? 0.39 : 0.47)],
        right = [w * (P ? 0.78 : 0.73), h * (P ? 0.39 : 0.47)],
        r = Math.min(m * 0.092, P ? w * 0.125 : h * 0.12),
        top = h * (P ? 0.13 : 0.2),
        bottom = h * (P ? 0.71 : 0.7);
      const cubic = (a, b, c, d, u) => {
        const v = 1 - u,
          x = v ** 3 * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u ** 3 * d[0],
          y = v ** 3 * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u ** 3 * d[1];
        return [x, y];
      };
      const path = (u) => {
        const t = ((u % 1) + 1) % 1,
          drift = m * 0.009 * noise(t * 4.1 + time * 0.11, 1.7);
        if (t < 0.5) return cubic(left, [w * 0.34, top], [w * 0.64, top + drift], right, t * 2);
        return cubic(right, [w * 0.64, bottom], [w * 0.34, bottom - drift], left, (t - 0.5) * 2);
      };
      g.beginPath();
      for (let i = 0; i <= 128; i++) {
        const [X, Y] = path(i / 128);
        if (!i) g.moveTo(X, Y);
        else g.lineTo(X, Y);
      }
      g.lineWidth = 1.05;
      g.strokeStyle = '#3f837d74';
      g.stroke();
      g.beginPath();
      for (let i = 0; i <= 66; i++) {
        const [X, Y] = path((i / 66 + 0.04) % 1);
        if (!i) g.moveTo(X, Y);
        else g.lineTo(X, Y);
      }
      g.lineWidth = 0.53;
      g.strokeStyle = '#c18b4b4c';
      g.stroke();
      for (const [i, [X, Y, col]] of [
        [0, [left[0], left[1], '#167e79']],
        [1, [right[0], right[1], '#d35233']],
      ]) {
        const pulse = 1 + 0.09 * sin(time * 1.4 + i * PI),
          ink = col;
        fog(X, Y, r * (2.7 + pulse), r * (2.7 + pulse), ink + '35');
        ring(X, Y, r * 1.21 * pulse, ink + '8f', 0.78);
        ring(X, Y, r * 1.52 * pulse, ink + '38', 0.56, i ? 2.7 : -0.4, i ? 5.4 : 2.8);
        dot(X, Y, r * 0.44, wash(X - r, Y - r, X + r, Y + r, '#fff4c8', ink + 'd4', ink + '52'));
      }
      const u = (time * 0.085 + 0.04) % 1,
        [X, Y] = path(u);
      for (let i = 8; i >= 0; i--) {
        const [tx, ty] = path(u - i * 0.014);
        dot(tx, ty, m * 0.0028 * (1 - i / 11), i < 2 ? '#d65a35a4' : '#2e8c8790');
      }
      fog(X, Y, m * 0.045, m * 0.045, '#e27a3b7a');
      dot(X, Y, m * 0.011, '#d34c2f');
      ring(X, Y, m * 0.024, '#f0b05bba', 0.77);
      return [X, Y, 0.013];
    }
    // 《竹里馆》不画一只具体的宠物，只留一个在桌边待机的小几何生命。
    // 它平时几乎不动；点醒之后，光晕和波纹只多三秒的戏。
    function pet() {
      const x = w * (P ? 0.5 : 0.57),
        y = h * (P ? 0.56 : 0.63),
        r = Math.min(m * 0.096, P ? h * 0.09 : w * 0.087),
        awake = still ? lights : fire,
        b = 1 + 0.07 * sin(time * (awake > 0.3 ? 3.2 : 1.15));
      for (let i = 0; i < 5; i++) {
        const yy = y + r * (1.8 + i * 0.42);
        line(
          x - r * (2.15 - i * 0.17),
          yy,
          x + r * (2.38 + i * 0.13),
          yy + r * 0.018 * sin(time * 0.4 + i),
          i === 2 ? '#438b8461' : '#4a817855',
          i === 2 ? 0.82 : 0.45,
        );
      }
      fog(x, y, r * (3.6 + awake * 1.6), r * (3.1 + awake * 1.6), '#8dbfae38');
      g.save();
      g.translate(x, y);
      g.rotate(-0.05 + 0.04 * sin(time * 0.47));
      g.scale(b, b);
      g.beginPath();
      g.moveTo(0, -r * 0.92);
      g.lineTo(r * 0.83, -r * 0.24);
      g.lineTo(r * 0.72, r * 0.72);
      g.lineTo(0, r * 1.02);
      g.lineTo(-r * 0.72, r * 0.72);
      g.lineTo(-r * 0.83, -r * 0.24);
      g.closePath();
      g.fillStyle = wash(-r, -r, r, r, '#d9e9c6', '#66a18b', '#1c656c');
      g.fill();
      g.lineWidth = 0.92;
      g.strokeStyle = awake > 0.3 ? '#e46a3d' : '#397b78a8';
      g.stroke();
      const blink = awake < 0.3 && Math.sin(time * 0.74) > 0.94;
      dot(-r * 0.27, -r * 0.05, r * (blink ? 0.028 : 0.061), blink ? '#275e61' : '#f7e8b6');
      dot(r * 0.27, -r * 0.05, r * (blink ? 0.028 : 0.061), blink ? '#275e61' : '#f7e8b6');
      line(-r * 0.24, r * 0.39, r * 0.24, r * 0.39, awake > 0.3 ? '#f6dc9a' : '#2d6f70', 0.76);
      g.restore();
      ring(x, y, r * (1.29 + awake * 0.25), awake > 0.3 ? '#e36b3e91' : '#3d837b48', 0.72);
      if (awake > 0.01)
        for (let i = 0; i < 5; i++) {
          const a = -PI * 0.84 + i * 0.42 + time * 0.9,
            d = r * (1.35 + awake * (0.4 + i * 0.13));
          dot(x + d * cos(a), y + d * sin(a), r * 0.035 * (1 - i / 8), '#de7445b4');
        }
      if (awake > 0.45)
        for (let i = 0; i < 3; i++)
          ring(
            x,
            y,
            r * (1.6 + i * 0.5 + (time % 1.2) * 0.12),
            '#e4754b' + Math.round(90 - i * 20).toString(16),
            0.65,
          );
      return [x, y, 0.014];
    }
    function broken() {
      const x = w * 0.5,
        y = h * (P ? 0.347 : 0.465),
        L = P ? w : h * 0.87,
        b = P ? -0.489 : 1.254;
      const split = still ? 0 : clamp(Math.min((age - 0.18) * 2.1, (2.19 - age) * 1.74));
      const join = still ? 1 : ease((age - 1.32) / 0.94),
        width = 0.039 + 0.087 * split;
      g.save();
      g.translate(x, y);
      g.rotate(b);
      g.scale(L, L);
      for (const s of [-1, 1]) {
        const col = s < 0 ? '#09695c' : '#316d91';
        fog(s * (0.192 + 0.096 * split), 0, 0.352, 0.172, col + '4a');
        for (let i = 0; i < 22; i++) {
          const r = 0.489 + 0.0077 * i;
          ring(
            s * (r + width),
            0,
            r,
            col + (i % 7 ? '23' : '83'),
            i % 7 ? 0.0012 : 0.00155,
            s < 0 ? -0.298 : PI - 0.298,
            s < 0 ? 0.298 : PI + 0.298,
          );
        }
        for (let j = 0; j < 267; j++) {
          const u = rand(137 + j) * 0.74,
            d = (rand(j * 13 + 7) - 0.5) * (0.052 + (P ? 0.34 : 0.201) * u);
          const A = s * (width + u + 0.022 * noise(u * 4, time * 0.33)),
            B = d + 0.038 * sin(5.7 * u + s * time * 0.61);
          dot(A, B, 0.0012 + 0.012 * rand(j * 49 + 39) ** 6, j % 8 ? col + '8e' : '#c98d32ca');
        }
      }
      line(-0.48, 0, 0.48, 0, wash(-0.48, 0, 0.48, 0, '#bc8c2600', '#ba7b2a', '#bc8c2600'), 0.0013);
      for (let i = 0; i < 4; i++) ring(0, 0, 0.044 + i * 0.011 + 0.031 * split, '#c85a2c62', 0.0014);
      g.restore();
      const v = (join - 0.5) * 0.237 + 0.028 * sin(1.7 * time);
      return [x + L * v * cos(b), y + L * v * sin(b), 0.017];
    }
    function midnight() {
      const x = w * (P ? 0.51 : 0.325),
        y = h * (P ? 0.33 : 0.47),
        r = 0.181 * m;
      fog(x, y, m * 0.54, m * 0.54, '#4c958e78');
      fog(x, y, r * 1.65, r * 1.65, '#f5d8956b');
      for (let j = 0; j < 134; j++) {
        const v = rand(j + 322),
          u = (rand(j + 73) + time * (0.15 + 0.19 * v)) % 1,
          Y = (P ? h * 0.549 : h) * u,
          X = (rand(j * 13 + 42) * 1.16 - 0.11 * u) * (P ? w : w * 0.605),
          l = m * 0.076 * v;
        if (Math.hypot(X - x, Y - y) < 0.222 * m) continue;
        line(X + l * 0.12, Y - l, X, Y, wash(X, Y - l, X, Y, '#9ddfca00', '#9ddfca8d'), m * 0.00114);
        dot(X, Y, m * (0.00092 + 0.00168 * v), '#bbe4cead');
      }
      for (let i = 0; i < 6; i++)
        ring(
          x,
          y,
          r * (1.379 + i * 0.164 + 0.05 * sin(time * 0.69 + i * 0.6)),
          i % 2 ? '#cee8cd27' : '#cee8cd42',
          0.62,
        );
      dot(x, y, r, wash(x - r * 0.7, y - r, x + r * 0.3, y + r, '#fff6d8', '#f4eac7', '#b8ccac'));
      const k = still ? 1 : ease((age - 3.1) * 2.33),
        b = 1.05 + 0.13 * sin(time * 0.89),
        X = x + r * 1.52 * cos(b),
        Y = y + r * 1.52 * sin(b);
      fog(X, Y, r * 0.86, r * 0.86, `#ff9500${k > 0.6 ? '59' : '12'}`);
      return [X, Y, 0.007 + 0.011 * k];
    }
    // One thin current splits into a fan of translucent threads and meets again.
    function stream() {
      const h0 = h * 0.514,
        L = P ? Math.min(m * 0.423, h * 0.19) : 0.213 * m;
      const flow = (u, d) =>
        h0 +
        L *
          (0.252 * sin(u * 6.38 - 0.79 + sin(time * 0.35) * 0.48) +
            d * (0.63 + 0.477 * cos(u * 9.21 - time * 0.45)) +
            0.08 * noise(4 * u + 0.23 * time, d * 2));
      const ink = wash(0, 0, w, 0, '#32616e00', '#169792c1', '#114867', '#0da6949f', '#51788900');
      for (let j = 0; j < 108; j++) {
        const d = (j / 107 - 0.5) * 1.23;
        g.beginPath();
        for (let i = 0; i <= 88; i++) {
          const u = i / 88;
          g.lineTo(w * u, flow(u, d));
        }
        g.lineWidth = m * (j % 26 === 0 ? 0.0027 : 0.0009);
        g.strokeStyle = j % 14 === 0 ? '#bb913c87' : ink;
        g.stroke();
      }
      for (let j = 0; j < 166; j++) {
        const u = (rand(j * 79) + time * (0.037 + 0.11 * rand(j * 4))) % 1,
          d = rand(j + 471) - 0.5,
          l = 0.022 + 0.1 * rand(j + 291);
        const X = u * w,
          Y = flow(u, d);
        dot(X, Y, m * (0.00093 + 0.0043 * rand(j * 17) ** 4), j % 5 ? '#0a777dce' : '#cb8233');
        if (j % 16 === 0) {
          g.beginPath();
          for (let k = 0; k <= 16; k++) {
            const a = u - (l * k) / 16;
            g.lineTo(a * w, flow(a, d));
          }
          g.lineWidth = 0.0027 * m;
          g.strokeStyle = wash(X, Y, X - l * w, Y, '#f6ffff', '#9ee5d500');
          g.stroke();
        }
      }
      const u = mix(0.5 + 0.257 * sin(0.39 * time), aim ? aim.x / w : 0.5, reach() * 0.66);
      fog(w * u, flow(u, 0), m * 0.125, m * 0.106, '#fff8d7da');
      return [w * u, flow(u, 0), 0.014];
    }
    function comma() {
      const x = P ? 0.43 * w : 0.307 * w,
        y = h * (P ? 0.32 : 0.49),
        r = m * (P ? 0.442 : 0.378);
      fog(x - r * 0.34, y - r * 0.14, r * 1.08, r * 1.12, '#f698687e');
      dot(
        x - r * 0.21,
        y - r * 0.08,
        r * 0.843,
        wash(x - r, y - r * 0.52, x + r * 0.17, y + r * 0.37, '#ed613ec4', '#ffa87a63', '#f7eacd04'),
      );
      const X = punctuation?.x ?? x + r * 0.572,
        Y = punctuation?.y ?? y + r * 0.402;
      g.save();
      g.translate(X, Y);
      g.rotate(-0.48 + wind * 0.1);
      g.scale(1, 0.561);
      for (let i = 0; i < 38; i++) {
        const u = (i / 38 + 0.072 * time) % 1;
        ring(
          0,
          0,
          r * (0.13 + 1.245 * u),
          i % 3 ? '#c34a2455' : '#ce941f8e',
          m * (0.0008 + 0.0013 * rand(35 + i)),
          0.46 + u * 2,
          4 + u * 1.26,
        );
      }
      for (let i = 0; i < 73; i++) {
        const a = rand(i + 11) * T + 0.122 * time,
          d = r * (0.26 + rand(i) * 0.985);
        dot(
          d * cos(a),
          d * sin(a),
          m * (0.0011 + 0.004 * rand(i + 13) ** 3),
          i % 7 ? '#d7724389' : '#dc4529',
        );
      }
      g.restore();
      return [X, Y, P ? 0.015 : 0.012, punctuation?.hook];
    }
    function notes() {
      const x = w * (P ? 0.5 : 0.517),
        y = h * (P ? 0.318 : 0.452),
        r = P ? Math.min(m * 0.14, h * 0.069) : Math.min(m * 0.109, w * 0.076);
      const a = P ? -0.141 : 1.31;
      let anchor;
      for (let j = 0; j < 3; j++) {
        const u = j - 1,
          dx = u * 2.216 * r,
          delay = aim ? time - aim.at - j * 0.17 : 0,
          k = aim ? ease(delay * 2) * ease(1 - (delay - 1.3) / 1.8) : 0;
        const X = x + dx * cos(a) + (aim ? clamp(aim.x - x, -r, r) * k * 0.41 : 0),
          Y = y + dx * sin(a) + r * 0.113 * sin(time * 1.08 - j);
        const col = ['#076b75', '#1a9e75', '#ec702d'][j],
          size = r * (j === detail ? 1.34 : 0.879);
        fog(X, Y, size * 1.24, size * 1.24, col + '54');
        for (let i = 0; i < 12; i++) {
          const t = (i / 12 + 0.141 * time + j * 0.16) % 1;
          g.save();
          g.globalAlpha *= 1 - t * 0.78;
          ring(X, Y, (0.145 + 1.08 * t) * size, col + 'b0', m * (0.00098 + 0.00091 * rand(j * 31 + i)));
          g.restore();
        }
        for (let i = 0; i < 23; i++) {
          const b = T * rand(i * 47 + j) + time * 0.153,
            d = r * (0.56 + rand(i * 89 + 11) * 0.637);
          dot(X + d * cos(b), Y + d * sin(b), m * (0.0017 + rand(i * 27) ** 3 * 0.0045), col + '94');
        }
        if (j === detail) anchor = [X, Y, 0.018];
        else dot(X, Y, r * 0.051, col);
      }
      return anchor;
    }
    function seal() {
      const x = 0.5 * w,
        y = h * 0.48,
        R = P ? Math.min(m * 0.671, h * 0.375) : m * 0.431,
        k = still ? 1 : ease((age - 0.1) * 0.72),
        a = -0.77 + 0.045 * sin(time * 0.49);
      g.save();
      g.translate(x, y);
      const ink = sweep(
        0,
        0,
        a,
        '#da3f2000',
        '#c32c1fe4',
        '#f3824f',
        '#c2431d',
        '#972d13',
        '#ed5c24a0',
        '#ef862000',
      );
      for (let j = 0; j < 65; j++) {
        const d = rand(j * 72) - 0.5;
        const start = a + rand(j + 29) * 0.55;
        ring(
          0,
          0,
          R * (1 + 0.119 * d),
          j % 9 ? ink : '#faf4d397',
          m * (0.00057 + 0.0033 * rand(42 + j) ** 3),
          start,
          start + k * (T - 0.14 - rand(j * 17) * 0.61 + a - start) + 0.063,
        );
      }
      for (let j = 0; j < 616 * k; j++) {
        const b = a + j * 0.01012 + 0.054 * sin(time * 0.7),
          d = R * (1 + (0.077 + 0.29 * rand(j + 73) ** 4) * (rand(j + 43) - 0.5));
        let l = m * (0.00058 + 0.0049 * rand(j * 23) ** 6);
        dot(d * cos(b), d * sin(b), l, j % 3 ? '#b53622a7' : '#c79842ae');
      }
      g.restore();
      const b = a + 0.063 + k * (T - 0.176);
      return [x + R * cos(b), y + R * sin(b), 0.016];
    }
    // A single warm point and its reflection. The empty interval matters more than snow.
    function winter() {
      const x = w * (P ? 0.615 : 0.692),
        y = h * (P ? 0.772 : 0.788),
        r = P ? Math.min(0.147 * m, h * 0.092) : m * 0.124;
      for (let i = 0; i < 109; i++) {
        const l = rand(i + 33),
          z = (rand(i * 7 + 123) + time * (0.012 + 0.056 * l)) % 1,
          X = w * rand(i) + m * 0.029 * (sin(i + time * 0.68) + wind),
          Y = h * z;
        if (Y < y * 0.74 && abs(X - w * 0.5) < (P ? 0.44 : 0.27) * w) continue;
        dot(X, Y, m * (0.00099 + 0.0048 * l * l), i % 5 ? '#55899865' : '#98cad8a1');
      }
      const length = w * (P ? 0.982 : 0.818);
      fog(x, y, r * 3.37, r * 1.41, '#9ac9dc67');
      const low = wash(
        w * 0.5 - length * 0.5,
        y,
        w * 0.5 + length * 0.5,
        y,
        '#6792b600',
        '#538aa588',
        '#13475a99',
        '#6491a400',
      );
      for (let i = 0; i < 24; i++) {
        const d = rand(i * 114),
          u = rand(i * 23 + 40) + 0.03 * sin(time * 0.5 + i);
        line(
          w * 0.5 + length * (u - 0.57),
          y + r * (d - 0.43) * 0.25,
          w * 0.5 + length * (u - 0.316),
          y + r * (d - 0.43) * 0.25,
          low,
          0.57,
        );
      }
      g.save();
      g.beginPath();
      g.rect(0, 0, w, y);
      g.clip();
      dot(x, y, r * 1.66, wash(x, y - r * 1.66, x, y, '#90c3d261', '#93b7bc23', '#ccc6a608'));
      ring(x, y, r * 1.66, '#6189a295', 0.75);
      ring(x, y, r * 1.82, '#6189a245', 0.5);
      g.restore();
      const d = 0.3 + 0.7 * fire;
      fog(x, y, r * (0.62 + fire * 0.95), r * (0.62 + fire * 0.95), '#ffa14cbb');
      for (let i = 0; i < 9; i++) {
        const j = (i / 9 + 0.109 * time) % 1;
        g.save();
        g.translate(x, y);
        g.scale(1, 0.207);
        g.globalAlpha *= d * (1 - j);
        ring(0, 0, r * (0.38 + 1.32 * j), '#ce681f', 0.93);
        g.restore();
      }
      if (fire > 0.01)
        for (let i = 0; i < 47; i++) {
          const v = (rand(i * 23) + time * 0.083) % 1,
            X = x + r * (rand(i + 42) - 0.5) * 2.34 * fire,
            Y = y - r * fire * v ** 1.37;
          dot(X, Y, r * 0.027 * (1 - v), '#d6591cbb');
        }
      return [x, y, 0.011 + 0.014 * fire];
    }
    function resize() {
      w = c.clientWidth || c.width;
      h = c.clientHeight || c.height;
      m = Math.min(w, h);
      P = w / h <= 1.1;
      old = null;
    }
    function start(name, n, frozen = false) {
      if (!w) resize();
      if (key === name && !frozen && name !== 'interrupted' && name !== 'failed' && frozen === still) {
        if (name === 'hours') offset += Math.round((n - offset) / 24) * 24;
        detail = n;
        wind = 0.74;
        return;
      }
      if (name !== key && key && !frozen) {
        old = document.createElement('canvas');
        old.width = c.width;
        old.height = c.height;
        old.getContext('2d').drawImage(c, 0, 0);
        transition = 0;
      } else {
        transition = 1;
        old = null;
      }
      key = name;
      detail = n;
      offset = n;
      still = frozen;
      age = frozen ? 5 : 0;
      aim = null;
      rings = [];
      wind = 0;
    }
    function unroll(dt) {
      if (!old) return;
      transition = clamp(transition + dt / 1.08);
      const e = ease(transition);
      // Returning to the pond: lift the old landscape while the leaves emerge.
      if (e < 1) {
        g.save();
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = `rgba(0,0,0,${e})`;
        g.fillRect(0, 0, w, h);
        g.restore();
      }
      overlay(e);
    }
    function overlay(e) {
      if (old) {
        g.save();
        g.globalAlpha = 1 - e;
        g.drawImage(old, 0, -e * m * 0.065, w, h);
        g.restore();
        if (e === 1) old = null;
      }
    }
    const painters = {
      hours: dial,
      projects: folds,
      returning,
      interrupted: broken,
      failed: midnight,
      tokens: stream,
      reply: comma,
      questions: notes,
      agents: ensemble,
      pet,
      style: seal,
      letter: winter,
    };
    function draw(dt = 0) {
      time += dt;
      age += dt;
      wind *= Math.exp(-dt * 1.2);
      offset = mix(offset, detail, 1 - Math.exp(-dt * 3.4));
      fire = still ? lights : mix(fire, lights, 1 - Math.exp(-dt * 3.4));
      transition = clamp(transition + dt / 1.08);
      const e = ease(transition);
      g.clearRect(0, 0, w, h);
      g.save();
      g.globalAlpha = e;
      g.translate(0, (1 - e) * m * 0.062);
      focus = painters[key]();
      g.restore();
      overlay(e);
      rings = rings.filter((a) => time - a.at < 1.55);
      for (const a of rings) {
        const k = (time - a.at) / 1.55;
        g.save();
        g.globalAlpha = 1 - k;
        for (let j = 0; j < 2; j++)
          ring(
            a.x,
            a.y,
            (0.022 + 0.112 * k + 0.018 * j) * m,
            key === 'failed' ? '#ffeb95' : '#ad784786',
            0.8,
          );
        g.restore();
      }
    }
    function touch(x, y, tap) {
      if (tap || !aim || time - aim.at > 0.33) rings.push({ x, y, at: time });
      aim = { x, y, at: time };
      wind = 1.24;
    }
    return {
      resize,
      start,
      draw,
      touch,
      unroll,
      anchor(v) {
        punctuation = v;
      },
      light(on) {
        lights = +on;
      },
      focus: () => focus,
    };
  }
  return { make, noise, tide, pulse };
})();
