/* 片区 (chapters 4–5): instead of driving straight past the day's stop, the bus turns off into a district and the view
   switches to a top-down map. Five searchable places sit at the end of short side roads; each shows what can be
   found there, how long it takes and whether it is noisy. Tap one and the bus drives there along the roads; the
   search itself is the usual close-up room. Noise brings a horde in along the roads from the entrance. Leaving by
   the far exit returns to the side-on road and the camp.
   The map pictures are Codex's (art/prompts/map_*.prompt.txt → assets/maps/*.webp); every position here matches
   the fixed road layout written into those prompts (percent of width / height). */
(function () {
  'use strict';
  const YW = window.YW;
  const { UI, U, DATA: D } = YW;
  const I = D.ICON;
  const { clamp, lerp } = U;

  // the fixed layout (see the prompts): main road with five junctions, a parking pad at the end of each side road
  const MAIN = [[0, 58], [22, 55], [25, 55], [38, 53], [50, 50], [58, 49], [72, 48], [75, 48], [86, 46], [100, 45]];
  const SLOTS = {
    A: { junction: [22, 55], pad: [22, 28], up: true },
    B: { junction: [38, 53], pad: [38, 78], up: false },
    C: { junction: [58, 49], pad: [58, 24], up: true },
    D: { junction: [72, 48], pad: [72, 78], up: false },
    F: { junction: [86, 46], pad: [86, 24], up: true },
  };
  const SCALE = [16, 9];                // % → road units, so distances follow the 16:9 picture
  const BUS_SPEED = 150;                // road units per second
  const CATCH = 70;                     // the horde reaches the bus inside this many road units

  const dock = (id) => D.SITES.roadDock.spots.find((s) => s.id === id);
  const rs = {
    rsWreck: { id: 'rsWreck', name: '抛锚的车', kind: '快速', dur: 5, loot: { fuel: 3, water: 1, cloth: 1 } },
    rsShack: { id: 'rsShack', name: '路边小店', kind: '深入', dur: 7, loot: { food: 2, scrap: 1, wire: 1 } },
    rsField: { id: 'rsField', name: '田边农具棚', kind: '建材', dur: 6, loot: { wood: 2, seed: 2 } },
    rsKitchen: { id: 'rsKitchen', name: '农舍厨房', kind: '食水', dur: 6, loot: { food: 2, water: 1 } },
  };
  const site = (id, n) => D.SITES[id].spots[n];
  const DISTRICTS = {
    roadCheckpoint: { map: 'map_checkpoint', ground: '#7d8a6a', water: [92, 0, 8, 100], name: '桥头检查站片区',
      places: { A: site('roadCheckpoint', 0), B: rs.rsWreck, C: site('roadCheckpoint', 2), D: rs.rsShack, F: site('roadCheckpoint', 1) },
      look: { A: 'truck', B: 'car', C: 'drums', D: 'shop', F: 'hut' } },
    roadBridge: { map: 'map_bridge', ground: '#71856b', water: [0, 0, 100, 5], name: '断桥引道片区',
      places: { A: site('roadBridge', 0), B: rs.rsField, C: site('roadBridge', 1), D: rs.rsKitchen, F: site('roadBridge', 2) },
      look: { A: 'crates', B: 'shed', C: 'shed', D: 'house', F: 'tanks' } },
    roadLighthouse: { map: 'map_lighthouse', ground: '#8a8d70', water: [0, 0, 100, 5], name: '海崖灯塔片区',
      places: { A: site('roadLighthouse', 0), B: rs.rsWreck, C: site('roadLighthouse', 1), D: dock('fishstall'), F: site('roadLighthouse', 2) },
      look: { A: 'house', B: 'car', C: 'tower', D: 'shop', F: 'tanks' } },
    roadSeawall: { map: 'map_tide', ground: '#8f8a6c', water: [82, 86, 18, 14], name: '退潮装卸点片区',
      places: { A: site('roadSeawall', 0), B: rs.rsShack, C: site('roadSeawall', 1), D: dock('boathouse'), F: site('roadSeawall', 2) },
      look: { A: 'warehouse', B: 'shop', C: 'shed', D: 'boathouse', F: 'tanks' } },
  };

  const load = (src) => { const img = new Image(); img.src = src; return img; };
  const ok = (img) => img && img.complete && img.naturalWidth > 0;
  const MAP_ART = false;   // set once Codex's maps are cut into assets/maps (map_*.webp, bus.webp, horde.webp, horde_big.webp)
  const art = MAP_ART ? {
    bus: load('assets/maps/bus.webp'), horde: load('assets/maps/horde.webp'), hordeBig: load('assets/maps/horde_big.webp'),
  } : {};
  const maps = {};

  const Ds = (YW.District = {});
  let d = null;     // the open district
  let el = null, cv = null, g = null, raf = 0;

  const toU = ([x, y]) => [x * SCALE[0], y * SCALE[1]];
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * SCALE[0], (a[1] - b[1]) * SCALE[1]);
  const mainIndex = (p) => MAIN.findIndex((q) => q[0] === p[0] && q[1] === p[1]);

  // a route as a list of map points: back down the current side road, along the main road, up the next side road
  function route(fromSlot, toSlot) {
    const pts = [];
    const from = fromSlot ? SLOTS[fromSlot] : null, to = toSlot ? SLOTS[toSlot] : null;
    if (from) pts.push(from.junction);
    const i0 = from ? mainIndex(from.junction) : mainIndex(d.at.main);
    const i1 = to ? mainIndex(to.junction) : MAIN.length - 1;
    const step = i1 >= i0 ? 1 : -1;
    for (let i = i0; i !== i1 + step; i += step) pts.push(MAIN[i]);
    if (to) pts.push(to.pad);
    return pts;
  }
  const pathLength = (pts, from) => pts.reduce((sum, p, i) => sum + dist(i ? pts[i - 1] : from, p), 0);
  // where along a polyline (from a start point) the given distance lands
  function along(start, pts, s) {
    let prev = start;
    for (const p of pts) {
      const seg = dist(prev, p);
      if (s <= seg) { const q = seg ? s / seg : 1; return [lerp(prev[0], p[0], q), lerp(prev[1], p[1], q), Math.atan2((p[1] - prev[1]) * SCALE[1], (p[0] - prev[0]) * SCALE[0])]; }
      s -= seg; prev = p;
    }
    return [prev[0], prev[1], 0];
  }

  Ds.has = (siteId) => !!DISTRICTS[siteId];
  Ds.active = () => !!d;
  Ds.debug = () => d;   // test hook: the open district's live state (bus, horde, searching…)

  /* open the district for today's stop. hooks: { day, ambush, ambushDanger, tough, site, bank(loot), done(stats), hurt(), bolt() } */
  Ds.open = function (siteId, hooks) {
    const def = DISTRICTS[siteId];
    if (!def || d) return;
    const doneMap = hooks.doneMap;
    d = {
      def, hooks, siteId,
      bus: [...MAIN[0], 0], at: { main: MAIN[0], slot: null }, moving: null,
      horde: null, alarm: false, searching: null, found: {}, t: 0,
      done: Object.fromEntries(Object.entries(def.places).map(([slot, p]) => [slot, !!doneMap[`${hooks.day}:${p.id}`]])),
    };
    if (MAP_ART && !maps[def.map]) maps[def.map] = load(`assets/maps/${def.map}.webp`);
    mount();
    UI.toast(`进入${def.name}<small>点地图上的地点，车会开过去。有响声的地方会引来尸群。</small>`, 'wheel', 3.6);
    // the bus pulls in from the entrance a little way
    driveTo([[12, 57]], null);
  };

  function mount() {
    el = document.createElement('section');
    el.className = 'district';
    el.innerHTML = `
      <canvas class="district-map"></canvas>
      <header class="district-top paper"><b>${d.def.name}</b><span class="district-horde" data-calm="true">尸群还没察觉</span></header>
      <div class="district-pins"></div>
      <button type="button" class="district-exit">离开片区 <small>去营地</small> ›</button>`;
    UI.el.ui.insertBefore(el, UI.el.modals);
    cv = el.querySelector('canvas'); g = cv.getContext('2d');
    const pins = el.querySelector('.district-pins');
    for (const [slot, p] of Object.entries(d.def.places)) {
      const s = SLOTS[slot];
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'district-pin'; b.dataset.slot = slot;
      b.dataset.up = String(s.up);
      b.dataset.side = slot === 'F' || slot === 'C' ? 'l' : 'r';   // the card sits beside the place, so the building stays visible
      // beside the building (which stands just behind the pad, away from the main road)
      b.style.left = s.pad[0] + '%'; b.style.top = (s.up ? s.pad[1] - 11 : s.pad[1] + 11) + '%';
      b.innerHTML = `<b>${p.name}</b><span class="loot">${Object.entries(p.loot).map(([k, n]) => `${I[k] || ''}<i>${n}</i>`).join('')}</span>
        <small>${p.dur} 秒${p.noisy ? ' · <em>有响声</em>' : ''}</small>`;
      b.onclick = () => go(slot);
      pins.appendChild(b);
    }
    el.querySelector('.district-exit').onclick = leave;
    document.body.classList.add('in-district');
    sync();
    raf = requestAnimationFrame(frame);
  }

  function sync() {
    if (!el) return;
    for (const b of el.querySelectorAll('.district-pin')) {
      const slot = b.dataset.slot;
      b.classList.toggle('done', d.done[slot]);
      b.classList.toggle('here', d.at.slot === slot && !d.moving);
      b.disabled = !!d.searching || !!d.moving || d.done[slot];
      b.querySelector('small').innerHTML = d.done[slot] ? '已搜过' : `${d.def.places[slot].dur} 秒${d.def.places[slot].noisy ? ' · <em>有响声</em>' : ''}`;
    }
    el.querySelector('.district-exit').disabled = !!d.searching || !!d.moving;
  }

  function driveTo(pts, slot) {
    return new Promise((resolve) => {
      const from = [d.bus[0], d.bus[1]];
      d.moving = { from, pts, len: pathLength(pts, from), s: 0, slot, resolve };
      YW.Audio?.sfx('engineStart');
      sync();
    });
  }

  async function go(slot) {
    if (!d || d.moving || d.searching || d.done[slot]) return;
    const me = d;   // this district: if it is closed meanwhile (death, back to the title), stop here
    if (d.at.slot !== slot) await driveTo(route(d.at.slot, slot), slot);
    if (d !== me) return;
    d.at = { main: SLOTS[slot].junction, slot };
    await search(slot);
  }

  async function search(slot) {
    const p = d.def.places[slot], hooks = d.hooks, Scav = YW.Scav, me = d;
    const gone = () => d !== me;   // closed while searching (death, back to the title): a later district is not ours
    d.searching = slot; sync();
    // noise: the noisy ones always bring the dead, the quiet ones sometimes
    if (!d.alarm && (p.noisy || Math.random() < 0.35)) raiseAlarm();
    let started = false, left = false, done = false;
    el.style.visibility = 'hidden';   // the close-up takes the screen; the map comes back afterwards
    Scav.openRoad({ id: p.id, duration: p.dur, bag: {}, onSearch: () => { started = true; }, onAbort: () => { left = true; }, onLeave: () => { left = true; },
      backLabel: '回到车上' });
    while (!started && !left && !gone()) await YW.wait(0.05);
    if (started && !left && !gone()) {
      let t0 = YW.Clock.t, ambush = Math.random() < (hooks.ambush || 0) ? 0.3 + Math.random() * 0.35 : 2;
      for (;;) {
        await YW.wait(0.05);
        if (left || gone() || d.caught) break;
        const q = clamp((YW.Clock.t - t0) / p.dur, 0, 1);
        if (q >= ambush) {
          ambush = 2;
          const f0 = YW.Clock.t;
          const r = await Scav.roadIntrude(hooks.ambushDanger || 0.5, { tough: Math.random() < (hooks.tough || 0), cancelled: () => left || gone() || d.caught });
          t0 += YW.Clock.t - f0;
          if (r === 'fled') { left = true; break; }
        }
        Scav.roadProgress(q);
        if (q >= 1) { done = true; break; }
      }
    }
    if (done && !gone() && !d.caught) {
      YW.Audio?.sfx('loot');
      Scav.roadLoot(p.loot);
      await YW.wait(1.2);
      if (gone()) return;
      hooks.bank(p.loot, p.id);
      for (const [k, n] of Object.entries(p.loot)) d.found[k] = (d.found[k] || 0) + n;
      d.done[slot] = true;
    }
    if (gone()) return;   // close() already shut the close-up
    Scav.closeRoad();
    if (el) el.style.visibility = '';
    if (d.caught) {
      d.caught = false;
      UI.toast('尸群围到车边<small>没翻完的东西只能扔下，赶紧开车。</small>', 'zombie', 3, 'warn');
    }
    d.searching = null;
    sync();
  }

  function raiseAlarm() {
    d.alarm = true;
    // the horde comes in at the entrance and follows the roads toward wherever the bus is
    d.horde = { p: [...MAIN[0]], speed: Math.max(40, (pathLength(MAIN.slice(1), MAIN[0]) * 0.55) / (d.hooks.site.safeSeconds || 30)), big: false, shot: 0 };
    YW.Audio?.sfx('alert');
    UI.toast('响声引来了尸群<small>它们从片区入口沿路过来了。</small>', 'zombie', 3.2, 'warn');
  }

  // the horde walks the same roads: toward the junction of the bus's side road, then up it
  function hordeStep(dt) {
    const h = d.horde;
    if (!h) return;
    const target = d.moving ? [d.bus[0], d.bus[1]] : d.at.slot ? SLOTS[d.at.slot].pad : [d.bus[0], d.bus[1]];
    const pts = [];
    const onMainX = h.p[0];
    const tj = d.at.slot ? SLOTS[d.at.slot].junction : null;
    if (tj && Math.abs(h.p[0] - tj[0]) > 0.3) {
      const dir = tj[0] > onMainX ? 1 : -1;
      for (const q of (dir > 0 ? MAIN : [...MAIN].reverse())) if ((q[0] - onMainX) * dir > 0 && (q[0] - tj[0]) * dir <= 0) pts.push(q);
    }
    pts.push(target);
    const [x, y] = along(h.p, pts, h.speed * dt);
    h.p = [x, y];
    const gap = dist(h.p, [d.bus[0], d.bus[1]]);
    h.gap = gap;
    // the rear crossbow keeps them off while it has bolts (the last one stays for the boarders)
    if (gap < CATCH * 3 && d.t - h.shot > 1.5 && d.hooks.bolt?.()) {   // the cooldown first: no bolt spent while reloading
      h.shot = d.t;
      const back = along(h.p, [MAIN[0]], 30);
      h.p = [back[0], back[1]];
    }
    if (gap < CATCH) caught();
  }

  function caught() {
    const h = d.horde;
    d.hooks.hurt?.();
    if (d.searching) d.caught = true;
    // the bus lurches away; the horde is knocked back along the road
    const back = along(h.p, [MAIN[0]], 260);
    h.p = [back[0], back[1]];
  }

  async function leave() {
    if (!d || d.moving || d.searching) return;
    const me = d;
    await driveTo(route(d.at.slot, null), null);
    if (d === me) close(true);
  }

  function close(finished) {
    if (!d) return;
    const { hooks, found, moving, searching } = d;
    cancelAnimationFrame(raf); raf = 0;
    if (searching) YW.Scav.closeRoad();   // the close-up of the place being searched goes too
    el?.remove(); el = null;
    document.body.classList.remove('in-district');
    d = null;
    moving?.resolve();   // a drive in progress ends; its go() sees the district is gone and stops
    if (finished) hooks.done(found);
  }
  Ds.close = () => close(false);

  /* ---------------- drawing ---------------- */
  function frame() {
    if (!d || !el) return;
    raf = requestAnimationFrame(frame);
    const dt = YW.Clock.paused ? 0 : Math.min(0.05, (performance.now() - (d.last || performance.now())) / 1000) * (YW.Clock.speed || 1);
    d.last = performance.now();
    d.t += dt;
    const m = d.moving;
    if (m && dt) {
      m.s = Math.min(m.len, m.s + BUS_SPEED * dt);
      const [x, y, a] = along(m.from, m.pts, m.s);
      d.bus = [x, y, a];
      if (m.s >= m.len) { d.moving = null; if (m.slot) d.at = { main: SLOTS[m.slot].junction, slot: m.slot }; sync(); m.resolve(); }
    }
    if (dt && !YW.Scav.open) hordeStep(dt);
    else if (dt && d.searching) hordeStep(dt);
    const hud = el.querySelector('.district-horde');
    if (d.horde) {
      const secs = Math.max(0, Math.round((d.horde.gap - CATCH) / d.horde.speed));
      hud.textContent = secs > 0 ? `尸群离车约 ${secs} 秒` : '尸群到车边了！';
      hud.dataset.calm = String(secs > 12);
    }
    draw();
  }

  function draw() {
    const w = el.clientWidth, h = el.clientHeight, dpr = window.devicePixelRatio || 1;
    el.style.setProperty('--h', h + 'px'); el.style.setProperty('--w', w + 'px');
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); scenery = null; }
    g.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0);
    const P = (p) => [p[0] / 100 * w, p[1] / 100 * h];
    const img = maps[d.def.map];
    if (ok(img)) g.drawImage(img, 0, 0, w, h);
    else drawMap(w, h, P);
    if (d.horde) drawHorde(P(d.horde.p), h, d.horde);
    drawBusTop(P(d.bus), d.bus[2] || 0, h);
  }

  /* ---------- the drawn map (until Codex's painted maps are in): seen from straight above ---------- */
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const segDist = (p, a, b) => {   // in % space, x scaled to the 16:9 picture
    const ax = a[0] * 1.78, ay = a[1], bx = b[0] * 1.78, by = b[1], px = p[0] * 1.78, py = p[1];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const buildingBox = (slot) => { const s = SLOTS[slot]; return { x: s.pad[0], y: s.up ? s.pad[1] - 11 : s.pad[1] + 11, w: 14, h: 12 }; };
  let scenery = null;
  function makeScenery() {
    const roads = [MAIN.slice(0, -1).map((p, i) => [p, MAIN[i + 1]]), Object.values(SLOTS).map((s) => [s.junction, s.pad])].flat();
    const [wx, wy, ww, wh] = d.def.water;
    const free = (p, r) => roads.every(([a, b]) => segDist(p, a, b) > 6 + r) && !(p[0] > wx - 2 && p[0] < wx + ww + 2 && p[1] > wy - 2 && p[1] < wy + wh + 2) &&
      Object.keys(SLOTS).every((sl) => { const B = buildingBox(sl); return Math.abs(p[0] - B.x) > B.w / 2 + r + 1 || Math.abs(p[1] - B.y) > B.h / 2 + r + 2; });
    const out = { trees: [], cars: [], puddles: [], tufts: [] };
    for (let i = 0; i < 140 && out.trees.length < 34; i++) { const p = [rnd(i) * 100, rnd(i + 500) * 100]; if (free(p, 3)) out.trees.push([...p, 2.2 + rnd(i + 90) * 2]); }
    for (let i = 0; i < 60 && out.puddles.length < 8; i++) { const p = [rnd(i + 900) * 100, rnd(i + 1300) * 100]; if (free(p, 1)) out.puddles.push(p); }
    for (let i = 0; i < 300 && out.tufts.length < 90; i++) { const p = [rnd(i + 2000) * 100, rnd(i + 2600) * 100]; if (free(p, 0)) out.tufts.push(p); }
    // abandoned cars pushed onto the shoulder of the main road
    for (const [k, at] of [[0, 0.12], [1, 0.45], [2, 0.66], [3, 0.92]]) {
      const i = Math.min(MAIN.length - 2, Math.floor(at * (MAIN.length - 1))), a = MAIN[i], b = MAIN[i + 1];
      const q = rnd(k + 70);
      out.cars.push([lerp(a[0], b[0], q), lerp(a[1], b[1], q) + (k % 2 ? 6.5 : -6.5), Math.atan2((b[1] - a[1]) * 9, (b[0] - a[0]) * 16) + (rnd(k + 9) - 0.5) * 0.5, k]);
    }
    return out;
  }

  function drawMap(w, h, P) {
    if (!scenery) scenery = makeScenery();
    const S = scenery, u = h / 100;   // 1% of height in px
    // ground with soft patches
    g.fillStyle = d.def.ground; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = i % 3 ? 'rgba(255,240,200,0.05)' : 'rgba(40,50,30,0.07)';
      g.beginPath(); g.ellipse(rnd(i + 40) * w, rnd(i + 80) * h, (4 + rnd(i) * 10) * u, (2 + rnd(i + 1) * 6) * u, rnd(i + 3) * 3, 0, Math.PI * 2); g.fill();
    }
    for (const [x, y] of S.tufts.map(P)) { g.strokeStyle = 'rgba(70,90,50,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - 4); g.moveTo(x, y); g.lineTo(x + 1.5, y - 4.5); g.stroke(); }
    // water: deeper towards the far edge, foam along the shore, small wave strokes
    const [wx, wy, ww, wh] = d.def.water, W0 = P([wx, wy]), W1 = P([wx + ww, wy + wh]);
    const wg = g.createLinearGradient(W0[0], W0[1], W1[0], W1[1]); wg.addColorStop(0, '#6f9ea1'); wg.addColorStop(1, '#3f6f78');
    g.fillStyle = wg; g.fillRect(W0[0], W0[1], W1[0] - W0[0], W1[1] - W0[1]);
    g.strokeStyle = 'rgba(235,245,240,0.6)'; g.lineWidth = 2.2; g.strokeRect(W0[0], W0[1], W1[0] - W0[0], W1[1] - W0[1]);
    g.strokeStyle = 'rgba(220,240,240,0.35)'; g.lineWidth = 1.3;
    for (let i = 0; i < 26; i++) {
      const x = W0[0] + rnd(i + 300) * (W1[0] - W0[0]), y = W0[1] + rnd(i + 340) * (W1[1] - W0[1]), ph = d.t * 1.5 + i;
      g.beginPath(); g.moveTo(x - 7, y); g.quadraticCurveTo(x - 3, y - 2 - Math.sin(ph), x, y); g.quadraticCurveTo(x + 3, y + 2, x + 7, y); g.stroke();
    }
    // roads: kerb, asphalt, cracks, centre dashes; a parking pad at each side road's end
    const path = (pts) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); };
    const roads = [MAIN, ...Object.values(SLOTS).map((s) => [s.junction, s.pad])];
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of roads) { path(r); g.strokeStyle = '#a69f8c'; g.lineWidth = 8.6 * u; g.stroke(); }
    for (const r of roads) { path(r); g.strokeStyle = '#4d4f4c'; g.lineWidth = 7 * u; g.stroke(); }
    for (const s of Object.values(SLOTS)) {
      const [x, y] = P(s.pad);
      g.fillStyle = '#a69f8c'; g.beginPath(); g.roundRect(x - 6 * u, y - 5.5 * u, 12 * u, 11 * u, 2 * u); g.fill();
      g.fillStyle = '#545652'; g.beginPath(); g.roundRect(x - 5.2 * u, y - 4.7 * u, 10.4 * u, 9.4 * u, 1.6 * u); g.fill();
      g.strokeStyle = 'rgba(240,230,190,0.55)'; g.lineWidth = 1.2;
      for (const dx of [-2.6, 0, 2.6]) { g.beginPath(); g.moveTo(x + dx * u, y - 3.5 * u); g.lineTo(x + dx * u, y + 3.5 * u); g.stroke(); }
    }
    g.strokeStyle = 'rgba(30,30,28,0.45)'; g.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      const k = Math.floor(rnd(i + 700) * (MAIN.length - 1)), a = MAIN[k], b = MAIN[k + 1], q = rnd(i + 760);
      const [x, y] = P([lerp(a[0], b[0], q), lerp(a[1], b[1], q) + (rnd(i + 800) - 0.5) * 4]);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6, y + 3); g.lineTo(x + 9, y + 1); g.stroke();
    }
    path(MAIN); g.strokeStyle = 'rgba(236,222,170,0.75)'; g.lineWidth = 1.6; g.setLineDash([2 * u, 2.2 * u]); g.stroke(); g.setLineDash([]);
    for (const p of S.puddles) { const [x, y] = P(p); g.fillStyle = 'rgba(120,150,160,0.45)'; g.beginPath(); g.ellipse(x, y, 2.6 * u, 1.3 * u, 0.3, 0, Math.PI * 2); g.fill(); }
    for (const [x, y, a, k] of S.cars) carTop(...P([x, y]), a, u, ['#9a5a43', '#5f7180', '#8b8a6a', '#6e4d5a'][k]);
    // the places themselves
    for (const [slot, look] of Object.entries(d.def.look)) {
      const B = buildingBox(slot), [cx, cy] = P([B.x, B.y]);
      g.save(); g.translate(cx, cy);
      (LOOKS[look] || LOOKS.house)(B.w / 100 * w, B.h / 100 * h, u, slot);
      if (d.done[slot]) { g.fillStyle = 'rgba(30,30,28,0.25)'; g.fillRect(-B.w / 200 * w, -B.h / 200 * h, B.w / 100 * w, B.h / 100 * h); }
      g.restore();
    }
    // trees last, so canopies overlap whatever is under them
    for (const [x, y, r] of S.trees) tree(...P([x, y]), r * u);
  }

  /* --- top-down props --- */
  function shadowBox(bw, bh) { g.fillStyle = 'rgba(20,24,18,0.28)'; g.beginPath(); g.roundRect(-bw / 2 + 4, -bh / 2 + 5, bw, bh, 4); g.fill(); }
  function roof(bw, bh, a, b, ridgeAcross = false) {
    shadowBox(bw, bh);
    g.fillStyle = a; g.fillRect(-bw / 2, -bh / 2, bw, bh);
    g.fillStyle = b; if (ridgeAcross) g.fillRect(0, -bh / 2, bw / 2, bh); else g.fillRect(-bw / 2, 0, bw, bh / 2);
    g.strokeStyle = 'rgba(40,30,24,0.8)'; g.lineWidth = 1.6; g.strokeRect(-bw / 2, -bh / 2, bw, bh);
    g.strokeStyle = 'rgba(255,240,210,0.35)'; g.lineWidth = 1.2; g.beginPath();
    if (ridgeAcross) { g.moveTo(0, -bh / 2); g.lineTo(0, bh / 2); } else { g.moveTo(-bw / 2, 0); g.lineTo(bw / 2, 0); } g.stroke();
    g.strokeStyle = 'rgba(40,30,24,0.18)'; g.lineWidth = 1;
    for (let i = 1; i < 7; i++) { const y = -bh / 2 + bh * i / 7; g.beginPath(); g.moveTo(-bw / 2, y); g.lineTo(bw / 2, y); g.stroke(); }
  }
  function carTop(x, y, a, u, color) {
    g.save(); g.translate(x, y); g.rotate(a);
    const L = 6.5 * u, Wd = 3 * u;
    g.fillStyle = 'rgba(20,24,18,0.3)'; g.beginPath(); g.roundRect(-L / 2 + 2, -Wd / 2 + 3, L, Wd, Wd * 0.35); g.fill();
    g.fillStyle = color; g.beginPath(); g.roundRect(-L / 2, -Wd / 2, L, Wd, Wd * 0.35); g.fill();
    g.strokeStyle = 'rgba(30,24,20,0.8)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#9db7c0'; g.fillRect(L * 0.08, -Wd * 0.38, L * 0.16, Wd * 0.76); g.fillRect(-L * 0.36, -Wd * 0.34, L * 0.1, Wd * 0.68);
    g.fillStyle = 'rgba(110,60,40,0.55)'; g.beginPath(); g.arc(-L * 0.15, Wd * 0.1, Wd * 0.2, 0, Math.PI * 2); g.fill();   // rust
    g.restore();
  }
  function tree(x, y, r) {
    g.fillStyle = 'rgba(20,28,16,0.3)'; g.beginPath(); g.arc(x + r * 0.35, y + r * 0.45, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4f6b42'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#62804f'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.65, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7d9a62'; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.4, r * 0.3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(30,40,24,0.7)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  }
  function drum(x, y, r, c) {
    g.fillStyle = 'rgba(20,24,18,0.3)'; g.beginPath(); g.arc(x + 2, y + 3, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(30,24,20,0.8)'; g.lineWidth = 1; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x, y, r * 0.65, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#3c3a36'; g.beginPath(); g.arc(x + r * 0.35, y - r * 0.2, r * 0.15, 0, Math.PI * 2); g.fill();
  }
  const LOOKS = {
    house(bw, bh) { roof(bw * 0.8, bh * 0.75, '#a4553d', '#8a4532'); g.fillStyle = '#7b7268'; g.fillRect(bw * 0.18, -bh * 0.3, bw * 0.1, bh * 0.12); },
    hut(bw, bh) { roof(bw * 0.6, bh * 0.6, '#6f8b86', '#57706c', true); g.fillStyle = '#7a8a8e'; g.fillRect(bw * 0.25, -bh * 0.2, bw * 0.12, bh * 0.4); },
    shed(bw, bh) {
      roof(bw * 0.7, bh * 0.6, '#9a7a58', '#7f6247', true);
      g.strokeStyle = 'rgba(60,40,24,0.5)'; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * bw * 0.1, -bh * 0.3); g.lineTo(i * bw * 0.1, bh * 0.3); g.stroke(); }
      g.fillStyle = '#6e8b45'; for (let r = 0; r < 3; r++) g.fillRect(-bw * 0.5, bh * (0.33 + r * 0.06), bw, bh * 0.03);
    },
    shop(bw, bh, u, slot) {
      roof(bw * 0.8, bh * 0.6, '#c9b89a', '#b3a283');
      const y = SLOTS[slot].up ? bh * 0.3 : -bh * 0.4;   // the awning faces the road
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e8e0cc' : '#c35a43'; g.fillRect(-bw * 0.4 + i * bw * 0.1, y, bw * 0.1, bh * 0.1); }
    },
    warehouse(bw, bh) { roof(bw, bh * 0.8, '#8c9a9b', '#72817f', true); g.strokeStyle = 'rgba(30,40,40,0.35)'; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * bw * 0.1, -bh * 0.4); g.lineTo(i * bw * 0.1, bh * 0.4); g.stroke(); } },
    truck(bw, bh) {
      g.save(); g.rotate(0.15);
      g.fillStyle = 'rgba(20,24,18,0.3)'; g.fillRect(-bw * 0.42 + 3, -bh * 0.2 + 4, bw * 0.84, bh * 0.4);
      g.fillStyle = '#6b7046'; g.fillRect(-bw * 0.42, -bh * 0.2, bw * 0.6, bh * 0.4);
      g.strokeStyle = 'rgba(40,40,24,0.6)'; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(-bw * 0.42 + i * bw * 0.12, -bh * 0.2); g.lineTo(-bw * 0.42 + i * bw * 0.12, bh * 0.2); g.stroke(); }
      g.fillStyle = '#5a5f3a'; g.fillRect(bw * 0.2, -bh * 0.17, bw * 0.22, bh * 0.34);
      g.fillStyle = '#9db7c0'; g.fillRect(bw * 0.33, -bh * 0.13, bw * 0.06, bh * 0.26);
      g.restore();
      g.strokeStyle = '#c94a3c'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(-bw * 0.5, bh * 0.38); g.lineTo(bw * 0.3, bh * 0.38); g.stroke(); g.setLineDash([]);
    },
    car(bw, bh, u) { carTop(-bw * 0.1, 0, -0.25, u * 1.3, '#8f6a4a'); g.fillStyle = '#3c3a36'; g.fillRect(bw * 0.15, -bh * 0.1, bw * 0.08, bh * 0.2); },
    drums(bw, bh) {
      g.fillStyle = '#b8a77d'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.ellipse(Math.cos(a) * bw * 0.42, Math.sin(a) * bh * 0.4, bw * 0.07, bh * 0.05, a, 0, Math.PI * 2); g.fill(); }
      const c = ['#3f6f9a', '#b44c3a', '#3f6f9a', '#6f7b4a', '#b44c3a', '#3f6f9a'];
      c.forEach((col, i) => drum((i % 3 - 1) * bw * 0.2, (Math.floor(i / 3) - 0.5) * bh * 0.32, Math.min(bw, bh) * 0.11, col));
    },
    crates(bw, bh) {
      for (const [x, y] of [[-0.25, -0.15], [0, -0.15], [-0.12, 0.12], [0.2, 0.05]]) { g.fillStyle = 'rgba(20,24,18,0.3)'; g.fillRect(x * bw + 3, y * bh + 4, bw * 0.22, bh * 0.24); g.fillStyle = '#a57d52'; g.fillRect(x * bw, y * bh, bw * 0.22, bh * 0.24); g.strokeStyle = '#5e4128'; g.strokeRect(x * bw, y * bh, bw * 0.22, bh * 0.24); g.beginPath(); g.moveTo(x * bw, y * bh); g.lineTo(x * bw + bw * 0.22, y * bh + bh * 0.24); g.stroke(); }
      g.fillStyle = 'rgba(70,90,80,0.85)'; g.beginPath(); g.roundRect(-bw * 0.3, -bh * 0.22, bw * 0.3, bh * 0.2, 4); g.fill();
    },
    tanks(bw, bh) {
      roof(bw * 0.35, bh * 0.45, '#8b8f86', '#75796f');
      for (const [x, r] of [[0.15, 0.2], [0.38, 0.14]]) {
        g.fillStyle = 'rgba(20,24,18,0.3)'; g.beginPath(); g.arc(x * bw + 3, 4, r * bw, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#c4c6bd'; g.beginPath(); g.arc(x * bw, 0, r * bw, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#6c6e66'; g.lineWidth = 1.4; g.stroke(); g.beginPath(); g.arc(x * bw, 0, r * bw * 0.6, 0, Math.PI * 2); g.stroke();
        g.fillStyle = 'rgba(140,80,50,0.5)'; g.beginPath(); g.arc(x * bw - r * bw * 0.4, r * bw * 0.3, r * bw * 0.2, 0, Math.PI * 2); g.fill();
      }
    },
    tower(bw, bh) {
      roof(bw * 0.4, bh * 0.4, '#b9ad97', '#a0947f');
      const r = Math.min(bw, bh) * 0.32;
      g.fillStyle = 'rgba(20,24,18,0.35)'; g.beginPath(); g.arc(-bw * 0.18 + 5, 6, r, 0, Math.PI * 2); g.fill();
      for (const [k, c] of [[1, '#f0ebe0'], [0.78, '#c4473a'], [0.56, '#f0ebe0'], [0.36, '#3c4a52']]) { g.fillStyle = c; g.beginPath(); g.arc(-bw * 0.18, 0, r * k, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = `rgba(255,220,130,${0.5 + 0.3 * Math.sin(d.t * 3)})`; g.beginPath(); g.arc(-bw * 0.18, 0, r * 0.2, 0, Math.PI * 2); g.fill();
    },
    boathouse(bw, bh) {
      g.strokeStyle = '#6b5236'; g.lineWidth = 3; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-bw * 0.45, -bh * 0.4 + i * bh * 0.2); g.lineTo(bw * 0.45, -bh * 0.4 + i * bh * 0.2); g.stroke(); }
      roof(bw * 0.6, bh * 0.55, '#7d6248', '#674f39', true);
      g.fillStyle = '#c9b48f'; g.beginPath(); g.ellipse(bw * 0.38, bh * 0.1, bw * 0.08, bh * 0.25, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#5e4128'; g.lineWidth = 1; g.stroke();
    },
  };

  /* --- the bus and the dead, from above --- */
  function drawBusTop([x, y], a, h) {
    if (ok(art.bus)) { const L = h * 0.12; g.save(); g.translate(x, y); g.rotate(a); g.drawImage(art.bus, -L / 2, -L / 5.2, L, L / 2.6); g.restore(); return; }
    const L = h * 0.12, Wd = L / 2.6;
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = 'rgba(15,18,14,0.35)'; g.beginPath(); g.roundRect(-L / 2 + 3, -Wd / 2 + 4, L, Wd, Wd * 0.35); g.fill();
    g.fillStyle = '#26292a'; for (const wx of [-0.3, 0.3]) for (const s of [-1, 1]) g.fillRect(wx * L - L * 0.06, s * Wd * 0.5 - (s > 0 ? 0 : 2.5), L * 0.12, 2.5);   // tyres
    g.fillStyle = '#4e9a93'; g.beginPath(); g.roundRect(-L / 2, -Wd / 2, L, Wd, Wd * 0.38); g.fill();       // teal sides showing
    g.fillStyle = '#efe6d2'; g.beginPath(); g.roundRect(-L / 2 + 1.5, -Wd / 2 + 2, L - 3, Wd - 4, Wd * 0.32); g.fill();   // cream roof
    g.strokeStyle = 'rgba(40,40,36,0.85)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(-L / 2, -Wd / 2, L, Wd, Wd * 0.38); g.stroke();
    g.fillStyle = '#8fb5c2'; g.beginPath(); g.roundRect(L * 0.36, -Wd * 0.38, L * 0.1, Wd * 0.76, 3); g.fill();   // windscreen
    g.strokeStyle = 'rgba(90,90,80,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L * 0.42, -Wd * 0.3); g.lineTo(L * 0.3, -Wd * 0.3); g.moveTo(-L * 0.42, Wd * 0.3); g.lineTo(L * 0.3, Wd * 0.3); g.stroke();   // roof rack
    for (const px of [-0.36, -0.18]) {   // planter boxes with seedlings
      g.fillStyle = '#9a6b45'; g.fillRect(px * L, -Wd * 0.25, L * 0.15, Wd * 0.5); g.strokeStyle = '#5e4128'; g.strokeRect(px * L, -Wd * 0.25, L * 0.15, Wd * 0.5);
      g.fillStyle = '#6fa14f'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(px * L + L * (0.03 + i * 0.045), 0, 1.6, 0, Math.PI * 2); g.fill(); }
    }
    g.fillStyle = '#3f74a8'; g.beginPath(); g.arc(L * 0.07, 0, Wd * 0.2, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#24476a'; g.stroke();   // rain barrel
    g.fillStyle = '#d8e8ee'; g.beginPath(); g.arc(L * 0.07, 0, Wd * 0.08, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3a3c3a'; g.fillRect(L * 0.44, -Wd * 0.62, L * 0.03, Wd * 0.12); g.fillRect(L * 0.44, Wd * 0.5, L * 0.03, Wd * 0.12);   // mirrors
    if (d.moving) { g.fillStyle = 'rgba(200,200,190,0.35)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-L * 0.55 - i * 5 - (d.t * 30 % 5), (rnd(i + Math.floor(d.t * 4)) - 0.5) * 6, 2.5 + i, 0, Math.PI * 2); g.fill(); } }
    g.restore();
  }
  function zombieTop(x, y, s, a, ph, i) {
    g.save(); g.translate(x, y); g.rotate(a + Math.sin(ph) * 0.15);
    g.fillStyle = 'rgba(15,18,14,0.3)'; g.beginPath(); g.ellipse(2, 3, s * 1.1, s * 0.8, 0, 0, Math.PI * 2); g.fill();
    // arms reaching forward
    g.strokeStyle = ['#6b7556', '#7a6a55', '#5d6670', '#76644e'][i % 4]; g.lineWidth = s * 0.45; g.lineCap = 'round';
    g.beginPath(); g.moveTo(s * 0.1, -s * 0.6); g.lineTo(s * 1.25 + Math.sin(ph) * s * 0.2, -s * 0.5); g.moveTo(s * 0.1, s * 0.6); g.lineTo(s * 1.2 - Math.sin(ph) * s * 0.2, s * 0.45); g.stroke();
    g.fillStyle = '#93a07e'; for (const sy of [-1, 1]) { g.beginPath(); g.arc(s * 1.3, sy * s * 0.48, s * 0.22, 0, Math.PI * 2); g.fill(); }   // hands
    // hunched shoulders, torn clothes
    g.fillStyle = ['#6b7556', '#7a6a55', '#5d6670', '#76644e'][i % 4]; g.beginPath(); g.ellipse(0, 0, s * 0.55, s * 0.85, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(25,25,20,0.8)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(90,40,30,0.5)'; g.beginPath(); g.arc(-s * 0.15, s * 0.3, s * 0.18, 0, Math.PI * 2); g.fill();
    // head: grey-green skin, dark matted hair
    g.fillStyle = '#9aa883'; g.beginPath(); g.arc(s * 0.35, 0, s * 0.42, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(25,25,20,0.8)'; g.stroke();
    g.fillStyle = '#3d3a32'; g.beginPath(); g.arc(s * 0.22, -s * 0.05, s * 0.3, Math.PI * 0.5, Math.PI * 1.6); g.fill();
    g.restore();
  }
  function drawHorde([x, y], h, H) {
    const n = 8, s = h * 0.019;
    const a = Math.atan2(d.bus[1] - H.p[1], (d.bus[0] - H.p[0]) * 1.78);   // shambling toward the bus
    if (ok(art.horde)) { const k = h * 0.09; g.save(); g.translate(x, y); g.rotate(a); g.drawImage(art.horde, -k, -k * 0.6, k * 2, k * 1.2); g.restore(); return; }
    for (let i = 0; i < n; i++) {
      const ox = (rnd(i + 11) - 0.5) * s * 9 - Math.cos(a) * (i % 3) * s * 1.6, oy = (rnd(i + 29) - 0.5) * s * 7;
      zombieTop(x + ox, y + oy, s * (0.9 + rnd(i) * 0.3), a, d.t * 5 + i * 1.7, i);
    }
  }

  /* for the automated runs: visit what is left, then drive out */
  Ds.autoStep = function () {
    if (!d || d.moving || d.searching || document.querySelector('#modals .veil')) return false;
    const next = Object.keys(d.def.places).find((s) => !d.done[s]);
    if (next && !(d.horde && d.horde.gap < CATCH * 4)) { go(next); return true; }
    leave(); return true;
  };
})();
