// Public cards are painted from an allowlist, never a screenshot of the private report.
function cardFacts(stats) {
  const moment =
    peak < 5
      ? '凌晨'
      : peak < 9
        ? '清晨'
        : peak < 12
          ? '上午'
          : peak < 14
            ? '正午'
            : peak < 18
              ? '午后'
              : peak < 21
                ? '傍晚'
                : '夜里';
  const known = total >= 2,
    short = word === 'ok' ? 'OK' : word;
  const x = known ? short : follow >= 50 ? '再问一句' : '第一句';
  const n = known
    ? `我给 AI 单独回了 ${nf(total)} 次「${short}」。`
    : follow >= 50
      ? `我和 AI 的对话里，${follow}% 都聊了不止一轮。`
      : `我和 AI 有过 ${nf(D.sessions)} 段对话。`;
  const joke = known
    ? word === 'ok'
      ? stats && topWordContinues
        ? `其中 ${nf(topWordContinues)} 次，我又接着说了。`
        : topWordContinues > total / 2
          ? '我的 OK，通常是个逗号。'
          : '两个字母，全文如上。'
      : '字数不多，方向很明确。'
    : '我就探个头。顺便问一句。';
  const time = stats ? hourLabel : moment;
  const timeLine = stats ? `这是我最常给 AI 发消息的一小时。` : '这个时段，我最常和 AI 聊天。';
  return [
    {
      tab: '年度外号',
      hero: story.title,
      line: tagline,
      metrics: stats ? story.stats : null,
      caption: `${D.year}，我是「${story.title}」。${tagline}`,
    },
    {
      tab: known ? '年度短句' : '年度对话',
      hero: x,
      line: stats ? n : joke,
      sub: stats ? joke : '',
      caption: `${D.year}，${stats ? n : `「${x}」`} ${joke}`,
    },
    {
      tab: '同频时刻',
      hero: time,
      line: timeLine,
      caption: `${D.year}，我最常在${stats ? ` ${peak} 点到 ${peak + 1} 点之间` : moment}给 AI 发消息。你的灵感几点上线？`,
    },
  ];
}
// The brush is a transient set of canvas coordinates, never a screenshot of the reader's page.
function posterCanvas(kind, withStats, prints, points) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1620;
  const g = c.getContext('2d', { alpha: false }),
    card = cardFacts(withStats)[kind],
    pal = { ...(story.motif?.palette || {}), ...(StageAPI.palette ? StageAPI.palette() : {}) },
    ink = pal.ink || '#17362e',
    red = pal.accent || '#bb3823',
    bgs = pal.posters || ['#f6f4e9', '#fff1eb', '#edf4e7'],
    silk = 'Silk,"Songti SC",serif',
    latin = 'Cut,"Times New Roman",serif',
    sans = '"PingFang SC",sans-serif';
  g.fillStyle = bgs[kind] || bgs[0];
  g.fillRect(0, 0, 1080, 1620);
  g.drawImage(prints[kind], 0, 0);
  StageAPI.trail(g, points);
  function text(s, x, y, size, font = silk, limit = 920, color = ink, align = 'left') {
    g.textAlign = align;
    g.fillStyle = color;
    g.font = `${size}px ${font}`;
    g.fillText(s, x, y, limit);
  }
  function line(x, y, x2, y2, color = ink) {
    g.beginPath();
    g.strokeStyle = color;
    g.lineWidth = 1.8;
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
  }
  text(String(D.year), 78, 106, 54, latin);
  line(219, 65, 219, 107);
  text('我和 AI 的这一年', 244, 101, 31);
  text('年度回声', 994, 100, 29, silk, 280, ink, 'right');
  if (kind === 0) {
    text('我 的 年 度 外 号', 83, 238, 30, sans, 900, red);
    text(card.hero, 66, 418, Math.min(159, 930 / card.hero.length), silk, 934);
    const lines = card.line.match(/[^。！？]+[。！？]?/g) || [card.line];
    lines
      .slice(0, 2)
      .forEach((line, i) =>
        text(i === 1 ? lines.slice(1).join('') : line, 83, 546 + i * 76, 53, silk, 909),
      );
    if (withStats) {
      card.metrics.forEach(([n, label], i) => {
        let x = 540,
          y = 1028 + 101 * i;
        text(nf(n), x, y, 65, latin, 226, ink, 'right');
        text(label, x + 25, y, 34, sans, 280);
      });
    } else text('A YEAR IN DIALOGUE', 540, 1170, 34, latin, 570, ink, 'center');
  } else if (kind === 1) {
    text(card.hero, 59, 480, card.hero === 'OK' ? 390 : 220, card.hero === 'OK' ? latin : silk, 833, ink);
    if (card.hero === 'OK')
      text(topWordContinues > total / 2 ? '，' : '。', 680, 474, 226, silk, 240, red);
    text(card.line, 81, 642, 55, silk, 907);
    if (card.sub) text(card.sub, 81, 727, 47, silk, 907);
  } else {
    text('我的灵感，几点上线？', 77, 278, 74, silk, 926, ink);
    text(card.line, 81, 374, 41, silk);
    text(card.hero, 540, 1090, withStats ? 176 : 158, withStats ? latin : silk, 557, ink, 'center');
    if (withStats)
      for (let i = 0; i < 24; i++) {
        const b = (i * Math.PI) / 12 - Math.PI / 2,
          r = 270;
        const x = 540 + r * Math.cos(b),
          y = 1029 + r * Math.sin(b),
          d = 7 + (49 * D.hours[i]) / D.hours[peak];
        line(x, y, x + d * Math.cos(b), y + d * Math.sin(b), i === peak ? red : ink);
        if (i === peak) {
          g.beginPath();
          g.arc(x + d * Math.cos(b), y + d * Math.sin(b), 10, 0, 2 * Math.PI);
          g.fillStyle = red;
          g.fill();
        }
      }
  }
  g.globalAlpha = 0.068;
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = g.createPattern($('#plate-pulp'), 'repeat');
  g.fillRect(0, 0, 1080, 1620);
  return c;
}
let posterIndex = 0,
  showStats = true;
