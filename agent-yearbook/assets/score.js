// Original 8-bar miniatures. Pitch is MIDI; -1 is a rest. Shared harmony keeps transitions consonant.
const Score = (() => {
  const library = {
    postmark: [
      '水面初晴',
      72,
      [76, -1, 79, 84, 81, -1, 79, -1, 76, -1, 74, 69, 72, -1, -1, -1],
      [0, 3, 1, 2],
      0.2,
    ],
    walk: [
      '鱼过午时',
      91,
      [72, 76, 79, -1, 81, 79, 76, 74, 72, -1, 76, 79, 74, -1, 71, -1],
      [0, 1, 2, 3],
      0.45,
    ],
    signal: [
      '一声，另一声',
      102,
      [79, 76, 72, 76, 79, -1, 84, 81, 79, 74, 76, 79, 76, -1, -1, 74],
      [1, 2, 0, 3],
      0.62,
    ],
    moon: [
      '池月',
      63,
      [76, -1, -1, 74, 72, -1, 69, -1, 71, -1, -1, 74, 72, -1, -1, -1],
      [1, 3, 0, 2],
      0.12,
    ],
    sunrise: [
      '明天见',
      69,
      [72, -1, 74, 76, 79, -1, -1, 81, 86, -1, 84, 79, 76, -1, -1, -1],
      [3, 1, 2, 0],
      0.16,
    ],
  };
  const voicings = {
    postmark: [0.019, 5.8, 0.025, 0.043],
    walk: [0.012, 4.2, 0.021, 0.058],
    signal: [0.009, 3.8, 0.045, 0.023],
    moon: [0.063, 7.5, 0.008, 0.026],
    sunrise: [0.046, 6.9, 0.019, 0.045],
  };
  const chords = [
    [48, 55, 64, 69],
    [45, 52, 60, 67],
    [43, 50, 57, 62],
    [38, 45, 57, 64],
  ];
  let lastDrop = -1,
    context,
    bus,
    room,
    track,
    clock,
    muted = false,
    running = false;
  function init() {
    context = new (window.AudioContext || window.webkitAudioContext)();
    bus = context.createGain();
    bus.gain.value = 0.36;
    const guard = context.createDynamicsCompressor();
    guard.threshold.value = -13;
    guard.ratio.value = 5;
    bus.connect(guard);
    guard.connect(context.destination);
    // A short, filtered echo is mixed behind the notes, not a sample or a remote stream.
    room = context.createDelay();
    room.delayTime.value = 0.365;
    const tail = context.createGain();
    tail.gain.value = 0.22;
    const soften = context.createBiquadFilter();
    soften.frequency.value = 2250;
    room.connect(soften);
    soften.connect(tail);
    tail.connect(room);
    tail.connect(bus);
  }
  function note(out, n, time, duration, volume, timbre = 'sine', attack = 0.019) {
    if (n < 0) return;
    const osc = context.createOscillator(),
      env = context.createGain();
    osc.type = timbre;
    osc.frequency.value = 440 * 2 ** ((n - 69) / 12);
    env.gain.setValueAtTime(0.00001, time);
    env.gain.exponentialRampToValueAtTime(volume, time + attack);
    env.gain.exponentialRampToValueAtTime(0.00001, time + duration);
    osc.connect(env);
    env.connect(out);
    osc.start(time);
    osc.stop(time + duration + 0.01);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }
  function tick() {
    if (!track || !running || document.hidden) return;
    const { id, out } = track,
      [, bpm, melody, order, beat] = library[id],
      dt = 30 / bpm;
    if (track.at < context.currentTime - 0.15) track.at = context.currentTime + 0.04;
    while (track.at < context.currentTime + 0.18) {
      let i = track.step++,
        t = track.at,
        bar = Math.floor(i / 8) % 8,
        step = i % 8,
        chord = chords[order[bar % 4]];
      if (step === 0) {
        chord.forEach((n, j) => note(out, n, t + j * 0.047, dt * 12, 0.066, 'sine', 0.18));
        note(out, chord[0] - 12, t, dt * 8, 0.14, 'sine', 0.05);
      }
      const phase = Math.floor(i / 16) % 4;
      let n = melody[(i + (phase === 2 ? 4 : 0)) % 16];
      if (n > 0 && phase === 1 && step % 3 === 0) n = chord[2] + 12;
      if (phase === 3 && step > 4) n = -1;
      if (n > 0) {
        // Different attacks and octave voicings keep the five cues distinct without changing key.
        const [attack, ring, bright, body] = voicings[id];
        note(out, n, t, dt * ring, 0.108, 'sine', attack);
        note(out, n + 12, t, dt * 1.8, bright, 'sine', 0.009);
        note(out, n - 12, t, dt * 3.6, body, 'triangle');
        if (step === 0 || step === 3) note(out, n + 19, t + 0.008, 0.29, 0.014, 'sine', 0.003);
      }
      if (step % 2 === 1) note(out, chord[(step >> 1) % 4] + 12, t + 0.02, dt * 2.8, beat * 0.08);
      if (beat > 0.3 && step % 4 === 0) note(out, chord[0] - 12, t, 0.18, beat * 0.13, 'triangle');
      track.at += dt;
    }
  }
  function change(id) {
    if (!running || !context || track?.id === id) return;
    const now = context.currentTime;
    if (track) {
      const prev = track.out;
      if (prev.gain.cancelAndHoldAtTime) prev.gain.cancelAndHoldAtTime(now);
      else prev.gain.cancelScheduledValues(now);
      prev.gain.setTargetAtTime(0.0001, now, 0.38);
      setTimeout(() => prev.disconnect(), 2800);
    }
    const out = context.createGain();
    out.connect(bus);
    out.connect(room);
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(1, now + 1.18);
    track = { id, out, step: 0, at: now + 0.04 };
    tick();
  }
  async function play(id) {
    if (muted) return false;
    try {
      if (!context) init();
      await context.resume();
      if (muted) return false;
      running = true;
      bus.gain.setTargetAtTime(0.36, context.currentTime, 0.06);
      change(id);
      if (!clock) clock = setInterval(tick, 70);
      return true;
    } catch {
      running = false;
      return false;
    }
  }
  function pause() {
    muted = true;
    running = false;
    clearInterval(clock);
    clock = 0;
    if (context) {
      bus.gain.setTargetAtTime(0.00001, context.currentTime, 0.052);
      setTimeout(() => {
        if (!running) context.suspend().catch(() => {});
      }, 320);
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!context || !running) return;
    (document.hidden ? context.suspend() : context.resume()).catch(() => {});
  });
  return {
    drop(index) {
      if (!running || !context || !track || muted || context.currentTime - lastDrop < 0.155) return;
      lastDrop = context.currentTime;
      const pitch = [72, 74, 76, 79, 81, 84, 86, 88, 91][index % 9];
      note(track.out, pitch, lastDrop + 0.008, 1.36, 0.096, 'sine', 0.007);
      note(track.out, pitch + 12, lastDrop + 0.013, 0.33, 0.025, 'sine', 0.005);
    },
    echo(machine, delay = 0) {
      if (!running || !context || muted) return;
      // A skipped beat, not spoken dialogue; respect both mute and the current score.
      const time = context.currentTime + 0.05 + delay;
      (machine
        ? [
            [0, 53],
            [0.42, 53],
            [0.84, 53],
            [2.99, 65],
            [3.28, 72],
          ]
        : [
            [0, 76],
            [0.19, 79],
            [1.12, 76],
            [1.31, 79],
            [1.58, 84],
          ]
      ).forEach(([t, pitch]) => note(track.out, pitch, time + t, 0.73, 0.124, 'sine'));
    },
    play,
    pause,
    change,
    unmute: () => {
      muted = false;
    },
    active: () => running,
    muted: () => muted,
    rename(map) {
      if (!map) return;
      for (const [k, v] of Object.entries(map)) if (library[k] && v) library[k][0] = v;
    },
    name: (id) => library[id][0],
  };
})();
