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
    rescue: [[0.9, 'rear'], [3.3, 'front'], [5.1, 'left'], [7.4, 'right'], [10, 'rear'], [12.6, 'front'], [15.2, 'right']],
    gate: [[0.9, 'rear'], [2.6, 'front'], [4.9, 'left'], [6.7, 'right'], [8.1, 'rear'], [10.4, 'front'], [12.6, 'left'], [14.2, 'right']],
  };
  let defense = null;
  let fallen = [];
  let shots = [];                  // submachine-gun tracers from the bus windows
  const GUN_GAP = 1.5;             // seconds between automatic bursts at the front
  const hasSmg = () => G.state()?.weapon === 'smg';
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
        rescue, water, assisted, elapsed: 0, progress: 0, next: 0, delay: 0, hits: 0, breaches: 0, actors: [], gunAt: 0,
        waves: WAVES[kind], needed: rescue ? (water ? 10.7 : 13.1) : (assisted ? 12.8 : 17),
        resolve,
      };
      sfx('alert');
    });
  }

  function enemyPos(z) {
    const t = clamp(z.age / ENEMY_TIME, 0, 1);
    const leap = clamp((t - 0.55) / 0.45, 0, 1);
    if (z.direction === 'left' || z.direction === 'right') {
      const [x, y] = Art.sideApproach(z.direction, t);
      return [S.bus.x + x, y - Math.sin(leap * Math.PI) * 18];
    }
    const sign = z.direction === 'rear' ? -1 : 1;
    return [S.bus.x + sign * lerp(453, 276, t), W.GROUND + 5 - Math.sin(leap * Math.PI) * 49 - leap * 25];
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
    const bolt = G.launchBolt([x, y - 35], z.direction);
    if (automatic && !bolt) return;
    defense.actors = defense.actors.filter((enemy) => enemy !== z);
    defense.hits++;
    fallen.push({ ...z, x, y, age: 0 });
    S.bus.shake = 0.34;
    S.addTrauma(bolt ? 0.08 : 0.15);
    S.burst('dust', x, y - 23, 7, { speed: 68, size: 4, life: 0.36, color: '#d3bf9c', alpha: 0.75 });
    sfx(bolt ? 'boltHit' : 'batHit');
    UI.floatText(x, y - 83, automatic ? `${D.BOW_MOUNTS[z.direction].side}弩拦截` : '击退', 'warmth', 0.8);
  }

  // 冲锋枪 (chapter 4): a burst from the cab or rear window knocks the walker off the bus
  function gunHit(z, automatic = false) {
    if (!defense || !defense.actors.includes(z)) return;
    const [x, y] = enemyPos(z);
    const from = [S.bus.x + (x < S.bus.x ? -236 : 236), S.floorY() - 96];
    defense.actors = defense.actors.filter((enemy) => enemy !== z);
    defense.hits++;
    fallen.push({ ...z, x, y, age: 0 });
    for (let i = 0; i < 3; i++) shots.push({ from, to: [x + (Math.random() - 0.5) * 16, y - 40 + (Math.random() - 0.5) * 24], age: -i * 0.075 });
    S.bus.shake = 0.3;
    S.addTrauma(0.12);
    S.burst('dust', x, y - 30, 9, { speed: 80, size: 3, life: 0.32, color: '#e8d2a6', alpha: 0.8 });
    sfx('burst3');
    UI.floatText(x, y - 83, automatic ? '冲锋枪连射' : '扫退', 'warmth', 0.8);
  }

  function manual(z) {
    if (YW.Clock.paused || document.querySelector('#modals .veil')) return;
    if (hasSmg()) gunHit(z); else hit(z);
  }

  function attackClosest() {
    if (defense?.actors.length) manual(defense.actors.reduce((a, b) => a.age > b.age ? a : b));
  }

  function breach(z) {
    defense.actors = defense.actors.filter((enemy) => enemy !== z);
    defense.breaches++;
    const front = z.direction === 'front';
    const blocks = defense.rescue && front;
    if (blocks) defense.delay = Math.max(defense.delay, 3.2);
    S.bus.shake = 1.03;
    S.addTrauma(0.25);
    sfx('thunk', 0.75);
    const damage = front ? 9 : 7;
    G.loseHealth(damage, blocks ? '车头被撞，老孟退了几步，生命 −9。' : `有僵尸撞上了车，生命 −${damage}。`);
  }

  function drawEnemy(g, z, x, y, tilt = 0, alpha = 1) {
    const sign = z.direction === 'rear' ? -1 : 1;
    g.save(); g.translate(x, y); g.rotate(tilt * sign);
    g.scale(-sign, 1);
    g.globalAlpha *= alpha;
    Art.drawZombie(g, z.actor, S.t, 0.88);
    g.restore();
  }

  function draw(g, far = false) {
    for (const s of far ? [] : shots) {
      if (s.age < 0 || s.age > 0.14) continue;
      const q = s.age / 0.14;
      g.save();
      g.strokeStyle = `rgba(255,236,170,${1 - q})`; g.lineWidth = 2.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(...s.from); g.lineTo(lerp(s.from[0], s.to[0], 0.35 + q * 0.65), lerp(s.from[1], s.to[1], 0.35 + q * 0.65)); g.stroke();
      g.fillStyle = `rgba(255,240,190,${1 - q})`;
      g.beginPath(); g.arc(s.from[0], s.from[1], 7 * (1 - q) + 2, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    for (const z of fallen) {
      if ((z.direction === 'right') !== far) continue;
      const q = clamp(z.age / 0.64, 0, 1);
      const sign = z.direction === 'rear' ? -1 : 1;
      drawEnemy(g, z, z.x + sign * 76 * Ease.outCubic(q), z.y + 20 * q,
        q * 1.45, 1 - clamp((q - 0.36) / 0.64, 0, 1));
    }
    if (!defense) return;
    if (defense.rescue && !far) {
      const [x, y, boarding] = workerPos(defense);
      Art.drawBridgeWorker(g, x, y, defense.progress * 8, boarding);
    }
    for (const z of defense.actors) {
      if ((z.direction === 'right') !== far) continue;
      const [x, y] = enemyPos(z);
      drawEnemy(g, z, x, y, z.age > ENEMY_TIME * 0.58 ? 0.22 : 0);
    }
  }

  function update(dt) {
    for (const s of shots) s.age += dt;
    if (shots.length && shots.every((s) => s.age > 0.14)) shots = [];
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
      const [, direction] = d.waves[d.next];
      const kinds = Art.zombieKinds();
      const actor = { kind: kinds[d.next % kinds.length], scale: 1.14, speed: 12, phase: d.next, shade: 0, eye: 1 };
      d.actors.push({ id: d.next++, age: 0, direction, actor });
      sfx('whoosh');
    }
    for (const z of d.actors) {
      if (d !== defense) return;
      z.age += dt;
      if (z.age >= ENEMY_TIME * (z.direction === 'right' ? 0.56 : 0.61) && G.boltReady(z.direction)) hit(z, true);
      else if (z.direction === 'front' && hasSmg() && z.age >= ENEMY_TIME * 0.5 && d.elapsed >= d.gunAt) { d.gunAt = d.elapsed + GUN_GAP; gunHit(z, true); }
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
    const ammo = Object.values(D.BOW_MOUNTS).some(({ id }) => st.built[id]) ? ` · 共用弩箭 ${st.road.bolts}` : '';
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
        const side = D.BOW_MOUNTS[z.direction].side;
        node.setAttribute('aria-label', `击退${side}僵尸`);
        node.innerHTML = `<span>${D.ICON.zombie}${side}</span>`;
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
    active: () => !!defense, reset() { finish('cancelled'); fallen = []; shots = []; } };
})();
