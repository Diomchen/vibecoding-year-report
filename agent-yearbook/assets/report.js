const $ = (sel) => document.querySelector(sel),
  D = JSON.parse($('#data').textContent),
  story = D.story;
const motion = matchMedia('(prefers-reduced-motion: reduce)'),
  nf = (n) => n.toLocaleString('en-US'),
  pct = (n, d) => Math.round((100 * n) / d);
const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[x],
  );
const dayLabel = (d) => `${+d.slice(5, 7)} 月 ${+d.slice(8)} 日`;
const peak = D.hours.indexOf(Math.max(...D.hours)),
  hourLabel = String(peak).padStart(2, '0') + ':00';
const token =
  D.tokens >= 1e8
    ? [(D.tokens / 1e8).toFixed(2), '亿']
    : D.tokens >= 1e4
      ? [(D.tokens / 1e4).toFixed(1), '万']
      : [nf(D.tokens), ''];
const curtain = $('#modal'),
  caption = $('#modalHeading'),
  info = $('#content');
const follow = pct(D.followups, D.sessions),
  theme = story.copy.issue || (D.followups && follow >= 50 ? '第二句' : '第一句');
const [word, total] = Object.entries(D.short_words)[0] || ['', 0];
const displayWord = word === 'ok' ? 'OK' : safe(word);
const note = (key, alt) => safe(story.copy[key] || alt);
const sentences = (s) =>
  s
    .replace(/([。！？])/g, '$1\n')
    .split('\n')
    .filter(Boolean)
    .map((t) => `<span>${t}</span>`)
    .join('');
const more = (label, type) => `<button class="more" data-open="${type}">${label} <span>↗</span></button>`;
const hot = Object.entries(D.daily).sort((a, b) => b[1] - a[1])[0];
const topWordContinues = D.not_last[word],
  spreads = story.spreads,
  returnSpread =
    spreads.find((r) => r.days > 1 && /又|再|返|回/.test(r.mark || '')) || spreads.find((r) => r.days > 1),
  petMemory = story.memories.find((m) => ['桌面伙伴', '宠物', '像素'].includes(m.topic));
const stamp = (label, en) => `<div class="folio">${label}<i></i><span>${en}</span></div>`;
const seal = (text) => `<span class="seal">${text}</span>`;
const dayClock = (dt, start) =>
  (start.slice(0, 10) === dt.slice(0, 10) ? '' : dt.slice(5, 10).replace('-', '.') + ' ') +
  dt.slice(11, 16);
const small = D.episodes.interrupted,
  night = D.episodes.failed,
  encore = D.episodes.encore;
const pad = (n) => String(n).padStart(2, '0');
const lines = (s) => s.replace(/，(?=.)/, '，<br>');
const StageAPI = typeof Stage !== 'undefined' ? Stage : Pond;
if (story.motif?.tracks && Score.rename) Score.rename(story.motif.tracks);
const dates = Object.keys(D.daily).sort();
const river = StageAPI.live(
  $('#pool'),
  motion,
  curtain,
  dates.map((date) => D.daily[date] / hot[1]),
  $('#glow'),
  D.agents.length,
  { narrative: story.narrative || null, scenes: story.scenes || null, poem: story.poem || story.poems?.cover || null, motif: story.motif || null },
);
function humanCut(e) {
  if (!e) return '';
  const echo = e.echo === 'ok' ? 'OK' : safe(e.echo),
    flip = e === encore;
  const alt = e.topic
    ? `中断前后，你都提到了「${safe(e.topic)}」。`
    : e.echo
      ? '同一句短答，前一轮中断了。后一轮，跑完了。'
      : '话说到一半，还好，后面有了下文。';
  const call = e.echo ? echo : e.topic ? safe(e.topic) : '中断',
    answer = e.topic || e.echo ? call : '再开';
  return `<div class="stage">${stamp(dayLabel(e.start.slice(0, 10)), safe(e.agent) + ' · 同一段对话')}
 <h2 class="double" style="--echo:${Math.max(2, call.length)}"><span><small>${dayClock(e.echo ? e.last : e.start, e.start)}</small><s>${call}</s></span><span><small>${dayClock(e.resume, e.start)}</small>${answer}<em>。</em></span></h2></div>
 <div class="copy splice" aria-live="polite"><p>${note(flip ? 'encore' : 'interrupted', alt)}</p>
 <div class="after">${e.count === 1 ? '前一轮' : '连续 ' + e.count + ' 轮'}中断，接下来连续 <b>${nf(e.completed)}</b> 轮完成。</div>
 <div class="actions"><button class="more replay">重放这段 <span>↺</span></button>${encore ? `<button class="more flip" data-take="${flip ? 'a' : 'b'}">${flip ? '回到 ' + dayLabel(small.start.slice(0, 10)) : '还有一次 · ' + dayLabel(encore.start.slice(0, 10))} <span>↗</span></button>` : ''}</div></div>`;
}
function machineCut(e) {
  if (!e) return '';
  const len = Math.min(132, e.count + e.completed),
    fail = Math.round((len * e.count) / (e.count + e.completed));
  return `<div class="moon"><h2><strong>${nf(e.count)}</strong><span>轮失败</span></h2>
 <div class="ticks" aria-hidden="true">${Array.from({ length: len }, (_, i) => `<i class="tick ${i >= fail ? 'lit' : ''}" style="--pos:${(360 * i) / len}deg"></i>`).join('')}</div></div>
 <div class="copy">${stamp(dayLabel(e.start.slice(0, 10)), safe(e.agent) + (e.automated ? ' · 自动任务' : ' · 同一段对话'))}
 <h3>${note('failed', '下一轮的状态，终于换了个词。')}</h3>
 <p class="logline">${dayClock(e.start, e.start)} 至 ${dayClock(e.last, e.start)}，连续 ${nf(e.count)} 轮失败。<br>从 ${dayClock(e.resume, e.start)} 这一轮起，连续完成 ${nf(e.completed)} 轮。</p>
 <button class="more replay">重放这一夜 <span>↺</span></button></div>`;
}
function closeup(row, i) {
  return `<div class="bill" ${i ? 'hidden' : ''}>${row ? `<div class="stub"><span>${row.first.slice(5).replace('-', '.')} <i></i> ${row.last.slice(5).replace('-', '.')} </span>${seal(safe(row.mark))}</div><h3>${safe(row.head)}</h3><p>${safe(row.body)}</p><div class="data-line">${safe(row.pair.replace('·', ' ＋ '))}　${row.days} 天 · ${row.messages} 条消息</div>` : `<h3>${D.projectCount} 个工作目录</h3><p>消息最多的那个目录，记下了 ${D.projects[0]?.days} 个活跃日，${nf(D.projects[0]?.prompts || 0)} 条消息。</p>`}</div>`;
}
function work() {
  return `<div class="lead">${stamp('工作特写', D.projectCount ? `${nf(D.projectCount)} 个工作目录` : '按提问主题整理')}<h2>${lines(note('workTitle', '一起写过的，那些事。'))}</h2><p>${note('projects', '比起目录名，提问里那些具体的小事更像你。')}</p></div>
 <div class="copy">${spreads.length > 1 ? `<div class="tabs" role="group" aria-label="切换工作特写">${spreads.map((r, i) => `<button aria-pressed="${!i}" data-receipt="${i}">${safe(r.pair.split('·')[0])}</button>`).join('')}</div>` : ''}
 <div aria-live="polite">${spreads.length ? spreads.map(closeup).join('') : closeup(null, 0)}</div>${more('翻开工作底稿', 'projects')}</div>`;
}
function dial() {
  const rays = D.hours
    .map(
      (n, i) =>
        `<g transform="rotate(${i * 15})" data-hour="${i}"><line y1="-133" y2="${-135 - (40 * n) / D.hours[peak]}"/><circle cy="${-135 - (40 * n) / D.hours[peak]}" r="${i === peak ? 5 : 2.4}"/>${i % 6 ? '' : `<text y="-107" transform="rotate(${-i * 15} 0 -114)">${pad(i)}</text>`}</g>`,
    )
    .join('');
  return `<div id="dial" tabindex="0" role="slider" aria-label="拨动钟面查看每小时的消息数" aria-valuemin="0" aria-valuemax="23"><svg viewBox="-190 -190 380 380" aria-hidden="true"><circle class="rim" r="133"/>${rays}</svg><strong>${hourLabel}</strong></div>`;
}
const spelling =
  theme === '哦对了'
    ? 'ONE MORE THING'
    : theme === '第二句'
      ? 'THE NEXT LINE'
      : theme === '第一句'
        ? 'THE FIRST LINE'
        : 'A YEAR IN DIALOGUE';
