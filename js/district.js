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
    roadCheckpoint: { map: 'map_checkpoint', ground: '#7d8a6a', water: [80, 0, 20, 100], name: '桥头检查站片区',
      places: { A: site('roadCheckpoint', 0), B: rs.rsWreck, C: site('roadCheckpoint', 2), D: rs.rsShack, F: site('roadCheckpoint', 1) } },
    roadBridge: { map: 'map_bridge', ground: '#71856b', water: [0, 0, 100, 14], name: '断桥引道片区',
      places: { A: site('roadBridge', 0), B: rs.rsField, C: site('roadBridge', 1), D: rs.rsKitchen, F: site('roadBridge', 2) } },
    roadLighthouse: { map: 'map_lighthouse', ground: '#8a8d70', water: [0, 0, 100, 18], name: '海崖灯塔片区',
      places: { A: site('roadLighthouse', 0), B: rs.rsWreck, C: site('roadLighthouse', 1), D: dock('fishstall'), F: site('roadLighthouse', 2) } },
    roadSeawall: { map: 'map_tide', ground: '#8f8a6c', water: [78, 60, 22, 40], name: '退潮装卸点片区',
      places: { A: site('roadSeawall', 0), B: rs.rsShack, C: site('roadSeawall', 1), D: dock('boathouse'), F: site('roadSeawall', 2) } },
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
      b.style.left = s.pad[0] + '%'; b.style.top = s.pad[1] + '%';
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
    if (d.at.slot !== slot) await driveTo(route(d.at.slot, slot), slot);
    if (!d) return;
    d.at = { main: SLOTS[slot].junction, slot };
    await search(slot);
  }

  async function search(slot) {
    const p = d.def.places[slot], hooks = d.hooks, Scav = YW.Scav;
    d.searching = slot; sync();
    // noise: the noisy ones always bring the dead, the quiet ones sometimes
    if (!d.alarm && (p.noisy || Math.random() < 0.35)) raiseAlarm();
    let started = false, left = false, done = false;
    el.style.visibility = 'hidden';   // the close-up takes the screen; the map comes back afterwards
    Scav.openRoad({ id: p.id, duration: p.dur, bag: {}, onSearch: () => { started = true; }, onAbort: () => { left = true; }, onLeave: () => { left = true; },
      backLabel: '回到车上' });
    while (!started && !left && d) await YW.wait(0.05);
    if (started && !left && d) {
      let t0 = YW.Clock.t, ambush = Math.random() < (hooks.ambush || 0) ? 0.3 + Math.random() * 0.35 : 2;
      for (;;) {
        await YW.wait(0.05);
        if (left || !d || d.caught) break;
        const q = clamp((YW.Clock.t - t0) / p.dur, 0, 1);
        if (q >= ambush) {
          ambush = 2;
          const f0 = YW.Clock.t;
          const r = await Scav.roadIntrude(hooks.ambushDanger || 0.5, { tough: Math.random() < (hooks.tough || 0), cancelled: () => left || !d || d.caught });
          t0 += YW.Clock.t - f0;
          if (r === 'fled') { left = true; break; }
        }
        Scav.roadProgress(q);
        if (q >= 1) { done = true; break; }
      }
    }
    if (done && d && !d.caught) {
      YW.Audio?.sfx('loot');
      Scav.roadLoot(p.loot);
      await YW.wait(1.2);
      hooks.bank(p.loot, p.id);
      for (const [k, n] of Object.entries(p.loot)) d.found[k] = (d.found[k] || 0) + n;
      d.done[slot] = true;
    }
    Scav.closeRoad();
    if (el) el.style.visibility = '';
    if (!d) return;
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
    if (gap < CATCH * 3 && d.hooks.bolt?.() && d.t - h.shot > 1.5) {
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
    await driveTo(route(d.at.slot, null), null);
    close(true);
  }

  function close(finished) {
    if (!d) return;
    const { hooks, found } = d;
    cancelAnimationFrame(raf);
    el?.remove(); el = null;
    document.body.classList.remove('in-district');
    d = null;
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
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0);
    const P = (p) => [p[0] / 100 * w, p[1] / 100 * h];
    const img = maps[d.def.map];
    if (ok(img)) g.drawImage(img, 0, 0, w, h);
    else drawFallbackMap(w, h, P);
    // the horde
    if (d.horde) {
      const [x, y] = P(d.horde.p);
      if (ok(art.horde)) { const s = h * 0.09; g.drawImage(art.horde, x - s, y - s * 0.6, s * 2, s * 1.2); }
      else {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1 + d.t * 2, r = 10 + (i % 3) * 5;
          g.fillStyle = i % 2 ? '#5d6b55' : '#6f7a5a';
          g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#c9b08a'; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6 - 1, 2.6, 0, Math.PI * 2); g.fill();
        }
      }
    }
    // the bus, turned along the road
    const [bx, by] = P(d.bus);
    g.save(); g.translate(bx, by); g.rotate(d.bus[2] || 0);
    const L = h * 0.11, Wd = L / 2.6;
    if (ok(art.bus)) g.drawImage(art.bus, -L / 2, -Wd / 2, L, Wd);
    else {
      g.fillStyle = '#3f8c87';
      g.beginPath(); g.roundRect(-L / 2, -Wd / 2, L, Wd, Wd * 0.4); g.fill();
      g.fillStyle = '#f1e8d6'; g.beginPath(); g.roundRect(-L / 2 + 2, -Wd / 2 + 2, L - 4, Wd - 4, Wd * 0.35); g.fill();
      g.fillStyle = '#9b6b45'; g.fillRect(-L * 0.38, -Wd * 0.3, L * 0.14, Wd * 0.6); g.fillRect(-L * 0.2, -Wd * 0.3, L * 0.14, Wd * 0.6);
      g.fillStyle = '#4f86b8'; g.beginPath(); g.arc(L * 0.05, 0, Wd * 0.22, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#9fc6d4'; g.fillRect(L * 0.36, -Wd * 0.36, L * 0.1, Wd * 0.72);
    }
    g.restore();
  }

  function drawFallbackMap(w, h, P) {
    g.fillStyle = d.def.ground; g.fillRect(0, 0, w, h);
    const [wx, wy, ww, wh] = d.def.water;
    g.fillStyle = '#5f8d93'; g.fillRect(wx / 100 * w, wy / 100 * h, ww / 100 * w, wh / 100 * h);
    const road = (pts) => {
      g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.strokeStyle = '#4c4d4a'; g.lineWidth = h * 0.07; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
      g.strokeStyle = 'rgba(230,220,180,0.5)'; g.lineWidth = 2; g.setLineDash([12, 12]); g.stroke(); g.setLineDash([]);
    };
    road(MAIN);
    for (const s of Object.values(SLOTS)) {
      road([s.junction, s.pad]);
      const [x, y] = P(s.pad);
      g.fillStyle = '#56574f'; g.beginPath(); g.roundRect(x - h * 0.045, y - h * 0.045, h * 0.09, h * 0.09, h * 0.02); g.fill();
      const by = s.up ? y - h * 0.13 : y + h * 0.05;
      g.fillStyle = '#8e6b52'; g.fillRect(x - h * 0.08, by, h * 0.16, h * 0.08);
      g.fillStyle = '#b5876a'; g.fillRect(x - h * 0.08, by, h * 0.16, h * 0.02);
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
