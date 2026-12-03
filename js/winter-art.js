/* 第六章 · 雪线下的家 — the valley on the main canvas.
   Everything is painted by Codex (assets/winter/*, assets/winter-valley.webp) and drawn at ONE scale:
   world units match the road scenes (the bus is ~545 units long, the hero ~67 tall), so the bus,
   the hero, the dog and the houses keep the proportions they have everywhere else. The valley is
   wider than the screen and the camera follows the hero. */
(function () {
  'use strict';
  const YW = window.YW, { Art, U } = YW;
  const { clamp, lerp, damp } = U;

  const load = (src) => { const img = new Image(); img.src = src; return img; };
  const ok = (img) => img && img.complete && img.naturalWidth > 0;
  const bg = load('assets/winter-valley.webp');
  // sprite: file, width in world units, foot offset (fraction of the picture height below the ground line)
  const SPR = {};
  const sprite = (id, w, foot = 0.02) => { SPR[id] = { img: load(`assets/winter/${id}.webp`), w, foot }; };
  sprite('shelter', 340); sprite('cabin', 420); sprite('brick', 560); sprite('brick2', 740);
  sprite('garden1', 175); sprite('garden2', 185); sprite('pond1', 215); sprite('pond2', 225);
  sprite('fence1', 150); sprite('fence2', 150); sprite('logs', 150); sprite('firering', 110); sprite('kiln', 250);
  for (const id of ['he', 'xu', 'lan']) SPR[id] = { img: load(`assets/winter/${id}.webp`), h: 1.02, foot: 0.01 };

  const HOUSES = [null, 'shelter', 'cabin', 'brick', 'brick2'];
  const CHIMNEY = { cabin: 0.19, brick: 0.21, brick2: -0.38 };   // chimney x on each painted house, as a fraction of its width
  // where things stand, as a fraction of the valley width (the painted plate)
  const X = { forest: 0.045, bus: 0.17, kiln: 0.29, guest: 0.355, house: 0.49, fire: 0.585, garden: 0.665, pond: 0.775, fence: 0.86, stream: 0.935, claim: 0.49 };
  const FENCE = [0.385, 0.875];

  /* ---- code-drawn stand-ins (the first Codex pass), used only until the painted sprites load ---- */
  const outline = '#3f4b4c';
  const rr = (g, x, y, w, h, r, fill, edge = outline) => {
    g.beginPath();
    Art.rr(g, x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 1.8; g.stroke(); }
  };
  function poly(g, ps, fill, edge = outline, width = 2) {
    g.beginPath();
    ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = width; g.stroke(); }
  }
  function oval(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill();
  }
  function line(g, ps, c, w = 2) {
    g.beginPath();
    ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.strokeStyle = c; g.lineWidth = w;
    g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  }
  const snow = '#dfe9ea';
  const glint = '#faf4d6';

  function glowOld(g, x, y, r, color, alpha) {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha *= alpha;
    const p = g.createRadialGradient(x, y, 0, x, y, r);
    p.addColorStop(0, color); p.addColorStop(1, 'rgba(255,171,89,0)');
    g.fillStyle = p; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  function windowFrame(g, x, y, heat, decorated) {
    const fill = heat ? Art.vgrad(g, y, y + 39, '#ffedb8', '#de8c42') : Art.vgrad(g, y, y + 39, '#879da0', '#526a73');
    rr(g, x - 3, y - 3, 49, 46, 3, '#74604e');
    rr(g, x, y, 43, 39, 2, fill);
    line(g, [[x + 20, y], [x + 20, y + 38]], '#765b4b', 2.7);
    line(g, [[x, y + 19], [x + 42, y + 19]], '#765b4b', 2.7);
    if (decorated) {
      poly(g, [[x + 2, y + 3], [x + 14, y + 3], [x + 10, y + 27], [x + 2, y + 30]], '#aa5346', null);
      poly(g, [[x + 29, y + 3], [x + 41, y + 3], [x + 41, y + 30], [x + 34, y + 27]], '#aa5346', null);
    }
    rr(g, x - 5, y + 39, 53, 7, 2, snow, '#8d9da1');
  }
  function roof(g, left, right, y, peak, color) {
    const center = (left + right) / 2;
    poly(g, [[left - 15, y], [center, peak], [right + 15, y], [right + 8, y + 12], [center, peak + 14],
      [left - 9, y + 12]], color);
    line(g, [[left - 14, y - 1], [center, peak - 3], [right + 14, y - 1]], '#93a6a9', 11);
    line(g, [[left - 14, y - 3], [center, peak - 5], [right + 12, y - 3]], snow, 8);
    line(g, [[left - 9, y + 6], [center, peak + 9], [right + 9, y + 6]], '#e0b68c', 2);
  }
  function garland(g, x, y, width, t) {
    const sag = 11;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + width / 2, y + sag * 2, x + width, y);
    g.strokeStyle = '#6b5747'; g.lineWidth = 1.6; g.stroke();
    for (let i = 0; i < 9; i++) {
      const q = i / 8, px = x + q * width, py = y + Math.sin(q * Math.PI) * sag;
      glowOld(g, px, py + 2, 12, '#ffc87b', 0.25 + 0.22 * Math.sin(t * 3 + i));
      oval(g, px, py + 2, 3, 3.5, i % 3 === 1 ? '#fdd59c' : '#ffae68');
    }
  }
  function cabin(g, home, t, decor, night) {
    const tier = home.house;
    oval(g, 1, 3, tier >= 4 ? 167 : tier === 1 ? 80 : 117, 17, 'rgba(48,70,75,.24)');
    if (!tier) {
      poly(g, [[-72, 2], [-38, -28], [39, -27], [74, 0], [32, 13], [-34, 12]], '#bbbfb5', '#829694', 1.3);
      line(g, [[-51, 2], [-25, -18], [27, -18], [55, 2]], '#e2e9e6', 2);
      for (const x of [-64, 57]) rr(g, x, -14, 7, 17, 2, '#927b60');
      return;
    }
    if (tier === 1) {
      rr(g, -67, -66, 135, 67, 4, '#887160');
      poly(g, [[-62, -58], [-6, -88], [50, -58], [54, -1], [-61, -1]], '#b99873');
      rr(g, -39, -45, 57, 44, 3, Art.vgrad(g, -45, 0, '#594b3e', '#897262'));
      rr(g, -45, -14, 50, 8, 3, '#e3c5a1');
      line(g, [[-66, 0], [-66, -68]], '#bc9a71', 6);
      line(g, [[66, 0], [66, -69]], '#bc9a71', 6);
      roof(g, -67, 68, -63, -101, '#698e82');
      if (decor) garland(g, -60, -52, 118, t);
      return;
    }
    const w = tier >= 4 ? 275 : tier === 3 ? 214 : 183;
    const height = tier >= 3 ? 116 : 103;
    const x = -w / 2, right = w / 2;
    const mainLeft = tier === 4 ? x + 65 : x;
    const top = -height, peak = top - (tier >= 3 ? 57 : 45);
    const brick = tier >= 3;
    rr(g, x, top, w, height, 3, Art.vgrad(g, top, 0, brick ? '#bd8b75' : '#b4956f', brick ? '#936653' : '#816448'));
    for (let y = top + 10; y < -6; y += brick ? 15 : 13) {
      line(g, [[x + 1, y], [right - 1, y]], brick ? '#dfb4a0' : '#826a52', brick ? 1.1 : 1.8);
      if (brick) for (let xx = x + 15 + (Math.round(y / 15) % 2 ? 9 : 0); xx < right - 3; xx += 24) {
        line(g, [[xx, y], [xx, y + 13]], '#d6ae98', 1);
      }
    }
    rr(g, x - 4, -12, w + 8, 15, 3, '#79878a');
    for (let xx = x + 8; xx < right - 1; xx += 22) line(g, [[xx, -10], [xx + 2, 0]], '#52636a', 1);
    const doorX = tier === 4 ? -32 : -23;
    rr(g, doorX, -83, 42, 72, [9, 9, 2, 2], '#51716d');
    rr(g, doorX + 7, -73, 24, 22, 3, home.fire ? '#e8b579' : '#899f9d');
    oval(g, doorX + 32, -35, 2.5, 2.5, '#e6bc69');
    rr(g, doorX - 5, -10, 52, 10, 2, snow, '#a6b9b9');
    const heat = home.fire > 0;
    windowFrame(g, right - 59, top + 28, heat, decor);
    if (tier >= 3) windowFrame(g, x + 16, top + 28, heat, decor);
    if (tier === 4) {
      windowFrame(g, x + 76, top + 28, heat, decor);
      roof(g, x - 4, mainLeft + 11, top + 9, top - 24, '#5b777f');
    }
    const chimney = right - 25;
    rr(g, chimney, peak - 12, 19, 48, 3, brick ? '#855f54' : '#6d6864');
    rr(g, chimney - 3, peak - 14, 25, 6, 2, snow, '#819398');
    roof(g, mainLeft, right, top + 1, peak, brick ? '#53737b' : '#627f73');
    poly(g, [[mainLeft + 5, top + 4], [(mainLeft + right) / 2, peak + 15], [right - 5, top + 4]], brick ? '#8f6858' : '#9b7d5f', null);
    oval(g, (mainLeft + right) / 2, peak + 32, 10, 10, heat ? '#e5a86a' : '#7d9695');
    if (heat) {
      for (let i = 0; i < 7; i++) {
        const q = (t * 0.49 + i / 7) % 1;
        oval(g, chimney + 8 - q * 51, peak - 17 - q * 67, 6 + q * 14, 4 + q * 8,
          'rgba(197,211,217,' + (1 - q) * 0.55 + ')');
      }
      glowOld(g, right - 37, top + 50, 67, '#ffb669', 0.16 + night * 0.25);
    }
    if (decor) {
      garland(g, mainLeft + 7, top + 13, right - mainLeft - 14, t);
      oval(g, doorX + 21, -49, 10, 9, '#486e59'); oval(g, doorX + 21, -49, 6, 5, '#52716a');
      for (let i = 0; i < 3; i++) oval(g, doorX + 17 + i * 4, -43, 2, 2, '#d68b67');
    }
  }
  function fence(g, tier) {
    if (!tier) return;
    const iron = tier === 2, width = 410, left = -width / 2;
    for (const y of [-33, -12]) line(g, [[left, y], [width / 2, y]], iron ? '#485b64' : '#9f876b', iron ? 4 : 8);
    for (let x = left; x <= width / 2; x += 20) {
      poly(g, [[x - 4, -1], [x - 4, -44], [x, -51], [x + 4, -44], [x + 4, -1]], iron ? '#627580' : '#b19674', iron ? '#40515a' : '#76644d', 1.3);
      line(g, [[x - 3, -44], [x, -49], [x + 3, -44]], snow, 2.3);
    }
  }
  function logPile(g) {
    oval(g, 0, 2, 54, 10, '#a6b6b9');
    for (const [x, y] of [[-36, -10], [-11, -9], [14, -8], [-27, -27], [-2, -26]]) {
      rr(g, x, y - 7, 50, 14, 7, '#806a54');
      oval(g, x + 44, y, 7, 6, '#caad87');
      oval(g, x + 44, y, 3, 3, '#917757');
      line(g, [[x + 3, y - 6], [x + 30, y - 7]], snow, 4);
    }
  }
  function stones(g, cx = 0, width = 78) {
    for (let i = 0; i < 6; i++) {
      const x = cx + (i / 5 - 0.5) * width;
      const w = 10 + seed(i + 28) * 10;
      poly(g, [[x - w, 0], [x - w + 5, -14], [x, -19], [x + w - 4, -12], [x + w, 1]], i % 2 ? '#94a6ac' : '#7d9299', '#677e83', 1.3);
      line(g, [[x - w + 5, -14], [x, -19], [x + w - 4, -12]], snow, 3);
    }
  }
  function kiln(g) {
    oval(g, 0, 2, 64, 11, '#8da2a8');
    poly(g, [[-55, 0], [-55, -37], [-44, -63], [-25, -74], [30, -74], [48, -57], [54, -29], [56, 0]], '#aa7965');
    rr(g, -29, -48, 57, 47, [20, 20, 2, 2], '#4f514e', '#78594d');
    for (const y of [-64, -53, -36, -18]) line(g, [[-48, y], [-31, y]], '#c69e88', 1.5);
    line(g, [[-49, -60], [-28, -73], [31, -75], [49, -57]], snow, 7);
    rr(g, 43, -16, 20, 14, 2, '#a36c5a');
    rr(g, 55, -5, 23, 8, 2, '#bf886e');
  }
  function garden(g, home) {
    if (!home.garden) { stones(g, 0, 42); return; }
    poly(g, [[-65, 3], [-42, -29], [61, -29], [74, 3], [69, 14], [-65, 14]], '#8c7459');
    poly(g, [[-59, 2], [-39, -24], [57, -24], [68, 2]], '#514d42', '#caa77d', 2.9);
    for (const y of [-14, -5]) line(g, [[-43, y], [57, y]], '#766455', 2);
    if (home.crop >= 0) for (let i = 0; i < 11; i++) {
      const x = (i % 6 - 2.6) * 17 + (i < 6 ? 0 : 7), y = i < 6 ? -13 : 1;
      const h = 6 + home.crop * 5 + seed(i + 7) * 4;
      line(g, [[x, y], [x, y - h]], '#697e4b', 1.7);
      oval(g, x - 3, y - h + 3, 5, 2.7, i % 2 ? '#819a63' : '#adc084');
      if (home.crop) oval(g, x + 4, y - h + 2, 6, 2.7, '#638a58');
    }
    if (home.garden > 1) {
      poly(g, [[-62, 1], [-43, -44], [58, -44], [68, 1]], 'rgba(138,188,189,.25)', '#79a7a6', 2);
      for (const x of [-43, -8, 24, 57]) line(g, [[x, -43], [x + 1, 1]], '#b0d3d1', 2);
    }
  }
  function pond(g, home, t) {
    if (!home.pond) { oval(g, 0, -3, 59, 14, '#a0b8be'); return; }
    oval(g, 0, 2, 78, 24, '#778a8c');
    oval(g, 0, -2, 68, 21, home.ice ? '#cedfdf' : Art.vgrad(g, -22, 19, '#93bdc1', '#4e7c89'));
    for (let i = 0; i < 8; i++) {
      const x = -65 + i * 19;
      oval(g, x, i % 2 ? 15 : 13, 13, 6, i % 2 ? '#a3b5b6' : '#bdcbca');
    }
    if (home.ice) line(g, [[-54, -5], [-13, 3], [4, -5], [23, 5], [44, -2]], '#a9c0c7', 1.5);
    else {
      const wave = (t * 0.7) % 1;
      oval(g, Math.sin(t * 0.4) * 27, -4, 4 + 12 * wave, 1.5 + wave * 1.7, 'rgba(211,237,231,' + (1 - wave) * 0.7 + ')');
      if (home.fish > 0) for (let i = 0; i <= home.fish; i++) {
        const x = Math.sin(t + i * 2) * 41;
        oval(g, x, -3 + i * 4, 7 + home.fish, 2.7, '#45616c');
        poly(g, [[x - 4, -3 + i * 4], [x - 11, -6 + i * 4], [x - 11, i * 4]], '#45616c', null);
      }
    }
    if (home.pond > 1) {
      rr(g, -66, -62, 6, 58, 2, '#947260');
      rr(g, 65, -62, 6, 58, 2, '#947260');
      poly(g, [[-73, -58], [0, -81], [75, -60], [66, -52], [-66, -51]], '#718f90');
      line(g, [[-72, -59], [0, -81], [73, -59]], snow, 5);
    }
  }
  function fireplace(g, t, bundles, night) {
    stones(g, 0, 61);
    line(g, [[-15, -4], [15, -11]], '#744e39', 6);
    line(g, [[-11, -14], [13, -4]], '#8c694c', 5);
    if (!bundles) return;
    const f = Math.sin(t * 12) * 4, h = 32 + bundles * 5 + f;
    glowOld(g, 0, -18, 96 + bundles * 12, '#ff9d50', 0.22 + 0.37 * night);
    poly(g, [[-18, -10], [-19, -24], [-9, -23], [-5, -h], [5, -h + 14], [13, -h + 7],
      [19, -24], [16, -10], [0, -6]], '#e48a42', null);
    poly(g, [[-10, -11], [-7, -23], [1, -h + 12], [9, -26], [11, -13], [1, -9]], '#ffdc83', null);
    for (let i = 0; i < 7; i++) {
      const q = (t * 0.82 + i * 0.141) % 1;
      oval(g, (seed(i + 43) - 0.5) * 31 + q * 17, -23 - q * 65, 2 - q, 2 - q,
        'rgba(255,199,117,' + (1 - q) * 0.84 + ')');
    }
  }
  function villager(g, who, t, walking) {
    const sway = walking ? Math.sin(t * 8) * 5 : 0;
    oval(g, 0, 2, 17, 4, 'rgba(32,51,60,.18)');
    line(g, [[-6, -22], [-8 - sway, -4], [-13 - sway, -3]], '#485255', 6);
    line(g, [[7, -23], [8 + sway, -5], [14 + sway, -4]], '#526365', 6);
    rr(g, -15, -55, 31, 34, [10, 10, 6, 6], who.color);
    oval(g, 0, -64, 12, 13, '#dcb79b');
    rr(g, -13, -78, 25, 13, [8, 8, 2, 2], who.color);
    line(g, [[-13, -65], [12, -65]], '#d0d8cc', 3);
    rr(g, -13, -54, 24, 7, 3, '#c9a16e');
    oval(g, 5, -62, 1.3, 1.2, '#56483d');
  }
  const FB = 1.8;   // stand-in units → world units
  const FALLBACK = {
    shelter: (g, h, t, d, n) => cabin(g, { ...h, house: 1 }, t, d, n), cabin: (g, h, t, d, n) => cabin(g, { ...h, house: 2 }, t, d, n),
    brick: (g, h, t, d, n) => cabin(g, { ...h, house: 3 }, t, d, n), brick2: (g, h, t, d, n) => cabin(g, { ...h, house: 4 }, t, d, n),
    garden1: (g, h) => garden(g, { ...h, garden: 1 }), garden2: (g, h) => garden(g, { ...h, garden: 2 }),
    pond1: (g, h, t) => pond(g, { ...h, pond: 1 }, t), pond2: (g, h, t) => pond(g, { ...h, pond: 2 }, t),
    logs: (g) => logPile(g), kiln: (g) => kiln(g), firering: (g) => fireplace(g, 0, 0, 0),
    fence1: (g) => fenceSeg(g, 1), fence2: (g) => fenceSeg(g, 2),
    he: (g, h, t) => villager(g, { color: '#7d9869' }, t, false), xu: (g, h, t) => villager(g, { color: '#a7765a' }, t, false),
    lan: (g, h, t) => villager(g, { color: '#718b9f' }, t, false),
  };
  const FALLBACK_K = { he: 0.85, xu: 0.85, lan: 0.85 };   // villagers are sized against the hero, not FB
  // one fence panel, as wide as the painted segment (150 world units)
  function fenceSeg(g, tier) {
    const iron = tier === 2, half = 150 / FB / 2;
    for (const y of [-33, -12]) line(g, [[-half, y], [half, y]], iron ? '#485b64' : '#9f876b', iron ? 4 : 8);
    for (let x = -half + 6; x <= half; x += 20) {
      poly(g, [[x - 4, -1], [x - 4, -44], [x, -51], [x + 4, -44], [x + 4, -1]], iron ? '#627580' : '#b19674', iron ? '#40515a' : '#76644d', 1.3);
      line(g, [[x - 3, -44], [x, -49], [x + 3, -44]], snow, 2.3);
    }
  }
  let cur = { home: {}, t: 0, decor: false, night: 0 };
  const FALLBACK_H = { shelter: 101, cabin: 148, brick: 173, brick2: 173 };

  const W = (YW.WinterArt = {});
  let cam = { x: 0, ready: false };
  let view = { w: 1280, h: 720, k: 1, bw: 2160, ground: 560 };

  // world scale: the bus fills about a third of a 16:9 screen
  function layout(w, h) {
    const k = clamp(h / 720, 0.45, 2) * 0.8;
    const bw = Math.max(w * 1.15, h * (bg.naturalWidth ? bg.naturalWidth / bg.naturalHeight : 3) * 1.25);   // the plate scrolls a little slower than the yard
    view = { w, h, k, bw, ground: h * 0.785 };
  }
  W.layout = layout;
  W.worldWidth = () => view.bw;
  W.spotX = (id, house) => {   // valley px
    if (id === 'fire' && house >= 2) return X.house * view.bw + SPR[HOUSES[house]].w * view.k * 0.3;   // the stove, by the door
    return (X[id] ?? X.house) * view.bw;
  };
  W.toScreenX = (vx) => vx - cam.x;
  W.toValleyX = (sx) => sx + cam.x;
  W.scale = () => view.k;
  W.groundY = () => view.ground;
  // label anchor in screen fractions, for the DOM buttons
  W.labelAt = (id, house) => {
    const x = W.toScreenX(W.spotX(id, house));
    return { x: x / view.w, y: (view.ground - labelTop(id, house) * view.k) / view.h };
  };
  const labelTop = (id, house) => ({ house: houseH(house) + 30, kiln: 150, forest: 120, stream: 70, guest: 110, fire: house >= 2 ? houseH(house) * 0.55 : 80, garden: 110, pond: 105, fence: 95, claim: 60 }[id] || 90);
  function houseH(house) {
    const s = SPR[HOUSES[house]];
    if (s && ok(s.img)) return s.w * s.img.naturalHeight / s.img.naturalWidth;
    return (FALLBACK_H[HOUSES[house]] || 22) * FB;
  }

  function drawSprite(g, id, x, y, opts = {}) {
    const s = SPR[id];
    if (!s || !ok(s.img)) {
      const fb = FALLBACK[id];
      if (!fb) return false;
      const f = view.k * (FALLBACK_K[id] || FB);
      g.save(); g.translate(x, y); g.scale(f, f);
      if (opts.flip) g.scale(-1, 1);
      if (opts.pop) g.scale(1 + opts.pop * 0.18, 1 - opts.pop * 0.22);
      fb(g, cur.home, cur.t, cur.decor, cur.night);
      g.restore();
      return true;
    }
    const k = view.k * (opts.scale || 1);
    const w = (s.w ?? s.h * Art.heroHeight() * s.img.naturalWidth / s.img.naturalHeight) * k;
    const hgt = w * s.img.naturalHeight / s.img.naturalWidth;
    g.save();
    g.translate(x, y + hgt * s.foot);
    if (opts.flip) g.scale(-1, 1);
    if (opts.pop) g.scale(1 + opts.pop * 0.18, 1 - opts.pop * 0.22);   // squash on landing
    if (opts.alpha != null) g.globalAlpha *= opts.alpha;
    g.drawImage(s.img, -w / 2, -hgt, w, hgt);
    g.restore();
    return true;
  }
  function shadow(g, x, y, rx, a = 0.22) {
    g.fillStyle = `rgba(32,48,56,${a})`;
    g.beginPath(); g.ellipse(x, y + 2, rx, rx * 0.16, 0, 0, Math.PI * 2); g.fill();
  }
  function glow(g, x, y, r, color, alpha) {
    if (alpha <= 0.01) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color.replace('A', alpha.toFixed(3)));
    gr.addColorStop(1, color.replace('A', '0'));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const seed = (n) => (Math.sin(n * 12.9898 + 40.2) * 43758.5453 % 1 + 1) % 1;

  // flames over the stone ring: 1–3 bundles of wood
  function flames(g, x, y, n, t) {
    const k = view.k, size = (10 + n * 6) * k;
    for (let i = 0; i < 3 + n; i++) {
      const ph = t * (7 + i) + i * 1.7;
      const fx = x + (i - (2 + n) / 2) * 5 * k + Math.sin(ph) * 2 * k;
      const fh = size * (0.75 + 0.35 * Math.sin(ph * 1.3));
      g.fillStyle = i % 2 ? '#ffcf5c' : '#f08a3a';
      g.beginPath();
      g.moveTo(fx - 5 * k, y);
      g.quadraticCurveTo(fx - 6 * k, y - fh * 0.5, fx, y - fh);
      g.quadraticCurveTo(fx + 6 * k, y - fh * 0.5, fx + 5 * k, y);
      g.fill();
    }
  }
  function smoke(g, x, y, t, amount) {
    for (let i = 0; i < 5; i++) {
      const q = ((t * 0.22 + i / 5) % 1);
      g.fillStyle = `rgba(226,232,232,${(1 - q) * 0.45 * amount})`;
      g.beginPath(); g.arc(x + Math.sin(q * 5 + i) * 10 * view.k + q * 26 * view.k, y - q * 90 * view.k, (6 + q * 16) * view.k, 0, Math.PI * 2); g.fill();
    }
  }
  function flakes(g, w, h, t, amount, night) {
    if (!amount) return;
    g.fillStyle = night > 0.4 ? 'rgba(220,237,246,.63)' : 'rgba(255,255,247,.82)';
    g.beginPath();
    for (let i = 0; i < 140 * amount; i++) {
      const x = ((seed(i + 130) * (w + 30) - t * (17 + amount * 28) * (1 + seed(i + 170)) - cam.x * 0.2) % (w + 30) + w + 30) % (w + 30) - 15;
      const y = (seed(i + 115) * h + t * (12 + 27 * seed(i + 5))) % h;
      const r = 0.6 + seed(i + 182) * 1.6;
      g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
    }
    g.fill();
  }
  // 家园装饰 (paid): a string of warm bulbs under the eaves and a wreath glow by the door
  function lights(g, x, y, width, t) {
    const n = 11;
    g.strokeStyle = 'rgba(60,50,40,.7)'; g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i <= n; i++) { const px = x - width / 2 + width * i / n, py = y + Math.sin(i / n * Math.PI) * 9 * view.k; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
    for (let i = 0; i <= n; i++) {
      const px = x - width / 2 + width * i / n, py = y + Math.sin(i / n * Math.PI) * 9 * view.k + 3;
      const on = 0.6 + 0.4 * Math.sin(t * 3 + i * 1.3);
      glow(g, px, py, 9 * view.k, 'rgba(255,214,120,A)', 0.55 * on);
      g.fillStyle = ['#ffd36e', '#ff9b6a', '#9fe0a0', '#8fc4ff'][i % 4];
      g.beginPath(); g.arc(px, py, 2.4 * view.k, 0, Math.PI * 2); g.fill();
    }
  }

  W.draw = function (scene, v) {
    const { ctx: g, vw: w, vh: h, dpr } = scene;
    const { home, walker, effect, time: t, sky, night, decor, guest, people, dog, building } = v;
    layout(w, h);
    cur = { home, t, decor, night };
    // camera: keep the hero a little left of centre, inside the plate
    const target = clamp(walker.x - w * 0.45, 0, Math.max(0, view.bw - w));
    cam.x = cam.ready ? damp(cam.x, target, 3.2, v.dt || 0.016) : target;
    cam.ready = true;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // the painted valley, with a touch of parallax on the far ridges
    if (ok(bg)) {
      const z = h / bg.naturalHeight, iw = bg.naturalWidth * z;
      const sx = -cam.x * ((iw - w) / Math.max(1, view.bw - w) || 0);
      g.drawImage(bg, sx, 0, iw, h);
    } else { g.fillStyle = '#cfdcdc'; g.fillRect(0, 0, w, h); }
    if (sky.snow) { g.fillStyle = `rgba(179,200,212,${sky.snow * 0.16})`; g.fillRect(0, 0, w, h); }

    const k = view.k, gy = view.ground;
    const sx = (id) => W.toScreenX(W.spotX(id, home.house));
    const popOf = (id) => effect && effect.id === id ? Math.max(0, Math.sin(clamp((t - effect.time) / 0.45, 0, 1) * Math.PI)) * (1 - clamp((t - effect.time) / 0.45, 0, 1)) : 0;

    // back row: the fence runs behind the yard
    if (home.fence && home.phase !== 'survey') {
      const id = home.fence === 2 ? 'fence2' : 'fence1', segW = SPR[id].w * k * 0.98;
      const x0 = W.toScreenX(FENCE[0] * view.bw), x1 = W.toScreenX(FENCE[1] * view.bw);
      for (let x = x0 + segW / 2; x < x1; x += segW) drawSprite(g, id, x, gy - 34 * k, { pop: popOf('fence') });
    }
    // gathering spots
    drawSprite(g, 'logs', sx('forest'), gy - 6 * k);
    if (home.house >= 2) drawSprite(g, 'kiln', sx('kiln'), gy - 18 * k, { pop: popOf('kiln') });

    // the home itself
    const H = HOUSES[home.house];
    if (H) {
      const hx = sx('house');
      shadow(g, hx, gy, SPR[H].w * k * 0.5, 0.18);
      drawSprite(g, H, hx, gy, { pop: popOf('house') });
      const hh = houseH(home.house) * k;
      if (home.house >= 2) {
        // indoor stove: chimney smoke by day, warm windows by night
        if (home.fire) smoke(g, hx + SPR[H].w * k * (CHIMNEY[H] ?? 0.2), gy - hh * 0.98, t, 0.4 + home.fire * 0.2);
        glow(g, hx, gy - hh * 0.42, SPR[H].w * k * 0.55, 'rgba(255,190,110,A)', (home.fire ? 0.12 : 0.04) + night * (home.fire ? 0.38 : 0.12));
      }
      if (decor) lights(g, hx, gy - hh * 0.62, SPR[H].w * k * 0.82, t);
    } else {
      // the staked-out plot
      g.strokeStyle = 'rgba(80,96,96,.55)'; g.setLineDash([6 * k, 6 * k]); g.lineWidth = 2;
      g.beginPath(); g.ellipse(sx('house'), gy - 4 * k, 120 * k, 18 * k, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    // a staked outline where a garden or pond could go
    const plot = (x, rx) => {
      g.strokeStyle = 'rgba(80,96,96,.45)'; g.setLineDash([6 * k, 6 * k]); g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, gy - 2 * k, rx * k, 14 * k, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      for (const dx of [-rx * 0.9, rx * 0.9]) { g.fillStyle = '#8a7258'; g.fillRect(x + dx * k - 2 * k, gy - 22 * k, 4 * k, 22 * k); }
    };
    if (home.phase !== 'survey' && home.house) {
      if (!home.garden) plot(sx('garden'), 62);
      if (!home.pond) plot(sx('pond'), 72);
    }
    if (home.phase !== 'survey') {
      if (home.garden) drawSprite(g, home.garden === 2 ? 'garden2' : 'garden1', sx('garden'), gy, { pop: popOf('garden') });
      if (home.pond) drawSprite(g, home.pond === 2 ? 'pond2' : 'pond1', sx('pond'), gy + 4 * k, { pop: popOf('pond') });
    }
    // the bus, at the same scale as the hero
    {
      const b = scene.bus, bx = sx('bus');
      shadow(g, bx, gy, 280 * k, 0.24);
      g.save(); g.translate(bx, gy); g.scale(k, k); g.translate(0, -Art.BUS.ground);
      Art.drawBusInterior(g, b, t, { rain: 0 });
      Art.drawBusBody(g, b, t, { rain: 0 });
      Art.drawBusRoof(g, b, t, { rain: 0 });
      g.fillStyle = '#eef4f4';   // snow on the roof
      g.beginPath(); Art.rr(g, -236, -178, 470, 10, 5); g.fill();
      g.restore();
    }
    // the outdoor fire ring (before there is a house with a stove)
    if (home.house < 2 && home.phase !== 'survey') {
      const fx = sx('fire');
      drawSprite(g, 'firering', fx, gy + 6 * k);
      if (home.fire) {
        glow(g, fx, gy - 14 * k, (90 + home.fire * 30) * k, 'rgba(255,170,90,A)', 0.18 + night * 0.35);
        flames(g, fx, gy - 4 * k, home.fire, t);
        smoke(g, fx, gy - 30 * k, t, 0.35);
      }
    }
    // a building job in progress: a rising dust cloud over the spot
    if (building) {
      const bx = sx(building.id), q = building.q;
      for (let i = 0; i < 7; i++) {
        const a = seed(i + Math.floor(t * 6)) * Math.PI * 2;
        g.fillStyle = `rgba(236,236,228,${0.35 * (1 - q * 0.5)})`;
        g.beginPath(); g.arc(bx + Math.cos(a) * 40 * k, gy - 20 * k - Math.abs(Math.sin(a)) * 30 * k, (8 + seed(i) * 10) * k, 0, Math.PI * 2); g.fill();
      }
    }

    // people: a waiting visitor by the gate, residents pottering about the yard
    const figures = [];
    if (guest && home.phase === 'day') figures.push({ id: guest.id, x: sx('guest'), bob: 0, flip: false });
    if (home.phase !== 'night') people.forEach((p, i) => {
      const base = [X.garden, X.house + 0.05, X.pond][i % 3] * view.bw;
      figures.push({ id: p.id, x: W.toScreenX(base + Math.sin(t * 0.35 + i * 2) * 40 * k), bob: Math.abs(Math.sin(t * 3 + i)) * 1.5, flip: Math.cos(t * 0.35 + i * 2) > 0 });
    });
    for (const f of figures) { shadow(g, f.x, gy + 8 * k, 16 * k); drawSprite(g, f.id, f.x, gy + 8 * k - f.bob, { flip: f.flip }); }

    // 豆包 and the hero
    if (home.phase !== 'night') {
      if (dog && Art.drawDog) {
        g.save(); g.translate(W.toScreenX(dog.x), gy + 10 * k); g.scale(k, k);
        Art.drawDog(g, dog, t);
        g.restore();
      }
      g.save();
      g.translate(W.toScreenX(walker.x), gy + 10 * k);
      shadow(g, 0, 0, 17 * k, 0.25);
      g.scale(k, k);
      Art.drawHero(g, walker, t);
      g.restore();
    }

    // night: darkness with warm pools around the fire and the windows
    if (night > 0.003) {
      g.fillStyle = `rgba(18,33,52,${night * 0.72})`;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      if (home.house >= 2 && H) glow(g, sx('house'), gy - houseH(home.house) * k * 0.4, 220 * k, 'rgba(255,170,90,A)', night * (home.fire ? 0.32 : 0.1));
      if (home.house < 2 && home.fire) glow(g, sx('fire'), gy - 14 * k, 200 * k, 'rgba(255,150,70,A)', night * 0.4);
      if (home.house === 1) glow(g, sx('house'), gy - houseH(1) * k * 0.35, 90 * k, 'rgba(255,190,110,A)', night * 0.18);
      g.globalCompositeOperation = 'source-over';
      // the flames themselves stay bright in the dark
      if (home.house < 2 && home.fire) { g.save(); g.globalAlpha = night; flames(g, sx('fire'), gy - 4 * k, home.fire, t); g.restore(); }
    }

    // reward text floating up from the spot
    if (effect && effect.label && !scene.reduceMotion) {
      const q = clamp((t - effect.time) / 1.5, 0, 1);
      const x = clamp(sx(effect.id), 90, w - 90), y = gy - (labelTop(effect.id, home.house) + 48) * k - q * 40 * k;
      g.save(); g.globalAlpha = Math.min(1, (1 - q) * 2.5);
      g.font = '800 ' + Math.max(13, 22 * k) + 'px sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 4; g.strokeStyle = '#3f4f45'; g.fillStyle = '#fff5d6';
      g.strokeText(effect.label, x, y); g.fillText(effect.label, x, y);
      g.restore();
    }
    flakes(g, w, h, scene.reduceMotion ? 0 : t, sky.snow, night);
  };
})();
