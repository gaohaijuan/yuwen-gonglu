/* Searchable objects around a parked bus. Contents are fixed for the run. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Art, Scene: S, UI, U, DATA: D } = YW;
  const { W } = Art;
  const objects = [
    { id: 'crate', name: '旧木箱', seconds: 1.4, chance: 0.67, finds: [{ wood: 2 }, { food: 1 }, { wood: 1, seed: 1 }] },
    { id: 'bag', name: '行李袋', seconds: 1.2, chance: 0.65, finds: [{ water: 1 }, { food: 1 }, { cloth: 2 }, { food: 1, water: 1 }] },
    { id: 'tools', name: '工具箱', seconds: 1.6, chance: 0.62, finds: [{ scrap: 2 }, { wire: 1 }, { scrap: 1, wire: 1 }] },
    { id: 'drum', name: '路肩油桶', seconds: 2, chance: 0.43, finds: [{ fuel: 3 }, { fuel: 2 }, { scrap: 1 }] },
  ];
  const offsets = [-443, -328, 338, 528];
  const sprites = new Map();
  const el = {};

  function createArea(id, x, life) {
    let hash = life.nearbySeed;
    for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    const rng = U.rng(hash);
    const remaining = [...objects];
    const saved = life.nearby[id] || (life.nearby[id] = {});
    const points = offsets.map((offset) => {
      const [obj] = remaining.splice(rng.int(0, remaining.length - 1), 1);
      return {
        ...obj, x: x + offset + rng.range(-9, 9),
        loot: rng() < obj.chance ? rng.pick(obj.finds) : null,
        result: saved[obj.id] || '',
      };
    });
    if (id === 'campRepair') {
      if (points.every((p) => !p.loot)) {
        const p = rng.pick(points);
        p.loot = rng.pick(p.finds);
      }
      if (points.every((p) => p.loot)) rng.pick(points).loot = null;
    }
    return { points, saved, min: points[0].x - 65, max: points[points.length - 1].x + 65 };
  }

  function finish(area, point) {
    point.result = area.saved[point.id] = point.loot ? 'found' : 'empty';
    return point.loot;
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

  function draw(g, area, x0, x1) {
    if (!area) return;
    for (const p of area.points) {
      if (p.x < x0 - 35 || p.x > x1 + 35) continue;
      const key = p.id + Boolean(p.result) + '@' + Art.res;
      if (!sprites.has(key)) {
        const render = { crate, bag, tools, drum }[p.id];
        sprites.set(key, Art.sprite(70, 64, 35, 55, (ctx) => {
          ctx.fillStyle = 'rgba(17,26,26,.29)';
          ctx.beginPath(); ctx.ellipse(3, 1, 29, 5, 0, 0, U.TAU); ctx.fill();
          render(ctx, Boolean(p.result));
        }));
      }
      Art.blit(g, sprites.get(key), p.x, W.WALK);
    }
  }

  function init() {
    const root = document.createElement('div');
    root.className = 'nearby-layer';
    root.innerHTML = `
      <button type="button" class="nearby-entry paper" hidden>${D.ICON.stack}<span>下车搜寻</span></button>
      <div class="nearby-footer paper" hidden aria-label="车外搜寻">
        <div class="nearby-pack">
          <strong>背包</strong><small>回车后入库</small><span class="nearby-items" aria-live="polite"></span>
        </div>
        <button type="button" class="btn green nearby-return">回车</button>
      </div>
      ${objects.map(({ id, name }) => `<button type="button" class="nearby-spot" data-nearby="${id}" aria-label="翻找${name}" hidden>
        <span></span><progress max="1" value="0" aria-label="翻找进度" hidden></progress>
      </button>`).join('')}`;
    UI.el.ui.insertBefore(root, UI.el.modals);
    for (const id of ['entry', 'footer', 'items', 'return']) el[id] = root.querySelector('.nearby-' + id);
    el.points = new Map([...root.querySelectorAll('[data-nearby]')].map((b) => [b.dataset.nearby, b]));
    el.entry.onclick = () => YW.Game.exploreNearby();
    el.return.onclick = () => YW.Game.returnNearby();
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
      const label = returning ? '正在回车…' : trip.road ? `回车出发${seconds ? ` · 约 ${seconds} 秒` : ''}` : '回车';
      if (el.return.textContent !== label) el.return.textContent = label;
      el.return.disabled = returning;
    }
    for (const [id, button] of el.points) {
      const p = showing && trip.stage !== 'return' && trip.area.points.find((spot) => spot.id === id);
      if (!p) { button.hidden = true; continue; }
      const [x, y] = UI.worldToUI(p.x, W.WALK - 18);
      button.hidden = x < 14 || x > UI.w - 14 || y < 36 || y > UI.h - 22;
      if (button.hidden) continue;
      const active = trip.point === p && trip.stage === 'search';
      const text = p.result === 'empty' ? '空的' : p.result === 'found' ? '已拿走'
        : active ? '翻找中' : trip.point === p ? '前往中' : p.name;
      button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      button.dataset.state = p.result || (trip.point === p ? 'active' : '');
      button.disabled = !!p.result;
      if (button.firstElementChild.textContent !== text) button.firstElementChild.textContent = text;
      const progress = button.lastElementChild;
      progress.hidden = !active;
      if (active) progress.value = trip.progress;
    }
  }

  YW.Roadside = { createArea, finish, draw, init, frame };
})();
