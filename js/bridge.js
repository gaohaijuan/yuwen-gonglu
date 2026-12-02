/* Holds at the old bridge: escort the watchman, then wait for the floodgate. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Art, Scene: S, UI, U, Game: G, DATA: D } = YW;
  const { W, BUS } = Art;
  const { clamp, lerp, Ease } = U;
  const RESCUE_LIMIT = 21;
  const ENEMY_TIME = 4.35;
  const WAVES = {
    rescue: [[0.9, -1], [3.3, 1], [5.1, -1], [7.4, 1], [10, -1], [12.6, 1], [15.2, 1]],
    gate: [[0.9, -1], [2.6, 1], [4.9, -1], [6.7, 1], [8.1, -1], [10.4, 1], [12.6, -1], [14.2, 1]],
  };
  let defense = null;
  let fallen = [];
  const el = {};
  const buttons = new Map();
  const sfx = (name) => YW.Audio.sfx(name);
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function finish(status) {
    if (!defense) return;
    const { resolve, hits, breaches } = defense;
    defense = null;
    resolve({ status, hits, breaches });
  }

  function start(kind, { water = false, assisted = false } = {}) {
    fallen = [];
    return new Promise((resolve) => {
      const rescue = kind === 'rescue';
      defense = {
        rescue, water, assisted, elapsed: 0, progress: 0, next: 0, delay: 0, hits: 0, breaches: 0, actors: [],
        waves: WAVES[kind], needed: rescue ? (water ? 10.7 : 13.1) : (assisted ? 12.8 : 17),
        resolve,
      };
      sfx('alert');
    });
  }

  function enemyPos(z) {
    const t = clamp(z.age / ENEMY_TIME, 0, 1);
    const leap = clamp((t - 0.55) / 0.45, 0, 1);
    return [S.bus.x + z.side * lerp(453, 276, t), W.GROUND + 5 - Math.sin(leap * Math.PI) * 49 - leap * 25];
  }

  function workerPos(d) {
    const p = clamp(d.progress / d.needed, 0, 1);
    const boarding = clamp((p - 0.92) / 0.08, 0, 1);
    const from = S.site?.x || S.bus.x + 414;
    const door = S.bus.x + BUS.door + 34;
    return [lerp(from, door, p), W.WALK - 17 * Math.sin(boarding * Math.PI), boarding];
  }

  function hit(z, automatic = false) {
    if (!defense || !defense.actors.includes(z)) return;
    const [x, y] = enemyPos(z);
    const bolt = z.side < 0 && G.launchBolt([x, y - 35]);
    if (automatic && !bolt) return;
    defense.actors = defense.actors.filter((enemy) => enemy !== z);
    defense.hits++;
    fallen.push({ ...z, x, y, age: 0 });
    S.bus.shake = 0.34;
    S.addTrauma(bolt ? 0.08 : 0.15);
    S.burst('dust', x, y - 23, 7, { speed: 68, size: 4, life: 0.36, color: '#d3bf9c', alpha: 0.75 });
    sfx(bolt ? 'boltHit' : 'batHit');
    UI.floatText(x, y - 83, automatic ? '车尾弩拦截' : '击退', 'warmth', 0.8);
  }

  function manual(z) {
    if (!YW.Clock.paused && !document.querySelector('#modals .veil')) hit(z);
  }

  function attackClosest() {
    if (defense?.actors.length) manual(defense.actors.reduce((a, b) => a.age > b.age ? a : b));
  }

  function breach(z) {
    defense.actors = defense.actors.filter((enemy) => enemy !== z);
    defense.breaches++;
    const blocks = defense.rescue && z.side > 0;
    if (blocks) defense.delay = Math.max(defense.delay, 3.2);
    S.bus.shake = 1.03;
    S.addTrauma(0.25);
    sfx('thunk', 0.75);
    const damage = z.side > 0 ? 9 : 7;
    G.loseHealth(damage, blocks ? '车头被撞，老孟退了几步，生命 −9。' : `有僵尸撞上了车，生命 −${damage}。`);
  }

  function drawEnemy(g, z, x, y, tilt = 0, alpha = 1) {
    g.save(); g.translate(x, y); g.rotate(tilt * z.side);
    g.scale(-z.side, 1);
    g.globalAlpha *= alpha;
    Art.drawZombie(g, z.actor, S.t, 0.88);
    g.restore();
  }

  function draw(g) {
    for (const z of fallen) {
      const q = clamp(z.age / 0.64, 0, 1);
      drawEnemy(g, z, z.x + z.side * 76 * Ease.outCubic(q), z.y + 20 * q,
        q * 1.45, 1 - clamp((q - 0.36) / 0.64, 0, 1));
    }
    if (!defense) return;
    if (defense.rescue) {
      const [x, y, boarding] = workerPos(defense);
      Art.drawBridgeWorker(g, x, y, defense.progress * 8, boarding);
    }
    for (const z of defense.actors) {
      const [x, y] = enemyPos(z);
      drawEnemy(g, z, x, y, z.age > ENEMY_TIME * 0.58 ? 0.22 : 0);
    }
  }

  function update(dt) {
    for (const z of fallen) z.age += dt;
    if (fallen.some((z) => z.age >= 0.64)) fallen = fallen.filter((z) => z.age < 0.64);
    const d = defense;
    if (!d) return;
    d.elapsed += dt;
    if (d.delay > 0) d.delay = Math.max(0, d.delay - dt);
    else d.progress += dt;
    if (d.progress >= d.needed) { finish(d.rescue ? 'saved' : 'opened'); return; }
    if (d.rescue && d.elapsed >= RESCUE_LIMIT) { finish('missed'); return; }
    while (d.waves[d.next] && d.elapsed >= d.waves[d.next][0]) {
      const [, side] = d.waves[d.next];
      const kinds = Art.zombieKinds();
      const actor = { kind: kinds[d.next % kinds.length], scale: 1.14, speed: 12, phase: d.next, shade: 0, eye: 1 };
      d.actors.push({ id: d.next++, age: 0, side, actor });
      sfx('whoosh');
    }
    for (const z of d.actors) {
      if (d !== defense) return;
      z.age += dt;
      if (z.side < 0 && z.age >= ENEMY_TIME * 0.61 && G.boltReady()) hit(z, true);
      else if (z.age >= ENEMY_TIME) breach(z);
    }
  }

  function tap(wx, wy) {
    if (!defense) return false;
    const target = defense.actors.find((z) => {
      const [x, y] = enemyPos(z);
      return Math.abs(x - wx) < 39 && wy > y - 84 && wy < y + 9;
    });
    if (target) manual(target);
    return true;
  }

  function init() {
    const root = document.createElement('div');
    root.className = 'bridge-layer';
    root.innerHTML = `
      <section class="bridge-hud paper" aria-label="桥头防守" hidden>
        <div><strong></strong><span class="bridge-timer"></span></div>
        <progress max="1" value="0" aria-label="防守进度"></progress>
        <p class="bridge-status"></p>
      </section>
      <div class="bridge-worker" hidden>老孟</div>
      <button type="button" class="bridge-withdraw paper" hidden>提前撤离</button>`;
    UI.el.ui.insertBefore(root, UI.el.modals);
    for (const id of ['hud', 'timer', 'status', 'worker', 'withdraw']) el[id] = root.querySelector('.bridge-' + id);
    el.root = root;
    el.heading = el.hud.querySelector('strong');
    el.progress = el.hud.querySelector('progress');
    el.withdraw.onclick = () => {
      if (defense?.rescue && !YW.Clock.paused) finish('retreated');
    };
  }

  function position(node, x, y) {
    const pos = UI.worldToUI(x, y);
    node.style.transform = `translate(${pos[0]}px, ${pos[1]}px) translate(-50%, -50%)`;
  }

  function frame() {
    const d = defense;
    document.body.classList.toggle('bridge-active', !!d);
    const visible = !!d && !document.querySelector('#modals .veil');
    el.hud.hidden = !visible;
    el.withdraw.hidden = !visible || !d.rescue;
    el.worker.hidden = !visible || !d.rescue;
    for (const [z, button] of buttons) {
      if (!visible || !d.actors.includes(z)) { button.remove(); buttons.delete(z); }
    }
    if (!visible) return;
    const st = G.state();
    const seconds = Math.ceil((d.rescue ? RESCUE_LIMIT - d.elapsed : d.needed - d.progress));
    set(el.heading, d.rescue ? '接应老孟' : '守车等开闸');
    set(el.timer, (d.rescue ? '撤离前 ' : '开闸还剩 ') + Math.max(0, seconds) + ' 秒');
    const ammo = st.built.crossbow ? ` · 弩箭 ${st.road.bolts}` : '';
    set(el.status, d.delay ? `老孟正在避让 · 生命 ${st.survival.hp}` : `点僵尸击退 · 生命 ${st.survival.hp}${ammo}`);
    el.progress.value = clamp(d.progress / d.needed, 0, 1);
    if (d.rescue) {
      const [x, y] = workerPos(d);
      position(el.worker, x + 10, y - 77);
    }
    for (const z of d.actors) {
      if (!buttons.has(z)) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'bridge-enemy';
        node.setAttribute('aria-label', z.side > 0 ? '击退车头僵尸' : '击退车尾僵尸');
        node.innerHTML = `<span>${D.ICON.zombie}${z.side > 0 ? '车头' : '车尾'}</span>`;
        node.onclick = () => manual(z);
        el.root.append(node);
        buttons.set(z, node);
      }
      const button = buttons.get(z);
      const [x, y] = enemyPos(z);
      position(button, x, y - 34);
      button.classList.toggle('urgent', z.age > ENEMY_TIME * 0.75);
    }
  }

  YW.Bridge = { start, update, draw, tap, frame, init, attackClosest,
    active: () => !!defense, reset() { finish('cancelled'); fallen = []; } };
})();