async function openPostcard() {
  const cards = cardFacts(showStats);
  panel(
    '我的年度名片',
    `<div class="choices" role="group" aria-label="海报主题">${cards.map((c, i) => `<button data-pick="${i}">${c.tab}</button>`).join('')}</div>
    <div id="painting"><img id="poster-image" alt="年度名片预览" draggable="false"><canvas id="brush" width="1080" height="1620" aria-hidden="true"></canvas></div>
    <div class="draw-hint">在画上划一笔，留一道光 <button id="undo">添一笔</button></div><label class="stats-control"><input type="checkbox" ${showStats ? 'checked' : ''}>显示我的年度数据</label>
    <div class="actions"><button class="action" id="save">保存图片</button><button id="send" class="secondary">分享图片</button></div>
    <p id="help" role="status">正在印制名片…</p><textarea hidden aria-label="可复制的分享文案" readonly></textarea>`,
  );
  const image = $('#poster-image'),
    save = $('#save'),
    send = $('#send'),
    help = $('#help'),
    box = $('#content textarea');
  const prints = ['badge', 'quote', 'clock'].map((k) => StageAPI.plate(k)),
    painting = $('#painting'),
    brush = $('#brush'),
    ink = brush.getContext('2d'),
    undo = $('#undo');
  const strokes = [[], [], []];
  let mark = null;
  await Promise.all([
    ...[...document.querySelectorAll('#plates img')].map((img) => img.decode()),
    ...['Silk', 'Cut'].map((name) => document.fonts.load('90px ' + name)),
  ]);
  if (!image.isConnected) return;
  function update(i) {
    posterIndex = i;
    const card = cardFacts(showStats)[i];
    info.querySelectorAll('[data-pick]').forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    undo.textContent = strokes[i].length ? '重画' : '添一笔';
    const c = posterCanvas(i, showStats, prints, strokes[i]),
      url = c.toDataURL('image/png'),
      filename = `Agent-Yearbook-${D.year}-${i + 1}.png`;
    image.src = url;
    image.alt = card.caption;
    box.hidden = true;
    help.textContent = '只分享这张图，不附带报告或项目清单。';
    save.onclick = () => {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      help.textContent = '若下载未开始，可长按或右键保存预览图。';
    };
    let data;
    if (navigator.share && navigator.canShare) {
      const raw = atob(url.split(',')[1]);
      const bytes = new Uint8Array(raw.length);
      for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
      const file = new File([bytes], filename, { type: 'image/png' });
      const candidate = { files: [file], title: '我和 AI 的这一年' };
      if (navigator.canShare(candidate)) data = candidate;
    }
    const shareable = !!data;
    send.textContent = shareable ? '系统分享' : '复制文案';
    send.onclick = async () => {
      if (shareable) {
        try {
          await navigator.share(data);
        } catch (e) {
          if (e.name !== 'AbortError') help.textContent = '系统分享不可用，请保存图片后分享。';
        }
      } else {
        try {
          await navigator.clipboard.writeText(card.caption);
          help.textContent = '已复制：' + card.caption;
        } catch {
          box.value = card.caption;
          box.hidden = false;
          box.select();
          help.textContent = '请手动复制下方文案。';
        }
      }
    };
  }
  for (const b of info.querySelectorAll('[data-pick]')) b.onclick = () => update(+b.dataset.pick);
  $('.stats-control input').onchange = (e) => {
    showStats = e.target.checked;
    update(posterIndex);
  };
  function paint(e) {
    const b = brush.getBoundingClientRect(),
      x = Math.max(45, Math.min(1035, ((e.clientX - b.left) * 1080) / b.width)),
      y = Math.max(45, Math.min(1575, ((e.clientY - b.top) * 1620) / b.height));
    const a = mark.at(-1);
    if (a && Math.hypot(x - a[0], y - a[1]) < 17) return;
    if (mark.length < 250) mark.push([x, y]);
    ink.clearRect(0, 0, 1080, 1620);
    StageAPI.trail(ink, mark);
  }
  painting.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    painting.setPointerCapture(e.pointerId);
    mark = [];
    paint(e);
    Score.drop(3);
  };
  painting.onpointermove = (e) => {
    if (mark && painting.hasPointerCapture(e.pointerId)) paint(e);
  };
  painting.onpointerup = (e) => {
    if (!mark || !e.isPrimary) return;
    strokes[posterIndex] = mark;
    mark = null;
    update(posterIndex);
    ink.clearRect(0, 0, 1080, 1620);
  };
  painting.onpointercancel = () => {
    mark = null;
    ink.clearRect(0, 0, 1080, 1620);
  };
  undo.onclick = () => {
    strokes[posterIndex] = strokes[posterIndex].length
      ? []
      : Array.from({ length: 20 }, (_, i) => [106 + 44 * i, 1360 + 121 * Math.sin(i / 4)]);
    update(posterIndex);
  };
  update(posterIndex);
}