function memoryRow(m, i) {
  const date = `<time datetime="${m.day}">${m.day.slice(5).replace('-', ' / ')}</time>`;
  return `<div>${m.aside ? `<button class="memory" data-memory="${i}" aria-pressed="false" aria-label="读${dayLabel(m.day)}的旁注">${date}</button>` : date}<p>${safe(m.text)}</p></div>`;
}
// The nickname and punchline are shared with the card; the anecdote stays in the report.
const tagline =
  story.copy.tagline || (follow >= 50 ? '我的好点子，常从第二句开始。' : '有些事，问出口就有了下文。');
let agentIndex = 0;
const agentCaption = (i) => {
  const a = D.agents[i] || D.agents[0];
  return a ? `${safe(a.name)}，${nf(a.prompts)} 条消息。` : '还有一颗光，等你点亮。';
};
const agentButtons = () =>
  `<div class="agent-list" role="group" aria-label="选择一位 AI 搭档">${D.agents
    .map((a, i) => `<button data-agent="${i}" aria-pressed="${i === agentIndex}">${safe(a.name)}</button>`)
    .join('')}</div><p id="agent-read" aria-live="polite">${agentCaption(agentIndex)}</p>`;
const petText = petMemory?.text || '工作缝隙里，突然养了一小团会动的东西。';
const pages = [
  [
    'cover',
    safe(theme) + '。',
    `<div class="copy"><div class="annual"><i>${D.year}</i><span>我和 AI 的这一年</span></div>
 <h1 style="--len:${theme.length}">${[...theme].map((x) => `<span>${safe(x)}</span>`).join('')}<i class="punct">。</i></h1><div class="sub">${spelling}</div>
 ${story.openingCount ? `<p>有 <b>${nf(story.openingCount)}</b> 条消息，以这${['', '', '两', '三', '四'][theme.length]}个字开头。<br>${note('coverTail')}</p>` : `<p>这一年，你和 AI 有过 <b>${nf(D.sessions)}</b> 段对话。<br>${D.followups ? `其中 <b>${nf(D.followups)}</b> 段，你又接了一句。` : '第一句，写在了这里。'}</p>`}
 <button id="start">翻开这一年 <svg viewBox="0 0 45 22" aria-hidden="true"><path d="M1 11H43L34 3M43 11L34 19"/></svg></button></div>
 <div class="edition">${D.first.replaceAll('-', '.')} <i></i> ${D.last.slice(5).replace('-', '.')}</div><div class="guide">${note('bridge', '牵一缕光')} ${seal('轻触')}</div>`,
  ],
  [
    'days',
    `${+D.first.slice(5, 7)} 月的第一句`,
    `<button class="pool-count" id="pick-day" aria-label="查看消息最多的一天" aria-live="polite"><strong>${nf(D.days)}</strong><span>天有对话</span><small>轻点光斑，看那天</small></button><div class="copy">${stamp(dayLabel(D.first), '最早有记录的一天')}
 <h3>${note('firstLine', '故事从这里开始。')}</h3><p>${note('days', `这年的第一条可见记录，是你和 ${D.firstAgent} 的对话。`)}</p>
 <div class="actions">${more('活跃日历', 'calendar')}${more(D.agents.length + ' 位 AI 搭档', 'ledger')}</div></div>`,
  ],
  [
    'agents',
    '几位搭档，轮到谁上场',
    `<div class="copy ensemble-copy">${stamp('临时乐队', 'THE ENSEMBLE')}<h2>${D.agents.length}<span> 位搭档。</span></h2><h3>${note('companions', '不是一个助手，是一支临时乐队。')}</h3>${agentButtons()}<button class="more" id="next-agent">换一颗光 <span>↗</span></button></div>`,
  ],
  [
    'hours',
    '几点最热闹',
    `${dial()}<div class="copy">${stamp('最热闹的一小时', 'LOCAL TIME')}<h2>${lines(safe(story.rhythm))}</h2><p id="hour-read" aria-live="polite"></p><p id="hour-thread" aria-live="polite"></p><button id="reset-hour" class="more"></button></div>`,
  ],
  ['projects', story.copy.workTitle ? safe(story.copy.workTitle) : '工作特写', work()],
  [
    'returning',
    '有些问题，会自己返场',
    `<div class="copy returning-copy">${stamp('隔日回声', 'THE RETURN')}<h2>${returnSpread ? safe(returnSpread.head) : '还没说完。'}</h2><p>${note('returning', returnSpread ? `${dayLabel(returnSpread.first)} → ${dayLabel(returnSpread.last)}。同一件事，换了一天又回来。` : '有些问题没有消失，只是先去旁边绕了一圈。')}</p><div class="return-line">${returnSpread ? `<b>${returnSpread.first.slice(5).replace('-', '.')}</b><i></i><b>${returnSpread.last.slice(5).replace('-', '.')}</b>` : '<b>第一次</b><i></i><b>下一次</b>'}</div></div>`,
  ],
  ['interrupted', small?.echo ? '被打断的那句话' : '话说到一半', humanCut(small)],
  ['failed', night?.automated ? '机器值班记' : '下一轮', machineCut(night)],
  [
    'tokens',
    '那些读过的话',
    `<div class="lead">${stamp('可见用量', nf(D.measured) + ' 段会话 · TOKENS')}<h2>${token[0]}<span>${token[1]}</span></h2><div class="token-strip">${nf(D.tokens)} tokens${D.measured < D.sessions ? ' · 仅统计有用量的会话' : ''}</div></div><div class="copy"><p>${note('tokens', '这些数字里可能含重复读取的上下文。每一条新消息，却只有你知道为什么要发。')}</p>${more('用量怎么算', 'ledger')}</div>`,
  ],
  [
    'reply',
    '最短的回声',
    `<h2 class="${word === 'ok' ? 'latin' : ''}" style="--letters:${Math.max(2, displayWord.length)}">${displayWord}<em>${topWordContinues > total / 2 ? '，' : '。'}</em></h2><div class="copy">${stamp('最常单独回的一句', 'IN REPLY')}<h3>你单独回过 <b>${nf(total)}</b> 次${topWordContinues ? '，' : '。'}${topWordContinues ? `<br>其中 <b>${nf(topWordContinues)}</b> 次，你还接着说了。` : ''}</h3><p>${note('reply', '话短一点，不妨碍把意思传到。')}</p></div>`,
  ],
  [
    'questions',
    '回看提问',
    `<div class="lead">${stamp('回看提问', 'FIELD NOTES')}<h2>${lines(note('memoryTitle', '留在纸上的，那几件事。'))}</h2><p>${note('questions', '当时你在意的小事，也许比今天的一串数字更值得留住。')}</p></div>
 <div class="copy notes">${story.memories.map(memoryRow).join('')}<small>${story.memories.some((m) => m.aside) ? '点日期，读旁注 · ' : ''}按当日主题改写</small><p class="reflection">${note('questions', '当时你在意的小事，也许比今天的一串数字更值得留住。')}</p></div>`,
  ],
  [
    'pet',
    '工作缝里，突然可爱',
    `<div class="copy pet-copy">${stamp('一秒钟的偏航', 'SIDE QUEST')}<h2>${petMemory ? '它在发呆。' : '突然养了点可爱。'}</h2><p>${petMemory ? safe(petText) : note('pet', '工作没有停，旁边先长出了一点可爱。')}</p><p id="pet-read" class="pet-read">${petMemory?.aside ? safe(petMemory.aside) : note('pet', '点一下，它就醒一会儿。')}</p><button class="more" id="pet-wake">叫醒它 <span>✦</span></button></div>`,
  ],
  [
    'style',
    '你的年度外号',
    `<div class="copy">${stamp('你的年度外号', String(D.year))}<h2 style="--n:${Math.max(5, story.title.length)}">${safe(story.title)}</h2><h3>${sentences(safe(tagline))}</h3><p>${safe(story.observation)}</p><button class="action" data-open="poster">收下年度名片 <span>↗</span></button></div>`,
  ],
  [
    'letter',
    '写给你',
    `<div class="copy">${stamp('写给你', 'P. S.')}<h2>${note('endTitle', '坐一会儿吧。')}</h2><div class="letter-text">${story.letter.map((t) => `<p>${safe(t)}</p>`).join('')}</div><div class="postscript" aria-live="polite">${note('ps', `See you in ${D.year + 1}.`)}</div></div><button id="light" aria-label="点亮朱点，读回信" aria-pressed="false"><span>点灯</span></button><div class="actions"><button class="action" data-open="poster">画一张分享海报 <span>↗</span></button><button class="more" data-go="0">再读一次</button></div>`,
  ],
];
const chapters = pages.filter(
  ([k]) =>
    !(
      (k === 'tokens' && !D.tokens) ||
      (k === 'projects' && !D.projects.length && !spreads.length) ||
      (k === 'reply' && total < 2) ||
      (k === 'interrupted' && !small) ||
      (k === 'failed' && !night) ||
      (k === 'agents' && D.agents.length < 2) ||
      (k === 'returning' && !returnSpread) ||
      (k === 'pet' && !petMemory && !story.copy.pet)
    ),
);
let toastClock;
function notify(text) {
  const n = $('#notice');
  n.textContent = text;
  n.classList.add('seen');
  clearTimeout(toastClock);
  toastClock = setTimeout(() => n.classList.remove('seen'), 2600);
}
function calendar() {
  const dt = new Date(Date.UTC(D.year, 0, 1)),
    cells = Array((dt.getUTCDay() + 6) % 7).fill('<span class="day blank"></span>');
  while (dt.getUTCFullYear() === D.year) {
    const date = dt.toISOString().slice(0, 10),
      n = D.daily[date] || 0;
    cells.push(
      `<span title="${date} · ${n} 条" class="day ${n === 0 ? '' : n < 10 ? 'dim' : n < 50 ? 'lit' : 'bright'}"></span>`,
    );
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return `<div role="img" aria-label="每一格代表一天，颜色越深表示消息越多"><div class="grid-days">${cells.join('')}</div><div class="months">${[1, 3, 5, 7, 9, 11, 12].map((x) => `<span>${x} 月</span>`).join('')}</div></div>`;
}
const main = $('#report');
main.innerHTML = chapters
  .map(
    ([key, name, body], i) => {
      const plan = story.scenes?.[key] || {};
      const layout = safe(plan.layout || 'legacy');
      const beat = safe(plan.beat || 'legacy');
      const focus = safe(plan.focus || '');
      const subjectAction = safe(plan.subjectAction || '');
      const objectAction = safe(plan.objectAction || '');
      return `<section class="chapter" data-layout="${layout}" data-beat="${beat}" data-focus="${focus}" data-subject-action="${subjectAction}" data-object-action="${objectAction}" tabindex="-1" id="${key}" aria-label="${name}" ${i ? 'hidden inert' : ''}>${body}</section>`;
    },
  )
  .join('');
document.title = `${theme}。${D.year} · 我和 AI 的这一年`;
if (story.narrative?.subject) document.body.dataset.subject = story.narrative.subject;
let current = 0,
  lastMove = 0;
$('footer').hidden = true;
const song = () => story.music[chapters[current][0]];
function reflectSound() {
  const s = $('#sound'),
    on = Score.active();
  s.setAttribute('aria-pressed', on);
  s.title = on ? `关闭音乐 · ${Score.name(song())}` : '打开音乐';
  s.setAttribute('aria-label', s.title);
}
async function startSound() {
  if (Score.muted()) return;
  const ok = await Score.play(song());
  if (ok) Score.change(song());
  reflectSound();
  if (!ok && !Score.muted()) notify('浏览器未开启声音，仍可正常阅读。');
}
$('#sound').onclick = () => {
  if (Score.active()) {
    Score.pause();
    reflectSound();
    notify('音乐已关闭');
  } else {
    Score.unmute();
    startSound().then(() => {
      if (Score.active()) notify('正在播放 · ' + Score.name(song()));
    });
  }
};
// Only two scenes contain two long, independently authored text blocks.
function fit(section) {
  if (!['questions', 'projects'].includes(section.id)) return;
  section.classList.remove('long');
  const a = section.querySelector('.lead').getBoundingClientRect();
  const b = section.querySelector('.copy').getBoundingClientRect();
  if (b.bottom > innerHeight - 50 || (b.left < a.right && a.bottom > b.top - 6))
    section.classList.add('long');
}
function locateComma() {
  const em = $('#reply em');
  if (!em || $('#reply').hidden) return;
  const r = em.getBoundingClientRect(),
    latin = word === 'ok';
  river.anchor({
    x: r.left + r.width * (latin ? 0.158 : 0.21),
    y: r.bottom - r.height * 0.255,
    hook: em.textContent === '，',
  });
}
window.addEventListener('resize', () => {
  fit(main.children[current]);
  locateComma();
});
document.fonts.ready.then(locateComma);
// v0.10 has one poem for the whole report. It is the seed's voice, not a
// caption factory. Legacy drafts keep their old per-chapter readings for compatibility.
const hints = {
  cover: '慢慢划过画布，唯一的主体会循着指尖游来。',
  days: '轻点光斑，看看故事从哪一天开始聚拢。',
  agents: '点一颗光，看看这一段由谁接住。',
  hours: '拨动钟面，观察情绪如何换气。',
  projects: spreads.length > 1 ? '换一个题目，再回到同一条主线。' : '轻触画面，试着换个角度看。',
  returning: '这条线不往前冲，专门把你带回原处。',
  interrupted: '重放这段，留意故事怎样重新接上。',
  failed: '重放这段，等暗夜里的刻度慢慢变亮。',
  tokens: '指尖往回走，主角也会逆流而上。',
  reply: '轻轻一划，让主角回应这一句。',
  questions: story.memories.some((m) => m.aside)
    ? '点日期，看看一圈波纹是从哪件小事起的。'
    : '轻触画面，看远处的回声依次回应。',
  pet: '点一下主角，看看它醒不醒。',
  style: '点「收下年度名片」，给这条主线画一笔。',
  letter: '点亮最后那点光，还有一句回信。',
  ...(story.motif?.slips || {}),
};
const centralPoem = story.poem || story.poems?.cover;
function margin() {
  const key = chapters[current][0],
    p = story.singlePoem ? centralPoem : story.poems?.[key],
    b = $('#poem');
  if (!p) {
    b.hidden = true;
    return;
  }
  b.hidden = !!story.singlePoem && current !== 0;
  if (b.hidden) return;
  b.getAnimations()
    .filter((a) => a.id === 'verse')
    .forEach((a) => a.cancel());
  b.innerHTML = `<span>${safe(p.excerpt)}</span><i>笺</i>`;
  b.setAttribute('aria-label', `读全卷诗笺：${p.excerpt}，${p.author}《${p.name}》`);
  if (!motion.matches)
    b.animate(
      [
        { opacity: 0, transform: 'translateY(-8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { id: 'verse', duration: 650, delay: 220, fill: 'backwards' },
    );
}
margin();
function openPoem() {
  const key = chapters[current][0],
    p = story.singlePoem ? centralPoem : story.poems?.[key];
  if (!p) return;
  let prose = story.singlePoem ? story.gloss.cover || story.gloss[key] : story.gloss[key];
  if (key === 'projects') prose = spreads[workIndex]?.aside || prose;
  if (key === 'interrupted' && $('#interrupted [data-take="a"]'))
    prose = story.gloss.encore || story.gloss[key];
  const hint = story.singlePoem && key !== 'cover' ? '' : hints[key];
  panel(
    story.singlePoem ? '全卷基点诗' : '《' + p.name + '》',
    `<div class="slip">
   <canvas id="poem-art" aria-hidden="true" width="650" height="600"></canvas>
   <blockquote>${p.lines.map((l) => `<span>${safe(l)}</span>`).join('')}<cite>${safe(p.author)}</cite></blockquote>
   </div>${prose ? `<p class="inscription">${safe(prose)}</p>` : ''}${hint ? `<div class="slip-tail">${safe(hint)}</div>` : ''}`,
  );
  // Sample a small, text-free part of the painting at the instant the reader stopped it.
  const c = $('#pool'),
    a = $('#poem-art'),
    g = a.getContext('2d'),
    wide = c.width > 1.1 * c.height;
  const [x, y] = {
    cover: wide ? [0.65, 0.45] : [0.7, 0.65],
    days: wide ? [0.27, 0.22] : [0.54, 0.22],
    agents: wide ? [0.6, 0.42] : [0.48, 0.34],
    hours: wide ? [0.5, 0.6] : [0.19, 0.36],
    projects: wide ? [0.29, 0.68] : [0.46, 0.34],
    returning: wide ? [0.58, 0.52] : [0.5, 0.39],
    interrupted: [0.49, wide ? 0.43 : 0.33],
    failed: [wide ? 0.31 : 0.5, wide ? 0.69 : 0.46],
    tokens: [0.46, 0.5],
    reply: [0.16, wide ? 0.41 : 0.3],
    questions: [0.52, wide ? 0.67 : 0.31],
    pet: [wide ? 0.62 : 0.52, wide ? 0.56 : 0.41],
    style: [0.5, wide ? 0.12 : 0.18],
    letter: [wide ? 0.69 : 0.61, 0.73],
  }[key] || [0.5, 0.5];
  const side = Math.min(c.width, c.height) * (wide ? 0.64 : 0.73);
  if (key === 'failed') {
    g.fillStyle = StageAPI.palette?.()?.nightBg || story.motif?.palette?.nightBg || '#0a3031';
    g.fillRect(0, 0, a.width, a.height);
  }
  for (const layer of [c, $('#glow')])
    g.drawImage(
      layer,
      Math.max(0, Math.min(c.width - side, x * c.width - side * 0.49)),
      Math.max(0, Math.min(c.height - side, y * c.height - side * 0.5)),
      side,
      side,
      0,
      0,
      a.width,
      a.height,
    );
  Score.drop(3);
}

const lamp = $('#light');
function light(on) {
  lamp.setAttribute('aria-pressed', String(on));
  lamp.setAttribute('aria-label', on ? '回看上一句' : '点亮朱点，读回信');
  lamp.querySelector('span').textContent = on ? '熄灯' : '点灯';
  $('#letter .postscript').textContent = on
    ? story.copy.lit || '灯替你留着。明天见。'
    : story.copy.ps || `See you in ${D.year + 1}.`;
  river.light(on);
}
lamp.onclick = () => {
  light(lamp.getAttribute('aria-pressed') === 'false');
  Score.drop(4);
};
function go(index, audio = true) {
  if (index === current || !chapters[index] || curtain.open) return;
  lastMove = performance.now();
  const prev = main.children[current],
    next = main.children[index],
    dir = Math.sign(index - current);
  current = index;
  margin();
  document.body.dataset.view = chapters[index][0];
  document.body.classList.toggle('opening', index === 0 || index === chapters.length - 1);
  $('footer').hidden = !index || index === chapters.length - 1;
  $('#next span').textContent = chapters[index + 1]?.[1] || '';
  $('#next').setAttribute('aria-label', '下一章：' + (chapters[index + 1]?.[1] || ''));
  prev.inert = true;
  next.hidden = false;
  next.inert = false;
  next.scrollTop = 0;
  fit(next);
  if (next.id === 'reply') locateComma();
  turnPage(prev, next, dir);
  next.focus({ preventScroll: true });
  if (Score.active()) {
    Score.change(song());
    reflectSound();
  } else if (audio) startSound();
}
$('#start').onclick = () => go(1);
$('#next').onclick = () => go(current + 1);
function canTurn(dir) {
  const section = main.children[current];
  // A short display may need to scroll through the current caption before turning.
  if (getComputedStyle(section).overflowY !== 'auto') return true;
  return dir < 0
    ? section.scrollTop < 2
    : section.scrollTop + section.clientHeight >= section.scrollHeight - 2;
}
let wheel = 0,
  wheelTime = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (curtain.open || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const dir = Math.sign(e.deltaY),
      t = performance.now(),
      gap = t - wheelTime;
    wheelTime = t;
    if (!canTurn(dir)) return;
    e.preventDefault();
    if (t - lastMove < (motion.matches ? 210 : 890) && lastMove) return;
    if (gap > 160 || Math.sign(wheel) !== dir) wheel = 0;
    wheel += e.deltaY * (e.deltaMode ? 32 : 1);
    if (Math.abs(wheel) >= 42) {
      wheel = 0;
      go(current + dir, false);
    }
  },
  { passive: false },
);
let touch;
main.addEventListener(
  'touchstart',
  (e) => {
    const a = e.touches[0];
    touch =
      e.touches.length === 1 && (!e.target.closest('#dial') || !onRing(a))
        ? [a.clientX, a.clientY, canTurn(-1), canTurn(1), performance.now()]
        : null;
  },
  { passive: true },
);
main.addEventListener(
  'touchend',
  (e) => {
    if (!touch || e.touches.length || curtain.open) return;
    const a = e.changedTouches[0],
      dy = touch[1] - a.clientY,
      dx = touch[0] - a.clientX;
    if (
      performance.now() - touch[4] < 780 &&
      Math.abs(dy) > 44 &&
      Math.abs(dy) > Math.abs(dx) * 1.25 &&
      touch[dy > 0 ? 3 : 2]
    )
      go(current + Math.sign(dy));
    touch = null;
  },
  { passive: true },
);
window.addEventListener('keydown', (e) => {
  if (curtain.open || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === ' ' && e.target.closest('button')) return;
  const dir = ['ArrowDown', 'PageDown', ' '].includes(e.key)
    ? 1
    : ['ArrowUp', 'PageUp'].includes(e.key)
      ? -1
      : 0;
  if (dir && canTurn(dir)) {
    e.preventDefault();
    if (!e.repeat) go(current + dir);
  }
  if (e.key === 'Home') go(0);
  if (e.key === 'End') go(chapters.length - 1);
});
function panel(title, html) {
  caption.textContent = title;
  info.innerHTML = html;
  if (!curtain.open) curtain.showModal();
  curtain.scrollTop = 0;
  $('#close').focus({ preventScroll: true });
}
const goBack = '<button class="more" data-open="menu">回到目录</button>';
function openPanel(key) {
  curtain.dataset.panel = key;
  if (key === 'poem') openPoem();
  else if (key === 'menu') {
    panel(
      '年度回声',
      `<div class="chapter-list">${chapters.map(([k, name], i) => `<button data-go="${i}" ${i === current ? 'aria-current="step"' : ''}><span>${String(i + 1).padStart(2, '0')}</span>${name}</button>`).join('')}</div>
      <div class="menu-foot">${D.projects.length || spreads.length ? more('工作底稿', 'projects') : ''}${more('数据与统计说明', 'ledger')}${more('活跃日历', 'calendar')}${more('配乐手记', 'music')}</div>`,
    );
  } else if (key === 'calendar') {
    panel(
      '活跃日历',
      `<p>有消息的日子共 ${D.days} 天，最长连续 ${D.streak} 天，直到 ${dayLabel(D.streakEnd)}。</p>${calendar()}<p>一格是一天，颜色越深消息越多。圆环上，每个光斑代表有对话的一天，大小随当天的消息量变化。点中心可查看最热闹的一天，用左右键逐天查看。最热闹的是 ${dayLabel(hot[0])}，你发出了 ${hot[1]} 条消息。</p>${goBack}`,
    );
  } else if (key === 'ledger') {
    panel(
      '数据与统计说明',
      `<p>${D.year}.01.01 — ${D.through.replaceAll('-', '.')} · ${safe(D.zone)}<br>本机可见记录：${dayLabel(D.first)}至${dayLabel(D.last)}。</p>
      <p>${note('agents', '这段时间，和你一起动笔的搭档。')}</p><div class="ledger"><div><span>伙伴</span><span>用户消息</span><span>Tokens</span></div>${D.agents.map((a) => `<div><span>${safe(a.name)}</span><span>${nf(a.prompts)}</span><span>${a.tokens ? nf(a.tokens) : '未知'}</span></div>`).join('')}<div><b>合计</b><b>${nf(D.prompts)}</b><b>${D.tokens ? nf(D.tokens) : '未知'}</b></div></div>
      <p>有用户消息的 ${nf(D.sessions)} 段会话中，${nf(D.followups)} 段有多条用户消息，${nf(D.measured)} 段有正数用量。使用各工具报告的总量，可能包含缓存复用；缺失、跨年难以归属的用量不补估，也不等于计费量。</p>
      <p>只读本地可识别的记录，尽量排除自动消息和子任务。清理过的历史、其他设备及部分后台记录可能缺失。活跃日以发出消息为准，不换算工时。项目按工作目录末级同名合并。“接着说”指在同一段会话中，这条短答之后至少又有一条你的消息。短回复只计每段对话中第一条之后的独立消息，忽略首尾常见标点及大小写。外号取自聊天里的小习惯，不是人格测评。</p>
      <p>“连回”与“下一句”只比较同一工具、同一会话中相邻的用户消息，不包括中间的 AI 回答。开头词后的消息数仅指同一对话的下文，不一定都在讲同一件事。点光斑或拨钟看到的关键词，只取该日或该时段的一条记录。</p>
      ${Object.keys(D.episodes).length ? '<p>插曲只取有明确状态、同一会话内连续的轮次，使用轮次开始时间。中断和失败分开计，不推断原因。自动任务依据心跳标记识别，不算你的手动重试。完成仅指一轮对话结束，不代表项目成功。</p>' : ''}
      ${
        Object.keys(D.topics).length
          ? `<p>${Object.entries(D.topics)
              .slice(0, 6)
              .map(([t, v]) => `${safe(t)} ${nf(v)}`)
              .join(' · ')}。按消息中关键词统计，主题可重叠。</p>`
          : ''
      }
      <p>年度回声 · Agent Yearbook v@@VERSION@@</p>
      ${D.missing.length ? `<p>未找到当年有效消息：${D.missing.map(safe).join('、')}。</p>` : ''}
      ${Object.entries(D.errors)
        .map(([s, n]) => `<p>${safe(s)}：${n}</p>`)
        .join('')}${goBack}`,
    );
  } else if (key === 'projects') {
    panel(
      '工作底稿',
      `<p>${note('projects', '提问中的工作线索。')}</p>${spreads.map((r) => `<div class="detail"><b>${safe(r.head)}</b><p>${safe(r.body)}</p><p>${dayLabel(r.first)}至${dayLabel(r.last)}，${r.days} 个不同日期、${r.chats} 段对话中，有 ${r.messages} 条消息同时提及「${safe(r.pair.split('·').join('」和「'))}」。</p></div>`).join('')}<p>工作特写取自同一条消息前 800 字内的关键词共现，不代表发生了对应的交易或完成了任务。按消息数列出前 ${D.projects.length} 个工作目录。</p>${D.projects.map((p) => `<div class="detail"><b>${safe(p.name)}</b><p>${dayLabel(p.first)} — ${dayLabel(p.last)}<br>${p.days} 天 · ${p.agents} 位伙伴 · ${nf(p.prompts)} 条消息</p></div>`).join('')}${goBack}`,
    );
  } else if (key === 'music') {
    panel(
      '配乐手记',
      `<p>${safe(story.reason)}</p><div class="music-list">${chapters.map(([id, name]) => `<div class="line"><span>${name}</span><span>${Score.name(story.music[id])}</span></div>`).join('')}</div><p>五首原创器乐小品，由浏览器在本地演奏。点右上角声波可随时开关。</p>${goBack}`,
    );
  } else if (key === 'poster')
    openPostcard().catch(() => {
      if (curtain.dataset.panel === 'poster')
        panel('年度名片', '<p>图片未能成功载入。请在浏览器中重新打开文件后再试。</p>');
    });
}
$('#close').onclick = () => curtain.close();
curtain.onclick = (e) => {
  if (e.target !== curtain) return;
  const r = curtain.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    curtain.close();
};
$('#menu').onclick = $('#index').onclick = () => openPanel('menu');
$('#share').onclick = () => openPanel('poster');
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.go !== undefined) {
    curtain.close();
    go(+b.dataset.go);
  } else if (b.dataset.open) {
    if (b.dataset.open === 'poster' && b.closest('#style,#letter')) posterIndex = 0;
    openPanel(b.dataset.open);
  }
});

