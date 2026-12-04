/* 余温公路 demo — synthesized sound (no audio files).
   Doc §24: wind / rain / sirens / horde outside, a steady engine inside; outside sounds are
   muffled while the hero is inside the bus so the cabin feels protected. Static sound effects
   are short synthesized envelopes. Everything starts on the first user gesture. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U;

  let ctx = null, master = null, outside = null, muffle = null, sfxBus = null, noiseBuf = null;
  const amb = {};
  let muted = false;

  const A = (YW.Audio = {
    get muted() { return muted; },
    get ready() { return !!ctx; },
  });

  function makeNoise() {
    const len = ctx.sampleRate * 2;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; // gentle brown-ish tilt mixed with white
      d[i] = w * 0.6 + last * 3.2;
    }
    return b;
  }
  function noiseSrc() {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    s.loopStart = Math.random(); s.start(0, Math.random() * 1.5);
    return s;
  }
  function filt(type, f, q) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
  const set = (param, v, tc) => param.setTargetAtTime(v, ctx.currentTime, tc || 0.25);

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    noiseBuf = makeNoise();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master = gain(muted ? 0 : 0.9);
    chain(master, comp, ctx.destination);
    muffle = filt('lowpass', 12000, 0.4);
    outside = gain(1);
    chain(outside, muffle, master);
    sfxBus = gain(0.8);
    sfxBus.connect(master);

    // wind
    amb.windG = gain(0);
    chain(noiseSrc(), filt('bandpass', 380, 0.5), amb.windG, outside);
    // rain
    amb.rainG = gain(0);
    chain(noiseSrc(), filt('highpass', 1200), filt('lowpass', 7000), amb.rainG, outside);
    // distant sirens: a sine swept by a slow LFO
    amb.sirenG = gain(0);
    const sir = ctx.createOscillator(); sir.type = 'sine'; sir.frequency.value = 720;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.22;
    const lfoG = gain(170); chain(lfo, lfoG); lfoG.connect(sir.frequency);
    chain(sir, filt('lowpass', 1400), amb.sirenG, outside);
    sir.start(); lfo.start();
    // horde: low throaty noise with tremolo
    amb.hordeG = gain(0);
    const trem = gain(0.6);
    const tl = ctx.createOscillator(); tl.frequency.value = 3.1;
    const tlg = gain(0.4); chain(tl, tlg); tlg.connect(trem.gain); tl.start();
    chain(noiseSrc(), filt('bandpass', 190, 2.2), trem, amb.hordeG, outside);
    // engine: two detuned low oscillators through a lowpass, sits "inside" (not muffled)
    amb.engG = gain(0);
    amb.engF = filt('lowpass', 180, 1.2);
    amb.eng1 = ctx.createOscillator(); amb.eng1.type = 'sawtooth'; amb.eng1.frequency.value = 38;
    amb.eng2 = ctx.createOscillator(); amb.eng2.type = 'square'; amb.eng2.frequency.value = 76.5;
    const e2g = gain(0.35);
    amb.eng1.connect(amb.engF); chain(amb.eng2, e2g, amb.engF);
    chain(amb.engF, amb.engG, master);
    amb.eng1.start(); amb.eng2.start();
    musicG = gain(0);
    chain(musicG, filt('lowpass', 2600, 0.5), master);
    buildScore();
    // cabin hum when the warm lamp is on (very soft)
    amb.humG = gain(0);
    const hum = ctx.createOscillator(); hum.type = 'sine'; hum.frequency.value = 110;
    chain(hum, amb.humG, master); hum.start();
    return true;
  }

  A.unlock = function () {
    if (!ctx) { if (!build()) return; }
    if (ctx.state === 'suspended') ctx.resume();
  };
  A.suspend = function () { if (ctx && ctx.state === 'running') ctx.suspend(); };
  A.resume = function () { if (ctx && ctx.state === 'suspended' && !muted) ctx.resume(); };
  A.setMuted = function (m) {
    muted = !!m;
    YW.Save && YW.Save.pref('muted', muted);
    if (ctx) set(master.gain, muted ? 0 : 0.9, 0.08);
    return muted;
  };
  A.toggle = function () { return A.setMuted(!muted); };
  /* full-screen ads: drop the game's sound without touching the saved mute setting */
  A.duck = function (on) { if (ctx && master) set(master.gain, on || muted ? 0 : 0.9, 0.1); };
  A.setMusic = function (on) {
    musicOn = !!on;
    YW.Save && YW.Save.pref('music', musicOn);
    return musicOn;
  };
  A.toggleMusic = function () { return A.setMusic(!musicOn); };
  Object.defineProperty(A, 'musicOn', { get: () => musicOn });
  let musicOn = true;
  if (YW.Save) { const m = YW.Save.pref('music'); if (m === false) musicOn = false; }
  if (YW.Save) muted = !!YW.Save.pref('muted');

  /* ambient mix follows the scene every frame */
  A.frame = function () {
    if (!ctx || ctx.state !== 'running') return;
    const S = YW.Scene, look = S.look, b = S.bus;
    const paused = YW.Clock.paused;
    const speed = Math.abs(b.speed);   // backing up sounds like driving, not like a negative engine
    const inside = S.hero.space === 'bus';
    set(muffle.frequency, inside ? 850 : 11000, 0.35);
    set(amb.windG.gain, paused ? 0.04 : 0.14 + 0.08 * Math.sin(S.t * 0.27) ** 2 + speed * 0.0005);
    set(amb.rainG.gain, look.rain * 0.3);
    set(amb.sirenG.gain, paused ? 0 : look.sirens * 0.03);
    const H = S.horde;
    const near = H.show > 0.02 ? U.clamp(1 - (b.x - H.x - 250) / 1400, 0, 1) : 0;
    set(amb.hordeG.gain, paused ? 0 : H.show * near * 0.26 + look.farHorde * 0.03);
    const run = b.running ? 1 : 0;
    set(amb.engG.gain, paused ? run * 0.02 : run * (0.05 + speed * 0.00018) + b.shake * 0.03, 0.15);
    const rpm = 38 + speed * 0.09 + b.shake * 8;
    set(amb.eng1.frequency, rpm, 0.2);
    set(amb.eng2.frequency, rpm * 2.01, 0.2);
    set(amb.engF.frequency, 160 + speed * 1.2, 0.3);
    set(amb.humG.gain, inside ? b.lampOn * 0.006 : 0, 0.6);
    const radio = YW.Game.state()?.survival.radio;
    const track = radio?.on && YW.Survival.TRACKS.find((entry) => entry.id === radio.station);
    const radioOn = b.decor.radio > 0.95 && !paused && musicOn && !!track?.notes;
    set(musicG.gain, radioOn ? (inside ? 0.9 : 0.35) : 0, 0.5);
    score(paused, radioOn && inside);
    if (track !== playingTrack) { playingTrack = track; noteI = 0; nextNote = 0; }
    if (radioOn && ctx.currentTime >= nextNote) {
      const pitch = track.notes[noteI++ % track.notes.length];
      if (pitch) {
        const n = mtof(pitch);
        tone(track.voice, n, n, track.step * 1.7, 0.038, 0, musicG);
        tone('sine', n / 2, n / 2, track.step * 2, 0.023, 0, musicG);
      }
      if (track.id === 'road' && noteI % 4 === 1) tone('sine', 115, 58, 0.19, 0.028, 0, musicG);
      nextNote = ctx.currentTime + track.step;
    }
  };
  /* ---------- background score ----------
     A small generative band, synthesized: warm pad, soft bass, a music-box melody that improvises
     over chord tones, and an optional pulse. The mood follows the game (YW.Game.audioMood):
       prep  — slow, a little lonely; gets a heartbeat as the lockdown nears
       road  — faster, with a driving pulse
       tense — parked while the horde closes in: low ostinato and ticking
       warm  — the rainy night in the bus: major chords, slow
     Notes are scheduled ~0.25 s ahead from the frame loop, so tempo stays steady at any frame rate. */
  const MOODS = {
    prep:  { bpm: 66, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], mel: 0.42, pulse: 0, pad: 0.9, bass: 0.7, cut: 1100 },
    road:  { bpm: 84, chords: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]], mel: 0.5, pulse: 1, pad: 0.75, bass: 0.9, cut: 1500 },
    tense: { bpm: 100, chords: [[57, 60, 64], [57, 60, 63], [53, 57, 60], [52, 56, 59]], mel: 0.18, pulse: 1, pad: 0.6, bass: 1, cut: 900, tick: 1 },
    warm:  { bpm: 60, chords: [[48, 52, 55, 59], [45, 48, 52, 55], [53, 57, 60, 64], [55, 59, 62, 65]], mel: 0.55, pulse: 0, pad: 1, bass: 0.6, cut: 1700 },
  };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let scoreG = null, padBus = null, padF = null, melBus = null, pulseBus = null, verb = null;
  let mood = 'prep', want = 'prep', beat = 0, nextBeat = 0, heat = 0;
  function buildScore() {
    scoreG = gain(0);
    scoreG.connect(master);
    // generated hall reverb
    verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir;
    const wet = gain(0.32); chain(verb, wet, scoreG);
    padF = filt('lowpass', 1100, 0.6);
    padBus = gain(0.9); chain(padBus, padF, scoreG); padF.connect(verb);
    melBus = gain(1); melBus.connect(scoreG); melBus.connect(verb);
    pulseBus = gain(0); pulseBus.connect(scoreG);
  }
  function padChord(notes, t, dur, vol) {
    for (const m of notes) for (const det of [-7, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      const g = gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + Math.min(1.4, dur * 0.35));
      g.gain.setValueAtTime(vol, t + dur * 0.8);
      g.gain.linearRampToValueAtTime(0, t + dur + 1.2);
      chain(o, g, padBus); o.start(t); o.stop(t + dur + 1.3);
    }
  }
  function pluck(m, t, vol, len) {
    const f = mtof(m);
    tone('triangle', f, f, len || 1.2, vol, t - ctx.currentTime, melBus);
    tone('sine', f * 2, f * 2, (len || 1.2) * 0.5, vol * 0.25, t - ctx.currentTime, melBus);
  }
  function bassNote(m, t, len, vol) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(m - 12);
    const g = gain(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    chain(o, g, scoreG); o.start(t); o.stop(t + len + 0.05);
  }
  function kick(t, vol) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = gain(0); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    chain(o, g, pulseBus); o.start(t); o.stop(t + 0.3);
  }
  function shaker(t, vol) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const g = gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    chain(s, filt('highpass', 6500), g, pulseBus); s.start(t, Math.random()); s.stop(t + 0.08);
  }
  A._nodes = () => ({ scoreG, amb, master, outside, mood: () => mood });   // debugging / level checks
  let lastMel = 69;
  function score(paused, duck) {
    if (!scoreG) return;
    want = (YW.Game && YW.Game.audioMood && YW.Game.audioMood()) || 'prep';
    const M = MOODS[mood];
    const vol = !musicOn ? 0 : paused ? 0.3 : duck ? 0.3 : 1;
    set(scoreG.gain, vol, 0.8);
    set(pulseBus.gain, M.pulse ? 0.9 : 0, 1.2);
    set(padF.frequency, M.cut, 1.5);
    heat = (YW.Game && YW.Game.audioHeat && YW.Game.audioHeat()) || 0;
    const now = ctx.currentTime;
    if (nextBeat < now) nextBeat = now + 0.05;
    while (nextBeat < now + 0.25) {
      const M = MOODS[mood], t = nextBeat, spb = 60 / M.bpm;
      const bar = Math.floor(beat / 4), inBar = beat % 4;
      // moods change on bar lines so nothing cuts off mid-phrase
      if (inBar === 0 && want !== mood) { mood = want; beat = 0; continue; }
      const ch = M.chords[bar % M.chords.length];
      if (inBar === 0) {
        padChord(ch, t, spb * 4, 0.04 * M.pad);
        bassNote(ch[0], t, spb * (M.pulse ? 1.6 : 3.6), 0.32 * M.bass);
      }
      if (M.pulse) {
        if (inBar === 0 || inBar === 2) kick(t, 0.28);
        if (inBar === 2 || mood === 'tense') bassNote(ch[0], t, spb * 0.9, 0.14 * M.bass);
        shaker(t + spb * 0.5, 0.05); shaker(t, 0.03);
      }
      if (M.tick) { for (let k = 0; k < 2; k++) tone('square', 1760, 1760, 0.03, 0.012, t + k * spb * 0.5 - now, scoreG); }
      // heartbeat when the lockdown is close (prep only)
      if (mood === 'prep' && heat > 0.3 && (inBar === 0 || inBar === 2)) { kick(t, 0.12 * heat); kick(t + 0.22, 0.08 * heat); set(pulseBus.gain, 0.9, 0.5); }
      // melody: chord tones and passing notes an octave up, gently random but stepwise
      for (let half = 0; half < 2; half++) {
        if (Math.random() < M.mel * (half ? 0.55 : 1)) {
          const pool = ch.map((m) => m + 12).concat(ch.map((m) => m + 24)).concat([ch[0] + 14, ch[0] + 19]);
          pool.sort((a, b) => Math.abs(a - lastMel) - Math.abs(b - lastMel));
          const m = pool[Math.floor(Math.random() * Math.min(3, pool.length))];
          lastMel = m;
          pluck(m, t + half * spb * 0.5, mood === 'warm' ? 0.11 : 0.09, mood === 'tense' ? 0.5 : 1.4);
        }
      }
      beat++; nextBeat += spb;
    }
  }

  let noteI = 0, nextNote = 0, musicG = null, playingTrack = null;

  /* ---------- one-shot effects ---------- */
  function tone(type, f0, f1, dur, vol, when, dest) {
    const t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(o, g, dest || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function burst(fType, f, q, dur, vol, when, attack, dest) {
    const t = ctx.currentTime + (when || 0);
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const g = gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(s, filt(fType, f, q), g, dest || sfxBus);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  const FX = {
    tap() { tone('sine', 900, 620, 0.06, 0.05); },
    loot() { [660, 880, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.22, 0.07, i * 0.07)); },
    hammer() { burst('bandpass', 1900 + Math.random() * 600, 1.4, 0.06, 0.16); tone('sine', 150, 70, 0.09, 0.14); },
    saw() { burst('bandpass', 3200, 3, 0.12, 0.06); },
    cough() { burst('lowpass', 420, 0.8, 0.32, 0.35, 0, 0.02); tone('sawtooth', 55, 32, 0.3, 0.08); },
    engineStart() {
      burst('lowpass', 500, 0.8, 0.5, 0.3, 0, 0.02);
      tone('sawtooth', 28, 62, 0.9, 0.12, 0.05);
      tone('square', 56, 120, 0.7, 0.04, 0.05);
    },
    lamp() { tone('sine', 1046, 1046, 1.4, 0.07); tone('sine', 1568, 1568, 1.1, 0.04, 0.08); burst('highpass', 5000, 0.5, 0.04, 0.05); },
    warmth() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 1.3 - i * 0.1, 0.05, i * 0.09)); },
    place() { tone('sine', 220, 110, 0.18, 0.18); burst('lowpass', 800, 0.7, 0.18, 0.12); },
    thunder() { burst('lowpass', 260, 0.7, 2.8, 0.5, 0, 0.12); burst('lowpass', 120, 0.9, 3.4, 0.4, 0.25, 0.4); },
    radio() { burst('bandpass', 2600, 1.2, 0.28, 0.05); },
    water() { for (let i = 0; i < 5; i++) tone('sine', 1300 - i * 60, 380, 0.07, 0.06, i * 0.09); },
    harvest() { burst('bandpass', 3000, 0.8, 0.25, 0.06); [784, 988, 1318].forEach((f, i) => tone('triangle', f, f, 0.3, 0.07, 0.05 + i * 0.08)); },
    alert() { tone('square', 880, 880, 0.14, 0.035); tone('square', 660, 660, 0.18, 0.035, 0.16); },
    horn() { tone('sawtooth', 233, 233, 0.55, 0.05); tone('sawtooth', 294, 294, 0.55, 0.04); },
    door() { tone('sine', 180, 120, 0.12, 0.12); burst('bandpass', 900, 1.5, 0.08, 0.08, 0.04); },
    step() { burst('lowpass', 700, 0.7, 0.05, 0.05); },
    fail() { tone('triangle', 392, 330, 0.4, 0.06); tone('triangle', 311, 262, 0.6, 0.05, 0.18); },
    thunk() { tone('sine', 170, 90, 0.12, 0.16); burst('lowpass', 600, 0.8, 0.08, 0.1); },
    open() { burst('bandpass', 700, 2.5, 0.22, 0.08, 0, 0.03); tone('triangle', 260, 380, 0.16, 0.05, 0.02); },
    page() { burst('bandpass', 2200, 0.8, 0.27, 0.09, 0, 0.04); },
    simmer() { burst('highpass', 1400, 0.7, 1.65, 0.09, 0, 0.25); },
    shower() { burst('highpass', 2000, 0.7, 1.85, 0.14, 0, 0.2); },
    crossbow() { tone('triangle', 270, 69, 0.18, 0.19); burst('bandpass', 1400, 1.5, 0.13, 0.17); },
    // the dog: two short barks (a rough falling tone with a puff of breath)
    bark() { [0, 0.2].forEach((w) => { tone('sawtooth', 560, 330, 0.1, 0.07, w); tone('square', 280, 180, 0.08, 0.03, w); burst('bandpass', 1100, 1.4, 0.08, 0.08, w); }); },
    boltHit() { burst('lowpass', 580, 0.9, 0.18, 0.2, 0.09); },
    // baseball bat: an airy whoosh on the swing, then a hard wooden crack with a low body thump
    gunshot() { burst('bandpass', 2600, 0.7, 0.06, 0.4); burst('lowpass', 380, 0.7, 0.28, 0.3, 0.01); tone('sine', 130, 45, 0.2, 0.22); },
    // submachine gun: a quick three-round burst
    burst3() { [0, 0.075, 0.15].forEach((w) => { burst('bandpass', 2600, 0.7, 0.05, 0.32, w); burst('lowpass', 380, 0.7, 0.2, 0.24, w + 0.01); tone('sine', 130, 45, 0.16, 0.18, w); }); },
    whoosh() { burst('bandpass', 900, 0.9, 0.16, 0.09, 0, 0.06); burst('bandpass', 1800, 1.2, 0.1, 0.05, 0.05, 0.04); },
    batHit() { burst('bandpass', 1500, 2.2, 0.05, 0.3); tone('triangle', 520, 300, 0.06, 0.12); tone('sine', 140, 60, 0.16, 0.22, 0.01); burst('lowpass', 500, 0.8, 0.12, 0.14, 0.02); },
    pop(r) { const f = 620 * (r || 1); tone('triangle', f, f * 1.5, 0.09, 0.08); tone('sine', f * 2, f * 2, 0.06, 0.03, 0.02); },
    tick(r) { const f = 1180 * (r || 1); tone('sine', f, f, 0.12, 0.06); tone('triangle', f * 1.5, f * 1.5, 0.08, 0.025, 0.03); },
    finish() { [392, 523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 1.6 - i * 0.15, 0.05, i * 0.14)); },
  };
  const lastAt = {};
  A.sfx = function (name, rate) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const f = FX[name];
    if (!f) return;
    // rate-limit identical sounds so rapid bursts don't smear into noise (≥ 40 ms apart)
    const now = ctx.currentTime;
    if (lastAt[name] && now - lastAt[name] < 0.04) return;
    lastAt[name] = now;
    // ±5% random pitch on frequent sounds keeps them from sounding mechanical
    const r = (rate || 1) * (0.95 + Math.random() * 0.1);
    try { f(r); } catch (e) { /* audio errors must never break the game */ }
  };
})();
