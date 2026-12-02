/* 余温公路 demo — scene: camera, world objects, particles, weather and the lighting pipeline. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P, W = Art.W, BUS = Art.BUS;
  const { clamp, lerp, damp, css, mix, TAU, Ease } = U;

  const S = (YW.Scene = {
    vw: 1, vh: 1, dpr: 1, t: 0,
    cam: { cx: 0, cy: 300, z: 1, zBase: 1, trauma: 0, st: 0, ox: 0, oy: 0 },
    camGoal: { cx: 0, cy: 300, z: 1, rate: 3 },
    look: { tod: 0.06, rain: 0, flash: 0, powerCut: 0, cityness: 1, smoke: 0, farHorde: 0, sirens: 0, fog: 0 },
    particles: [],
    rainDrops: [],
    reduceFlash: false,
    reduceMotion: false,
  });

  /* ---------- world objects ---------- */
  S.bus = {
    x: 0, bob: 0, tilt: 0, wheelRot: 0, speed: 0, shake: 0,
    engine: 0, running: false, hatch: 0, head: 0, board: 0, nameP: 0,
    built: { bed: 0, lamp: 0, garden: 0, barrel: 0 },
    lampOn: 0, flicker: null, ghost: null,
    plants: { growth: 0, wet: 0, thirsty: false },
    barrelLevel: 0, fuelGauge: 0, steer: 0,
    decor: { radio: 0 },
    cargo: { wood: 0, scrap: 0, wire: 0, cloth: 0, seed: 0, water: 0, food: 0, fuel: 0 },
  };
  S.floorY = () => W.GROUND - BUS.ground;
  S.hero = { space: 'bus', x: BUS.slots.idle, y: 0, dir: 1, state: 'idle', phase: 0, bag: 0, alpha: 1, hold: null, seed: 3, scale: 1, weapon: 'bat' };
  // 豆包 (chapter 3): follows the hero around the bus and the world; dozes while the bus drives
  S.dog = { space: 'bus', x: 110, y: 0, dir: 1, state: 'lie', phase: 0, alpha: 1, still: 0 };
  S.horde = { x: -1400, list: null, show: 0 };
  S.buildingState = { garage: 0, store: 0, gas: 0, nursery: 0 };
  S.buildingShake = { garage: 0, store: 0, gas: 0, nursery: 0 };
  S.streetLamps = [{ x: -250 }, { x: 288 }];
  S.site = null; // roadside stop { id, x, state }

  /* ---------- canvas ---------- */
  S.init = function (canvas) {
    S.canvas = canvas;
    S.ctx = canvas.getContext('2d');
    S.dark = Art.canvas(4, 4);
    S.dctx = S.dark.getContext('2d');
    S.grain = Art.makeGrain();
    Art.initLayers();
    S.horde.list = Art.makeHorde(30, 7);
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    S.reduceMotion = !!(mq && mq.matches);
    S.reduceFlash = S.reduceMotion;
  };
  S.resize = function (vw, vh, dpr) {
    S.vw = vw; S.vh = vh; S.dpr = dpr;
    S.canvas.width = Math.round(vw * dpr);
    S.canvas.height = Math.round(vh * dpr);
    const dr = 0.5;
    S.dark.width = Math.max(4, Math.round(vw * dpr * dr));
    S.dark.height = Math.max(4, Math.round(vh * dpr * dr));
    S.darkScale = dpr * dr;
    S.grainPat = S.ctx.createPattern(S.grain, 'repeat');
    S.rainDrops = [];
  };

  /* ---------- camera ---------- */
  S.frameRect = function (x0, y0, x1, y1, scr, rate) {
    // fit world rect into screen rect scr = {x, y, w, h} in CSS px
    const z = Math.min(scr.w / (x1 - x0), scr.h / (y1 - y0));
    const cx = (x0 + x1) / 2 - (scr.x + scr.w / 2 - S.vw / 2) / z;
    const cy = (y0 + y1) / 2 - (scr.y + scr.h / 2 - S.vh / 2) / z;
    S.camGoal.cx = cx; S.camGoal.cy = cy; S.camGoal.z = z;
    if (rate !== undefined) S.camGoal.rate = rate;
    return S.camGoal;
  };
  S.overview = function () {
    const z = Math.min(S.vw / 1060, S.vh / 395);
    S.camGoal.z = z;
    S.camGoal.cx = 6;
    S.camGoal.cy = 548 - S.vh / 2 / z + S.liftPx() / z;
    S.cam.zBase = z;
    return S.camGoal;
  };
  /* screen pixels the street is raised by so characters walk above the bottom HUD */
  S.liftPx = function () { return 46 * ((YW.UI && YW.UI.s) || 1); };
  S.snapCam = function () { Object.assign(S.cam, { cx: S.camGoal.cx, cy: S.camGoal.cy, z: S.camGoal.z }); };
  S.addTrauma = function (a) { if (!S.reduceMotion) S.cam.trauma = clamp(S.cam.trauma + a, 0, 1); };
  S.toScreen = function (x, y) { const c = S.cam; return [S.vw / 2 + (x - c.cx) * c.z + c.ox, S.vh / 2 + (y - c.cy) * c.z + c.oy]; };
  S.toWorld = function (sx, sy) { const c = S.cam; return [(sx - S.vw / 2 - c.ox) / c.z + c.cx, (sy - S.vh / 2 - c.oy) / c.z + c.cy]; };
  /* bus-local to world */
  S.busToWorld = function (lx, ly) { return [S.bus.x + lx, S.floorY() + ly + S.bus.bob]; };
  S.heroWorld = function () {
    const h = S.hero;
    if (h.space === 'bus') return S.busToWorld(h.x, h.y);
    if (h.space === 'roof') return S.busToWorld(h.x, BUS.roof - 14 + h.y);
    return [h.x, h.y];
  };

  /* ---------- particles ---------- */
  S.emit = function (o) {
    const p = Object.assign({ vx: 0, vy: 0, life: 1, size: 4, grow: 0, grav: 0, drag: 0, rot: 0, vr: 0, alpha: 1, kind: 'dust', color: '#ffffff' }, o);
    p.max = p.life;
    S.particles.push(p);
    return p;
  };
  S.burst = function (kind, x, y, n, opts) {
    opts = opts || {};
    for (let i = 0; i < n; i++) {
      const a = (opts.angle !== undefined ? opts.angle : -Math.PI / 2) + (Math.random() - 0.5) * (opts.spread !== undefined ? opts.spread : Math.PI);
      const sp = (opts.speed || 80) * (0.4 + Math.random() * 0.8);
      S.emit(Object.assign({
        kind, x: x + (Math.random() - 0.5) * (opts.w || 0), y: y + (Math.random() - 0.5) * (opts.h || 0),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: (opts.life || 0.8) * (0.6 + Math.random() * 0.7),
        size: (opts.size || 4) * (0.6 + Math.random() * 0.8),
        grow: opts.grow || 0, grav: opts.grav || 0, drag: opts.drag !== undefined ? opts.drag : 2,
        color: Array.isArray(opts.color) ? opts.color[i % opts.color.length] : (opts.color || '#fff'),
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8, alpha: opts.alpha || 1, glow: !!opts.glow,
      }, opts.extra || {}));
    }
  };
  function updateParticles(dt) {
    const ps = S.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
      if (p.follow) { p.x += S.bus.speed * dt * p.follow; }
    }
  }
  function drawParticles(g, glowPass) {
    for (const p of S.particles) {
      if (!!p.glow !== glowPass) continue;
      const k = p.life / p.max;
      const a = p.alpha * (p.kind === 'smoke' || p.kind === 'dust' || p.kind === 'puff' ? Math.min(1, k * 1.6) * Math.min(1, (1 - k) * 6 + 0.2) : k);
      if (a <= 0.01) continue;
      if (p.kind === 'spark') {
        g.strokeStyle = css(p.color, a);
        g.lineWidth = p.size * 0.5;
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
      } else if (p.kind === 'leaf') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.fillStyle = css(p.color, a); g.beginPath(); g.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, TAU); g.fill();
        g.restore();
      } else if (p.kind === 'drop') {
        g.fillStyle = css(p.color, a); g.beginPath(); g.ellipse(p.x, p.y, p.size * 0.5, p.size * 0.8, 0, 0, TAU); g.fill();
      } else if (p.kind === 'splash') {
        g.strokeStyle = css(p.color, a * 0.8); g.lineWidth = 1;
        g.beginPath(); g.ellipse(p.x, p.y, p.size * (1.4 - k), p.size * 0.35 * (1.4 - k), 0, Math.PI, TAU); g.stroke();
      } else if (p.kind === 'plank') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.fillStyle = css(p.color, a); g.fillRect(-p.size, -1.5, p.size * 2, 3);
        g.restore();
      } else if (p.kind === 'note') {
        g.fillStyle = css(p.color, a);
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.fill();
      } else {
        const r = p.size;
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, css(p.color, a * 0.9));
        gr.addColorStop(0.55, css(p.color, a * 0.55));
        gr.addColorStop(1, css(p.color, 0));
        g.fillStyle = gr;
        g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
    }
  }

  /* ---------- road-phase props by chunk ---------- */
  const chunks = new Map();
  function chunk(k) {
    if (chunks.has(k)) return chunks.get(k);
    const r = U.rng(9000 + k * 31);
    const x0 = k * 1200;
    const items = [];
    if (k >= 1) {
      for (let x = x0 + 120 + r() * 80; x < x0 + 1200; x += 300 + r() * 40) items.push({ kind: 'pole', x, seed: 0, lean: r.range(-0.12, 0.12) });
      const nTrees = 2 + Math.floor(r() * 4);
      for (let i = 0; i < nTrees; i++) items.push({ kind: 'tree', x: x0 + r() * 1200, seed: k * 10 + i, s: 0.8 + r() * 0.5 });
      if (r() < 0.55) items.push({ kind: 'wreck', x: x0 + 200 + r() * 800, seed: k * 3 + 1 });
      if (k % 3 === 2) items.push({ kind: 'sign', x: x0 + 600, seed: k });
    }
    if (k === 0 || k === 1) items.push({ kind: 'barricade', x: 1010, seed: 0 });
    items.sort((a, b) => (a.kind === 'tree' ? -1 : 0) - (b.kind === 'tree' ? -1 : 0));
    chunks.set(k, items);
    return items;
  }
  function drawProps(g, x0, x1, t) {
    if (x1 < 760) return;
    const k0 = Math.floor(x0 / 1200) - 1, k1 = Math.floor(x1 / 1200) + 1;
    const poles = [];
    for (let k = Math.max(0, k0); k <= k1; k++) {
      for (const it of chunk(k)) {
        if (S.look.coast && it.kind === 'tree') continue;
        if (it.kind !== 'pole' && [S.site, S.routeCamp].some((site) => site && Math.abs(it.x - site.x) < 240)) continue;
        if (it.x < 780 || it.x < x0 - 200 || it.x > x1 + 200) { if (it.kind === 'pole' && it.x > 780) poles.push(it); continue; }
        if (it.kind === 'pole') { poles.push(it); Art.blit(g, Art.prop('pole', 0), it.x, W.BASE + 6, 1, 1, it.lean); }
        else if (it.kind === 'tree') Art.blit(g, Art.prop('tree', it.seed), it.x, W.BASE + 2, it.s, it.s);
        else if (it.kind === 'wreck') Art.blit(g, Art.prop('wreck', it.seed), it.x, W.BASE + 14);
        else if (it.kind === 'sign') Art.blit(g, Art.prop('sign', it.seed), it.x, W.BASE + 4);
        else if (it.kind === 'barricade') {
          Art.blit(g, Art.prop('barricade', 0), it.x, W.BASE + 22);
        }
      }
    }
    // wires between poles
    poles.sort((a, b) => a.x - b.x);
    g.strokeStyle = 'rgba(40,40,40,0.75)'; g.lineWidth = 1.2;
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i], b = poles[i + 1];
      if (b.x - a.x > 420) continue;
      const ax = a.x + Math.sin(a.lean) * 214, bx = b.x + Math.sin(b.lean) * 214;
      for (const off of [-22, 24]) {
        g.beginPath(); g.moveTo(ax + off, W.BASE - 210); g.quadraticCurveTo((ax + bx) / 2, W.BASE - 168, bx + off, W.BASE - 210); g.stroke();
      }
    }
  }
  function barricadeLights(lights, t) {
    const x = 1010;
    const blink = Math.sin(t * 10) > 0;
    lights.push({ x: x - 50, y: W.BASE - 48, r: 46, c: blink ? '#ff4a3a' : '#3a7bff', i: 0.9, glowOnly: false });
  }

  /* ---------- update ---------- */
  S.update = function (dt) {
    S.t += dt;
    const c = S.cam, gl = S.camGoal;
    c.cx = damp(c.cx, gl.cx, gl.rate, dt);
    c.cy = damp(c.cy, gl.cy, gl.rate, dt);
    c.z = damp(c.z, gl.z, gl.rate, dt);
    // shake
    if (c.trauma > 0) {
      c.trauma = Math.max(0, c.trauma - dt * 1.4);
      c.st += dt * 30;
      const k = c.trauma * c.trauma;
      c.ox = Math.sin(c.st * 1.7) * 10 * k; c.oy = Math.sin(c.st * 2.3) * 7 * k;
    } else { c.ox = 0; c.oy = 0; }
    // bus motion
    const b = S.bus;
    b.wheelRot += (b.speed / BUS.wheelR) * dt;
    const drive = clamp(b.speed / 200, 0, 1);
    const idle = b.running ? 0.35 : 0;
    b.bob = Math.sin(S.t * 13) * (0.6 * drive + idle * 0.5) + Math.sin(S.t * 3.1) * 0.8 * drive + (b.shake > 0 ? Math.sin(S.t * 60) * b.shake * 2.2 : 0);
    b.tilt = Math.sin(S.t * 2.3) * 0.004 * drive;
    if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 2);
    b.x += b.speed * dt;
    // hero walk phase
    const h = S.hero;
    // walk phase follows the distance covered, so the planted foot does not skate (one step = half a cycle)
    const moved = Math.abs(h.x - (h._px ?? h.x)) * (h.scale || 1);
    h._px = h.x;
    if (h.state === 'walk' || h.state === 'run') {
      h.phase += moved > 0.01 && moved < 40 ? moved * Math.PI / Art.heroStride(h.state) : dt * (h.state === 'run' ? 15 : 9);
    }
    // engine smoke when broken
    if (b.engine < 1 && S.phaseFx !== 'off' && Math.random() < dt * 2.6) {
      const [wx, wy] = S.busToWorld(-262, -60);
      S.emit({ kind: 'smoke', x: wx - 4, y: wy, vx: -10 - Math.random() * 12, vy: -24 - Math.random() * 16, life: 2.6, size: 10, grow: 16, drag: 0.4, color: '#4b4a48', alpha: 0.55 });
    }
    // exhaust when running
    if (b.running && Math.random() < dt * (3 + b.speed * 0.03)) {
      const [wx, wy] = S.busToWorld(-276, 38);
      S.emit({ kind: 'smoke', x: wx, y: wy, vx: -30 - b.speed * 0.6, vy: -8, life: 1.4, size: 5, grow: 14, drag: 0.8, color: '#9a9690', alpha: 0.4 });
    }
    // dust behind wheels when driving
    if (b.speed > 60 && Math.random() < dt * 8) {
      const [wx] = S.busToWorld(BUS.wheels[0], 0);
      S.emit({ kind: 'dust', x: wx - 30, y: W.GROUND - 4, vx: -b.speed * 0.4, vy: -10, life: 1, size: 6, grow: 22, drag: 1.2, color: S.look.rain > 0.2 ? '#9fb0bd' : '#a79a85', alpha: 0.35 });
    }
    // dust motes inside the bus
    if (Math.random() < dt * 1.6) {
      const lx = lerp(-200, 110, Math.random());
      const [wx, wy] = S.busToWorld(lx, -20 - Math.random() * 100);
      S.emit({ kind: 'note', x: wx, y: wy, vx: (Math.random() - 0.5) * 4, vy: -3 - Math.random() * 3, life: 4, size: 0.9, color: b.lampOn > 0.3 ? '#ffe3a8' : '#dfe6e8', alpha: 0.6, insideBus: true });
    }
    // rain
    updateRain(dt);
    updateParticles(dt);
    // horde
    S.horde.show = damp(S.horde.show, S.horde.goalShow || 0, 2, dt);
    if (S.look.flash > 0) S.look.flash = Math.max(0, S.look.flash - dt * 2.2);
    updateDog(dt);
    S.onUpdate && S.onUpdate(dt);
  };

  /* ---------- rain ---------- */
  function updateRain(dt) {
    const want = Math.round(S.look.rain * 360 * Math.min(1.4, (S.vw * S.vh) / (1280 * 720)));
    const drops = S.rainDrops;
    while (drops.length < want) drops.push({ x: Math.random() * (S.vw + 200) - 100, y: Math.random() * S.vh, sp: 900 + Math.random() * 500, len: 14 + Math.random() * 14, layer: Math.random() < 0.35 ? 1 : 0 });
    if (drops.length > want) drops.length = want;
    const wind = 0.18 + S.bus.speed * 0.0006;
    for (const d of drops) {
      d.y += d.sp * dt * (d.layer ? 1.2 : 0.85) * (S.vh / 720);
      d.x -= d.sp * wind * dt * (S.vh / 720);
      if (d.y > S.vh + 20) {
        // splash on road
        if (Math.random() < 0.35) {
          const [wx, wy] = S.toWorld(d.x, S.vh * (0.82 + Math.random() * 0.16));
          if (wy > W.BASE + 30) S.emit({ kind: 'splash', x: wx, y: wy, life: 0.35, size: 5, color: '#cfe0ea', alpha: 0.7 });
        }
        d.y = -20 - Math.random() * 60; d.x = Math.random() * (S.vw + 300) - 50;
      }
      if (d.x < -60) d.x += S.vw + 160;
    }
    // roof splashes
    if (S.look.rain > 0.2 && Math.random() < dt * 14 * S.look.rain) {
      const lx = lerp(-230, 230, Math.random());
      const [wx, wy] = S.busToWorld(lx, BUS.roof - 2);
      S.emit({ kind: 'splash', x: wx, y: wy, life: 0.3, size: 4, color: '#dfeef6', alpha: 0.8 });
    }
  }

  /* ---------- lighting ---------- */
  function collectLights(env) {
    const L = [];
    const b = S.bus;
    const fy = S.floorY() + b.bob;
    for (const l of Art.busLights(b)) L.push(Object.assign({}, l, { x: b.x + l.x, y: fy + l.y }));
    const nightK = clamp((env.tod - 0.2) / 0.35, 0, 1);
    if (S.phase !== 'road' || b.x < 900) {
      for (const id in Art.BUILDINGS) {
        const B = Art.BUILDINGS[id];
        for (const l of B.lights) {
          let i = l.i * nightK * (1 - S.look.powerCut * (id === 'gas' ? 0.6 : 0.9));
          if (l.flicker) i *= Math.sin(S.t * 23) > -0.3 ? 1 : 0.2;
          if (i > 0.02) L.push({ x: B.x + l.x, y: W.BASE + l.y, r: l.r, c: l.c, i });
        }
      }
      for (const s of S.streetLamps) {
        const flick = S.look.powerCut > 0.5 && s.x > 0 ? (Math.sin(S.t * 17 + s.x) > 0.6 ? 0.1 : 1) : 1;
        const i = nightK * (1 - S.look.powerCut * 0.85) * flick;
        if (i > 0.02) L.push({ x: s.x + 14, y: W.BASE - 150, r: 150, c: '#ffd9a0', i: 0.8 * i, cone: 'down' });
      }
    }
    if (S.phase === 'road' || S.phase === 'depart') barricadeLights(L, S.t);
    for (const site of [S.site, S.routeCamp]) {
      if (!site) continue;
      for (const l of Art.SITES[site.id].lights) {
        if (l.state && !(site.state & l.state)) continue;
        let i = l.i * clamp(nightK + 0.25, 0, 1);
        if (l.flicker) i *= Math.sin(S.t * 19) > -0.2 ? 1 : 0.15;
        L.push({ x: site.x + l.x, y: W.BASE + l.y, r: l.r, c: l.c, i });
      }
    }
    return L;
  }

  /* ---------- render ---------- */
  S.render = function () {
    const g = S.ctx, vw = S.vw, vh = S.vh, dpr = S.dpr;
    const c = S.cam;
    const look = S.look;
    const env = Art.env(look.tod, look.rain);
    env.powerCut = look.powerCut;
    S.env = env;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, S.canvas.width, S.canvas.height);
    const wx0 = S.toWorld(0, 0)[0] - 40, wx1 = S.toWorld(vw, 0)[0] + 40;
    const setWorld = () => g.setTransform(dpr * c.z, 0, 0, dpr * c.z, dpr * (vw / 2 - c.cx * c.z + c.ox), dpr * (vh / 2 - c.cy * c.z + c.oy));

    // 1. near world
    setWorld();
    Art.drawRoad(g, wx0, wx1, env, S.t);
    drawProps(g, wx0, wx1, S.t);
    for (const site of [S.site, S.routeCamp]) {
      if (!site) continue;
      const half = (Art.SITES[site.id].w || 300) / 2 + 60;
      if (site.x > wx0 - half && site.x < wx1 + half) Art.blit(g, Art.site(site.id, site.state), site.x, W.BASE);
    }
    if (wx0 < 760 && wx1 > -760) drawTown(g, env);
    drawHorde(g, env);
    YW.VehicleDefense.draw(g, true);
    YW.Bridge.draw(g, true);
    drawBus(g, env);
    YW.Roadside.draw(g, S.field, wx0, wx1);
    YW.VehicleDefense.draw(g);
    YW.Bridge.draw(g);
    for (const shot of Object.values(S.bus.bowShots || {})) drawLifeShot(g, shot);
    drawDogAt(g, 'world');
    if (S.hero.space === 'world' && S.hero.alpha > 0) drawHeroAt(g, S.hero.x, S.hero.y);
    drawParticles(g, false);

    // 2. darkness with light holes
    const lights = collectLights(env);
    const dark = clamp(env.dark * (1 - look.flash * 0.9), 0, 0.9);
    const d = S.dctx, ds = S.darkScale;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, S.dark.width, S.dark.height);
    d.fillStyle = css(env.nightTint, dark);
    d.fillRect(0, 0, S.dark.width, S.dark.height);
    // interior shade (cabin is enclosed)
    d.setTransform(ds * c.z, 0, 0, ds * c.z, ds * (vw / 2 - c.cx * c.z + c.ox), ds * (vh / 2 - c.cy * c.z + c.oy));
    d.save();
    d.translate(S.bus.x, S.floorY() + S.bus.bob);
    d.beginPath(); Art.busOpenings(d);
    d.fillStyle = css(mix(env.nightTint, '#1b2235', 0.5), clamp(0.16 + dark * 0.22, 0, 0.5));
    d.fill();
    d.restore();
    d.globalCompositeOperation = 'destination-out';
    for (const l of lights) {
      if (l.glowOnly) continue;
      const rr = l.r * (l.bulb ? 1.6 : 1);
      const gr = d.createRadialGradient(l.x, l.y, 0, l.x, l.y, rr);
      gr.addColorStop(0, `rgba(0,0,0,${clamp(l.i, 0, 1)})`);
      gr.addColorStop(0.5, `rgba(0,0,0,${clamp(l.i * 0.55, 0, 1)})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = gr;
      d.fillRect(l.x - rr, l.y - rr, rr * 2, rr * 2);
      if (l.cone === true) {
        // headlight beam on the road
        const cg = d.createLinearGradient(l.x, 0, l.x + 360, 0);
        cg.addColorStop(0, `rgba(0,0,0,${l.i * 0.9})`); cg.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = cg;
        d.beginPath(); d.moveTo(l.x, l.y - 6); d.lineTo(l.x + 380, l.y - 40); d.lineTo(l.x + 380, l.y + 70); d.lineTo(l.x, l.y + 8); d.closePath(); d.fill();
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(S.dark, 0, 0, S.canvas.width, S.canvas.height);

    // 3. glows
    g.globalCompositeOperation = 'lighter';
    setWorld();
    const glowK = 0.18 + dark * 0.95;
    for (const l of lights) {
      const rr = l.r * (l.bulb ? 1.15 : 0.9);
      const a = clamp(l.i * glowK * (l.bulb ? 1.1 : 0.55), 0, 1);
      if (a < 0.01) continue;
      const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, rr);
      gr.addColorStop(0, css(l.c, a));
      gr.addColorStop(l.bulb ? 0.25 : 0.4, css(l.c, a * 0.45));
      gr.addColorStop(1, css(l.c, 0));
      g.fillStyle = gr;
      g.fillRect(l.x - rr, l.y - rr, rr * 2, rr * 2);
      if (l.cone === true) {
        const cg = g.createLinearGradient(l.x, 0, l.x + 340, 0);
        cg.addColorStop(0, css('#fff1c8', 0.3 * l.i * glowK)); cg.addColorStop(1, css('#fff1c8', 0));
        g.fillStyle = cg;
        g.beginPath(); g.moveTo(l.x, l.y - 5); g.lineTo(l.x + 360, l.y - 34); g.lineTo(l.x + 360, l.y + 60); g.lineTo(l.x, l.y + 7); g.closePath(); g.fill();
      }
      if (l.cone === 'down') {
        const cg = g.createLinearGradient(0, l.y, 0, l.y + 160);
        cg.addColorStop(0, css(l.c, 0.22 * a)); cg.addColorStop(1, css(l.c, 0));
        g.fillStyle = cg;
        g.beginPath(); g.moveTo(l.x - 6, l.y); g.lineTo(l.x + 6, l.y); g.lineTo(l.x + 60, l.y + 160); g.lineTo(l.x - 60, l.y + 160); g.closePath(); g.fill();
      }
      // reflections on wet road
      if (look.rain > 0.2 && !l.bulb && l.y < W.GROUND + 10) {
        const ry = W.GROUND + 8, rh = 70;
        const rg = g.createLinearGradient(0, ry, 0, ry + rh);
        rg.addColorStop(0, css(l.c, 0.22 * look.rain * l.i)); rg.addColorStop(1, css(l.c, 0));
        g.fillStyle = rg;
        g.fillRect(l.x - l.r * 0.25, ry, l.r * 0.5, rh);
      }
    }
    // interior window reflections on road
    if (look.rain > 0.2 && S.bus.lampOn > 0.2) {
      const fy = W.GROUND + 6;
      for (const [x, , w] of BUS.windows) {
        const rg = g.createLinearGradient(0, fy, 0, fy + 60);
        rg.addColorStop(0, css('#ffc073', 0.2 * look.rain * S.bus.lampOn)); rg.addColorStop(1, css('#ffc073', 0));
        g.fillStyle = rg; g.fillRect(S.bus.x + x + 6, fy, w - 12, 60);
      }
    }
    drawParticles(g, true);

    // 4. far layers & sky behind everything (front-to-back with destination-over)
    g.globalCompositeOperation = 'destination-over';
    const horizonScreen = S.toScreen(0, W.HORIZON)[1];
    const layer = (f) => {
      const zb = c.zBase || c.z;
      const s = zb + (c.z - zb) * f;
      const fixedH = vh / 2 + (W.HORIZON - (548 - vh / 2 / zb)) * zb - S.liftPx();
      const hy = fixedH + (horizonScreen - fixedH) * f;
      return { s, tx: vw / 2 - c.cx * f * s, ty: hy - W.HORIZON * s, dpr };
    };
    if (look.coast) {
      Art.drawCoastSea(g, layer(0.31), vw, env, S.t);
    } else {
      Art.drawFar(g, 'mid', layer(0.42), vw, env, S.t, look.cityness);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      Art.haze(g, vw, vh, layer(0.42).ty + W.HORIZON * layer(0.42).s + 30, 160, env.hor, 0.18 + look.rain * 0.2);
      if (look.sirens > 0.01) {
        for (let i = 0; i < 3; i++) {
          const sx = vw * (0.12 + i * 0.3), sy = layer(0.16).ty + (W.HORIZON - 10) * layer(0.16).s;
          const on = Math.sin(S.t * 8 + i * 2) > 0;
          const gr = g.createRadialGradient(sx, sy, 0, sx, sy, 60);
          gr.addColorStop(0, css(on ? '#ff5a4a' : '#4a7dff', 0.45 * look.sirens)); gr.addColorStop(1, css('#ff5a4a', 0));
          g.fillStyle = gr; g.fillRect(sx - 60, sy - 60, 120, 120);
        }
      }
      Art.drawSmokeColumns(g, layer(0.16), vw, env, S.t, look.smoke);
      Art.drawFar(g, 'skyline', layer(0.16), vw, env, S.t, look.cityness);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      Art.haze(g, vw, vh, layer(0.16).ty + W.HORIZON * layer(0.16).s + 20, 200, env.hor, 0.3 + look.rain * 0.2);
      if (look.farHorde > 0.01) {
        const L = layer(0.1);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const hx = vw * 0.04 + ((S.t * 6) % 40), hy = L.ty + (W.HORIZON + 4) * L.s;
        g.globalAlpha = look.farHorde;
        Art.drawFarHorde(g, hx, hy, 22, S.t, css(mix(env.mid, '#20242c', 0.75)), Math.max(0.8, L.s));
        g.globalAlpha = 1;
      }
      Art.drawFar(g, 'hillsNear', layer(0.1), vw, env, S.t, look.cityness);
      Art.drawFar(g, 'hillsFar', layer(0.06), vw, env, S.t, look.cityness);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      Art.haze(g, vw, vh, layer(0.06).ty + W.HORIZON * layer(0.06).s, 220, env.hor, 0.35);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    Art.drawSky(g, vw, vh, env, S.t, c.cx, layer(0.06).ty + W.HORIZON * layer(0.06).s);

    // 5. overlays
    g.globalCompositeOperation = 'source-over';
    // foreground plants (parallax > 1)
    const fgL = { s: c.z * 1.05, tx: vw / 2 - c.cx * 1.25 * c.z * 1.05, ty: vh - 600 * c.z * 1.05 + 20 * c.z, dpr };
    Art.drawForeground(g, fgL, vw, env);
    // rain (never inside the cabin)
    if (look.rain > 0.01) drawRain(g, env);
    // lightning flash
    if (look.flash > 0.01) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = `rgba(220,230,255,${(S.reduceFlash ? 0.08 : 0.32) * look.flash})`;
      g.fillRect(0, 0, vw, vh);
    }
    // vignette + paper grain
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vg = g.createRadialGradient(vw / 2, vh * 0.55, Math.min(vw, vh) * 0.35, vw / 2, vh * 0.55, Math.max(vw, vh) * 0.75);
    vg.addColorStop(0, 'rgba(10,8,12,0)'); vg.addColorStop(1, `rgba(10,8,12,${0.38 + env.dark * 0.25})`);
    g.fillStyle = vg; g.fillRect(0, 0, vw, vh);
    if (S.grainPat) {
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.07;
      g.fillStyle = S.grainPat;
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  };

  function drawTown(g, env) {
    for (const f of Art.FILLERS) Art.blit(g, Art.house(f.seed), f.x, W.BASE);
    const nightK = clamp((env.tod - 0.2) / 0.35, 0, 1);
    for (const id in Art.BUILDINGS) {
      const B = Art.BUILDINGS[id];
      const shake = S.buildingShake[id] || 0;
      const ox = shake > 0 ? Math.sin(S.t * 50) * 1.6 * shake : 0;
      Art.blit(g, Art.building(id, S.buildingState[id]), B.x + ox, W.BASE);
      // warm windows at dusk
      for (const w of B.windows) {
        const a = w.a * nightK * (1 - S.look.powerCut * 0.85);
        if (a < 0.02) continue;
        g.fillStyle = `rgba(255,196,110,${a})`;
        g.fillRect(B.x + w.x + ox, W.BASE + w.y, w.w, w.h);
      }
    }
    // street lamps
    for (const s of S.streetLamps) {
      g.fillStyle = '#4d5452'; g.fillRect(s.x - 2, W.BASE - 160, 4, 184);
      g.beginPath(); g.moveTo(s.x, W.BASE - 158); g.quadraticCurveTo(s.x + 4, W.BASE - 170, s.x + 16, W.BASE - 166); g.lineWidth = 3; g.strokeStyle = '#4d5452'; g.stroke();
      g.fillStyle = '#3e4442'; g.beginPath(); Art.rr(g, s.x + 6, W.BASE - 166, 18, 7, 3); g.fill();
      const lit = nightK * (1 - S.look.powerCut * 0.85);
      g.fillStyle = css(mix('#d9d4c4', '#fff1c8', lit)); g.fillRect(s.x + 9, W.BASE - 160, 12, 2.5);
    }
    // location pips & shake decay handled elsewhere
  }

  function drawHorde(g, env) {
    const H = S.horde;
    if (H.show < 0.01) return;
    const glow = clamp(env.dark * 1.4, 0, 1);
    g.save();
    g.globalAlpha = H.show;
    // dust cloud
    for (let i = 0; i < 6; i++) {
      const x = H.x - 80 - i * 70, y = W.GROUND - 30 - (i % 2) * 18;
      const gr = g.createRadialGradient(x, y, 0, x, y, 90);
      gr.addColorStop(0, css(mix(env.hor, '#6a6660', 0.6), 0.35)); gr.addColorStop(1, css('#6a6660', 0));
      g.fillStyle = gr; g.fillRect(x - 90, y - 90, 180, 180);
    }
    for (const z of H.list) {
      const down = H.down?.get(z), shot = S.bus.bowShots?.rear;
      const isHit = down !== undefined;
      if (isHit && down !== shot?.at) continue;
      const age = isHit ? S.t - down - lifeShotDuration(shot) : 0;
      if (isHit && age >= 0.66) continue;
      const fall = isHit ? Ease.outCubic(clamp(age / 0.4, 0, 1)) : 0;
      g.save();
      if (isHit) g.globalAlpha *= 1 - clamp((age - 0.33) / 0.33, 0, 1);
      g.translate(isHit ? shot.to[0] - 18 * fall : H.x + z.dx, W.GROUND + 6 + z.dy);
      if (fall) g.rotate(-1.37 * fall);
      Art.drawZombie(g, z, S.t, glow);
      g.restore();
    }
    // fog in front
    const fx = H.x - 160;
    const fg = g.createLinearGradient(fx - 300, 0, fx + 220, 0);
    fg.addColorStop(0, css(mix(env.hor, '#8a8f96', 0.5), 0.55)); fg.addColorStop(1, css('#8a8f96', 0));
    g.fillStyle = fg; g.fillRect(fx - 300, W.BASE - 120, 520, 260);
    g.restore();
  }

  function lifeShotDuration({ from, to }) {
    return clamp(Math.hypot(to[0] - from[0], to[1] - from[1]) / 2200, 0.16, 0.34);
  }

  function drawLifeShot(g, shot) {
    const q = (S.t - shot.at) / lifeShotDuration(shot);
    if (q < 0 || q > 1) return;
    const { from, to } = shot;
    const tail = Math.max(0, q - 0.09);
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = '#ffe1a7'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(lerp(from[0], to[0], tail), lerp(from[1], to[1], tail));
    g.lineTo(lerp(from[0], to[0], q), lerp(from[1], to[1], q)); g.stroke();
    g.restore();
  }

  const dogOn = () => YW.Game?.state?.()?.companion === 'dog';
  S.dogBedX = () => S.bus.x + 10;     // its bed (豆包的小窝) sits on the ground in front of the parked bus
  function updateDog(dt) {
    if (!dogOn()) return;
    const d = S.dog, h = S.hero, gs = YW.Game.state();
    const parked = gs.phase === 'camp' || gs.phase === 'dawn';
    const bed = parked && YW.Monet?.owned('dogbed') && h.space !== 'world';
    let space = h.space === 'roof' ? 'bus' : h.space, tx, rest = false;
    if (bed) { space = 'world'; tx = S.dogBedX(); rest = true; }
    else if (h.space === 'bus' && (h.state === 'drive' || S.bus.speed > 8)) { tx = 118; rest = true; }
    else tx = h.x - (h.dir || 1) * 30;
    if (h.space === 'bus' && !bed) tx = clamp(tx, BUS.rear + 40, BUS.door + 12);
    if (d.space !== space) {                      // hops in / out with the hero
      d.space = space; d.x = space === 'world' ? (bed ? tx : h.x - (h.dir || 1) * 24) : clamp(h.x, BUS.rear + 40, BUS.door + 12);
      d.y = space === 'world' ? W.WALK : 0; d.alpha = 0;
    }
    d.alpha = Math.min(space === 'world' && !bed ? h.alpha : 1, d.alpha + dt * 3);
    if (space === 'world') d.y = bed ? W.WALK + 6 : h.y;
    const dx = tx - d.x;
    if (Math.abs(dx) > 5) {
      const v = Math.min(Math.abs(dx) * 3.2, Math.abs(dx) > 90 ? 210 : 120);
      d.x += Math.sign(dx) * Math.min(Math.abs(dx), v * dt);
      d.dir = Math.sign(dx); d.state = v > 150 ? 'run' : 'walk'; d.still = 0;
      d.phase += v * dt * 0.16;
    } else {
      d.still += dt;
      d.state = rest || d.still > 7 ? 'lie' : 'sit';
      if (!rest && h.space === d.space && Math.abs(h.x - d.x) > 2) d.dir = Math.sign(h.x - d.x);
    }
  }
  function drawDogAt(g, space) {
    const d = S.dog;
    if (!dogOn() || d.space !== space || d.alpha <= 0.01) return;
    if (space === 'world' && YW.Game.state().phase !== 'road' && YW.Monet?.owned('dogbed')) Art.drawDogBed?.(g, S.dogBedX(), W.WALK + 8);
    g.save();
    g.translate(d.x, d.y);
    if (d.alpha < 1) g.globalAlpha = d.alpha;
    Art.drawDog?.(g, d, S.t);
    g.restore();
  }

  function drawHeroAt(g, x, y) {
    const h = S.hero;
    g.save();
    g.translate(x, y);
    if (h.scale !== 1) g.scale(h.scale, h.scale);
    if (h.alpha < 1) g.globalAlpha = h.alpha;
    Art.drawHero(g, h, S.t);
    g.restore();
  }

  function drawBus(g, env) {
    const b = S.bus;
    // contact shadow
    g.fillStyle = 'rgba(10,12,14,0.32)';
    g.beginPath(); g.ellipse(b.x + 6, W.GROUND + 2, 300, 10, 0, 0, TAU); g.fill();
    g.save();
    g.translate(b.x, S.floorY() + b.bob);
    if (b.tilt) g.rotate(b.tilt);
    Art.drawBusInterior(g, b, S.t, env, (gg) => {
      drawDogAt(gg, 'bus');
      if (S.hero.space === 'bus' && S.hero.alpha > 0) drawHeroAt(gg, S.hero.x, S.hero.y);
      // interior dust motes
    }, S.hero.space === 'bus' && S.hero.alpha > 0 ? Art.bedRestAmount(S.hero) : 0);
    Art.drawBusBody(g, b, S.t, env);
    Art.drawWasteBox(g, b);
    Art.drawVehicleBows(g, b, S.t);
    Art.drawBusRoof(g, b, S.t, env);
    if (S.hero.space === 'roof' && S.hero.alpha > 0) drawHeroAt(g, S.hero.x, BUS.roof - 14 + S.hero.y);
    g.restore();
  }

  function drawRain(g, env) {
    const dpr = S.dpr, c = S.cam;
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // clip: everything except the bus openings
    g.beginPath();
    g.rect(0, 0, S.vw, S.vh);
    g.save();
    const m = new DOMMatrix([c.z, 0, 0, c.z, S.vw / 2 - c.cx * c.z + c.ox, S.vh / 2 - c.cy * c.z + c.oy]).translate(S.bus.x, S.floorY() + S.bus.bob);
    const p = new Path2D();
    Art.busOpenings(p);
    const outer = new Path2D();
    outer.rect(0, 0, S.vw, S.vh);
    outer.addPath(p, m);
    g.restore();
    g.clip(outer, 'evenodd');
    const wind = 0.18 + S.bus.speed * 0.0006;
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? `rgba(215,230,240,${0.5 * env.rain})` : `rgba(180,200,215,${0.28 * env.rain})`;
      g.lineWidth = pass ? 1.4 : 1;
      g.beginPath();
      for (const d of S.rainDrops) {
        if (d.layer !== pass) continue;
        const l = d.len * (S.vh / 720) * (pass ? 1.2 : 0.8);
        g.moveTo(d.x, d.y);
        g.lineTo(d.x + l * wind, d.y - l);
      }
      g.stroke();
    }
    g.restore();
  }
})();