let hourly = peak,
  workIndex = 0,
  remembered = -1,
  selected = -1;
const pickDay = $('#pick-day');
const dayCaption = $('#days .copy'),
  originalDay = dayCaption.innerHTML;
function reminder(sample, isDay) {
  const { at, tags, chats, agent, word, count } = sample;
  const when = (isDay ? '' : dayLabel(at) + ' ') + at.slice(11, 16);
  if (tags.length) return `${when}，你和 ${agent} 的对话里出现了「${tags.join('」和「')}」。`;
  if (word)
    return `${isDay ? '这一天' : '这个时段'}，你单独回了 ${nf(count)} 次「${word === 'ok' ? 'OK' : word}」。`;
  return `${when}，${agent} 收到你的一条消息。${isDay ? '这天' : '这一时段'}共记下 ${nf(chats)} 段对话。`;
}
const highlights = Object.keys(story.dayNotes).sort();
function dayDetail(date) {
  const sample = D.details.days[date];
  if (!sample) return originalDay;
  const text = story.dayNotes[date] || reminder(sample, true);
  const follow =
    highlights.length > 1
      ? `<button class="more" id="another-day">再翻一天 <span>↻</span></button>`
      : more(D.agents.length + ' 位 AI 搭档', 'ledger');
  return `${stamp(dayLabel(date), date === hot[0] ? '消息最多的一天' : story.dayNotes[date] ? '当日手记' : '那天的线索')}
      <h3>${nf(sample.chats)} 段对话。</h3><p aria-live="polite">${safe(text)}</p>
      <div class="actions">${more('活跃日历', 'calendar')}${follow}</div>`;
}
dayCaption.addEventListener('click', (e) => {
  if (!e.target.closest('#another-day')) return;
  const date = highlights.find((d) => d > dates[selected]) || highlights[0];
  showDay(dates.indexOf(date));
  $('#another-day').focus({ preventScroll: true });
  Score.drop(4);
});
function showDay(index) {
  selected = index;
  river.select(index);
  const date = dates[index];
  dayCaption.innerHTML = date ? dayDetail(date) : originalDay;
  pickDay.classList.toggle('picked', !!date);
  pickDay.setAttribute(
    'aria-label',
    date ? `${dayLabel(date)} · ${D.daily[date]} 条消息，点按返回全年` : '查看消息最多的一天',
  );
  pickDay.querySelector('strong').textContent = date ? date.slice(5).replace('-', '.') : nf(D.days);
  pickDay.querySelector('span').textContent = date ? nf(D.daily[date]) + ' 条消息' : '天有对话';
  pickDay.querySelector('small').textContent = date ? '返回全年' : '轻点光斑，看那天';
}
pickDay.onclick = () => {
  showDay(selected === -1 ? dates.indexOf(hot[0]) : -1);
  Score.drop(4);
};
pickDay.onkeydown = (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  showDay(
    ((selected < 0 ? 0 : selected) + (e.key === 'ArrowLeft' ? -1 : 1) + dates.length) % dates.length,
  );
};
$('#days').addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  const index = river.pick(e.clientX, e.clientY);
  if (index !== -1) showDay(index);
});
function readHour(i, splash = true) {
  hourly = i;
  const dial = $('#dial'),
    n = D.hours[i];
  dial.setAttribute('aria-valuenow', i);
  dial.setAttribute('aria-valuetext', `${i} 点，${nf(n)} 条消息`);
  dial.querySelector('strong').textContent = pad(i) + ':00';
  $('#hours .folio').firstChild.textContent = i === peak ? '最热闹的一小时' : '你选的这一小时';
  $('#hours h2').innerHTML = i === peak ? lines(safe(story.rhythm)) : `${pad(i)}:00 — ${pad(i + 1)}:00`;
  dial.querySelectorAll('g').forEach((el, k) => el.classList.toggle('point', k === i));
  $('#hour-read').innerHTML = `从 ${i} 点到 ${i + 1} 点，你发出 <b>${nf(n)}</b> 条消息。`;
  const sample = D.details.hours[i],
    thread = $('#hour-thread');
  if (thread)
    thread.textContent =
      i === peak && story.copy.hours
        ? story.copy.hours
        : story.hourNotes[i] || (sample ? reminder(sample, false) : '');
  $('#reset-hour').innerHTML =
    i === peak ? '拨动钟面，看看别的时刻 <span>↻</span>' : `回到峰值 · ${hourLabel} <span>↺</span>`;
  if (splash) {
    river.scene('hours', i);
    Score.drop(i);
  }
}
readHour(peak, false);
$('#reset-hour').onclick = () => readHour(hourly === peak ? (hourly + 1) % 24 : peak);
const clockface = $('#dial');
function pointHour(e) {
  const b = clockface.getBoundingClientRect(),
    x = e.clientX - b.left - b.width * 0.5,
    y = e.clientY - b.top - b.height * 0.5;
  if (Math.hypot(x, y) < 0.12 * b.width) return;
  const i = (Math.round((Math.atan2(x, -y) * 12) / Math.PI) + 24) % 24;
  if (i !== hourly) readHour(i);
}
function onRing(e) {
  const b = clockface.getBoundingClientRect();
  return Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) > 0.245 * b.width;
}
let turning = false;
clockface.onpointerdown = (e) => {
  turning = onRing(e);
  if (turning) {
    clockface.setPointerCapture(e.pointerId);
    pointHour(e);
  }
};
clockface.onlostpointercapture = () => {
  turning = false;
};
clockface.onpointermove = (e) => {
  if (turning && clockface.hasPointerCapture(e.pointerId)) pointHour(e);
};
clockface.onkeydown = (e) => {
  const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!dir && !['Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  readHour(dir ? (hourly + dir + 24) % 24 : e.key === 'Home' ? 0 : 23);
};
// Never unmount the canvas. If a swipe reverses during a move, the current pose
// of every leaf, rather than the previous destination, is the next starting point.
function turnPage(prev, next, dir) {
  for (const section of main.children) {
    section
      .getAnimations({ subtree: true })
      .filter((a) => a.id === 'page' || a.id === 'take')
      .forEach((a) => a.cancel());
    section.hidden = section !== prev && section !== next;
  }
  if (next.id === 'days' && selected >= 0) showDay(-1);
  river.scene(
    next.id,
    next.id === 'hours'
      ? hourly
      : next.id === 'projects'
        ? workIndex
        : next.id === 'questions'
          ? Math.max(remembered, 0)
          : next.id === 'agents'
            ? agentIndex
            : 0,
  );
  if (next.id === 'letter') light(false);
  if (motion.matches) {
    prev.hidden = true;
    return;
  }
  const easing = 'cubic-bezier(.18,.75,.23,1)';
  const out = prev.animate([{ opacity: 1 }, { opacity: 0, transform: `translateY(${-dir * 24}px)` }], {
    duration: 276,
    id: 'page',
    easing,
    fill: 'forwards',
  });
  out.onfinish = () => {
    if (prev.inert) prev.hidden = true;
    out.cancel();
  };
  // Let the first sentence land before revealing the punchline and its backstory.
  const punchline = next.id === 'style' && next.querySelector('h3 span + span');
  const items = next.querySelectorAll(
    punchline
      ? '.copy > :not(h3), h3 > span'
      : ':scope > :is(.moon,.pool-count,.stage,#dial,.actions,.guide,.edition,h2), .lead > *, .copy > *',
  );
  let pause = 0;
  items.forEach((el, i) => {
    if (el === punchline) pause = 520;
    el.animate(
      [
        { opacity: 0, transform: `translateY(${dir * 24}px)` },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { id: 'page', duration: 705, delay: 195 + Math.min(i, 5) * 67 + pause, fill: 'backwards', easing },
    );
  });
  if (next.id === 'interrupted' || next.id === 'failed') replay(next, 360, false);
}
function replay(scene, delay = 0, restart = true) {
  if (motion.matches) return;
  if (restart) river.scene(scene.id);
  const animate = (el, k, options) => {
    el.getAnimations()
      .filter((a) => a.id === 'take')
      .forEach((a) => a.cancel());
    el.animate(k, { ...options, id: 'take', fill: 'backwards' });
  };
  if (scene.id === 'failed') {
    const marks = scene.querySelectorAll('.tick');
    marks.forEach((el, i) =>
      animate(
        el,
        [
          { opacity: 0, scale: '1.85' },
          { opacity: 1, scale: '1' },
        ],
        { duration: 165, delay: delay + (3500 * i) / marks.length },
      ),
    );
  } else {
    animate(
      scene.querySelector('.double span+span'),
      [
        { opacity: 0, transform: 'translateX(-14px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 455, delay: delay + 1060 },
    );
    animate(
      scene.querySelector('s'),
      [{ textDecorationColor: 'transparent' }, { textDecorationColor: '#b74634' }],
      { duration: 260, delay: delay + 480 },
    );
  }
  Score.echo(scene.id === 'failed', delay / 1000);
}
main.addEventListener('click', (event) => {
  const button = event.target.closest('.replay,.flip');
  if (!button) return;
  const section = button.closest('.chapter');
  if (button.classList.contains('flip')) {
    section.innerHTML = humanCut(button.dataset.take === 'b' ? encore : small);
    section.querySelector('.flip').focus({ preventScroll: true });
  }
  replay(section);
});
for (const b of document.querySelectorAll('[data-receipt]'))
  b.onclick = () => {
    workIndex = +b.dataset.receipt;
    river.scene('projects', workIndex);
    Score.drop(workIndex + 1);
    document
      .querySelectorAll('[data-receipt]')
      .forEach((bb, i) => bb.setAttribute('aria-pressed', i === workIndex));
    document.querySelectorAll('.bill').forEach((el, i) => {
      el.hidden = i !== workIndex;
      if (!el.hidden && !motion.matches)
        el.animate(
          [
            { opacity: 0, translate: '0 15px' },
            { opacity: 1, translate: '0 0' },
          ],
          { duration: 505, easing: 'ease-out' },
        );
    });
    fit($('#projects'));
  };
for (const b of document.querySelectorAll('[data-agent]'))
  b.onclick = () => {
    agentIndex = Number(b.dataset.agent);
    document
      .querySelectorAll('[data-agent]')
      .forEach((bb) => bb.setAttribute('aria-pressed', Number(bb.dataset.agent) === agentIndex));
    $('#agent-read').textContent = agentCaption(agentIndex);
    river.scene('agents', agentIndex);
    Score.drop(agentIndex + 2);
  };
$('#next-agent')?.addEventListener('click', () => {
  agentIndex = (agentIndex + 1) % D.agents.length;
  document.querySelector(`[data-agent="${agentIndex}"]`)?.click();
});
$('#pet-wake')?.addEventListener('click', (e) => {
  const awake = e.currentTarget.dataset.awake !== 'true';
  e.currentTarget.dataset.awake = String(awake);
  e.currentTarget.innerHTML = awake ? '它醒了 <span>↺</span>' : '叫醒它 <span>✦</span>';
  $('#pet-read').textContent = awake
    ? '醒了三秒。然后继续发呆。'
    : petMemory?.aside || note('pet', '点一下，它就醒一会儿。');
  river.light(awake);
  Score.drop(6);
});
for (const b of document.querySelectorAll('[data-memory]')) {
  b.onclick = () => {
    const i = Number(b.dataset.memory);
    remembered = i === remembered ? -1 : i;
    const m = story.memories[remembered];
    for (const t of document.querySelectorAll('[data-memory]'))
      t.setAttribute('aria-pressed', Number(t.dataset.memory) === remembered);
    const text = m
      ? `<span class="trace">${safe(m.agent)} · 当天各搭档共 ${nf(D.daily[m.day])} 条消息</span>${safe(m.aside)}`
      : note('questions', '当时你在意的小事，也许比今天的一串数字更值得留住。');
    for (const p of document.querySelectorAll('#questions .lead p,#questions .reflection')) {
      p.innerHTML = text;
      p.setAttribute('aria-live', 'polite');
      if (!motion.matches)
        p.animate(
          [
            { opacity: 0.08, translate: '0 5px' },
            { opacity: 1, translate: 'none' },
          ],
          { duration: 460 },
        );
    }
    river.scene('questions', Math.max(remembered, 0));
    Score.drop(3 + i);
    fit($('#questions'));
  };
}
function lure(e) {
  if (curtain.open || e.target.closest('button,#dial') || !e.isPrimary) return;
  const tap = e.type === 'pointerdown';
  river.point(e.clientX, e.clientY, tap);
  if (tap) Score.drop(Math.floor((e.clientX / innerWidth) * 9));
}
main.addEventListener('pointermove', lure);
main.addEventListener('pointerdown', lure);
