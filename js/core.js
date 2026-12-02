/* 余温公路 demo — core helpers: math, easing, rng, color, tweens on a pausable clock. */
(function () {
  'use strict';
  const YW = (window.YW = window.YW || {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
  const smooth = (t) => t * t * (3 - 2 * t);
  const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
  const TAU = Math.PI * 2;

  const Ease = {
    linear: (t) => t,
    inQuad: (t) => t * t,
    outQuad: (t) => 1 - (1 - t) * (1 - t),
    inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    inCubic: (t) => t * t * t,
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outQuint: (t) => 1 - Math.pow(1 - t, 5),
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outBack: (t) => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outBackBig: (t) => {
      const c1 = 2.6, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outElastic: (t) => {
      if (t === 0 || t === 1) return t;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    },
    outBounce: (t) => {
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
  };

  /* mulberry32 — deterministic art generation */
  function rng(seed) {
    let a = seed >>> 0;
    const r = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.range = (a2, b2) => a2 + (b2 - a2) * r();
    r.int = (a2, b2) => Math.floor(a2 + (b2 - a2 + 1) * r());
    r.pick = (arr) => arr[Math.floor(r() * arr.length)];
    r.chance = (p) => r() < p;
    return r;
  }

  /* smooth 1D value noise, periodic over `period` samples so strips tile */
  function noise1D(seed, period) {
    const r = rng(seed);
    const vals = Array.from({ length: period }, () => r());
    return (x) => {
      const i = Math.floor(x), f = x - i;
      const a = vals[((i % period) + period) % period];
      const b = vals[(((i + 1) % period) + period) % period];
      return lerp(a, b, smooth(f));
    };
  }

  /* colors: work in [r,g,b] arrays */
  const _hexCache = new Map();
  function hex(h) {
    let c = _hexCache.get(h);
    if (c) return c;
    let s = h.replace('#', '');
    if (s.length === 3) s = s.split('').map((x) => x + x).join('');
    c = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    _hexCache.set(h, c);
    return c;
  }
  const toRGB = (c) => (typeof c === 'string' ? hex(c) : c);
  function mix(a, b, t) {
    const A = toRGB(a), B = toRGB(b);
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  }
  function css(c, alpha) {
    const C = toRGB(c);
    const r = Math.round(C[0]), g = Math.round(C[1]), b = Math.round(C[2]);
    return alpha === undefined || alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }
  const mul = (c, k) => { const C = toRGB(c); return [C[0] * k, C[1] * k, C[2] * k]; };
  /* sample a keyframed palette: stops = [[t, color], ...] */
  function ramp(stops, t) {
    if (t <= stops[0][0]) return toRGB(stops[0][1]);
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const k = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
        return mix(stops[i - 1][1], stops[i][1], smooth(k));
      }
    }
    return toRGB(stops[stops.length - 1][1]);
  }

  /* ---------- clock + tweens ---------- */
  const Clock = {
    t: 0,          // game time (pausable)
    real: 0,       // real time
    // paused = the game's own pause (menus, offers) OR any full-screen hold (ads, shop) still open.
    // Holds stack, so an ad that ends after the offer that opened it can't leave the game frozen.
    _paused: false,
    holds: 0,
    get paused() { return this._paused || this.holds > 0; },
    set paused(v) { this._paused = !!v; },
    hold() { this.holds++; },
    release() { this.holds = Math.max(0, this.holds - 1); },
    list: [],
    update(dt, realDt) {
      this.real += realDt;
      if (this.paused) return;
      this.t += dt;
      const list = this.list;
      for (let i = 0; i < list.length; i++) {
        const tw = list[i];
        if (tw.dead) continue;
        if (tw.delay > 0) { tw.delay -= dt; if (tw.delay > 0) continue; }
        if (!tw.started) { tw.started = true; tw.start && tw.start(); }
        tw.t += dt;
        const k = tw.dur <= 0 ? 1 : Math.min(1, tw.t / tw.dur);
        tw.step && tw.step(tw.ease(k), k);
        if (k >= 1) { tw.dead = true; tw.resolve && tw.resolve(); }
      }
      if (list.length > 64) this.list = list.filter((tw) => !tw.dead);
      else for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
    },
    add(tw) {
      tw.t = 0; tw.delay = tw.delay || 0; tw.ease = tw.ease || Ease.outCubic;
      this.list.push(tw);
      return tw;
    },
    clear() { this.list.length = 0; },
  };

  function tween(target, to, dur, ease, delay) {
    return new Promise((resolve) => {
      let from = null;
      Clock.add({
        dur, ease: ease || Ease.outCubic, delay: delay || 0,
        start() { from = {}; for (const k in to) from[k] = target[k]; },
        step(e) { for (const k in to) target[k] = from[k] + (to[k] - from[k]) * e; },
        resolve,
      });
    });
  }
  /* run fn(e, k) over dur seconds */
  function animate(dur, fn, ease, delay) {
    return new Promise((resolve) => Clock.add({ dur, ease: ease || Ease.linear, delay: delay || 0, step: fn, resolve }));
  }
  function wait(sec) {
    return new Promise((resolve) => Clock.add({ dur: sec, ease: Ease.linear, resolve }));
  }

  YW.U = { clamp, lerp, invLerp, smooth, damp, TAU, Ease, rng, noise1D, hex, mix, css, mul, ramp, toRGB };
  YW.Clock = Clock;
  YW.tween = tween;
  YW.animate = animate;
  YW.wait = wait;
})();
