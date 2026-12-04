/* 第六章 · 松溪谷 — the valley on the main canvas, and the cave interior at night.
   All pictures are painted by Codex (assets/winter-cave*.webp, assets/winter/*, assets/scavenge/w-cave.webp).
   One scale everywhere: world units match the road scenes (the bus is ~545 units long, the hero ~67 tall).
   The plate is drawn 1:1 with the world, so the cave mouth in the painting is where the bus parks. */
(function () {
  'use strict';
  const YW = window.YW, { Art, U } = YW;
  const { clamp, damp } = U;

  const load = (src) => { const img = new Image(); img.src = src; return img; };
  const ok = (img) => img && img.complete && img.naturalWidth > 0;
  const plates = { winter: load('assets/winter-cave.webp'), spring: load('assets/winter-cave-spring.webp') };
  const caveRoom = load('assets/scavenge/w-cave.webp');
  // sprite: file, size in world units (w = width, hu = height), foot = fraction of the picture below the ground line
  const SPR = {};
  const sprite = (id, size, foot = 0.02) => { SPR[id] = { img: load(`assets/winter/${id}.webp`), ...size, foot }; };
  sprite('cabin', { w: 400 }); sprite('garden1', { w: 175 }); sprite('pond1', { w: 215 }); sprite('pond2', { w: 225 });
  sprite('logs', { w: 140 }); sprite('firering', { w: 110 }); sprite('kiln', { w: 230 });
  sprite('palisade', { hu: 96 }); sprite('gate', { hu: 100 }); sprite('tower', { hu: 200 }); sprite('icehole', { w: 120 }, 0.06);
  sprite('rack', { hu: 80 }); sprite('scree', { w: 120 }); sprite('planks', { hu: 92 }); sprite('straw', { w: 120 }); sprite('bunk', { w: 130 });
  // inside the cave (no snow): sizes are given where they are drawn
  for (const id of ['stump', 'tripod', 'woodpile', 'shelf', 'lantern']) sprite(id, { w: 40 });
  // spring versions (no snow) of everything that stands in the valley after the thaw; same sizes as the winter ones
  const SPRING = ['palisade', 'gate', 'tower', 'rack', 'scree', 'logs', 'kiln', 'planks', 'garden1', 'cabin', 'pond1', 'pond2'];
  for (const id of SPRING) SPR[id + '_sp'] = { ...SPR[id], img: load(`assets/winter/${id}_sp.webp`) };
  SPR.garden2 = { ...SPR.garden1, img: load('assets/winter/garden2_sp.webp') };   // the bed full of grown vegetables (spring only)
  // the fire pit at the cave mouth, one painted frame per bundle of firewood (0 cold … 3 roaring)
  // (prompt: art/prompts/winter_firepit_sheet.prompt.txt; set PIT_ART once the cut frames are in assets/winter)
  const PIT_ART = false;
  const PIT = PIT_ART ? [0, 1, 2, 3].map((n) => load(`assets/winter/firepit${n}.webp`)) : [];
  for (const id of ['he', 'xu', 'lan']) SPR[id] = { img: load(`assets/winter/${id}.webp`), h: 1.02, foot: 0.01 };

  // where things stand, as a fraction of the valley width (measured on the painted plate)
  const X = { forest: 0.035, wallL: 0.075, scree: 0.135, cave: 0.269, fire: 0.269, arrive: 0.52, logs: 0.405, rack: 0.437,
    wallR: 0.475, wall: 0.475, tower: 0.5, guest: 0.53, kiln: 0.665, river: 0.86, garden: 0.548, cabin: 0.6, pond: 0.705, wallR2: 0.765 };
  const CRACK = [0.2625, 0.345];
  // out on open ground, next to the bus wheel, people read too small at the road scale (the bus there is a
  // dollhouse cut-away): in the valley people are drawn larger and the bus a little smaller
  const PEOPLE = 1.3, BUS_K = 0.85;          // the smoke crack above the cave, plate fractions
  const SPRING_EDGE = 0.75;               // the thawed river bank: nobody walks on the water
  const LABEL_DX = { cave: 0.04, fire: -0.035 };

  /* ---- code-drawn stand-ins, only until the painted sprites load ---- */
  const outline = '#3f4b4c';
  function poly(g, ps, fill, edge = outline, width = 2) {
    g.beginPath();
    ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath(); g.fillStyle = fill; g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = width; g.stroke(); }
  }
  function oval(g, x, y, w, h, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill(); }
  function line(g, ps, c, w = 2) {
    g.beginPath(); ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  }
  const logsFence = (g, n, h, iron) => {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 15;
      poly(g, [[x - 7, 0], [x - 7, -h + 10], [x, -h], [x + 7, -h + 10], [x + 7, 0]], '#9a7a58', '#5f4a36', 1.5);
    }
    line(g, [[-n * 8, -h * 0.45], [n * 8, -h * 0.45]], iron ? '#4a565c' : '#7b6044', 5);
    if (iron) line(g, [[-n * 8, -h * 0.75], [n * 8, -h * 0.75]], '#4a565c', 5);
  };
  const FALLBACK = {   // drawn in world units (scaled by view.k)
    palisade: (g) => logsFence(g, 5, 96, false), gate: (g) => logsFence(g, 6, 100, true), planks: (g) => logsFence(g, 4, 92, false),
    tower: (g) => { for (const x of [-34, 34]) line(g, [[x, 0], [x * 0.7, -150]], '#7b6044', 7); poly(g, [[-44, -150], [44, -150], [40, -136], [-40, -136]], '#9a7a58');
      poly(g, [[-48, -176], [0, -200], [48, -176]], '#6e5a44'); },
    icehole: (g) => { oval(g, 0, -4, 54, 10, '#cfe0e4'); oval(g, 0, -4, 22, 6, '#24414c'); },
    rack: (g) => { line(g, [[-40, 0], [-24, -78]], '#7b6044', 5); line(g, [[40, 0], [24, -78]], '#7b6044', 5); line(g, [[-30, -60], [30, -60]], '#7b6044', 4);
      for (let i = -2; i <= 2; i++) oval(g, i * 11, -48, 3, 9, '#a9b9c0'); },
    scree: (g) => { for (let i = 0; i < 6; i++) poly(g, [[-55 + i * 18, 0], [-50 + i * 18, -18 - (i % 3) * 6], [-38 + i * 18, -22], [-33 + i * 18, 0]], i % 2 ? '#8e9fa5' : '#7b8d93', '#5d6f75', 1.3); },
    logs: (g) => { for (const [x, y] of [[-40, -10], [-12, -10], [16, -10], [-26, -28], [2, -28]]) { poly(g, [[x, y - 8], [x + 30, y - 8], [x + 30, y + 8], [x, y + 8]], '#806a54'); oval(g, x + 30, y, 7, 8, '#caad87'); } },
    firering: (g) => { for (let i = 0; i < 7; i++) oval(g, -36 + i * 12, -6, 8, 6, '#8e9a9a'); },
    kiln: (g) => { poly(g, [[-90, 0], [-90, -70], [-60, -110], [60, -110], [90, -70], [90, 0]], '#aa7965'); oval(g, 0, -30, 30, 34, '#3f3f3c'); },
    garden1: (g) => { poly(g, [[-80, 0], [-80, -26], [80, -26], [80, 0]], '#8c7459'); },
    pond1: (g) => { oval(g, 0, -8, 100, 22, '#7d9aa0'); oval(g, 0, -10, 84, 16, '#4e7c89'); }, pond2: (g) => { oval(g, 0, -8, 100, 22, '#7d9aa0'); oval(g, 0, -10, 84, 16, '#4e7c89'); },
    cabin: (g) => { poly(g, [[-180, 0], [-180, -150], [180, -150], [180, 0]], '#9a7a58'); poly(g, [[-200, -150], [0, -250], [200, -150]], '#6b8a80'); },
    straw: (g) => { poly(g, [[-60, 0], [-56, -12], [56, -12], [60, 0]], '#c7a463'); poly(g, [[-40, -12], [-36, -22], [30, -22], [34, -12]], '#7e8a8e'); },
    bunk: (g) => { poly(g, [[-65, 0], [-65, -110], [65, -110], [65, 0]], 'rgba(0,0,0,0)', '#6e5440', 5); poly(g, [[-62, -40], [62, -40], [62, -30], [-62, -30]], '#7e8a8e'); poly(g, [[-62, -95], [62, -95], [62, -85], [-62, -85]], '#7e8a8e'); },
    he: (g) => villager(g, '#7d9869'), xu: (g) => villager(g, '#a7765a'), lan: (g) => villager(g, '#718b9f'),
  };
  function villager(g, color) {
    oval(g, 0, 2, 17, 4, 'rgba(32,51,60,.18)');
    line(g, [[-6, -22], [-8, -4]], '#485255', 6); line(g, [[7, -23], [8, -5]], '#526365', 6);
    poly(g, [[-15, -55], [16, -55], [16, -21], [-15, -21]], color);
    oval(g, 0, -64, 12, 13, '#dcb79b');
  }

  let cur = { t: 0 };
  const W = (YW.WinterArt = {});
  let cam = { x: 0, ready: false };
  let view = { w: 1280, h: 720, k: 1, bw: 2160, ground: 560 };

  function layout(w, h) {
    const k = clamp(h / 720, 0.45, 2) * 0.8;
    const p = plates.winter, aspect = ok(p) ? p.naturalWidth / p.naturalHeight : 3;
    view = { w, h, k, bw: Math.max(w, h * aspect), ground: h * 0.787 };
  }
  W.layout = layout;
  W.worldWidth = () => view.bw;
  W.walkLimit = (spring) => (spring ? SPRING_EDGE : 1) * view.bw;
  W.spotX = (id) => (X[id] ?? X.cave) * view.bw;
  W.toScreenX = (vx) => vx - cam.x;
  W.toValleyX = (sx) => sx + cam.x;
  W.scale = () => view.k;
  W.busScale = () => view.k * BUS_K;
  W.groundY = () => view.ground;
  W.labelAt = (id, home) => {
    const x = W.toScreenX(((X[id] ?? X.cave) + (LABEL_DX[id] || 0)) * view.bw);
    return { x: x / view.w, y: (view.ground - labelTop(id, home) * view.k) / view.h };
  };
  const labelTop = (id, home) => ({ cave: home?.blocked ? 300 : 250, fire: home?.blocked ? 255 : 205, logs: 120, scree: 70, forest: 150, kiln: 150, guest: 110, wall: 130, river: 70,
    garden: 105, pond: 90, cabin: 280 }[id] || 90);

  function size(s) {
    const k = view.k;
    if (s.w) return [s.w * k, s.w * k * s.img.naturalHeight / s.img.naturalWidth];
    if (s.hu) return [s.hu * k * s.img.naturalWidth / s.img.naturalHeight, s.hu * k];
    const w = s.h * Art.heroHeight() * s.img.naturalWidth / s.img.naturalHeight * k;
    return [w, w * s.img.naturalHeight / s.img.naturalWidth];
  }
  function drawSprite(g, id, x, y, opts = {}) {
    if (cur.spring && ok(SPR[id + '_sp']?.img)) id += '_sp';
    const s = SPR[id];
    if (!s || !ok(s.img)) {
      const fb = FALLBACK[id];
      if (!fb) return;
      const f = view.k * (opts.scale || 1);
      g.save(); g.translate(x, y); g.scale(f, f);
      if (opts.flip) g.scale(-1, 1);
      if (opts.pop) g.scale(1 + opts.pop * 0.18, 1 - opts.pop * 0.22);
      if (opts.alpha != null) g.globalAlpha *= opts.alpha;
      fb(g, cur.t);
      g.restore();
      return;
    }
    let [w, hgt] = size(s);
    if (opts.scale) { w *= opts.scale; hgt *= opts.scale; }
    g.save();
    g.translate(x, y + hgt * s.foot);
    if (opts.flip) g.scale(-1, 1);
    if (opts.pop) g.scale(1 + opts.pop * 0.18, 1 - opts.pop * 0.22);   // squash on landing
    if (opts.alpha != null) g.globalAlpha *= opts.alpha;
    g.drawImage(s.img, -w / 2, -hgt, w, hgt);
    g.restore();
  }
  const spriteH = (id) => { const s = SPR[id]; return s && ok(s.img) ? size(s)[1] : (s?.hu || 100) * view.k; };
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

  function flames(g, x, y, n, t, k = view.k) {
    const size = (10 + n * 6) * k;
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
  // the fire pit: Codex's painted frame when loaded, a drawn stone ring with layered flames until then
  function firePit(g, x, y, n, t, k0) {
    const k = k0 * 1.7;   // a proper hearth: about a person's width across
    if (n) glow(g, x, y - 30 * k, (110 + 40 * n) * k, 'rgba(255,165,85,A)', 0.22 + 0.08 * n);
    const img = PIT[n];
    if (ok(img)) {
      const w = 60 * k, h = w * img.naturalHeight / img.naturalWidth;
      const flick = n ? 1 + Math.sin(t * 11) * 0.012 * n : 1;
      g.save(); g.translate(x, y + 3 * k); g.scale(1, flick);
      g.drawImage(img, -w / 2, -h, w, h);
      g.restore();
      if (n) embers(g, x, y - 20 * k, n, t, k);
      return;
    }
    // stand-in: ash bed, crossed logs, layered flames, a ring of stones in front
    oval(g, x, y - 2 * k, 30 * k, 5 * k, '#5c5650');
    if (n) {
      for (const a of [-0.45, 0.45]) {
        g.save(); g.translate(x, y - 6 * k); g.rotate(a);
        g.fillStyle = '#6b4a33'; g.fillRect(-15 * k, -3 * k, 30 * k, 6 * k);
        g.fillStyle = '#c9a27a'; g.beginPath(); g.ellipse(15 * k, 0, 2 * k, 3 * k, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,120,50,0.8)'; g.fillRect(-6 * k, 1 * k, 12 * k, 2 * k);   // glowing coals under the logs
        g.restore();
      }
      for (let layer = 0; layer < 3; layer++) {
        const hgt = (14 + n * 11) * k * [1, 0.72, 0.42][layer], wid = (9 + n * 3) * k * [1, 0.7, 0.4][layer];
        g.fillStyle = ['#e2622d', '#f6a43a', '#fff0a8'][layer];
        for (let i = -1; i <= 1; i++) {
          const ph = t * (8 + layer * 2) + i * 1.9, fx = x + i * wid * 0.55 + Math.sin(ph) * 1.5 * k;
          const fh = hgt * (i ? 0.72 : 1) * (0.85 + 0.15 * Math.sin(ph * 1.3));
          g.beginPath(); g.moveTo(fx - wid * 0.5, y - 6 * k);
          g.quadraticCurveTo(fx - wid * 0.6, y - 6 * k - fh * 0.55, fx + Math.sin(ph) * 2 * k, y - 6 * k - fh);
          g.quadraticCurveTo(fx + wid * 0.6, y - 6 * k - fh * 0.55, fx + wid * 0.5, y - 6 * k); g.fill();
        }
      }
      embers(g, x, y - 20 * k, n, t, k);
    }
    for (let i = 0; i < 7; i++) {
      const sxp = x + (i - 3) * 9 * k;
      oval(g, sxp, y - 1 * k - Math.abs(i - 3) * 0.6 * k, 6 * k, 4.5 * k, i % 2 ? '#8d918e' : '#a2a6a2');
      oval(g, sxp - 1.5 * k, y - 3 * k - Math.abs(i - 3) * 0.6 * k, 3 * k, 1.5 * k, '#c4c8c3');
    }
  }
  function embers(g, x, y, n, t, k) {
    for (let i = 0; i < 3 + n * 2; i++) {
      const q = (t * 0.7 + i * 0.137) % 1;
      g.fillStyle = `rgba(255,200,110,${(1 - q) * 0.85})`;
      g.beginPath(); g.arc(x + (seed(i + 7) - 0.5) * 24 * k + Math.sin(q * 6 + i) * 4 * k, y - q * (40 + 12 * n) * k, (1.4 - q) * k, 0, Math.PI * 2); g.fill();
    }
  }
  function smoke(g, x, y, t, amount, k = view.k) {
    for (let i = 0; i < 6; i++) {
      const q = ((t * 0.2 + i / 6) % 1);
      g.fillStyle = `rgba(226,232,232,${(1 - q) * 0.5 * amount})`;
      g.beginPath(); g.arc(x + Math.sin(q * 5 + i) * 10 * k + q * 30 * k, y - q * 110 * k, (5 + q * 18) * k, 0, Math.PI * 2); g.fill();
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
  function lights(g, x, y, width, t) {
    const n = 11, k = view.k;
    g.strokeStyle = 'rgba(60,50,40,.7)'; g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i <= n; i++) { const px = x - width / 2 + width * i / n, py = y + Math.sin(i / n * Math.PI) * 9 * k; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
    for (let i = 0; i <= n; i++) {
      const px = x - width / 2 + width * i / n, py = y + Math.sin(i / n * Math.PI) * 9 * k + 3;
      glow(g, px, py, 9 * k, 'rgba(255,214,120,A)', 0.55 * (0.6 + 0.4 * Math.sin(t * 3 + i * 1.3)));
      g.fillStyle = ['#ffd36e', '#ff9b6a', '#9fe0a0', '#8fc4ff'][i % 4];
      g.beginPath(); g.arc(px, py, 2.4 * k, 0, Math.PI * 2); g.fill();
    }
  }
  function drawBus(g, scene, x, gy, t, driver) {
    const k = view.k;
    shadow(g, x, gy, 280 * k * BUS_K, 0.24);
    g.save(); g.translate(x, gy); g.scale(k * BUS_K, k * BUS_K); g.translate(0, -Art.BUS.ground);
    // the hero at the wheel while reversing the bus into place
    Art.drawBusInterior(g, scene.bus, t, { rain: 0 }, driver ? (gg) => {
      gg.save(); gg.translate(Art.BUS.slots.driver, 0); Art.drawHero(gg, { ...driver, x: 0, y: 0, state: 'drive', dir: 1, hold: null, reach: null }, t); gg.restore();
    } : null);
    Art.drawBusBody(g, scene.bus, t, { rain: 0 });
    Art.drawBusRoof(g, scene.bus, t, { rain: 0 });
    g.fillStyle = '#eef4f4';   // snow on the roof
    g.beginPath(); Art.rr(g, -236, -178, 470, 10, 5); g.fill();
    g.restore();
  }

  function drawWalker(g, walker, gy, k, t, job) {
    g.save();
    if (walker.alpha != null && walker.alpha < 1) g.globalAlpha *= walker.alpha;
    g.translate(W.toScreenX(walker.x), gy + 10 * k);
    shadow(g, 0, 0, 17 * k * PEOPLE, 0.25);
    g.scale(k * PEOPLE, k * PEOPLE);
    Art.drawHero(g, walker, t);
    // the haul carried home: split wood bundled on the shoulder, or a full sack
    if (walker.carry) {
      const sh = -Art.heroHeight() * 0.8, back = -walker.dir * 6;
      if (walker.load === 'wood') {
        for (let i = 0; i < 4; i++) {
          g.save(); g.translate(back + (i % 2) * 3 * walker.dir, sh - i * 3.2); g.rotate(-0.12 * walker.dir);
          g.fillStyle = i % 2 ? '#8a5c38' : '#a06c42'; g.fillRect(-13, -2, 26, 4.2);
          g.fillStyle = '#d9b483'; g.beginPath(); g.ellipse(13 * walker.dir, 0.1, 1.6, 2.1, 0, 0, TAU2); g.fill();
          g.restore();
        }
        g.strokeStyle = '#6e4f35'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(back - 4, sh - 11); g.lineTo(back - 4, sh + 2); g.stroke();
      } else {
        g.fillStyle = '#a58a62'; g.beginPath(); g.ellipse(back, sh - 6, 9, 11, -0.2 * walker.dir, 0, TAU2); g.fill();
        g.strokeStyle = '#5f4a33'; g.lineWidth = 1; g.stroke();
        g.fillStyle = '#7a8287'; g.fillRect(back - 2, sh - 18, 3, 8);   // an iron bar sticking out
      }
    }
    // the ice rod: a short line from the hand down into the hole
    if (walker.reach && job?.task?.fish) {
      g.strokeStyle = '#3d3a33'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(walker.dir * 20, walker.reach.y); g.lineTo(walker.dir * 42, walker.reach.y + 8); g.lineTo(walker.dir * 42, 2); g.stroke();
    }
    g.restore();
  }
  const TAU2 = Math.PI * 2;

  /* ---- the palisade, stake by stake ----
     Each side is a line of stakes cut one by one out of the painted panel, running diagonally from the foot of the
     cliff (small, far) out to the bottom edge (big, near), leaning outward. Where the path crosses it there is a
     gap; once the gate is built, the gate stands there seen at an angle. The brute's breach is a missing stretch. */
  const STAKES = [[0.1, 0.258], [0.258, 0.418], [0.418, 0.578], [0.578, 0.738], [0.738, 0.9]];
  function fence(g, x0, lean, gate, o, part) {
    const id = cur.spring && ok(SPR.palisade_sp.img) ? 'palisade_sp' : 'palisade', s = SPR[id];
    if (!ok(s.img)) return;
    const { gy, k, h, broken } = o;
    const [pw, ph] = size(s), sw = pw * 0.16, iw = s.img.naturalWidth, ih = s.img.naturalHeight;
    const path = gy + 4 * k, far = gy - 46 * k, near = h + 90 * k, slope = 0.85;
    const scaleAt = (y) => clamp(1 + (y - path) / (320 * k), 0.75, 1.7);
    const xAt = (y) => x0 - lean * (y - path) * slope;
    const gapHalf = 24 * k;
    const stake = (y, i) => {
      const sc = scaleAt(y), [a, b] = STAKES[(i * 3) % 5];
      const ws = sw * sc, hs = ph * sc * (0.94 + seed(i + 11) * 0.1), x = xAt(y);
      g.drawImage(s.img, a * iw, 0, (b - a) * iw, ih, x - ws / 2, y + hs * s.foot - hs, ws, hs);
    };
    let i = 0;
    for (let y = far; y < near; i++) {
      const sc = scaleAt(y), front = y > path;
      const gap = Math.abs(y - path) < gapHalf;
      const breach = broken && gate && y > path + 40 * k && y < path + 120 * k;
      if ((part === 'front') === front && !gap && !breach) stake(y, i);
      y += sw * sc * 0.8 / slope;
    }
    if (part === 'back' && gate) {   // the gate across the path, turned at the same angle as the fence
      const gs = SPR[cur.spring && ok(SPR.gate_sp.img) ? 'gate_sp' : 'gate'];
      if (ok(gs.img)) {
        const [gw, gh] = size(gs);
        g.save(); g.translate(x0, path + gh * gs.foot);
        g.transform(0.42, -lean * 0.32, 0, 1, 0, 0);   // squeezed and sheared: a gate seen edge-on along the fence
        g.drawImage(gs.img, -gw / 2, -gh, gw, gh);
        g.restore();
      }
    }
  }

  /* ---- the valley by day ---- */
  function drawValley(scene, v) {
    const { ctx: g, vw: w, vh: h } = scene;
    const { home, walker, effect, time: t, sky, decor, guest, people, dog, building, busX, job } = v;
    const plate = v.spring && ok(plates.spring) ? plates.spring : plates.winter;
    if (ok(plate)) g.drawImage(plate, -cam.x, 0, view.bw, h);
    else { g.fillStyle = v.spring ? '#bcd3b0' : '#cfdcdc'; g.fillRect(0, 0, w, h); }
    if (sky.snow) { g.fillStyle = `rgba(179,200,212,${sky.snow * 0.16})`; g.fillRect(0, 0, w, h); }

    const k = view.k, gy = view.ground;
    const sx = (id) => W.toScreenX(W.spotX(id));
    const popOf = (id) => effect && effect.id === id ? Math.max(0, Math.sin(clamp((t - effect.time) / 0.45, 0, 1) * Math.PI)) * (1 - clamp((t - effect.time) / 0.45, 0, 1)) : 0;

    // smoke out of the crack once a fire burns inside
    if (home.cave && home.fire) smoke(g, W.toScreenX(CRACK[0] * view.bw), CRACK[1] * h, t, 0.5 + home.fire * 0.2);
    // inside the open mouth: the cleared floor, the fire if lit, and the bedding
    if (home.cave && !home.blocked) {
      firePit(g, sx('cave'), gy, home.fire, t, k);
    }
    // ruins, scree and the yard stores (behind everything that moves)
    if (!home.cabins) drawSprite(g, 'kiln', sx('kiln'), gy - 4 * k);
    drawSprite(g, 'scree', sx('scree'), gy + 2 * k, { pop: popOf('scree') });
    if (home.cave) drawSprite(g, 'logs', sx('logs'), gy, { scale: home.stock.fuel >= 8 ? 1.15 : home.stock.fuel >= 3 ? 1 : 0.9 });   // the woodpile and the chopping block (柴堆)
    if ((home.hole || v.spring) && home.stock.food >= 4) drawSprite(g, 'rack', sx('rack'), gy);
    if (!v.spring && home.hole) drawSprite(g, 'icehole', sx('river'), gy + 6 * k, { pop: popOf('river') });
    // spring: the fields and the cabin inside the moved-out wall
    if (v.spring) {
      if (home.pond) drawSprite(g, home.fish >= 0 ? 'pond2' : 'pond1', sx('pond'), gy + 4 * k, { pop: popOf('pond') });
      if (home.cabins) { shadow(g, sx('cabin'), gy, 200 * k, 0.18); drawSprite(g, 'cabin', sx('cabin'), gy, { pop: popOf('cabin') }); }
      // the low bed sits in front of the cabin's corner, clear of the watchtower legs
      if (home.garden) drawSprite(g, home.crop === 2 && ok(SPR.garden2.img) ? 'garden2' : 'garden1', sx('garden'), gy + 3 * k, { pop: popOf('garden') });
    }
    // the palisade: a fence of sharpened stakes on each side of the camp, from the cliff at the back out past the
    // front edge of the picture; the path goes through it (a gap, then a gate). The part in front of the path is
    // drawn after the people, so whoever walks out to the forest or the river passes behind it.
    const fenceOpts = home.wall ? { gy, k, h, broken: home.broken } : null;
    const fences = home.wall ? [[sx('wallL'), 1, false], [sx(home.wall >= 4 ? 'wallR2' : 'wallR'), -1, home.wall >= 2]] : [];
    for (const [x0, lean, gate] of fences) fence(g, x0, lean, gate, fenceOpts, 'back');
    if (home.wall >= 3) drawSprite(g, 'tower', sx('tower'), gy + 2 * k, { pop: home.wall === 3 ? popOf('wall') : 0 });
    // the bus: parked out in the clearing on arrival, then across the cave mouth
    drawBus(g, scene, W.toScreenX(busX), gy, t, v.driving ? walker : null);
    // inside the cave, behind the bus: shown as a faint figure through the bus (a little higher: further back)
    if (!walker.hidden && walker.inside) { g.save(); g.globalAlpha *= 0.42; drawWalker(g, walker, gy - 16 * k, k * 0.9, t, job); g.restore(); }
    if (home.blocked) {
      // warm light spilling over the roof from the fire behind it
      if (home.fire) glow(g, sx('cave'), gy - 200 * k * BUS_K, 150 * k, 'rgba(255,170,90,A)', 0.18 + v.night * 0.3);
      if (home.sealed) for (const dx of [-292, 292]) drawSprite(g, 'planks', W.toScreenX(busX) + dx * k * BUS_K, gy + 3 * k, { pop: popOf('cave'), flip: dx > 0 });
      if (decor) lights(g, W.toScreenX(busX), gy - 205 * k * BUS_K, 470 * k * BUS_K, t);
    }
    // a building job in progress: dust over the spot
    if (building) {
      const bx = W.toScreenX(job?.to ?? W.spotX(building.id)) + (walker.dir * 40 * k), q = building.q;
      for (let i = 0; i < 7; i++) {
        const a = seed(i + Math.floor(t * 6)) * Math.PI * 2;
        g.fillStyle = `rgba(236,236,228,${0.35 * (1 - q * 0.5)})`;
        g.beginPath(); g.arc(bx + Math.cos(a) * 40 * k, gy - 20 * k - Math.abs(Math.sin(a)) * 30 * k, (8 + seed(i) * 10) * k, 0, Math.PI * 2); g.fill();
      }
    }
    // people: a visitor at the gate, residents busy at their work
    const figures = [];
    if (guest && home.phase === 'day') figures.push({ id: guest.id, x: sx('guest') + (home.wall >= 4 ? 0 : 0), bob: 0, flip: true });
    if (home.phase !== 'night') people.forEach((p, i) => {
      const at = { he: v.spring && home.garden ? X.garden : X.logs, xu: X.scree + 0.03, lan: v.spring && home.pond ? X.pond : X.rack }[p.id] ?? X.logs;
      const base = at * view.bw;
      figures.push({ id: p.id, x: W.toScreenX(base + Math.sin(t * 0.35 + i * 2) * 30 * k), bob: Math.abs(Math.sin(t * 3 + i)) * 1.5, flip: Math.cos(t * 0.35 + i * 2) > 0 });
    });
    for (const f of figures) { shadow(g, f.x, gy + 8 * k, 16 * k * PEOPLE); drawSprite(g, f.id, f.x, gy + 8 * k - f.bob, { flip: f.flip, scale: PEOPLE }); }

    if (dog && Art.drawDog && !walker.hidden) {
      g.save(); g.translate(W.toScreenX(dog.x), gy + 10 * k); g.scale(k * PEOPLE, k * PEOPLE);
      Art.drawDog(g, dog, t);
      g.restore();
    }
    if (!walker.hidden && !walker.inside) drawWalker(g, walker, gy, k, t, job);
    for (const [x0, lean, gate] of fences) fence(g, x0, lean, gate, fenceOpts, 'front');

    // reward text floating up from the spot
    if (effect && effect.label && !scene.reduceMotion) {
      const q = clamp((t - effect.time) / 1.6, 0, 1);
      const x = clamp(W.toScreenX(W.spotX(effect.id)), 120, w - 120), y = gy - (labelTop(effect.id, home) + 40) * k - q * 40 * k;
      g.save(); g.globalAlpha = Math.min(1, (1 - q) * 2.5);
      g.font = '800 ' + Math.max(13, 22 * k) + 'px sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 4; g.strokeStyle = '#3f4f45'; g.fillStyle = '#fff5d6';
      g.strokeText(effect.label, x, y); g.fillText(effect.label, x, y);
      g.restore();
    }
  }

  /* ---- inside the cave at night: fire, bedding, everyone around it, the bus wall at the mouth ----
     Same scale as the close-up search rooms on this painting (stage height / 175 per rig unit), so the hero is
     as big here as when they cleared the cave. Positions are fractions of the painted room (w-cave.webp). */
  const ROOM = {
    fire: [0.5, 0.705], floor: 0.765, back: 0.7,
    // the painted opening on the right, traced on the picture (x, y fractions)
    mouth: [[1, 0.13], [0.9625, 0.194], [0.9406, 0.239], [0.928, 0.311], [0.922, 0.378], [0.922, 0.467], [0.928, 0.533],
      [0.941, 0.6], [0.956, 0.667], [0.969, 0.711], [1, 0.72]],
    // bedding along the back wall, in order of the room upgrades: [x, sprite, width in rig units]
    // [x, sprite, width in rig units, depth: 0 by the back wall … 1 far inside the dark back chamber on the left]
    beds: [[0.19, 'straw', 112, 0], [0.8, 'bunk', 86, 0], [0.085, 'straw', 64, 1], [0.15, 'straw', 64, 0.7]],
  };
  // around the fire, in rig units from its centre: [dx, facing]; the hero takes the first seat
  const SEATS = [[-48, 1], [58, -1], [100, -1], [-108, 1]];
  let bedBox = null;
  W.onBed = (x, y) => !!bedBox && x > bedBox[0] && x < bedBox[2] && y > bedBox[1] && y < bedBox[3];

  function drawCave(scene, v, alpha) {
    const { ctx: g, vw: w, vh: h } = scene;
    const sleepQ = v.sleeping || 0;
    const { home, time: t, people, dog, walker } = v;
    g.save();
    g.globalAlpha = alpha;
    // cover-fit the painted room, exactly like the search close-up
    let ox = 0, oy = 0, cw = w, ch = h;
    if (ok(caveRoom)) {
      const z = Math.max(w / caveRoom.naturalWidth, h / caveRoom.naturalHeight);
      cw = caveRoom.naturalWidth * z; ch = caveRoom.naturalHeight * z; ox = (w - cw) / 2; oy = (h - ch) / 2;
      g.drawImage(caveRoom, ox, oy, cw, ch);
    } else { g.fillStyle = '#3b4246'; g.fillRect(0, 0, w, h); }
    const at = (fx, fy) => [ox + fx * cw, oy + fy * ch];
    const R = ch / 175;                       // px per rig unit (scavenge.js actorScale)
    const [fx, fy] = at(...ROOM.fire);
    const floor = oy + ROOM.floor * ch, back = oy + ROOM.back * ch;
    // the mouth: daylight in the painting becomes the bus side (or the night outside)
    g.save();
    g.beginPath(); ROOM.mouth.forEach(([x, y], i) => { const [px, py] = at(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); });
    g.closePath(); g.clip();
    g.fillStyle = '#1b2530'; g.fillRect(0, 0, w, h);
    if (home.blocked) {
      // the bus parked across the mouth, seen side-on from inside: its body fills the opening
      g.save();
      const [mx] = at(0.93, 0);
      g.translate(mx + 60 * R, oy + 0.75 * ch); g.scale(-R, R); g.translate(0, -Art.BUS.ground);   // its far side faces the fire
      Art.drawBusInterior(g, scene.bus, t, { rain: 0 });
      Art.drawBusBody(g, scene.bus, t, { rain: 0 });
      g.restore();
    }
    g.restore();
    // night: cool dark everywhere, then the firelight
    g.fillStyle = `rgba(14,22,34,${home.fire ? 0.5 : 0.66})`; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    if (home.fire || home.heater) glow(g, fx, fy - 40 * R, (90 + home.fire * 18) * R, 'rgba(255,150,70,A)', home.fire ? 0.32 + home.fire * 0.06 : 0.12);
    g.globalCompositeOperation = 'source-over';
    // bedding along the back wall
    // the hero's own bed is the straw bed (none yet: a blanket on the bare rock); more beds come with the room upgrades
    const nBeds = Math.min(4, [1, 2, 4][home.room]);
    { const [bx, , size] = ROOM.beds[0]; bedBox = [ox + bx * cw - size / 2 * R, back - 34 * R, ox + bx * cw + size / 2 * R, back + 8 * R]; }
    for (const i of [2, 3, 0, 1].filter(i => i < nBeds)) {   // the far beds first, behind the hero's
      const [bx, id, size, depth] = ROOM.beds[i];
      if (i === 0 && !home.strawBed) {
        g.fillStyle = '#6d7577'; g.beginPath(); Art.rr(g, ox + bx * cw - 52 * R, back - 3 * R, 92 * R, 4 * R, 2 * R); g.fill();
        continue;
      }
      if (depth) {   // the back chamber (里间): smaller and darker, further in
        g.save(); g.filter = `brightness(${1 - depth * 0.4})`;
        drawSpriteAt(g, id, ox + bx * cw, back - depth * 16 * R, R, false, { w: size });
        g.restore(); continue;
      }
      drawSpriteAt(g, id, ox + bx * cw, back, R, false, { w: size });
    }
    // the household: a crate shelf with the lantern, split wood stacked by the fire
    drawSpriteAt(g, 'shelf', ox + 0.6 * cw, back, R, false, { w: 44 });
    drawSpriteAt(g, 'lantern', ox + 0.6 * cw + 10 * R, back - 22 * R, R, false, { w: 11 });
    if (home.stock.fuel > 0) drawSpriteAt(g, 'woodpile', ox + 0.415 * cw, back, R, false, { w: home.stock.fuel >= 6 ? 34 : 26 });
    // the fire and its sparks
    if (home.fire) {
      flames(g, fx, fy - 2 * R, home.fire, t, R * 0.85);
      for (let i = 0; i < 5; i++) {
        const q = (t * 0.8 + i * 0.2) % 1;
        g.fillStyle = `rgba(255,199,117,${(1 - q) * 0.8})`;
        g.beginPath(); g.arc(fx + (seed(i + 43) - 0.5) * 12 * R + q * 5 * R, fy - 12 * R - q * 45 * R, 0.8 * R * (1 - q), 0, Math.PI * 2); g.fill();
      }
    }
    // the pot hangs over the fire on its tripod
    drawSpriteAt(g, 'tripod', fx, fy + 4 * R, R, false, { w: 42 });
    // everyone around the fire: residents stand and warm their hands, the hero sits on a stump
    people.forEach((p, i) => {
      const [dx, dir] = SEATS[i + 1] || [140 + i * 20, -1];
      drawSpriteAt(g, p.id, fx + dx * R, floor, R, dir < 0);
    });
    if (dog && Art.drawDog) {
      g.save(); g.translate(fx - 28 * R, floor + 2 * R); g.scale(R, R);
      Art.drawDog(g, { ...dog, state: 'lie', dir: 1 }, t);
      g.restore();
    }
    const hx = fx + SEATS[0][0] * R;
    // sitting pose (measured): feet hang ~12 rig units below the origin (8 for the child), the seat is ~6 above it.
    // Feet go on the floor and the stump is cut to reach exactly under the seat.
    const feet = Art.heroId() === 'kid' ? 8 : 12, seatTop = feet + 6;
    if (sleepQ < 1) {
      g.save(); g.globalAlpha *= 1 - sleepQ;
      drawSpriteAt(g, 'stump', hx + 4 * R, floor, R, false, { hu: seatTop });
      g.save(); g.translate(hx, floor - feet * R); g.scale(R, R);
      Art.drawHero(g, { ...walker, _rig: undefined, state: 'sit', dir: 1, hold: null, reach: null, x: undefined, y: undefined }, t);   // own pose, not blended with the walker's
      g.restore(); g.restore();
    } else drawSpriteAt(g, 'stump', hx + 4 * R, floor, R, false, { hu: seatTop });
    // lying on the straw bed: the same lying-down pose as the bus bed (head on the pillow, legs straight),
    // mapped onto the straw bed — its pillow is on the right, so the bus bed is mirrored onto it
    if (sleepQ > 0) {
      const [bx] = ROOM.beds[0], bedX = ox + bx * cw;
      const B = Art.BUS.bed, mid = (B.pillowX + B.footX) / 2, hx0 = Art.BUS.slots.bed + 6;
      const bedTop = home.strawBed ? 18 : 8;   // rig units above the floor: on the straw mattress, or on the rock
      g.save(); g.globalAlpha *= sleepQ;
      g.translate(bedX, back); g.scale(-R, R); g.translate(hx0 - mid + 14, -B.mattressY - bedTop + 7);   // bus mattress → straw bed top, head on the pillow
      // the blanket follows the body: the same cover as the bus bed, in straw-quilt or grey-wool colours
      const coverStyle = home.strawQuilt
        ? { quilt: '#e6c87a', quiltShade: '#b8913f', rose: 'rgba(181,83,47,0.85)', blue: 'rgba(120,88,36,0.35)', top: -15, hem: 1 }
        : { quilt: '#8b9496', quiltShade: '#6c7577', rose: 'rgba(230,226,214,0.55)', blue: 'rgba(40,46,48,0.25)', top: -15, hem: 1 };
      Art.drawHero(g, { ...walker, _rig: undefined, x: hx0, y: 0, state: 'sleep', sleepProgress: 1, dir: 1, hold: null, reach: null, pack: false, coverStyle, closedEyes: true }, t * 0.2);
      g.restore();
    }
    g.restore();
  }
  function drawSpriteAt(g, id, x, y, k, flip, override) {
    const s = override && SPR[id] ? { ...SPR[id], w: undefined, hu: undefined, h: undefined, ...override } : SPR[id];
    if (!s || !ok(s.img)) {
      const fb = FALLBACK[id]; if (!fb) return;
      g.save(); g.translate(x, y); g.scale(k * (flip ? -1 : 1), k); fb(g, cur.t); g.restore(); return;
    }
    const keep = view.k; view.k = k;
    const [w, hgt] = size(s);
    view.k = keep;
    g.save(); g.translate(x, y + hgt * s.foot); if (flip) g.scale(-1, 1);
    g.drawImage(s.img, -w / 2, -hgt, w, hgt); g.restore();
  }

  W.draw = function (scene, v) {
    const { ctx: g, vw: w, vh: h, dpr } = scene;
    layout(w, h);
    X.wall = v.home.wall >= 4 ? X.wallR2 : X.wallR;   // after the spring expansion the gate stands by the river
    cur = { t: v.time, spring: v.spring };
    const target = clamp(v.walker.x - w * 0.45, 0, Math.max(0, view.bw - w));
    cam.x = cam.ready ? damp(cam.x, target, 3.2, v.dt || 0.016) : target;
    cam.ready = true;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (v.night < 0.98) drawValley(scene, v);
    if (v.night > 0.02) {
      if (v.night < 0.98) { g.fillStyle = `rgba(18,33,52,${v.night * 0.7})`; g.fillRect(0, 0, w, h); }
      drawCave(scene, v, clamp((v.night - 0.35) / 0.6, 0, 1));
    }
    flakes(g, w, h, scene.reduceMotion ? 0 : v.time, v.night > 0.5 ? 0 : v.sky.snow, v.night);
  };
})();
