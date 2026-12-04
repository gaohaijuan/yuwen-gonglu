/* Searchable objects around a parked bus. Contents are fixed for the run. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Art, Scene: S, UI, U, DATA: D } = YW;
  const { W } = Art;
  const objects = {
    crate: { name: '木箱', height: 27, seconds: 1.4, chance: 0.67, finds: [{ wood: 2 }, { food: 1 }, { wood: 1, seed: 1 }] },
    bag: { name: '行李袋', height: 26, seconds: 1.2, chance: 0.64, finds: [{ water: 1 }, { food: 1 }, { cloth: 2 }] },
    tools: { name: '工具箱', height: 23, seconds: 1.6, chance: 0.66, finds: [{ scrap: 2 }, { wire: 1 }, { hardware: 1 }] },
    drum: { name: '路肩油桶', height: 38, seconds: 2, chance: 0.48, finds: [{ fuel: 3 }, { fuel: 2 }, { scrap: 1 }] },
    can: { name: '备用油壶', height: 30, seconds: 1.5, chance: 0.63, finds: [{ fuel: 1 }, { fuel: 2 }] },
    ration: { name: '应急干粮包', height: 17, seconds: 1.1, chance: 0.73, finds: [{ food: 1 }, { food: 2 }, { food: 1, water: 1 }] },
    waterJug: { name: '净水壶', height: 29, seconds: 1.2, chance: 0.7, finds: [{ water: 1 }, { water: 1 }, { water: 2 }] },
    basket: { name: '购物篮', height: 24, seconds: 1.3, chance: 0.65, finds: [{ food: 1 }, { cloth: 1, food: 1 }, { water: 1, food: 1 }] },
    reel: { name: '电缆卷', height: 28, seconds: 1.35, exposed: true, finds: [{ wire: 1 }, { wire: 1 }, { wire: 2 }] },
    boards: { name: '捆扎板料', height: 16, seconds: 1.35, exposed: true, finds: [{ wood: 1 }, { wood: 1 }, { wood: 2 }] },
    medical: { name: '急救包', height: 24, seconds: 1.4, chance: 0.72, finds: [{ medkit: 1 }, { medkit: 1, cloth: 1 }, { cloth: 2 }] },
    roll: { name: '折叠帆布', height: 14, seconds: 1.05, exposed: true, finds: [{ cloth: 1 }, { cloth: 1 }, { cloth: 2 }] },
    seedbox: { name: '防潮种子盒', height: 20, seconds: 1.25, chance: 0.68, finds: [{ seed: 1 }, { seed: 2 }, { seed: 1 }] },
    creel: { name: '渔具篓', height: 26, seconds: 1.5, chance: 0.65, finds: [{ wire: 1 }, { cloth: 1, scrap: 1 }, { water: 1 }, { plumbing: 1 }] },
    dryBag: { name: '防潮袋', height: 30, seconds: 1.4, chance: 0.68, finds: [{ cloth: 1 }, { water: 1, food: 1 }, { seed: 1, cloth: 1 }] },
    parts: { name: '备件手提匣', height: 23, seconds: 1.65, chance: 0.62, finds: [{ scrap: 1 }, { scrap: 1, wire: 1 }, { cooler: 1 }, { hardware: 1 }] },
  };
  // Two fixtures identify each stop. The other two come from the surrounding area's supplies.
  const areaObjects = {
    roadGas: ['can', 'tools', 'reel', 'waterJug', 'drum', 'ration'],
    roadMarket: ['basket', 'ration', 'waterJug', 'bag', 'parts', 'crate'],
    roadToll: ['medical', 'can', 'tools', 'ration', 'waterJug', 'parts'],
    roadLumber: ['reel', 'boards', 'crate', 'tools', 'can', 'waterJug'],
    roadDock: ['creel', 'dryBag', 'can', 'ration', 'parts', 'waterJug'],
    roadClinic: ['medical', 'waterJug', 'parts', 'roll', 'basket', 'ration'],
    roadCheckpoint: ['ration', 'parts', 'medical', 'can', 'drum', 'dryBag'],
    roadBridge: ['reel', 'drum', 'parts', 'boards', 'waterJug', 'bag'],
    roadLighthouse: ['parts', 'reel', 'dryBag', 'can', 'ration', 'drum'],
    roadSeawall: ['creel', 'seedbox', 'dryBag', 'basket', 'can', 'waterJug'],
    // 路边临时停车 (the two painted pairs of roadside rooms)
    roadsideWreck: ['bag', 'can', 'tools', 'ration', 'waterJug', 'drum'],
    roadsideFarm: ['seedbox', 'basket', 'boards', 'roll', 'waterJug', 'crate'],
    campRepair: ['bag', 'roll', 'crate', 'ration', 'boards', 'tools'],
    campMaintenance: ['tools', 'reel', 'boards', 'waterJug', 'can', 'roll'],
    campRanger: ['boards', 'seedbox', 'crate', 'roll', 'waterJug', 'can'],
    campPass: ['roll', 'ration', 'waterJug', 'medical', 'bag', 'boards'],
    campLake: ['creel', 'roll', 'seedbox', 'boards', 'waterJug', 'reel'],
    campTown: ['dryBag', 'medical', 'reel', 'tools', 'can', 'ration'],
    campBridgeHead: ['boards', 'medical', 'roll', 'tools', 'can', 'waterJug'],
    campFloodgate: ['waterJug', 'tools', 'reel', 'ration', 'dryBag', 'can'],
    campBeacon: ['reel', 'dryBag', 'roll', 'seedbox', 'waterJug', 'boards'],
    campHarbor: ['seedbox', 'basket', 'creel', 'ration', 'waterJug', 'roll'],
  };
  const ranges = [[-530, -458], [-366, -314], [314, 372], [512, 582]];
  const slots = ranges.map((_, i) => `slot${i + 1}`);
  const legacy = [['crate', 0.67], ['bag', 0.65], ['tools', 0.62], ['drum', 0.43]];
  const sprites = new Map();
  const el = {};

  function migrateResults(saved, hash) {
    if (!legacy.some(([type]) => saved[type])) return;
    const remaining = [...legacy];
    const rng = U.rng(hash);
    for (const id of slots) {
      const [[type, chance]] = remaining.splice(rng.int(0, remaining.length - 1), 1);
      rng(); // the former position jitter
      if (rng() < chance) rng(); // the former loot roll, when the container was full
      if (saved[type]) {
        saved[id] = saved[type];
        delete saved[type];
      }
    }
  }

  function createArea(id, x, life) {
    let hash = life.nearbySeed;
    for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    const rng = U.rng(hash);
    const saved = life.nearby[id] || (life.nearby[id] = {});
    migrateResults(saved, hash);
    const [first, second, ...options] = areaObjects[id] || areaObjects.campMaintenance;
    const selection = [first, second];
    while (selection.length < slots.length) selection.push(...options.splice(rng.int(0, options.length - 1), 1));
    const points = ranges.map(([left, right], i) => {
      const [type] = selection.splice(rng.int(0, selection.length - 1), 1);
      const obj = objects[type];
      return {
        ...obj, id: slots[i], type, x: x + rng.range(left, right), y: W.WALK + rng.range(-10, 13),
        loot: obj.exposed || rng() < obj.chance ? rng.pick(obj.finds) : null,
        result: saved[slots[i]] || '',
      };
    });
    if (id === 'campRepair') {
      if (points.every((p) => !p.loot)) {
        const p = rng.pick(points);
        p.loot = rng.pick(p.finds);
      }
      if (points.every((p) => p.loot)) rng.pick(points.filter((p) => !p.exposed)).loot = null;
    }
    return { points, saved, min: points[0].x - 65, max: points[points.length - 1].x + 65 };
  }

  function finish(area, point) {
    if (point.result) return null;
    const saved = point.saved || area.saved;
    point.result = saved[point.savedId || point.id] = point.loot ? 'found' : 'empty';
    return point.loot;
  }

  function connect(main, camp, waypoints) {
    const campPoints = camp.points.slice(-2).map((point) => ({
      ...point, id: 'camp-' + point.id, savedId: point.id, saved: camp.saved,
    }));
    return { ...main, waypoints, max: camp.max, points: main.points.concat(campPoints) };
  }

  function shape(g, x, y, w, h, radius, light, dark, edge = '#353937') {
    g.beginPath(); Art.rr(g, x, y, w, h, radius);
    g.fillStyle = Art.vgrad(g, y, y + h, light, dark);
    g.fill();
    g.lineWidth = 1.4; g.strokeStyle = edge; g.stroke();
  }

  function lid(g, x, y, w, color, open) {
    g.save();
    g.translate(x, y); g.rotate(open ? -0.34 : 0);
    shape(g, 0, -4, w, 6, 2, color, '#6e6454');
    g.restore();
  }

  function crate(g, open) {
    shape(g, -25, -24, 50, 24, 3, '#a98560', '#74604b');
    g.strokeStyle = '#745f48'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-24, -15); g.lineTo(24, -15); g.moveTo(-24, -7); g.lineTo(24, -7); g.stroke();
    for (const x of [-20, 15]) shape(g, x, -23, 5, 22, 1, '#b99a70', '#8c6b51');
    lid(g, -26, -24, 52, '#c2a27a', open);
  }

  function bag(g, open) {
    shape(g, -22, -25, 45, 25, [12, 8, 5, 5], '#8f9b81', '#51665c');
    shape(g, -18, open ? -27 : -22, 34, 12, 6, '#b1b394', '#738577');
    g.fillStyle = '#50635f'; g.fillRect(-11, -23, 3, 20); g.fillRect(10, -21, 3, 18);
    g.fillStyle = '#c2b58c'; g.fillRect(-12, -14, 5, 4); g.fillRect(9, -14, 5, 4);
  }

  function tools(g, open) {
    shape(g, -21, -16, 42, 16, 4, '#9b6f5c', '#694f4b');
    shape(g, -7, open ? -30 : -23, 14, 6, 2, '#a49c8b', '#575a53');
    lid(g, -22, -16, 44, '#bd8f72', open);
    shape(g, -4, -13, 8, 5, 1, '#ddc09b', '#8f816f');
  }

  function drum(g, open) {
    shape(g, -17, -38, 34, 38, [5, 5, 4, 4], '#899491', '#4c6663');
    shape(g, -18, -31, 36, 4, 2, '#a5a99d', '#677971');
    shape(g, -18, -10, 36, 4, 2, '#929e93', '#61756e');
    g.fillStyle = '#b49b71'; g.fillRect(-7, -25, 14, 12);
    lid(g, -17, -38, 34, '#9ea89b', open);
  }

  function can(g, open) {
    shape(g, -15, -26, 30, 26, 5, '#b77862', '#874638');
    shape(g, -8, -32, 15, 7, 2, '#c68c72', '#825346');
    shape(g, -4, -30, 7, 3, 1, '#504944', '#433c38');
    shape(g, 8, open ? -36 : -30, 7, 4, 1.2, '#a7a297', '#726d60');
    g.strokeStyle = '#884d42'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(-8, -20); g.lineTo(7, -7); g.moveTo(7, -20); g.lineTo(-8, -7); g.stroke();
  }

  function ration(g, open) {
    shape(g, -25, -12, 49, 12, 3, '#a09573', '#766d50');
    shape(g, -20, open ? -19 : -17, 40, 12, 3, '#d6bf88', '#ad945c');
    Art.fillRR(g, -9, -14, 20, 5, 1.3, '#e8dcad');
    for (const x of [-16, 14]) Art.fillRR(g, x, -17, 3, 10, 1, '#72765b');
    if (open) Art.fillRR(g, 12, -19, 16, 5, 1, '#9c8a61');
  }

  function waterJug(g, open) {
    shape(g, -19, -24, 36, 24, [6, 8, 5, 5], '#89a9ae', '#547681');
    shape(g, -11, -29, 16, 7, 2, '#8fb1b7', '#698b94');
    Art.fillRR(g, -7, -27, 7, 3, 1, '#536a70');
    shape(g, 8, open ? -34 : -28, 6, 4, 1.3, '#c4d6c8', '#8f9d93');
    Art.fillRR(g, -12, -17, 22, 8, 2, '#d1d9be');
    Art.fillRR(g, -12, -12, 22, 2, 1, '#79a1a3');
  }

  function basket(g, open) {
    g.beginPath(); g.moveTo(-25, -19); g.lineTo(-17, -1); g.lineTo(17, -1); g.lineTo(25, -19); g.closePath();
    g.fillStyle = Art.vgrad(g, -19, 0, '#8fb09e', '#5b7c6c'); g.fill();
    g.strokeStyle = '#394f48'; g.lineWidth = 1.4; g.stroke();
    for (const x of [-15, -8, -1, 6, 13]) Art.fillRR(g, x, -14, 3, 10, 1.1, '#4c6b5d');
    shape(g, -25, -20, 50, 4, 1.6, '#a5b99f', '#6f8972');
    g.beginPath(); g.moveTo(-16, -18); g.quadraticCurveTo(0, open ? -19 : -36, 15, -18);
    g.strokeStyle = '#4d6a59'; g.lineWidth = 2.6; g.stroke();
  }

  function reel(g) {
    g.beginPath(); g.moveTo(8, -12); g.quadraticCurveTo(21, 0, 28, -5); g.quadraticCurveTo(25, -10, 16, -7);
    g.strokeStyle = '#9f7958'; g.lineWidth = 2.9; g.stroke();
    for (const [x, y, size, color] of [[4, -14, 17, '#68655a'], [-2, -14, 16, '#aa8b67'], [-4, -14, 11, '#ae7048'], [-4, -14, 6, '#80583f']]) {
      g.beginPath(); g.ellipse(x, y, size, size * .85, -0.17, 0, U.TAU);
      g.fillStyle = color; g.fill(); g.strokeStyle = '#4f4940'; g.lineWidth = 1.1; g.stroke();
    }
    Art.fillRR(g, -7, -17, 6, 5, 1.4, '#bcaa81');
  }

  function boards(g) {
    shape(g, -26, -6, 53, 6, 1.2, '#9e7954', '#6f573f');
    shape(g, -30, -11, 54, 5, 1, '#c39e6f', '#98754f');
    shape(g, -22, -16, 51, 5, 1, '#b99865', '#8e6e48');
    for (const x of [-16, 14]) Art.fillRR(g, x, -16, 3.2, 15, 1.1, '#666c59');
  }

  function medical(g, open) {
    shape(g, -22, -21, 44, 21, 6, '#b66f5d', '#8a504c');
    shape(g, -9, open ? -32 : -27, 18, 6, 2, '#a56c5c', '#765049');
    shape(g, -19, open ? -26 : -21, 38, 11, 4, '#bf826b', '#9c5e54');
    Art.fillRR(g, -7, -14, 14, 11, 2, '#e6dbc3');
    g.fillStyle = '#a85545'; g.fillRect(-2, -12, 4, 7); g.fillRect(-4, -10.5, 8, 4);
  }

  function roll(g) {
    shape(g, -28, -11, 57, 11, 5, '#9aa087', '#6b755f');
    shape(g, -24, -15, 53, 8, 4, '#b4b59a', '#92967d');
    for (const x of [-14, 13]) Art.fillRR(g, x, -15, 4, 14, 1, '#5c654f');
    Art.fillRR(g, -26, -10, 10, 4, 2, '#849179');
  }

  function seedbox(g, open) {
    shape(g, -20, -20, 40, 20, 3, '#a3a880', '#707654');
    lid(g, -21, -20, 42, '#c0bf96', open);
    Art.fillRR(g, -8, -14, 16, 8, 1.6, '#d9c79e');
    g.strokeStyle = '#637652'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -7); g.lineTo(0, -11);
    g.quadraticCurveTo(-4, -12, -5, -13); g.moveTo(0, -10); g.quadraticCurveTo(3, -12, 5, -12); g.stroke();
  }

  function creel(g, open) {
    shape(g, -23, -21, 46, 21, [6, 6, 9, 9], '#b7a079', '#74654d');
    for (const y of [-16, -12, -8, -4]) {
      g.strokeStyle = '#7e6d50'; g.lineWidth = 1; g.beginPath();
      g.moveTo(-22, y); g.quadraticCurveTo(0, y + 2.5, 22, y); g.stroke();
    }
    for (const x of [-13, -4, 5, 14]) Art.fillRR(g, x, -19, 1.5, 17, 0.7, '#a88f68');
    lid(g, -23, -21, 46, '#bba67e', open);
    Art.fillRR(g, -8, -9, 16, 4, 1.5, '#596f68');
  }

  function dryBag(g, open) {
    shape(g, -17, -26, 34, 26, [6, 8, 9, 9], '#a1ac74', '#677950');
    shape(g, -13, open ? -19 : -30, 28, 8, 3, '#7e9061', '#526948');
    for (const x of [-9, 7]) Art.fillRR(g, x, -28, 3, 18, 1, '#5c6852');
    Art.fillRR(g, -7, -14, 14, 5, 1.3, '#c9b992');
  }

  function parts(g, open) {
    shape(g, -24, -19, 48, 19, 3, '#818f9a', '#53616c');
    shape(g, -8, open ? -31 : -25, 16, 7, 2, '#a7b1b1', '#6c7a7d');
    lid(g, -24, -19, 48, '#a4adb2', open);
    for (const x of [-18, 13]) shape(g, x, -5, 6, 4, 1, '#b2b7ae', '#78827f');
    Art.fillRR(g, -5, -12, 10, 6, 1.3, '#ccba8f');
  }

  const renders = { crate, bag, tools, drum, can, ration, waterJug, basket, reel, boards, medical, roll, seedbox, creel, dryBag, parts };

  function draw(g, area, x0, x1) {
    if (!area) return;
    for (const p of area.points) {
      if (p.x < x0 - 40 || p.x > x1 + 40 || (p.exposed && p.result)) continue;
      const key = p.type + Boolean(p.result) + '@' + Art.res;
      if (!sprites.has(key)) {
        sprites.set(key, Art.sprite(84, 68, 42, 58, (ctx) => {
          ctx.fillStyle = 'rgba(17,26,26,.29)';
          ctx.beginPath(); ctx.ellipse(3, 1, 29, 5, 0, 0, U.TAU); ctx.fill();
          renders[p.type](ctx, Boolean(p.result));
        }));
      }
      Art.blit(g, sprites.get(key), p.x, p.y);
    }
  }

  function init() {
    const root = document.createElement('div');
    root.className = 'nearby-layer';
    root.innerHTML = `
      <button type="button" class="nearby-entry paper" hidden>${D.ICON.stack}<span>下车搜寻</span></button>
      <div class="nearby-footer paper" hidden aria-label="车外搜寻">
        <nav class="nearby-waypoints" hidden aria-label="步行地点">
          <button type="button" data-walk-route="site"></button>
          <button type="button" data-walk-route="camp"></button>
          <button type="button" class="nearby-site-search">搜站点</button>
        </nav>
        <div class="nearby-pack">
          <strong>背包</strong><small>回车后入库</small><span class="nearby-items" aria-live="polite"></span>
        </div>
        <button type="button" class="btn green nearby-return">回车</button>
      </div>
      ${[...slots, ...slots.slice(-2).map((id) => 'camp-' + id)].map((id) => `<button type="button" class="nearby-spot" data-nearby="${id}" hidden>
        <span></span><progress max="1" value="0" aria-label="翻找进度" hidden></progress>
      </button>`).join('')}`;
    UI.el.ui.insertBefore(root, UI.el.modals);
    for (const id of ['entry', 'footer', 'items', 'return']) el[id] = root.querySelector('.nearby-' + id);
    el.points = new Map([...root.querySelectorAll('[data-nearby]')].map((b) => [b.dataset.nearby, b]));
    el.entry.onclick = () => YW.Game.exploreNearby();
    el.return.onclick = () => YW.Game.returnNearby();
    el.waypoints = root.querySelector('.nearby-waypoints');
    el.siteSearch = root.querySelector('.nearby-site-search');
    el.siteSearch.onclick = () => YW.Game.inspectRoadSite();
    el.routeButtons = [...root.querySelectorAll('[data-walk-route]')];
    for (const button of el.routeButtons) button.onclick = () => YW.Game.walkRoute(button.dataset.walkRoute);
    for (const [id, button] of el.points) button.onclick = () => YW.Game.searchNearby(id);
  }

  function frame() {
    const G = YW.Game, trip = G.state()?.fieldTrip;
    const showing = !!trip && !document.querySelector('#modals .veil');
    document.body.classList.toggle('nearby-exploring', !!trip);
    el.entry.hidden = !!trip || !G.canExploreNearby();
    if (!el.entry.hidden && YW.Cabin.active()) {
      const top = Math.max(102, YW.Cabin.stockBottom() + 7) + 'px';
      if (el.entry.style.getPropertyValue('--nearby-cabin-top') !== top) el.entry.style.setProperty('--nearby-cabin-top', top);
    }
    el.footer.hidden = !showing;
    if (showing) {
      const loot = Object.entries(trip.bag);
      const key = loot.map((item) => item.join(':')).join('|');
      if (el.items.dataset.items !== key) {
        el.items.dataset.items = key;
        el.items.innerHTML = loot.length ? loot.map(([id, count]) =>
          `<span title="${D.MAT[id].name}">${D.ICON[id]}<b>${count}</b></span>`).join('') : '<em>暂无物资</em>';
      }
      const returning = trip.stage === 'return';
      const seconds = trip.road && G.nearbyReturnSeconds();
      const label = returning ? '正在回车…' : `回车${seconds ? ` · 约 ${seconds} 秒` : ''}`;
      if (el.return.textContent !== label) el.return.textContent = label;
      el.return.disabled = returning;
      const route = trip.area.waypoints;
      el.waypoints.hidden = !route;
      if (route) {
        const locked = returning || trip.stage === 'exit';
        for (const button of el.routeButtons) {
          const point = route[button.dataset.walkRoute];
          if (button.textContent !== point.name) button.textContent = point.name;
          button.title = '步行到' + point.name;
          button.disabled = locked;
        }
        el.siteSearch.disabled = locked;
      }
    }
    for (const [id, button] of el.points) {
      const p = showing && trip.stage !== 'return' && trip.area.points.find((spot) => spot.id === id);
      if (!p) { button.hidden = true; continue; }
      const [x, y] = UI.worldToUI(p.x, p.y - Math.max(18, p.height - 7));
      button.hidden = x < 14 || x > UI.w - 14 || y < 36 || y > UI.h - 22;
      if (button.hidden) continue;
      const active = trip.point === p && trip.stage === 'search';
      const verb = p.exposed ? '拿取' : '翻找';
      const text = p.result === 'empty' ? '空的' : p.result === 'found' ? '已拿走'
        : active ? `${verb}中` : trip.point === p ? '前往中' : p.name;
      button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      const accessibleName = `${verb}${p.name}${p.result ? '，' + text : ''}`;
      if (button.getAttribute('aria-label') !== accessibleName) button.setAttribute('aria-label', accessibleName);
      button.dataset.state = p.result || (trip.point === p ? 'active' : '');
      button.disabled = !!p.result;
      if (button.firstElementChild.textContent !== text) button.firstElementChild.textContent = text;
      const progress = button.lastElementChild;
      progress.hidden = !active;
      if (active) progress.value = trip.progress;
    }
  }

  YW.Roadside = { createArea, connect, finish, draw, init, frame };
})();
