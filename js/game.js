/* 余温公路 demo — game flow: prep (search / build / repair), departure, road segment, ending. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, D = YW.DATA, S = YW.Scene, UI = YW.UI, Art = YW.Art, BUS = Art.BUS, W = Art.W;
  const { clamp, lerp, Ease } = U;
  const { tween, animate, wait } = YW;
  const R_BY_ID = Object.fromEntries(D.RECIPES.map((r) => [r.id, r]));
  const L_BY_ID = Object.fromEntries(D.LOCS.map((l) => [l.id, l]));

  const G = (YW.Game = {});
  let st = null;
  G.state = () => st;
  const sfx = (n) => YW.Audio && YW.Audio.sfx(n);

  function fresh() {
    return {
      phase: 'title', remaining: D.RULES.budget, spent: 0,
      inv: { wood: 0, scrap: 0, wire: 0, cloth: 0, seed: 0, water: 0, food: 0, fuel: 0, rain: 0 },
      locs: { garage: { used: 0 }, store: { used: 0 }, gas: { used: 0 }, nursery: { used: 0 } },
      built: { engine: false, bed: false, lamp: false, garden: false, barrel: false },
      warmth: 0, busy: false, seen: {}, here: null, sheet: false, said: {}, hero: Art.heroId(),
      road: { t: 0, watered: false, harvested: false, rainGot: false, ending: false, hordeV: 0, slow: 0, flashes: 0, wateredBy: null, camShift: 0, camZ: 1, camLift: 0, stop: null, burn: 0, fuelUsed: 0 },
    };
  }

  /* ---------------- scene reset ---------------- */
  function resetScene() {
    const b = S.bus;
    Object.assign(b, { x: 0, speed: 0, shake: 0, engine: 0, running: false, hatch: 0, head: 0, board: 0, nameP: 0, lampOn: 0, flicker: null, ghost: null, barrelLevel: 0, fuelGauge: 0, steer: 0 });
    b.built = { bed: 0, lamp: 0, garden: 0, barrel: 0 };
    b.plants = { growth: 0, wet: 0, thirsty: false };
    b.decor = { radio: 0 };
    b.cargo = st.inv;
    S.site = null;
    Object.assign(S.hero, { space: 'bus', x: BUS.slots.idle, y: 0, dir: 1, state: 'idle', phase: 0, bag: 0, alpha: 1, hold: null, pack: true, blanket: false, smile: false, scale: 1 });
    Object.assign(S.look, { tod: 0.06, rain: 0, flash: 0, powerCut: 0, cityness: 1, smoke: 0, farHorde: 0, sirens: 0 });
    S.horde.x = -1600; S.horde.show = 0; S.horde.goalShow = 0;
    for (const k in S.buildingState) { S.buildingState[k] = 0; S.buildingShake[k] = 0; }
    S.particles.length = 0;
    S.phase = 'prep';
    S.follow = false;
    YW.Clock.clear();
  }

  /* ---------------- helpers ---------------- */
  const hero = () => S.hero;
  const heroHead = () => { const [x, y] = S.heroWorld(); return [x + 4, y - 66]; };
  const todFor = (spent) => 0.06 + (spent / D.RULES.budget) * 0.6;
  const ready = () => st.built.engine && st.inv.fuel >= D.RULES.fuelNeed;
  const hasMats = (cost) => Object.entries(cost).every(([k, v]) => (st.inv[k] || 0) >= v);

  function suggestion() {
    if (!st.built.engine) {
      if (hasMats(R_BY_ID.engine.cost)) return 'bus';
      return 'garage';
    }
    if (st.inv.fuel < D.RULES.fuelNeed) return 'gas';
    return null;
  }
  function needs() {
    const n = {};
    if (!st.built.engine) { if (st.inv.scrap < 4) n.scrap = 1; if (st.inv.wire < 2) n.wire = 1; }
    if (st.inv.fuel < D.RULES.fuelNeed) n.fuel = 1;
    return n;
  }

  function persist() {
    if (st.phase === 'prep' && !st.busy) YW.Save.save(st);
  }

  function sync() {
    persist();
    UI.setGoals(st);
    UI.setInv(st.inv, { need: st.phase === 'prep' ? needs() : null });
    const sug = suggestion();
    UI.setDock(st.locs, st.phase === 'prep' && !st.busy ? (sug && sug !== 'bus' ? sug : null) : null, st.here);
    const r = ready();
    UI.setActions({
      ready: r && !st.busy,
      sub: r ? `还剩 ${UI.fmtTime(st.remaining)}` : !st.built.engine ? '先修好发动机' : `燃油 ${st.inv.fuel}/12 升`,
      buildSuggest: sug === 'bus' && !st.sheet,
    });
    S.bus.fuelGauge = clamp(st.inv.fuel / 34, 0, 1);
    if (st.sheet) renderSheet();
    placeMarker();
  }

  function placeMarker() {
    if (st.phase !== 'prep' || st.busy || st.sheet) { UI.clearMarker(); return; }
    const sug = suggestion();
    if (!sug) { UI.clearMarker(); return; }
    const key = sug + ':' + st.here;
    if (UI._marker && UI._marker.key === key) return;
    if (UI.locCardOpen() && UI._loc.id === sug) { UI.clearMarker(); return; }
    if (sug === 'bus') {
      UI.marker(() => S.busToWorld(-40, BUS.roof - 26), '回车上修发动机');
    } else {
      const B = Art.BUILDINGS[sug];
      const tip = sug === 'garage' ? '先去修理铺找修车材料' : '去加油站取燃油';
      // the garage sits under the top-left goals panel, so point at its door instead of its roof
      UI.marker(() => (sug === 'garage' ? [B.x + 30, W.BASE - 70] : [B.x, W.BASE - B.h - 4]), tip);
    }
    UI._marker.key = key;
  }

  function spendTime(m) {
    const from = st.remaining;
    st.remaining = Math.max(0, st.remaining - m);
    st.spent += m;
    UI.countTime(from, st.remaining, 1.2);
    tween(S.look, { tod: todFor(st.spent) }, 1.8, Ease.inOutSine);
    danger();
  }

  function danger() {
    const m = st.remaining;
    const B = D.BROADCAST.find((b) => m >= b.min) || D.BROADCAST[D.BROADCAST.length - 1];
    if (UI.ticker.text && UI.ticker.text !== B.text) sfx(B.alert ? 'alert' : 'radio');
    UI.radio(B.tag, B.text, B.alert);
    if (m < 80) tween(S.look, { powerCut: m < 40 ? 0.8 : 0.35, smoke: m < 40 ? 0.55 : 0.25 }, 2.4);
    if (m < 55) tween(S.look, { farHorde: 1 }, 3);
    if (m < 45) tween(S.look, { sirens: 1 }, 2);
    if (m < 80 && !st.said.dark) { st.said.dark = true; later(1.6, () => UI.caption('天色暗下来，城里开始断电。', '', 3)); }
    if (m < 55 && !st.said.horde) { st.said.horde = true; later(1.6, () => UI.caption('远处的山坡上，出现了尸群的影子。', '时间不多了。', 3.4)); }
  }
  function later(sec, fn) { wait(sec).then(fn); }

  /* minimum prep minutes still needed to be able to leave */
  function minTimeToLeave() {
    if (ready()) return 0;
    const avail = [];
    for (const L of D.LOCS) for (let r = st.locs[L.id].used; r < 2; r++) avail.push({ id: L.id, r, t: L.rounds[r].t, loot: L.rounds[r].loot });
    let best = Infinity;
    const n = avail.length;
    for (let mask = 0; mask < 1 << n; mask++) {
      let ok = true, t = 0;
      const inv = Object.assign({}, st.inv);
      for (let i = 0; i < n; i++) {
        if (!(mask & (1 << i))) continue;
        const a = avail[i];
        if (a.r === 1 && st.locs[a.id].used === 0) {
          const j = avail.findIndex((b) => b.id === a.id && b.r === 0);
          if (!(mask & (1 << j))) { ok = false; break; }
        }
        t += a.t;
        for (const k in a.loot) inv[k] += a.loot[k];
      }
      if (!ok) continue;
      if (!st.built.engine) { if (inv.scrap < 4 || inv.wire < 2) continue; t += R_BY_ID.engine.t; }
      if (inv.fuel < D.RULES.fuelNeed) continue;
      best = Math.min(best, t);
    }
    return best;
  }

  async function checkFeasible() {
    if (minTimeToLeave() <= st.remaining) return;
    st.phase = 'fail';
    UI.clearMarker(); UI.closeLocCard();
    UI.show('pauseBtn', false);
    await wait(0.8);
    sfx('fail');
    const again = await UI.ask('来不及了',
      `<p>按现在的物资和剩下的 <b>${st.remaining} 分钟</b>，已经无法在封城前修好发动机并带上 12 升燃油。</p><p>下次试试：先去<b>老周修理铺</b>拿修车材料，修好发动机，再去<b>远山加油站</b>取油。剩下的时间再用来布置车厢。</p>`,
      [{ label: '重新开始', value: true, cls: 'primary' }]);
    if (again) G.restart();
  }

  /* ---------------- movement ---------------- */
  async function walkTo(x, space) {
    const h = hero();
    const dist = Math.abs(x - h.x);
    if (dist < 1.5) return;
    h.dir = x > h.x ? 1 : -1;
    const outside = space === 'world';
    h.state = outside && dist > 240 ? 'run' : 'walk';
    const speed = h.state === 'run' ? 330 : outside ? 200 : 150;
    await tween(h, { x }, Math.max(0.25, dist / speed), dist > 120 ? Ease.inOutSine : Ease.linear);
    h.state = 'idle';
  }
  async function hopTo(space, x, y, dur, arc) {
    const h = hero();
    const [x0, y0] = S.heroWorld();
    let x1, y1;
    if (space === 'world') { x1 = x; y1 = y; } else if (space === 'bus') { [x1, y1] = S.busToWorld(x, 0); } else { [x1, y1] = S.busToWorld(x, BUS.roof - 14); }
    h.space = 'world'; h.x = x0; h.y = y0; h.state = 'climb';
    sfx('door');
    h.dir = x1 >= x0 ? 1 : -1;
    await animate(dur || 0.42, (e, k) => {
      const ek = Ease.inOutSine(k);
      h.x = lerp(x0, x1, ek);
      h.y = lerp(y0, y1, ek) - Math.sin(k * Math.PI) * (arc || 20);
    });
    h.space = space;
    if (space === 'world') { h.x = x1; h.y = y1; } else { h.x = x; h.y = 0; }
    h.state = 'idle';
    S.burst('dust', x1, y1, 4, { speed: 30, size: 6, grow: 10, life: 0.5, color: '#c9bca2', alpha: 0.6 });
  }
  async function toWorld(x) {
    const h = hero();
    if (h.space === 'roof') await toBus(BUS.slots.hatchRoof);
    if (h.space === 'bus') {
      await walkTo(BUS.door, 'bus');
      await hopTo('world', S.bus.x + BUS.door + 34, W.WALK, 0.45, 18);
    }
    await walkTo(x, 'world');
  }
  async function toBus(x) {
    const h = hero();
    if (h.space === 'world') {
      await walkTo(S.bus.x + BUS.door + 34, 'world');
      await hopTo('bus', BUS.door, 0, 0.45, 26);
    } else if (h.space === 'roof') {
      await walkTo(BUS.slots.hatchRoof, 'roof');
      await tween(h, { alpha: 0 }, 0.18);
      h.space = 'bus'; h.x = BUS.slots.hatchRoof; h.y = -30;
      await tween(h, { alpha: 1, y: 0 }, 0.3, Ease.outBounce);
    }
    await walkTo(x, 'bus');
  }
  async function toRoof(x) {
    const h = hero();
    if (h.space !== 'roof') {
      await toBus(BUS.slots.hatchRoof);
      h.state = 'climb';
      await tween(h, { alpha: 0, y: -24 }, 0.2);
      h.space = 'roof'; h.x = BUS.slots.hatchRoof; h.y = 18;
      await tween(h, { alpha: 1, y: 0 }, 0.35, Ease.outBack);
      h.state = 'idle';
    }
    await walkTo(x, 'roof');
  }

  /* ---------------- camera ---------------- */
  function camOverview(rate) { S.overview(); S.camGoal.rate = rate || 2.4; }
  function camBus(rate) {
    const sheetPx = st.sheet ? UI.sheetHeight() : 0;
    const top = 70 * UI.s;
    const b = S.bus.x;
    S.frameRect(b - 300, S.floorY() - 262, b + 300, W.GROUND + 12, { x: 0, y: top, w: S.vw, h: S.vh - top - sheetPx - 8 }, rate || 2.6);
    S.cam.zBase = S.overview().z;
    S.frameRect(b - 300, S.floorY() - 262, b + 300, W.GROUND + 12, { x: 0, y: top, w: S.vw, h: S.vh - top - sheetPx - 8 }, rate || 2.6);
  }
  G.onResize = function () {
    if (!st) return;
    S.cam.zBase = Math.min(S.vw / 1060, S.vh / 395);
    if (st.phase === 'road' || st.phase === 'end' || st.phase === 'depart') roadCam();
    else if (st.sheet) camBus();
    else if (st.phase === 'intro' && st.introZoom) introCam();
    else camOverview();
  };

  /* background score follows the story (audio.js MOODS) */
  G.audioMood = function () {
    if (!st) return 'prep';
    if (st.phase === 'end' || st.phase === 'fail' || (st.road && st.road.ending)) return 'warm';
    if (st.phase === 'road' || st.phase === 'depart') {
      const stop = st.road && st.road.stop;
      return stop && stop.phase === 'parked' ? 'tense' : 'road';
    }
    return 'prep';
  };
  G.audioHeat = function () { return st && st.phase === 'prep' ? U.clamp((90 - st.remaining) / 60, 0, 1) : 0; };

  /* ---------------- flow: title & intro ---------------- */
  G.boot = function () {
    st = fresh();
    resetScene();
    S.overview(); S.snapCam();
    sync();
    UI.radio('应急广播', D.BROADCAST[0].text, false);
    const save = YW.Save.load();
    UI.title(save).then((choice) => {
      if (choice === 'continue' && save) resume(save);
      else { YW.Save.clear(); pickHero().then(intro); }
    });
  };

  /* choose who drives the bus; remembered as the default for the next run */
  async function pickHero() {
    const list = D.HEROES.filter((x) => Art.heroes().includes(x.id));
    if (list.length > 1) {
      const id = await UI.pickHero(list, YW.Save.pref('hero') || list[0].id);
      YW.Save.pref('hero', id);
      Art.setHero(id);
    }
    st.hero = Art.heroId();
  }

  /* continue from a saved preparation phase */
  function resume(save) {
    Art.setHero(save.hero || 'kid'); st.hero = Art.heroId();
    st.remaining = save.remaining; st.spent = save.spent; st.warmth = save.warmth;
    Object.assign(st.inv, save.inv);
    for (const id in st.locs) st.locs[id].used = (save.locs[id] && save.locs[id].used) || 0;
    Object.assign(st.built, save.built);
    st.seen = save.seen || {}; st.said = save.said || {};
    const b = S.bus;
    for (const id of ['bed', 'lamp', 'garden', 'barrel']) b.built[id] = st.built[id] ? 1 : 0;
    if (st.built.lamp) b.lampOn = 1;
    if (st.built.engine) Object.assign(b, { engine: 1, running: true, head: 1, board: 1 });
    if (st.built.garden) { b.plants.growth = 0.16; b.plants.thirsty = true; }
    for (const id in st.locs) S.buildingState[id] = st.locs[id].used;
    S.look.tod = todFor(st.spent);
    st.phase = 'prep'; st.busy = false;
    UI.setTime(st.remaining);
    UI.show(['timer', 'radio', 'goals', 'dock', 'inv', 'actions', 'pauseBtn'], true);
    danger();
    camOverview(1.6);
    sync();
    UI.caption('继续准备。', `距离封城还有 ${UI.fmtTime(st.remaining)}。`, 3);
    checkFeasible();
  }

  G.restart = function () {
    YW.Save.clear();
    UI.closeLocCard(); UI.clearMarker(); UI.clearBubble(); UI.hideCaption(); UI.openSheet(false);
    document.getElementById('modals').querySelectorAll('.veil').forEach((v) => v.remove());
    st = fresh();
    resetScene();
    S.overview(); S.snapCam();
    UI.show(['timer', 'radio', 'goals', 'dock', 'inv', 'actions'], false);
    UI.show(['vstat', 'chase', 'pauseBtn', 'plant', 'stopx'], false);
    UI.chips.rain.hidden = true;
    UI.setTime(st.remaining);
    sync();
    pickHero().then(intro);
  };

  function introCam() {
    const b = S.bus.x;
    S.frameRect(b - 250, S.floorY() - 175, b + 160, S.floorY() + 30, { x: 0, y: 0, w: S.vw, h: S.vh * 0.86 }, 1.1);
  }

  async function intro() {
    st.phase = 'intro';
    st.busy = true;
    st.introZoom = true;
    introCam();
    UI.setTime(st.remaining);
    await wait(0.6);
    UI.caption('这辆旧大巴，是你离开这座城的唯一机会。', '车厢空荡荡的，发动机也坏了。', 4.2);
    await wait(1.6);
    UI.bubble('……得先让它动起来。', heroHead, 2.8);
    await wait(3.2);
    st.introZoom = false;
    camOverview(1.4);
    UI.show(['timer', 'radio'], true);
    danger();
    UI.caption('广播说：三小时后封城。', '走路和查看不花时间，搜刮和建造才会消耗准备时间。', 4.6);
    await wait(1.2);
    UI.show(['goals', 'dock', 'inv', 'actions', 'pauseBtn'], true);
    UI.peekGoals(6);
    st.phase = 'prep';
    st.busy = false;
    sync();
  }

  /* ---------------- flow: locations ---------------- */
  G.goLocation = async function (id) {
    if (!st || st.phase !== 'prep' || st.busy) return;
    if (st.sheet) G.closeBuild();
    UI.closeLocCard();
    st.busy = true; st.here = null;
    sync();
    const B = Art.BUILDINGS[id];
    await toWorld(B.x + B.door);
    st.here = id;
    st.busy = false;
    sync();
    showLocCard(id);
  };

  function showLocCard(id) {
    const L = L_BY_ID[id], B = Art.BUILDINGS[id];
    UI.locCard(L, st.locs[id].used, st.remaining, needs(), () => [B.x, W.BASE - B.h + 6], {
      leave: () => { UI.closeLocCard(); sync(); },
      search: () => G.search(id),
    });
    UI.clearMarker();
  }

  G.search = async function (id) {
    const L = L_BY_ID[id], B = Art.BUILDINGS[id];
    const used = st.locs[id].used;
    if (st.busy || used >= 2) return;
    const round = L.rounds[used];
    if (st.remaining < round.t) return;
    st.busy = true;
    UI.closeLocCard(); UI.clearMarker();
    sync();
    const h = hero();
    if (h.space !== 'world' || Math.abs(h.x - (B.x + B.door)) > 4) await toWorld(B.x + B.door);
    // step inside
    h.state = 'walk';
    sfx('door');
    await tween(h, { alpha: 0, y: W.WALK - 10, scale: 0.92 }, 0.38);
    h.state = 'idle';
    spendTime(round.t);
    UI.clearBubble();
    const entries = Object.entries(round.loot);
    // 搜刮现场: open containers one by one; every icon that lands adds its share to the inventory
    await YW.Scav.run(L, used, round.loot, (k, n) => {
      st.inv[k] += n;
      UI.bumpChip(k, st.inv[k]);
      S.bus.fuelGauge = clamp(st.inv.fuel / 34, 0, 1);
      UI.setGoals(st);
    });
    st.locs[id].used++;
    S.buildingState[id] = st.locs[id].used;
    S.buildingShake[id] = 1; later(0.3, () => (S.buildingShake[id] = 0));
    // come out with a full bag
    h.bag = 1;
    await tween(h, { alpha: 1, y: W.WALK, scale: 1 }, 0.32, Ease.outBack);
    h.smile = true; later(1.2, () => (h.smile = false));
    h.bag = 0.35;
    UI.toast(entries.map(([k, n]) => `${D.MAT[k].name} <b>+${n}</b>`).join('　'), L.id, 2.6);
    // first time seeing a material: show what it is for
    const fresh = entries.map(([k]) => k).filter((k) => !st.seen[k]);
    fresh.forEach((k) => (st.seen[k] = true));
    if (fresh.length) {
      later(0.5, () => UI.toast(`新材料：${fresh.map((k) => `<b>${D.MAT[k].name}</b>`).join('、')}<small>${fresh.map((k) => `${D.MAT[k].name}：${D.MAT[k].use}`).join('；')}</small>`, fresh[0], 4.2));
    }
    st.busy = false;
    sync();
    hintAfterSearch();
    checkFeasible();
  };

  function hintAfterSearch() {
    if (!st.built.engine && hasMats(R_BY_ID.engine.cost) && !st.said.repair) {
      st.said.repair = true;
      UI.bubble('有废铁和电线了，回车上修发动机！', heroHead, 3.2);
    } else if (st.built.engine && st.inv.fuel >= D.RULES.fuelNeed && !st.said.fueled) {
      st.said.fueled = true;
      UI.bubble('油够了。随时可以走。', heroHead, 3);
      later(1.2, () => UI.caption('可以出发了。', `还剩 ${UI.fmtTime(st.remaining)}，也可以用来让车更像个家。`, 4.4));
      UI.flashGoal('fuel');
    }
  }

  /* ---------------- flow: building ---------------- */
  G.openBuild = async function () {
    if (!st || st.phase !== 'prep' || st.busy) return;
    if (st.sheet) { G.closeBuild(); return; }
    UI.closeLocCard();
    st.busy = true; st.here = null;
    UI.clearMarker();
    sync();
    if (hero().space !== 'bus') await toBus(BUS.slots.idle);
    st.busy = false;
    st.sheet = true;
    renderSheet();
    UI.openSheet(true);
    sync();
    requestAnimationFrame(() => camBus(2.2));
  };
  G.closeBuild = function () {
    if (!st.sheet) return;
    st.sheet = false;
    S.bus.ghost = null;
    UI.openSheet(false);
    camOverview(2.2);
    sync();
  };
  function renderSheet() {
    UI.renderSheet(Object.assign({}, st, { busy: st.busy }), {
      focus: (id, sticky) => { if (st.built[id]) id = null; S.bus.ghost = id; UI.focusCard(id); if (sticky) st.sticky = id; },
      build: (id) => G.build(id),
    });
    if (st.sticky) UI.focusCard(st.sticky);
  }

  G.build = async function (id) {
    const R = R_BY_ID[id];
    if (!st || st.phase !== 'prep' || st.busy || st.built[id]) return;
    if (!hasMats(R.cost) || st.remaining < R.t) return;
    st.busy = true;
    S.bus.ghost = null; st.sticky = null;
    for (const k in R.cost) st.inv[k] -= R.cost[k];
    UI.setInv(st.inv, { spend: R.cost });
    renderSheet();
    sync();
    if (id === 'engine') await repairEngine(R);
    else if (id === 'garden' || id === 'barrel') await roofBuild(id, R);
    else await cabinBuild(id, R);
    st.built[id] = true;
    st.warmth = Math.min(100, st.warmth + R.warmth);
    if (R.warmth) {
      const [x, y] = id === 'garden' || id === 'barrel' ? S.busToWorld(BUS.slots[id], BUS.roof - 70) : S.busToWorld(BUS.slots[id], -90);
      UI.floatText(x, y, `家的温度 +${R.warmth}`, 'warmth', 1.8);
      sfx('warmth');
      UI.popHome(id);
    }
    later(0.4, () => UI.bubble(R.line, heroHead, 3.4));
    st.busy = false;
    sync();
    if (id === 'engine') { UI.flashGoal('engine'); }
    if (ready() && !st.said.ready) {
      st.said.ready = true;
      later(1.4, () => UI.caption('可以出发了。', `还剩 ${UI.fmtTime(st.remaining)}。床、灯、菜园和水桶都是可选的。`, 4.6));
    }
    if (st.warmth >= 100 && !st.said.full) {
      st.said.full = true;
      later(2.2, () => UI.toast('家的温度 <b>100/100</b><small>这辆车终于像个家了。</small>', 'house', 4));
    }
    checkFeasible();
  };

  async function workAt(lx, ly, space, dur, kind) {
    const h = hero();
    h.state = 'work';
    h.hold = kind === 'engine' ? 'wrench' : 'hammer';
    const end = S.t + dur;
    while (S.t < end) {
      const [wx, wy] = space === 'world' ? [lx, ly] : S.busToWorld(lx, ly);
      S.burst('spark', wx, wy, 4, { speed: 220, spread: 2.4, life: 0.35, size: 3, color: ['#ffd58c', '#fff1c4', '#ffb14d'], glow: true, drag: 3 });
      if (Math.random() < 0.5) S.burst('dust', wx, wy + 10, 2, { speed: 30, size: 7, grow: 12, life: 0.7, color: '#d8ccb4', alpha: 0.5 });
      S.addTrauma(0.05);
      sfx(kind === 'engine' && Math.random() < 0.5 ? 'saw' : 'hammer');
      await wait(0.22);
    }
    h.state = 'idle';
    h.hold = null;
  }

  async function cabinBuild(id, R) {
    const slot = BUS.slots[id];
    const standX = id === 'bed' ? slot + 66 : slot + 10;
    await toBus(standX);
    hero().dir = slot < standX ? -1 : 1;
    spendTime(R.t);
    await workAt(id === 'lamp' ? slot : slot, id === 'lamp' ? -110 : -24, 'bus', 1.5);
    const b = S.bus;
    if (id === 'bed') {
      const [sx, sy] = S.busToWorld(-150, -20);
      S.burst('dust', sx, sy, 10, { speed: 60, size: 12, grow: 18, life: 0.9, color: '#d8ccb4', alpha: 0.6, w: 60 });
      await tween(b.built, { bed: 0.4 }, 0.8, Ease.linear);
      S.addTrauma(0.18);
      sfx('place');
      S.burst('dust', sx, S.floorY() - 2, 8, { speed: 50, size: 9, grow: 14, life: 0.7, color: '#d8ccb4', alpha: 0.6, w: 90 });
      await tween(b.built, { bed: 1 }, 1.2, Ease.linear);
      S.burst('leaf', sx + 30, sy - 30, 6, { speed: 70, size: 3, life: 1.2, grav: 60, color: ['#ffd58c', '#fff1c4'], glow: true });
    } else if (id === 'lamp') {
      await tween(b.built, { lamp: 0.6 }, 1.3, Ease.inOutSine);
      await wait(0.25);
      const t0 = S.t;
      b.flicker = (i) => (S.t - t0 < 0.9 && Math.sin(S.t * 38 + i * 1.7) > 0.25 ? 0.15 : 1);
      sfx('lamp');
      await tween(b, { lampOn: 1.15 }, 1.1, Ease.outCubic);
      b.flicker = null;
      S.addTrauma(0.12);
      await tween(b, { lampOn: 1 }, 0.5);
      await tween(b.built, { lamp: 1 }, 0.5, Ease.linear);
    }
  }

  async function roofBuild(id, R) {
    const slot = BUS.slots[id];
    await toRoof(slot + (id === 'barrel' ? -44 : 64));
    hero().dir = id === 'barrel' ? 1 : -1;
    spendTime(R.t);
    await workAt(slot, BUS.roof - 30, 'bus', 1.4);
    const b = S.bus;
    if (id === 'garden') {
      await tween(b.built, { garden: 0.5 }, 0.9, Ease.linear);
      S.addTrauma(0.15);
      sfx('place');
      const [x, y] = S.busToWorld(-80, BUS.roof - 40);
      S.burst('dust', x, y, 8, { speed: 50, size: 8, grow: 12, life: 0.7, color: '#8a6a4a', alpha: 0.6, w: 160 });
      await tween(b.built, { garden: 1 }, 1.1, Ease.linear);
      S.burst('leaf', x, y - 10, 12, { speed: 90, size: 3.5, life: 1.3, grav: 80, color: ['#78b55c', '#a4d27a', '#4f8c45'], w: 150 });
      b.plants.growth = 0.16;
      b.plants.thirsty = true;
    } else {
      await tween(b.built, { barrel: 0.5 }, 0.55, Ease.linear);
      S.addTrauma(0.22);
      sfx('place');
      const [x, y] = S.busToWorld(BUS.barrel.x + 24, BUS.roof - 14);
      S.burst('dust', x, y, 8, { speed: 60, size: 8, grow: 12, life: 0.6, color: '#c9bca2', alpha: 0.6, w: 40 });
      await tween(b.built, { barrel: 1 }, 0.9, Ease.linear);
    }
    // climb back down for the next job
    await toBus(BUS.slots.idle);
  }

  async function repairEngine(R) {
    const b = S.bus;
    await toWorld(b.x - 296);
    hero().dir = 1;
    await tween(b, { hatch: 1 }, 0.5, Ease.outBack);
    spendTime(R.t);
    await workAt(b.x - 250, S.floorY() - 64, 'world', 1.8, 'engine');
    await tween(b, { hatch: 0 }, 0.3, Ease.inQuad);
    S.addTrauma(0.15);
    await wait(0.35);
    // cough, cough, start
    for (let i = 0; i < 2; i++) {
      b.shake = 1;
      sfx('cough');
      const [ex, ey] = S.busToWorld(-276, 38);
      S.burst('smoke', ex, ey, 6, { speed: 60, angle: Math.PI, spread: 1, size: 10, grow: 26, life: 1.4, color: '#34312e', alpha: 0.75, drag: 1.4 });
      await wait(0.55);
    }
    b.engine = 1; b.running = true; b.shake = 1.2;
    sfx('engineStart');
    S.addTrauma(0.45);
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('puff', ex, ey, 10, { speed: 90, angle: Math.PI, spread: 1.2, size: 12, grow: 30, life: 1.2, color: '#e9e4da', alpha: 0.8, drag: 1.6 });
    // headlight flicker on
    for (const v of [1, 0.2, 1, 0.4, 1]) { b.head = v; await wait(0.09); }
    tween(b, { board: 1 }, 0.8);
    UI.toast('发动机修好了！<small>仪表盘亮起了绿灯。</small>', 'engine', 3);
    hero().smile = true; later(2, () => (hero().smile = false));
    await wait(0.4);
  }

  /* ---------------- flow: departure ---------------- */
  G.depart = async function () {
    if (!st || st.phase !== 'prep' || st.busy || !ready()) return;
    const optional = D.RECIPES.filter((r) => !r.required && !st.built[r.id]);
    const doable = optional.filter((r) => hasMats(r.cost) && st.remaining >= r.t);
    const body = `
      <div class="sum">
        <div><span>剩余准备时间</span><b>${UI.fmtTime(st.remaining)}</b></div>
        <div><span>家的温度</span><b>${st.warmth}<small>/100</small></b></div>
        <div><span>燃油</span><b>${st.inv.fuel}<small> 升</small></b></div>
      </div>
      <p>出发会用掉 <b>12 升</b>燃油。${doable.length ? `你还可以造：<b>${doable.map((r) => r.name).join('、')}</b>。` : optional.length ? '剩下的可选项目，材料或时间不够了。' : '车已经准备得很好了。'}</p>`;
    UI.closeLocCard();
    const go = await UI.ask('现在出发？', body, [{ label: '再准备一会儿', value: false }, { label: '出发', value: true, cls: 'primary' }]);
    if (!go) return;
    departSequence();
  };

  function roadCam() {
    const z = Math.min(S.vw / 1120, S.vh / 420);
    S.cam.zBase = z;
    S.camGoal.z = z * (st.road.camZ || 1);
    S.camGoal.cy = 548 - S.vh / 2 / S.camGoal.z - (st.road.camLift || 0) + S.liftPx() / S.camGoal.z;
    // lead the moving bus by the camera's damping lag so it stays framed instead of drifting right
    const lead = S.bus.speed / (S.camGoal.rate || 3);
    S.camGoal.cx = S.bus.x - 110 + lead + (st.road.camShift || 0);
  }

  async function departSequence() {
    st.phase = 'depart';
    S.phase = 'depart';
    st.busy = true;
    if (st.sheet) G.closeBuild();
    UI.closeLocCard(); UI.clearMarker(); UI.clearBubble();
    UI.show(['goals', 'dock', 'actions', 'timer'], false);
    st.inv.fuel -= D.RULES.fuelNeed;
    UI.setInv(st.inv, { spend: { fuel: 1 } });
    S.bus.fuelGauge = clamp(st.inv.fuel / 34, 0, 1) + 0.35;
    await toBus(BUS.slots.driver - 22);
    const h = hero();
    h.pack = false; h.state = 'drive'; h.x = BUS.slots.driver - 8; h.dir = 1;
    S.bus.head = 1;
    S.bus.shake = 1.4; S.addTrauma(0.35);
    sfx('engineStart'); later(0.9, () => sfx('horn'));
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('smoke', ex, ey, 10, { speed: 80, angle: Math.PI, spread: 1, size: 10, grow: 30, life: 1.4, color: '#5a5650', alpha: 0.7 });
    UI.caption('出发。', '带上这个小小的家，离开这座城。', 3.2);
    UI.radio('紧急通知', '交通封锁开始。所有车辆立即驶离城区——重复，立即驶离——', true);
    S.horde.x = S.bus.x - 640; S.horde.goalShow = 1;
    st.road.hordeV = 0;
    tween(st.road, { hordeV: 210 }, 2.2);
    S.follow = true;
    st.phase = 'road';
    S.phase = 'road';
    st.road.t = 0;
    tween(S.bus, { speed: 255 }, 3.4, Ease.inQuad);
    UI.show(['chase', 'vstat', 'pauseBtn'], true);
    persist();
    UI.show(['radio'], false);
    UI.setVstat(st.inv.fuel, st.warmth);
    if (st.built.garden) {
      UI.show('plant', true);
      UI.chips.rain.hidden = false;
      plantUI();
    }
    UI.chips.rain.hidden = !st.built.barrel && !st.built.garden;
    st.busy = false;
  }

  /* ---------------- road phase ---------------- */
  function roadUpdate(dt) {
    const r = st.road, b = S.bus;
    const stop = r.stop;
    // the scripted road timeline (rain, lightning, ending) waits while the bus is stopped at the station
    const holding = !!stop && ['offer', 'braking', 'parked', 'leaving'].includes(stop.phase);
    if (!holding) r.t += dt;
    const t = r.t;
    // world mood
    S.look.tod = Math.min(0.95, Math.max(S.look.tod, todFor(st.spent) + t * 0.0075));
    S.look.cityness = clamp(1 - (b.x - 500) / 2200, 0, 1);
    S.look.smoke = Math.max(S.look.smoke, clamp(1 - S.look.cityness, 0, 0.8));
    S.look.sirens = clamp(S.look.cityness * 1.2, 0, 1);
    S.look.farHorde = clamp(S.look.cityness, 0, 1);
    // rain
    if (t > 15) S.look.rain = clamp((t - 15) / 6, 0, 1) * (r.ending && t > 49 ? clamp(1 - (t - 49) / 8, 0.55, 1) : 1);
    if (t > 26.5 && r.flashes === 0) { r.flashes = 1; lightning(); }
    if (t > 33 && r.flashes === 1) { r.flashes = 2; lightning(0.6); }
    // speed: the stop controls the bus while it is braking / parked
    if (holding) stopDrive(dt);
    else if (t > 28 && t < 32.5) b.speed = U.damp(b.speed, 150, 1.5, dt);
    else if (!r.ending && t > 4) b.speed = U.damp(b.speed, 255, 0.8, dt);
    if (t > 28 && !st.said.slow) { st.said.slow = true; UI.toast('路面积水，车速变慢了', 'rain', 2.6); }
    // fuel burns while the wheels turn (doc §8.2); parked costs nothing
    if (b.speed > 5 && st.inv.fuel > 0) {
      r.burn = (r.burn || 0) + dt * D.RULES.fuelBurn * Math.min(1.2, b.speed / 255);
      if (r.burn >= 1) { r.burn -= 1; st.inv.fuel = Math.max(0, st.inv.fuel - 1); r.fuelUsed = (r.fuelUsed || 0) + 1; UI.setInv(st.inv); }
    }
    // roadside station appears a little after leaving town
    if (!stop && t > 9) spawnSite();
    if (stop && stop.phase === 'approach' && S.site.x - b.x < 780) offerStop();
    // horde
    if (t > 34 && !holding) r.hordeV = U.damp(r.hordeV, 60, 0.5, dt);
    S.horde.x += r.hordeV * dt;
    // while parked the horde piles up behind the bus instead of walking through it
    if (holding && stop.phase !== 'offer') S.horde.x = Math.min(S.horde.x, b.x - 250);
    const gap = b.x - S.horde.x;
    let stt;
    if (holding && stop.phase !== 'offer' && stop.phase !== 'braking') {
      stt = stopChase(gap);
    } else {
      const margin = clamp((gap - 280) / 1500, 0, 1);
      stt = UI.setChase(margin);
      if (stt === 'safe' && !st.said.safe && t > 3) { st.said.safe = true; UI.caption('甩开了。', '但它们还在后面。', 2.6); }
      if (gap > 2400) S.horde.goalShow = 0;
    }
    if (stt === 'danger' && r.lastChase !== 'danger' && (t > 1 || holding)) sfx('alert');
    r.lastChase = stt;
    // rain barrel
    if (st.built.barrel && t > 23 && !r.rainGot) {
      r.rainGot = true;
      tween(S.bus, { barrelLevel: 0.7 }, 3);
      st.inv.rain += D.RULES.rainGain;
      UI.bumpChip('rain', st.inv.rain);
      const [x, y] = S.busToWorld(BUS.slots.barrel, BUS.roof - 90);
      UI.floatText(x, y, `雨水 +${D.RULES.rainGain}`, '', 1.8);
      UI.toast(`雨水 <b>+${D.RULES.rainGain}</b><small>雨水桶接满了，只能用来浇菜。</small>`, 'rain', 3.2);
    }
    // plants
    const p = S.bus.plants;
    if (st.built.garden) {
      if (!r.watered && S.look.rain > 0.6 && t > 21) { r.watered = true; r.wateredBy = 'rain'; p.thirsty = false; UI.toast('雨水浇灌了车顶的菜苗', 'sprout', 2.6); }
      if (r.watered && !r.harvested) p.growth = Math.min(1, p.growth + dt / D.RULES.growSeconds * 0.84);
      p.wet = S.look.rain;
      if (!r.hintWater && t > 6 && !r.watered) { r.hintWater = true; UI.bubble('车顶的菜该浇水了。', heroHead, 2.8); }
      plantUI();
    }
    // ending
    if (t > 40 && !r.ending) { r.ending = true; ending(); }
    UI.setVstat(st.inv.fuel, st.warmth);
  }

  /* ================= M1 第一次停车: the roadside station ================= */
  const SITE = D.SITES.roadGas;
  const SITE_ART = () => Art.SITES.roadGas;
  const PARK_OFFSET = -330;          // bus centre relative to the station: the station stays visible
  const WALK_SPEED = 200;            // matches walkTo() outside

  function spawnSite() {
    const b = S.bus;
    S.site = { id: 'roadGas', x: b.x + 1500, state: 0 };
    st.road.stop = {
      phase: 'approach', spots: {}, bag: {}, active: null, abort: false, leaving: false,
      caught: false, banked: {}, lost: {}, warned: false, stopped: false,
    };
    for (const sp of SITE.spots) st.road.stop.spots[sp.id] = { done: false, progress: 0 };
    UI.toast(`前方：<b>${SITE.name}</b><small>路边有一座加油站，看起来没人。</small>`, 'gas', 3);
  }

  function spotX(id) { return S.site.x + SITE_ART().spots[id]; }
  function busDoorWorld() { return S.bus.x + BUS.door + 34; }
  const secs = (d) => Math.max(1, Math.round(d / WALK_SPEED + 0.5));

  async function offerStop() {
    const stop = st.road.stop;
    stop.phase = 'offer';
    YW.Clock.paused = true; // reading the offer never costs safety (doc §19.6)
    UI.clearBubble();
    const doorAt = S.site.x + PARK_OFFSET + BUS.door + 34;
    const spots = SITE.spots.map((sp) => `
      <div><span class="k">${sp.kind}</span><b>${sp.name}</b><span class="loot">${UI.lootText(sp.loot)}</span>
      <span class="t">${sp.dur} 秒 + 往返约 ${secs(Math.abs(spotX(sp.id) - doorAt)) * 2} 秒</span></div>`).join('');
    const fuelLeft = st.inv.fuel;
    const body = `
      <p>${SITE.desc}</p>
      <div class="site-spots">${spots}</div>
      <div class="risk">
        <div>停稳后尸群追到车边<b>约 ${SITE.safeSeconds} 秒</b></div>
        <div>车上燃油<b>${fuelLeft} 升</b>开车时会慢慢消耗</div>
      </div>
      <p style="font-size:13px">停车时尸群会一直逼近。东西要<b>带回车上</b>才算到手，来不及就放弃，马上出发。</p>`;
    const go = await UI.ask(`前方：${SITE.name}`, body, [{ label: '经过', value: false }, { label: '停车搜刮', value: true, cls: 'primary' }], 'offer');
    YW.Clock.paused = false;
    if (!go) {
      stop.phase = 'passed';
      UI.caption('没有停车。', `燃油还剩 ${st.inv.fuel} 升。`, 2.6);
      return;
    }
    stop.phase = 'braking';
    stop.stopped = true;
    stop.target = S.site.x + PARK_OFFSET;
    // frame bus + station, and lift the street above the stop strip so the hero stays visible outside
    tween(st.road, { camShift: 220, camLift: -64 }, 2.4, Ease.inOutSine);
    UI.bubble('停一下，就一下。', heroHead, 2.2);
  }

  function stopDrive(dt) {
    const stop = st.road.stop, b = S.bus;
    if (stop.phase === 'offer') return;
    if (stop.phase === 'braking') {
      const d = stop.target - b.x;
      b.speed = Math.min(Math.max(b.speed, 40), Math.sqrt(2 * 75 * Math.max(0, d)));
      if (d < 1.5) { b.speed = 0; parkArrive(); }
      return;
    }
    b.speed = 0;
  }

  function parkArrive() {
    const stop = st.road.stop, b = S.bus;
    stop.phase = 'parked';
    b.shake = 0.5;
    // the horde is now a readable countdown: safeSeconds at hordeSpeed until it reaches the bus
    S.horde.x = b.x - (SITE.catchGap + SITE.safeSeconds * SITE.hordeSpeed);
    st.road.hordeV = SITE.hordeSpeed;
    S.horde.goalShow = 1;
    UI.show(['plant', 'inv'], false);
    UI.show('stopx', true);
    renderStop();
    UI.caption('停稳了。', `尸群还在后面，大约 ${SITE.safeSeconds} 秒后追到车边。`, 3.2);
  }

  function heroOut() { return hero().space === 'world'; }
  function walkBackSecs() {
    if (!heroOut()) return 0;
    return secs(Math.abs(hero().x - busDoorWorld())) + 1;
  }

  function renderStop() {
    const stop = st.road.stop;
    const v = {
      site: SITE,
      spots: SITE.spots.map((sp) => Object.assign({}, sp, stop.spots[sp.id], { active: stop.active === sp.id })),
      bag: stop.bag, busy: !!stop.active, leaving: stop.leaving || stop.phase === 'leaving',
      heroOut: heroOut(), walkBack: walkBackSecs(),
    };
    UI.renderStop(v, { go: (id) => G.stopGo(id), abort: () => G.stopAbort(), leave: () => G.stopLeave() });
  }

  function stopChase(gap) {
    const stop = st.road.stop;
    const left = (gap - SITE.catchGap) / SITE.hordeSpeed;
    const forced = left <= SITE.dangerSeconds ? 'danger' : left <= SITE.warnSeconds ? 'warn' : 'safe';
    const label = left > 0 ? `还能停约 ${Math.ceil(left)} 秒` : '追上来了！';
    const stt = UI.setChase(clamp(left / SITE.safeSeconds, 0, 1), label, forced);
    if (forced === 'warn' && !stop.warnedWarn) { stop.warnedWarn = true; UI.toast('尸群越来越近了<small>还在外面的话，想想要不要收手。</small>', 'zombie', 2.6); }
    if (forced === 'danger' && !stop.warned) {
      stop.warned = true;
      UI.bubble(heroOut() ? '它们来了！得回车上了！' : '它们来了，该走了。', heroHead, 2.6);
    }
    if (stop.phase === 'parked' && left <= 0 && !stop.leaving) caught();
    else if (stop.leaving && left <= 0) stop.closeCall = true;
    // keep the "walk back" estimate fresh while the hero moves
    if (stop.phase === 'parked' && heroOut()) {
      const wb = walkBackSecs();
      if (wb !== stop.lastWb) { stop.lastWb = wb; renderStop(); }
    }
    return stt;
  }

  /* search one spot; loot goes into the backpack, not the bus */
  G.stopGo = async function (id) {
    const stop = st.road && st.road.stop;
    if (!stop || stop.phase !== 'parked' || stop.active || stop.leaving) return;
    const spot = SITE.spots.find((s2) => s2.id === id);
    const ss = stop.spots[id];
    if (!spot || ss.done) return;
    stop.active = id; stop.abort = false;
    renderStop();
    const h = hero();
    if (h.space === 'bus') { h.state = 'idle'; h.pack = true; h.dir = -1; }
    await toWorld(spotX(id));
    let done = false;
    if (!stop.abort) {
      h.dir = id === 'pump' ? 1 : 1;
      h.state = 'work'; h.hold = id === 'pump' ? null : 'hammer';
      if (id === 'office') sfx('hammer');
      let prog = ss.progress * spot.dur;
      while (!stop.abort && prog < spot.dur) {
        await wait(0.12);
        prog += 0.12;
        ss.progress = prog / spot.dur;
        UI.setStopProgress(id, ss.progress);
        const [wx, wy] = [spotX(id) + (id === 'pump' ? -6 : 0), W.BASE - 40];
        if (id === 'office') {
          if (Math.random() < 0.5) S.burst('dust', wx, wy, 2, { speed: 40, size: 8, grow: 14, life: 0.8, color: '#cbbfa6', alpha: 0.5 });
          if (Math.random() < 0.35) { S.burst('plank', wx, wy - 10, 1, { speed: 120, angle: -Math.PI / 2, spread: 1.6, grav: 420, life: 0.7, size: 5, color: ['#b88452', '#9aa3a8'] }); sfx(Math.random() < 0.5 ? 'hammer' : 'step'); }
        } else if (Math.random() < 0.3) {
          S.burst('drop', wx + 20, W.BASE - 8, 2, { speed: 30, angle: Math.PI / 2, spread: 0.6, grav: 300, life: 0.4, size: 2.5, color: '#c9a35a' });
          if (Math.random() < 0.4) sfx('step');
        }
      }
      done = prog >= spot.dur && !stop.abort;
      h.state = 'idle'; h.hold = null;
    }
    if (done) {
      ss.done = true; ss.progress = 1;
      for (const k in spot.loot) stop.bag[k] = (stop.bag[k] || 0) + spot.loot[k];
      S.site.state |= id === 'pump' ? 1 : 2;
      const items = Object.values(stop.bag).reduce((a, n) => a + n, 0);
      h.bag = Math.min(1, 0.35 + items / 18);
      sfx('loot');
      const [hx, hy] = S.heroWorld();
      UI.floatText(hx, hy - 90, `${UI.lootText(spot.loot)}<br><small>放进背包</small>`, '', 1.8);
      if (!stop.saidBag) { stop.saidBag = true; later(0.6, () => UI.toast('东西在背包里<small>回到车上才算真正到手。</small>', 'stack', 3)); }
    } else if (!stop.caught) {
      ss.progress = 0;
      UI.toast(`放弃了${spot.name}`, 'clock', 1.8);
    }
    stop.active = null; stop.abort = false;
    if (stop.phase === 'parked') renderStop();
  };
  G.stopAbort = function () {
    const stop = st.road && st.road.stop;
    if (stop && stop.active) stop.abort = true;
  };
  async function settleHero() {
    const stop = st.road.stop;
    if (stop.active) { stop.abort = true; while (stop.active) await wait(0.05); }
  }

  /* walk back, put the backpack in the bus, drive away */
  G.stopLeave = async function () {
    const stop = st.road && st.road.stop;
    if (!stop || stop.phase !== 'parked' || stop.leaving) return;
    stop.leaving = true;
    renderStop();
    await settleHero();
    if (stop.caught) return;
    await boardAndBank();
    if (stop.caught) return;
    driveOff(!!stop.closeCall);
  };

  async function boardAndBank() {
    const stop = st.road.stop, h = hero();
    if (h.space === 'world') await toBus(BUS.slots.driver - 22);
    else await walkTo(BUS.slots.driver - 22, 'bus');
    // back on board: swap the stop strip for the inventory so the loot can be seen landing
    UI.show('stopx', false);
    UI.show('inv', true);
    await wait(0.35);
    const entries = Object.entries(stop.bag);
    if (entries.length) {
      const [dx, dy] = S.busToWorld(BUS.door - 10, -40);
      const lands = entries.map(([k, n], i) => {
        if (k === 'radio') return wait(0.3 + i * 0.15).then(installRadio);
        return UI.fly(dx, dy, k, n, i * 0.15).then(() => { st.inv[k] += n; UI.bumpChip(k, st.inv[k]); });
      });
      sfx('loot');
      await Promise.all(lands);
      for (const [k, n] of entries) stop.banked[k] = (stop.banked[k] || 0) + n;
      stop.bag = {};
    }
    h.bag = 0; h.pack = false;
  }

  function installRadio() {
    const b = S.bus;
    tween(b.decor, { radio: 1 }, 1.1, Ease.outCubic);
    const gain = Math.min(SITE.radioWarmth, 100 - st.warmth);
    st.warmth += gain;
    const [x, y] = S.busToWorld(62, -110);
    UI.floatText(x, y, gain > 0 ? `家的温度 +${gain}` : '车里有歌听了', 'warmth', 1.8);
    sfx('warmth');
    UI.toast('旧收音机放上了架子<small>沙沙声里，传出一首老歌。</small>', 'radio', 3.2);
  }

  /* the horde reached the bus */
  async function caught() {
    const stop = st.road.stop;
    if (stop.caught) return;
    stop.caught = true;
    stop.phase = 'leaving';
    renderStop();
    S.addTrauma(0.35);
    const outside = heroOut() || stop.active;
    if (stop.active) { stop.abort = true; while (stop.active) await wait(0.05); }
    if (outside && Object.keys(stop.bag).length) {
      stop.lost = stop.bag; stop.bag = {};
      hero().bag = 0;
      UI.toast(`背包掉在了路上<small>丢了：${UI.lootText(stop.lost)}</small>`, 'zombie', 3.6, 'warn');
    }
    UI.caption(outside ? '尸群追上来了！' : '尸群扑到了车门边！', outside ? '扔下背包，跑！' : '一脚油门，冲出去。', 2.6);
    if (heroOut()) { await toBus(BUS.slots.driver - 22); }
    else await walkTo(BUS.slots.driver - 22, 'bus');
    hero().pack = false;
    driveOff(true);
  }

  function driveOff(fled) {
    const stop = st.road.stop, b = S.bus, h = hero();
    stop.phase = 'done';
    h.state = 'drive'; h.x = BUS.slots.driver - 8; h.dir = 1; h.pack = false;
    b.shake = 1.2; S.addTrauma(0.25);
    sfx('engineStart');
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('smoke', ex, ey, 8, { speed: 80, angle: Math.PI, spread: 1, size: 10, grow: 30, life: 1.3, color: '#5a5650', alpha: 0.7 });
    b.speed = Math.max(b.speed, 60);
    st.road.hordeV = 150; // they keep chasing for a while, then fall behind (t > 34 slows them)
    tween(st.road, { camShift: 0, camLift: 0 }, 2.6, Ease.inOutSine);
    UI.show('stopx', false);
    UI.show('inv', true);
    if (st.built.garden) UI.show('plant', true);
    // what did this stop change? (doc §9.6 重新启程后能看见这次冒险改善了什么)
    const got = stop.banked;
    const lines = [];
    if (got.fuel) lines.push(`油箱多了 ${got.fuel} 升，明天能多走一段路`);
    if (got.radio) lines.push('车里有了一台会唱歌的收音机');
    if (got.food) lines.push(`多了 ${got.food} 个罐头`);
    if (got.scrap || got.wire) lines.push('零件够再修点东西了');
    later(1.2, () => {
      if (lines.length) UI.caption(fled ? '惊险，但带回来了。' : '带着东西，继续上路。', lines.slice(0, 2).join('；') + '。', 4);
      else UI.caption(fled ? '什么也没带回来。' : '空手离开。', fled ? '下次早点收手。' : '至少，车还在。', 3.2);
    });
  }

  function lightning(k) {
    S.look.flash = k || 1;
    later(0.25 + Math.random() * 0.4, () => sfx('thunder'));
    S.addTrauma(0.15 * (k || 1));
    S.horde.goalShow = Math.max(S.horde.goalShow, 0);
  }

  function plantUI() {
    const r = st.road, p = S.bus.plants;
    if (r.harvested) { UI.setPlant({ name: '生菜 · 已收获', growth: 1, btn: '已收获', enabled: false, sub: '食物 +2，路上有新鲜的菜了' }); return; }
    if (p.growth >= 1) { UI.setPlant({ name: '生菜 · 成熟了', growth: 1, btn: '收获', enabled: true, sub: '收获后 食物 +2' }); return; }
    if (r.watered) { UI.setPlant({ name: '生菜 · 生长中', growth: p.growth, btn: '生长中…', enabled: false, sub: r.wateredBy === 'rain' ? '雨水浇过了，再等一会儿' : '浇过水了，大约 25 秒成熟' }); return; }
    const src = st.inv.rain > 0 ? '雨水' : st.inv.water > 0 ? '净水' : null;
    UI.setPlant({ name: '生菜 · 缺水', growth: p.growth, btn: src ? `浇水（用 1 份${src}）` : '等下雨', enabled: !!src, sub: '优先用雨水，没有就用 1 份净水' });
  }

  G.water = function () {
    const r = st.road;
    if (st.phase !== 'road' || !st.built.garden || r.watered) return;
    const k = st.inv.rain > 0 ? 'rain' : st.inv.water > 0 ? 'water' : null;
    if (!k) return;
    st.inv[k] -= 1;
    UI.bumpChip(k, st.inv[k]);
    r.watered = true; r.wateredBy = k;
    S.bus.plants.thirsty = false;
    sfx('water');
    // droplets over the planters
    for (let i = 0; i < 6; i++) {
      wait(i * 0.12).then(() => {
        const [x, y] = S.busToWorld(-170 + Math.random() * 180, BUS.roof - 80);
        S.burst('drop', x, y, 5, { speed: 30, angle: Math.PI / 2, spread: 0.6, grav: 500, life: 0.5, size: 3, color: '#8fd0f0', drag: 0.5, extra: { follow: 1 } });
      });
    }
    UI.toast(`用了 1 份${D.MAT[k].name}<small>浇水后约 25 秒成熟（试玩加速）</small>`, k, 2.8);
    plantUI();
  };
  G.plantAction = function () {
    if (S.bus.plants.growth >= 1) G.harvest(); else G.water();
  };
  G.harvest = function () {
    const r = st.road, p = S.bus.plants;
    if (st.phase !== 'road' && st.phase !== 'end') return;
    if (!st.built.garden || r.harvested || p.growth < 1) return;
    r.harvested = true;
    sfx('harvest');
    const [x, y] = S.busToWorld(-80, BUS.roof - 50);
    S.burst('leaf', x, y, 16, { speed: 120, size: 4, life: 1.2, grav: 160, color: ['#8fcf6a', '#a4d27a', '#4f8c45'], w: 160, extra: { follow: 1 } });
    UI.fly(x, y, 'food', D.RULES.harvestFood, 0).then(() => {
      st.inv.food += D.RULES.harvestFood;
      UI.bumpChip('food', st.inv.food);
    });
    tween(p, { growth: 0.12 }, 0.6);
    UI.toast(`收获 生菜<small>食物 +${D.RULES.harvestFood}，第一批自己种的菜。</small>`, 'lettuce', 3);
    plantUI();
  };

  async function ending() {
    const b = S.bus, r = st.road;
    UI.caption('雨越下越大。找个地方，停下来过夜吧。', '', 3.4);
    tween(b, { speed: 0 }, 4.5, Ease.outCubic);
    await wait(4.6);
    b.running = false;
    b.head = 0;
    S.bus.shake = 0.4;
    const h = hero();
    h.state = 'idle';
    h.pack = false;
    const cozy = st.built.bed;
    if (st.built.garden && b.plants.growth >= 1 && !r.harvested) G.harvest();
    if (cozy) {
      await walkTo(-150, 'bus');
      h.dir = -1;
      h.state = 'sit'; h.y = -16; h.hold = 'mug'; h.blanket = true; h.smile = true;
    } else {
      await walkTo(-70, 'bus');
      h.state = 'sit'; h.y = 0; h.dir = -1;
    }
    const full = st.built.bed && st.built.lamp;
    const line = full ? ['外面下着大雨，车里很暖和。', '这是离开小镇后的第一晚。']
      : st.built.lamp ? ['有灯，却没有床。', '靠着车厢睡一晚吧。下次多带点布和木板。']
      : st.built.bed ? ['有一张床，但车里很黑。', '下次，也许该装一盏灯。']
      : ['车里又冷又黑。', '下次，也许该给它多带一点温暖。'];
    UI.caption(line[0], line[1], 5);
    await wait(2.2);
    tween(b, { nameP: 1 }, 1.8, Ease.inOutSine);
    UI.toast('这辆车有了名字：<b>余温号</b>', 'bus', 3.4);
    st.road.camZ = 1; st.road.camLift = 0; st.road.camShift = 0;
    tween(st.road, { camZ: 0.78, camLift: 40, camShift: 30 }, 4, Ease.inOutSine);
    await wait(4.2);
    showEnd();
  }

  function stopSummary() {
    const stop = st.road.stop;
    const used = st.road.fuelUsed || 0;
    const tail = `路上烧掉 <b>${used} 升</b>油，还剩 <b>${st.inv.fuel} 升</b>${st.inv.fuel < D.RULES.nextDayFuel ? '，明天不太够' : ''}。`;
    if (!stop || !stop.stopped) return `${D.SITES.roadGas.name}：没有停车。${tail}`;
    const got = Object.keys(stop.banked).length ? `带回 <b>${UI.lootText(stop.banked)}</b>` : '什么也没带回来';
    const lost = Object.keys(stop.lost).length ? `，被追上时丢了 ${UI.lootText(stop.lost)}` : '';
    return `${D.SITES.roadGas.name}：${got}${lost}。${tail}`;
  }

  function showEnd() {
    st.phase = 'end';
    YW.Save.clear();
    sfx('finish');
    UI.show(['chase', 'vstat', 'pauseBtn', 'plant', 'stopx'], false);
    const I = D.ICON;
    const built = D.RECIPES.map((R) => `<div class="${st.built[R.id] ? '' : 'no'}">${I[R.id]}${R.name.replace('一张', '').replace('一盏', '')}</div>`).join('');
    const chips = D.MAT_ORDER.concat(['rain']).filter((k) => st.inv[k] > 0).map((k) => `<span>${I[k]}${D.MAT[k].name}<b>${st.inv[k]}</b></span>`).join('') || '<span>空空的背包</span>';
    const wishes = [];
    if (st.inv.fuel < D.RULES.nextDayFuel) wishes.push('找到更多燃油');
    if (!st.built.lamp) wishes.push('给车里装一盏灯');
    if (!st.built.bed) wishes.push('造一张能睡的床');
    wishes.push('在车顶装太阳能板', '救一个会修车的人', '把车顶都种上菜');
    const v = UI.modal(`
      <div class="mh"><h2>序章完成 · 第一晚</h2></div>
      <div class="mb">
        <p>你在封城前离开了小镇。尸群被甩在雨里，车厢里${st.built.lamp ? '亮着一串暖灯' : '黑漆漆的'}。</p>
        <div class="sum">
          <div><span>准备用时</span><b>${st.spent}<small> 分钟</small></b></div>
          <div><span>剩余时间</span><b>${st.remaining}<small> 分钟</small></b></div>
          <div><span>家的温度</span><b>${st.warmth}<small>/100</small></b></div>
        </div>
        <div class="lbl2">车上有了</div>
        <div class="built">${built}</div>
        <div class="lbl2">带上路的物资</div>
        <div class="chips">${chips}</div>
        <p class="stopline">${stopSummary()}</p>
        <p class="wish">下一段路想做的事：${wishes.slice(0, 3).map((w) => `<b>${w}</b>`).join(' · ')}</p>
        <div class="row"><button class="btn primary" id="againBtn">再玩一次</button></div>
      </div>`, 'end');
    const btn = v.querySelector('#againBtn');
    setTimeout(() => btn.focus({ preventScroll: true }), 100);
    btn.addEventListener('click', () => { UI.closeModal(v); G.restart(); });
  }

  /* ---------------- per-frame hook ---------------- */
  S.onUpdate = function (dt) {
    if (!st) return;
    if (st.phase === 'road' || st.phase === 'end') roadUpdate(dt);
    if (S.follow) roadCam();
    // keep title/intro camera alive
    if (st.phase === 'title') { S.camGoal.cx = 6 + Math.sin(S.t * 0.15) * 18; }
  };

  /* ---------------- input ---------------- */
  G.tap = function (sx, sy) {
    if (!st) return;
    const [wx, wy] = S.toWorld(sx, sy);
    const b = S.bus;
    const inBus = wx > b.x - 285 && wx < b.x + 290 && wy > S.floorY() - 270 && wy < W.GROUND + 4;
    if (st.phase === 'road' || st.phase === 'end') {
      if (inBus && wy < S.floorY() + BUS.roof + 10) { if (S.bus.plants.growth >= 1) G.harvest(); else G.water(); }
      return;
    }
    if (st.phase !== 'prep') return;
    if (inBus && wy > S.floorY() - 200) { G.openBuild(); return; }
    for (const id in Art.BUILDINGS) {
      const B = Art.BUILDINGS[id];
      if (Math.abs(wx - B.x) < B.w / 2 && wy > W.BASE - B.h - 10 && wy < W.BASE + 30) { G.goLocation(id); return; }
    }
    if (st.sheet) G.closeBuild();
  };
  G.key = function (e) {
    if (!st) return;
    const modal = document.querySelector('#modals .veil');
    if (e.key === 'm' || e.key === 'M') {
      YW.Audio.unlock();
      const m = YW.Audio.toggle();
      UI.toast(m ? '声音已关闭' : '声音已打开', 'speaker', 1.6);
      return;
    }
    if (e.key === 'Escape') {
      if (UI._menu) { UI._menu.close('go'); return; }
      if (UI.locCardOpen()) { UI.closeLocCard(); sync(); return; }
      if (st.sheet) { G.closeBuild(); return; }
      if (!modal && (st.phase === 'road' || st.phase === 'prep')) { G.pause(); return; }
    }
    const stop = st.road && st.road.stop;
    if (!modal && st.phase === 'road' && stop && stop.phase === 'parked') {
      if (e.key === '1' || e.key === '2') { const sp = D.SITES.roadGas.spots[+e.key - 1]; if (stop.active === sp.id) G.stopAbort(); else G.stopGo(sp.id); }
      else if (e.key === 'Enter' || e.key === 'e' || e.key === 'E') G.stopLeave();
      return;
    }
    if (YW.Scav.open) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); YW.Scav.next && YW.Scav.next(); } return; }
    if (modal || st.phase !== 'prep') return;
    if (e.key >= '1' && e.key <= '4') G.goLocation(D.LOCS[+e.key - 1].id);
    else if (e.key === 'b' || e.key === 'B') G.openBuild();
    else if ((e.key === 'Enter' || e.key === ' ') && UI.locCardOpen() && document.activeElement === document.body) G.search(UI._loc.id);
  };
  G.pause = async function () {
    if (!st || YW.Clock.paused || UI._menu) return;
    if (!(st.phase === 'road' || (st.phase === 'prep' && !st.busy))) return;
    if (document.querySelector('#modals .veil')) return;
    if (st.phase === 'prep') { UI.closeLocCard(); if (st.sheet) G.closeBuild(); }
    YW.Clock.paused = true;
    const choice = await UI.menu(st.phase === 'road');
    YW.Clock.paused = false;
    if (choice === 'restart') G.restart();
    else if (st.phase === 'prep') sync();
  };
  /* app hidden / closed: keep progress and stop the chase (doc §22.4 切后台后安全暂停) */
  G.onHide = function () {
    if (!st) return;
    persist();
    if (st.phase === 'road') G.pause();
  };

  /* ---------------- debug hooks (used by automated checks) ---------------- */
  G.debug = {
    give(o) { for (const k in o) st.inv[k] = (st.inv[k] || 0) + o[k]; sync(); },
    skipIntro() { if (st.phase === 'intro' || st.phase === 'title') { document.querySelectorAll('#modals .title').forEach((n) => n.remove()); st.phase = 'prep'; st.busy = false; YW.Clock.clear(); camOverview(); S.snapCam(); UI.show(['timer', 'radio', 'goals', 'dock', 'inv', 'actions', 'pauseBtn'], true); UI.hideCaption(); UI.clearBubble(); danger(); sync(); } },
    state: () => st,
    road: () => st.road,
    async buildAll() { for (const id of ['engine', 'bed', 'lamp', 'garden', 'barrel']) await G.build(id); },
  };
})();
