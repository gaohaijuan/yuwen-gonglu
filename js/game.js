/* 余温公路 demo — game flow: prep (search / build / repair), departure, road segment, ending. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, D = YW.DATA, S = YW.Scene, UI = YW.UI, Art = YW.Art, BUS = Art.BUS, W = Art.W;
  const { clamp, lerp, Ease } = U;
  const { tween, animate, wait, Survival } = YW;
  const { CLOTHES, POWER } = D;
  const Roadside = YW.Roadside;
  const R_BY_ID = Object.fromEntries(D.RECIPES.map((r) => [r.id, r]));
  const L_BY_ID = Object.fromEntries(D.LOCS.map((l) => [l.id, l]));

  const G = (YW.Game = {});
  let st = null;
  G.state = () => st;
  const sfx = (n) => YW.Audio && YW.Audio.sfx(n);
  const CABIN_ACTIVITIES = {
    rest: { needs: 'bed', warmth: 3, result: '被子里还留着一点暖意。' },
    read: { needs: 'table', warmth: 2, result: '在车里安静地读了几页书。' },
    bedRead: { needs: 'bed', warmth: 2, result: '坐在床上读了几页书。' },
    eat: { needs: 'table', warmth: 4, result: '坐下来好好吃了一顿。' },
    shower: { needs: 'shower', warmth: 4, cost: { water: 1 }, parked: true, result: '洗完了。净水 −1，污水箱 +1。' },
  };
  const BOLT_COUNT = 5;
  const BOLT_RELOAD = 1.5;
  const BOLT_RANGE = 1650;
  const COAT_CLOTH = Survival.RULES.coatCloth;
  // whenever a cause is dealt with, its lost health comes back — say so, with the number
  Survival.onHeal = (label, points) => YW.UI?.toast(`生命 +${points}<small>${label}扣掉的分补回来了。</small>`, 'heart', 2.6);
  const BOLT_COST = { wood: 1, scrap: 1 };
  const bowMounts = Object.values(D.BOW_MOUNTS);
  const mountedBows = () => bowMounts.filter(({ id }) => st.built[id]);
  const SEEDLING_GROWTH = 0.12;
  const CAMP_FIXTURES = ['garden', 'barrel', 'purifier', 'stove'];
  const ROOF_FIXTURES = ['garden', 'barrel', 'dryrack'];
  const CAMP_BY_ID = Object.fromEntries(D.CAMP_SUPPLIES.map((c) => [c.id, c]));
  const today = () => D.dayDef(st.day) || D.DAYS[D.DAYS.length - 1];
  const emptyCrop = () => ({ planted: false, wateredBy: '', growth: 0 });
  const freshRoad = (bolts = BOLT_COUNT) => ({
    t: 0, weatherAge: 0, rainGot: false, ending: false, pursuit: false, hordeV: 0,
    camShift: 0, camZ: 1, camLift: 0,
    stop: null, burn: 0, fuelUsed: 0, bolts, bowReload: {},
  });
  const sheltering = () => st?.phase === 'camp' || st?.phase === 'dawn';
  // building needs the bus standing still: the prep yard, camp / dawn, or a roadside stop with the engine off
  const roadParked = () => st?.phase === 'road' && st.road?.stop?.phase === 'parked' && !st.road.stop.leaving && !st.road.ending;
  const canBuildHere = () => !!st && (st.phase === 'prep' || sheltering() || roadParked());
  G.canBuildHere = canBuildHere;
  // called every frame: the 建造 button stays on screen on the road, at camp and at dawn (the cabin has its own);
  // 出发 only belongs to the prep yard
  G.uiFrame = function () {
    if (!st) return;
    // nobody left on the roof and no climb going on: the ladder is rolled back up (a departure can cut a climb short)
    if (S.bus.ladder > 0 && !ladderBusy && hero().space !== 'roof' && hero().state !== 'climb') S.bus.ladder = 0;
    const phase = st.phase;
    UI.el.goBtn.classList.toggle('gone', phase !== 'prep');
    UI.el.buildBtn.classList.toggle('locked', !canBuildHere());
    if (phase === 'prep') return;
    const on = (phase === 'road' ? !st.road?.ending : sheltering()) && !YW.Cabin.active() && !YW.Scav.open && !st.fieldTrip;
    UI.show('actions', on);
  };
  // the camp the bus is parked at: tonight's, or last night's while it is still morning
  const campSupply = () => CAMP_BY_ID[(D.dayDef(st.phase === 'dawn' ? st.day - 1 : st.day) || today()).camp];

  const dayName = (n) => '零一二三四五六七八九十'[n] || String(n);

  function fresh() {
    return {
      phase: 'title', day: 1, morning: null, remaining: D.RULES.budget, spent: 0,
      inv: Object.fromEntries(D.MAT_ORDER.concat('rain').map((key) => [key, 0])),
      locs: { garage: { used: 0 }, store: { used: 0 }, gas: { used: 0 }, nursery: { used: 0 } },
      built: Object.fromEntries(D.RECIPES.map((recipe) => [recipe.id, false])),
      warmth: 0, busy: false, seen: {}, here: null, sheet: false, said: {}, hero: Art.heroId(),
      quickLeft: 2, searches: 0, moreTime: false, freeBuild: false, weapon: 'bat', companion: null,   // freeBuild: 新手大礼包, building costs no prep time   // monetised boosts and scavenging danger (doc §27)
      life: { crop: emptyCrop(), harvest: 0, purified: 0, cooked: 0, night: null, salvaged: {},
        nearbySeed: Math.floor(Math.random() * 4294967296), nearby: {},
        bridge: { rescue: '', gate: '', repelled: 0, breaches: 0 },
        coast: { signal: '', welcome: '', arrival: null } },
      fieldTrip: null,
      survival: Survival.create(),
      road: freshRoad(),
    };
  }

  /* ---------------- scene reset ---------------- */
  function resetScene() {
    YW.Winter.close();
    YW.Cabin.close();
    YW.Scav.closeRoad?.();
    const b = S.bus;
    Object.assign(b, { x: 0, speed: 0, shake: 0, engine: 0, running: false, hatch: 0, head: 0, board: 0, nameP: 0, lampOn: 0, flicker: null, ghost: null, barrelLevel: 0, wasteLevel: 0, fuelGauge: 0, steer: 0 });
    b.power = st.survival.power;
    b.built = Object.fromEntries(D.RECIPES.filter((recipe) => !recipe.required).map((recipe) => [recipe.id, 0]));
    b.plants = { planted: false, growth: 0, wet: 0, thirsty: false };
    b.decor = { radio: 0 };
    b.cargo = st.inv;
    S.site = S.routeCamp = null;
    S.field = null;
    Object.assign(S.hero, { space: 'bus', x: BUS.slots.idle, y: 0, dir: 1, state: 'idle', phase: 0, bag: 0, alpha: 1, hold: null, pack: true, blanket: false, smile: false, scale: 1, sleepProgress: 0, attack: null, weapon: st.weapon });
    Object.assign(S.look, { tod: 0.06, rain: 0, flash: 0, powerCut: 0, cityness: 1, smoke: 0, farHorde: 0, sirens: 0, coast: false });
    S.horde.x = -1600; S.horde.show = 0; S.horde.goalShow = 0;
    S.horde.down = new Map();
    YW.VehicleDefense.reset();
    YW.Bridge.reset();
    YW.SurvivalUI.close();
    S.hero.lifeActivity = b.lifeActivity = b.cabinStockOpen = null;
    b.bowShots = {};
    b.projection = { drop: 0, playing: false, started: 0 };
    b.drawerOpen = 0;
    b.clothing = st.survival.clothing;
    S.hero.outfit = b.clothing.worn;
    S.hero.quilt = st.survival.coat;
    for (const k in S.buildingState) { S.buildingState[k] = 0; S.buildingShake[k] = 0; }
    S.particles.length = 0;
    S.phase = 'prep';
    S.follow = false;
    YW.Clock.clear();
  }

  /* ---------------- helpers ---------------- */
  const hero = () => S.hero;
  const heroHead = () => { const [x, y] = S.heroWorld(); return [x + 4, y - 66]; };
  const todFor = (spent) => 0.06 + clamp(spent / D.RULES.budget, 0, 1) * 0.24;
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
    Survival.trackStock(st);
    if (st.phase === 'dawn' && st.morning) st.morning.bolts = st.road.bolts;
    if (!st.m2Preview && (st.phase === 'prep' || st.phase === 'dawn') && !st.busy && !st.fieldTrip) YW.Save.save(st);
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
    lifeStocks();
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
    if (!st.moreTime) {
      st.moreTime = true;
      const pick = await YW.Monet.offer('moreTime', { title: '再争取 30 分钟', icon: 'pass',
        desc: '照现在的物资已经赶不上封城了。拦下一辆撤离的车问路，抄一条近道，能多出 <b>30 分钟</b>。', decline: '认了' });
      if (pick) {
        const from = st.remaining; st.remaining += 30; UI.countTime(from, st.remaining, 1.2);
        UI.caption('抄近道，多出半小时。', '这次别浪费了。', 3);
        persist(); sync();
        if (minTimeToLeave() <= st.remaining) return;
      }
    }
    YW.Cabin.close();
    if (st.sheet) G.closeBuild();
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
    const speed = h.state === 'run' ? 330 : outside ? 175 : 130;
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
  // the roll-up ladder: let it down before climbing, roll it back up once back on the floor
  const LADDER_TOP = -128;
  let ladderBusy = 0;
  async function ladder(to) {
    const b = S.bus;
    if (!Number.isFinite(b.ladder)) b.ladder = 0;
    if (Math.abs(b.ladder - to) < 0.01) return;
    ladderBusy++;
    sfx(to ? 'thunk' : 'tick');
    try { await tween(b, { ladder: to }, to ? 0.55 : 0.45, to ? Ease.outCubic : Ease.inOutSine); } finally { ladderBusy--; }
  }
  async function toBus(x) {
    const h = hero();
    if (h.space === 'world') {
      await walkTo(S.bus.x + BUS.door + 34, 'world');
      await hopTo('bus', BUS.door, 0, 0.45, 26);
    } else if (h.space === 'roof') {
      // down through the hatch and the ladder, rung by rung
      await walkTo(BUS.slots.hatchRoof, 'roof');
      await tween(h, { alpha: 0, y: 14 }, 0.2);
      h.space = 'bus'; h.x = BUS.slots.hatchRoof; h.y = LADDER_TOP; h.state = 'climb';
      await tween(h, { alpha: 1 }, 0.12);
      await tween(h, { y: 0 }, 1.0, Ease.linear);
      h.state = 'idle';
      await ladder(0);
    }
    await walkTo(x, 'bus');
  }
  async function toRoof(x) {
    const h = hero();
    if (h.space !== 'roof') {
      await toBus(BUS.slots.hatchRoof);
      await ladder(1);
      h.state = 'climb';
      await tween(h, { y: LADDER_TOP }, 1.0, Ease.linear);
      await tween(h, { alpha: 0 }, 0.12);
      h.space = 'roof'; h.x = BUS.slots.hatchRoof; h.y = 14;
      await tween(h, { alpha: 1, y: 0 }, 0.3, Ease.outCubic);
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
    S.frameRect(b - 345, S.floorY() - 262, b + 345, W.GROUND + 12, { x: 0, y: top, w: S.vw, h: S.vh - top - sheetPx - 8 }, rate || 2.6);
    S.cam.zBase = S.overview().z;
    S.frameRect(b - 345, S.floorY() - 262, b + 345, W.GROUND + 12, { x: 0, y: top, w: S.vw, h: S.vh - top - sheetPx - 8 }, rate || 2.6);
  }
  function camCabin() {
    if (st.sheet) { camBus(5); return; }
    const { x, speed } = S.bus;
    const top = Math.max(109, YW.Cabin.stockBottom() + 9) * UI.s, bottom = 136 * UI.s;
    const threat = YW.VehicleDefense.hint();
    const rear = st.phase === 'road' && st.road.pursuit && YW.Cabin.stationId?.() === 'window'
      ? clamp(x - S.horde.x + 90, 460, 910) : threat?.direction === 'rear' ? 468 : st.built.crossbow ? 350 : 300;
    const front = threat?.outdoor || ['front', 'right'].includes(threat?.direction) ? 465 : st.built.frontBow ? 350 : 300;
    const roof = st.built.barrel ? 271 : st.built.garden || st.built.dryrack ? 242 : 193;
    const focus = S.frameRect(x - rear, S.floorY() - roof, x + front, W.GROUND + (threat?.direction === 'left' ? 63 : 12),
      { x: 0, y: top, w: S.vw, h: Math.max(1, S.vh - top - bottom) }, 6);
    focus.cx += speed / 6;
  }

  function camLifeTask() {
    const id = hero().lifeActivity?.id;
    const floor = S.floorY();
    if (id === 'cleanWaste') {
      const x = S.bus.x + BUS.slots.waste;
      S.frameRect(x - 228, floor - 115, x + 235, W.WALK + 34,
        { x: 0, y: S.vh * 0.14, w: S.vw, h: S.vh * 0.72 }, 4.5);
      return true;
    }
    if (id === 'watch') {
      const x = S.bus.x;
      S.frameRect(x + BUS.bed.pillowX - 34, floor - 156, x + Art.screenBounds[0] + Art.screenBounds[2] + 22, floor + 12,
        { x: 0, y: (YW.Cabin.stockBottom() + 10) * UI.s, w: S.vw, h: Math.max(1, S.vh - (YW.Cabin.stockBottom() + 126) * UI.s) }, 5);
      return true;
    }
    if (!['toilet', 'shower', 'wash', 'dress', 'bedRead', 'drawer', 'drink', 'eat', 'sew', 'showCoat'].includes(id)) return false;
    const inside = YW.Cabin.active();
    const x = S.bus.x + hero().x;
    const top = (inside ? Math.max(110, YW.Cabin.stockBottom() + 7) : 90) * UI.s;
    const bottom = inside ? 95 * UI.s : 62 * UI.s;
    S.frameRect(x - 150, floor - 116, x + 150, floor + 21,
      { x: 0, y: top, w: S.vw, h: Math.max(1, S.vh - top - bottom) }, 5.5);
    return true;
  }
  function camNearby() {
    const { min, max, waypoints } = st.fieldTrip.area;
    const top = Math.min(88 * UI.s, S.vh * 0.22), bottom = 84 * UI.s;
    const width = Math.min(960, max - min);
    const x = S.heroWorld()[0];
    const left = waypoints ? clamp(x + hero().dir * 73 - width / 2, min, max - width) : min;
    S.frameRect(left, S.floorY() - 219, waypoints ? left + width : max, W.WALK + 19,
      { x: 8 * UI.s, y: top, w: S.vw - 16 * UI.s, h: Math.max(1, S.vh - top - bottom) }, 5.5);
  }
  function camBridge() {
    const x = S.bus.x, top = Math.min(105 * UI.s, S.vh * 0.24), bottom = 70 * UI.s;
    S.frameRect(x - 502, S.floorY() - 254, x + 570, W.WALK + 14,
      { x: 7 * UI.s, y: top, w: S.vw - 14 * UI.s, h: Math.max(1, S.vh - top - bottom) }, 5);
  }
  G.onResize = function () {
    if (!st) return;
    S.cam.zBase = Math.min(S.vw / 1060, S.vh / 395);
    if (YW.Bridge.active()) camBridge();
    else if (st.fieldTrip) camNearby();
    else if (camLifeTask()) return;
    else if (YW.Cabin.active()) camCabin();
    else if (['road', 'camp', 'dawn', 'end', 'depart'].includes(st.phase)) roadCam();
    else if (st.sheet) camBus();
    else if (st.phase === 'intro' && st.introZoom) introCam();
    else camOverview();
  };

  /* background score follows the story (audio.js MOODS) */
  G.audioMood = function () {
    if (!st) return 'prep';
    if (YW.Bridge.active()) return 'tense';
    if (st.phase === 'dawn' || st.phase === 'end' || st.phase === 'fail' || st.phase === 'winter' || st.road.ending) return 'warm';
    if (st.phase === 'road' || st.phase === 'depart') {
      return st.road.pursuit ? 'tense' : 'road';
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
    const gift = YW.Monet.claimDaily();
    if (gift) later(1.4, () => UI.toast(`每日补给 +${gift} 火种<small>${YW.Monet.passActive ? '含公路月卡 30 火种' : '每天打开都能领'}</small>`, YW.Monet.icon('spark'), 3.2));
    UI.title(save).then((choice) => {
      if (choice === 'continue' && save) resume(save);
      else if (choice === 'm2') G.startM2();
      else if (choice === 'bridge') G.startBridge();
      else if (choice === 'coast') G.startCoast();
      else if (choice === 'winter') {
        previewBus(['engine', 'bed', 'lamp']);
        st.companion = 'dog';   // by chapter 6 豆包 is part of the crew
        enterWinter(YW.Save.loadWinterPreview(), true);
      }
      else { YW.Save.clear(); pickHero().then(intro); }
    });
  };

  function previewBus(items) {
    resetRunUI();
    const save = YW.Save.load();
    Art.setHero(save?.hero || YW.Save.pref('hero') || Art.heroId());
    st = fresh();
    st.m2Preview = true;
    resetScene();
    const b = S.bus;
    for (const id of items) {
      st.built[id] = true;
      if (id !== 'engine') b.built[id] = 1;
      st.warmth = Math.min(100, st.warmth + R_BY_ID[id].warmth);
    }
    if (st.built.battery) st.survival.power.charge = POWER.installedCharge;
    Object.assign(b, { engine: 1, lampOn: 1, nameP: 1, board: 1 });
    Object.assign(hero(), { pack: false, x: BUS.slots.idle });
    return b;
  }

  function enterWinter(checkpoint, preview = false) {
    resetRunUI();
    Object.assign(S.bus, { speed: 0, running: false, head: 0, nameP: 1, board: 1 });
    st.phase = S.phase = 'winter';
    YW.Winter.open(st, checkpoint, {
      save(home) {
        if (preview) return YW.Save.saveWinterPreview(home);
        st.life.winter = home;
        st.survival.hp = home.hp;
        return YW.Save.save(st);
      },
      leave() { resetRunUI(); G.boot(); },
      state: () => st,
    });
  }

  G.startM2 = function () {
    const b = previewBus(['engine', 'bed', 'lamp', 'toilet', 'shower', 'wardrobe', 'dryrack', 'battery', 'ac', 'screen',
      ...bowMounts.map(({ id }) => id), ...CAMP_FIXTURES]);
    Object.assign(st.inv, { wood: 4, scrap: 4, cloth: 4, seed: 2, water: 2, food: 2, rain: D.RULES.rainGain, fuel: 18 });
    b.decor.radio = 1;
    st.road.rainGot = st.road.ending = true;
    b.x = 3400;
    Object.assign(S.look, { tod: 0.85, rain: 0, cityness: 0, powerCut: 0.8 });
    S.phase = 'road';
    S.follow = true;
    camCamp();
    S.snapCam();
    enterCamp();
    UI.caption('M2 · 营地生活', '点种子播种，点生命值处理每日需求。明天可以停车探索公路。', 5, 'above-bus');
  };

  G.startBridge = function () {
    previewBus(['engine', 'bed', 'lamp', 'crossbow', 'toilet']);
    st.day = D.DAYS.findIndex((day) => day.chapter.id === 4) + 1;
    st.morning = { x: 13400, radio: 1, bolts: BOLT_COUNT };
    Object.assign(st.inv, { wood: 4, scrap: 4, cloth: 2, food: 4, water: 4, fuel: 16 });
    enterDawn();
    chapterCard(today().chapter);
  };

  G.startCoast = function () {
    previewBus(['engine', 'bed', 'lamp', 'garden', 'stove', 'toilet', 'crossbow']);
    st.day = D.DAYS.findIndex((day) => day.chapter.coast) + 1;
    st.life.bridge.gate = 'opened';
    st.morning = { x: 24200, radio: 1, bolts: BOLT_COUNT };
    Object.assign(st.inv, { wood: 3, cloth: 2, food: 4, water: 5, rain: 2, seed: 2, fuel: 16 });
    enterDawn();
    chapterCard(today().chapter);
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
    st.freeBuild = !!save.freeBuild;
    st.weapon = D.WEAPONS[save.weapon] ? save.weapon : 'bat';
    st.companion = save.companion === 'dog' ? 'dog' : null;
    st.survival = Survival.create(save.survival);
    S.bus.power = st.survival.power;
    st.day = ['dawn', 'arrival', 'winter'].includes(save.checkpoint) ? save.day : 1;
    hero().weapon = st.weapon;
    Object.assign(st.inv, save.inv);
    for (const id in st.locs) st.locs[id].used = (save.locs[id] && save.locs[id].used) || 0;
    // Old saves could have searched these containers before the furnishing parts were added.
    for (const key of D.FURNISHING_PARTS) {
      if (Object.hasOwn(save.inv, key)) continue;
      for (const location of D.LOCS) {
        for (const round of location.rounds.slice(0, st.locs[location.id].used)) {
          st.inv[key] += round.loot[key] || 0;
        }
      }
      if (save.morning?.firstLeg?.banked?.radio) {
        st.inv[key] += D.SITES.roadGas.spots.find((spot) => spot.id === 'office').loot[key] || 0;
      }
    }
    Object.assign(st.built, save.built);
    st.seen = save.seen || {}; st.said = save.said || {};
    st.life.salvaged = { ...save.life?.salvaged };
    st.life.nearbySeed = Number.isInteger(save.life?.nearbySeed) ? save.life.nearbySeed : st.life.nearbySeed;
    st.life.nearby = { ...save.life?.nearby };
    st.life.dogHungry = !!save.life?.dogHungry;
    Object.assign(st.life.bridge, save.life?.bridge);
    Object.assign(st.life.coast, save.life?.coast);
    if (save.life?.crop) {
      const crop = save.life.crop;
      st.life.crop = crop.planted ? { planted: true, wateredBy: crop.wateredBy || '', growth: clamp(crop.growth || 0, 0, 1) } : emptyCrop();
      st.life.harvest = save.life.harvest || 0;
      st.life.purified = save.life.purified || 0;
      st.life.cooked = save.life.cooked || 0;
      st.life.night = save.life.night || null;
    } else if (st.built.garden) {
      // Older gardens paid for a first sowing as part of the build.
      st.life.crop = { planted: true, wateredBy: '', growth: SEEDLING_GROWTH };
    }
    const b = S.bus;
    for (const id in b.built) b.built[id] = st.built[id] ? 1 : 0;
    if (st.built.lamp) b.lampOn = 1;
    if (st.built.engine) Object.assign(b, { engine: 1, running: true, head: 1, board: 1 });
    projectCrop();
    if (save.checkpoint === 'winter') {
      st.morning = save.morning;
      enterWinter(save.life.winter);
      return;
    }
    if (save.checkpoint === 'arrival') {
      st.morning = save.morning;
      showCoastEnd();
      return;
    }
    if (save.checkpoint === 'dawn') {
      st.day = save.day >= 2 ? save.day : 2;
      st.morning = save.morning;
      st.road = freshRoad(st.morning.bolts);
      enterDawn();
      return;
    }
    for (const id in st.locs) S.buildingState[id] = st.locs[id].used;
    S.look.tod = todFor(st.spent);
    st.phase = 'prep'; st.busy = false;
    UI.setTime(st.remaining);
    UI.show(['timer', 'radio', 'goals', 'dock', 'inv', 'actions', 'pauseBtn'], true);
    danger();
    camOverview(1.6);
    applyBigpack();
    sync();
    UI.caption('继续准备。', `距离封城还有 ${UI.fmtTime(st.remaining)}。`, 3);
    checkFeasible();
  }

  function resetRunUI() {
    YW.District.close();   // a district map left open (died in it) would keep running and block the next one
    YW.Winter.close();
    YW.Cabin.close();
    YW.SurvivalUI.close();
    UI.closeLocCard(); UI.clearMarker(); UI.clearBubble(); UI.hideCaption(); UI.openSheet(false);
    document.getElementById('modals').querySelectorAll('.veil, .title').forEach((v) => v.remove());
    UI.show(['timer', 'radio', 'goals', 'dock', 'actions', 'inv', 'vstat', 'chase', 'pauseBtn', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture', 'routeAction'], false);
  }

  G.restart = async function () {
    await YW.Monet.interstitial('restart');
    resetRunUI();
    if (st.m2Preview) { G.boot(); return; }
    YW.Save.clear();
    st = fresh();
    resetScene();
    S.overview(); S.snapCam();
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
    applyStarter();
    applyBigpack();
    sync();
  }
  /* 新手大礼包 (¥0.1): the materials for every facility still unbuilt, and building costs no prep time
     this run. Taken the moment the player can build (prep or camp); on the road it waits for the night. */
  function applyBigpack() {
    if (!st || st.m2Preview || !YW.Monet.bigpackPending() || !(st.phase === 'prep' || sheltering())) return false;
    if (!YW.Monet.takeBigpack()) return false;
    const atCamp = sheltering(), add = {};
    for (const R of D.RECIPES) {
      if (st.built[R.id] || (atCamp && R.required)) continue;
      for (const k in R.cost) add[k] = (add[k] || 0) + R.cost[k];
    }
    for (const k in add) st.inv[k] = (st.inv[k] || 0) + add[k];
    st.freeBuild = true;
    UI.setInv(st.inv); UI.setGoals(st);
    persist(); sync();
    if (st.sheet) renderSheet();
    UI.toast(`新手大礼包已装车<small>${UI.lootText(add)}<br>本局建造不花准备时间</small>`, YW.Monet.icon('bigpack'), 4.2);
    return true;
  }
  YW.Monet.onChange(() => { if (st && st.freeBuild !== true) applyBigpack(); });
  async function buyBigpack() {
    YW.Clock.hold();
    try { await YW.Monet.buy('bigpack'); } finally { YW.Clock.release(); }
    if (!st.freeBuild) { if (st.sheet) renderSheet(); return; }
    const go = await UI.ask('新手大礼包已装车', '<p>车里所有设备的材料都备齐了，这一局建造也不再花准备时间。</p><p>现在就把剩下的设备全部建好吗？</p>',
      [{ label: '我自己慢慢建', value: false }, { label: '一键全部建好', value: true, cls: 'primary' }]);
    if (go) G.buildAll(); else if (st.sheet) renderSheet();
  }
  /* build every remaining facility one after another (after the big pack) */
  G.buildAll = async function () {
    if (!st || !st.freeBuild || st.buildingAll) return;
    st.buildingAll = true;
    const atCamp = sheltering();
    YW.Clock.speed = 3.5;                          // a fast-forward montage rather than thirteen full builds
    UI.toast('一键建造中…', YW.Monet.icon('bigpack'), 2);
    for (const R of D.RECIPES) {
      if (st.built[R.id] || (atCamp && R.required) || !hasMats(R.cost)) continue;
      while (st.busy) await wait(0.1);
      if (!(st.phase === 'prep' || sheltering())) break;
      await G.build(R.id);
    }
    st.buildingAll = false;
    YW.Clock.speed = 1;
    if (st.sheet) renderSheet();
    sync();
    UI.toast('车里的设备全部建好了', YW.Monet.icon('bigpack'), 2.6);
  };
  function applyStarter() {
    const pack = YW.Monet.takeStarter();
    if (!pack) return;
    for (const k in pack) st.inv[k] += pack[k];
    UI.setInv(st.inv); UI.setGoals(st);
    UI.toast(`新手补给箱已装车<small>${UI.lootText(pack)}</small>`, YW.Monet.icon('starter'), 3.6);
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
      quick: st.quickLeft > 0 ? () => G.search(id, { quick: true }) : null,
      quickLeft: st.quickLeft,
    });
    UI.clearMarker();
  }

  G.search = async function (id, opts = {}) {
    const L = L_BY_ID[id], B = Art.BUILDINGS[id];
    const used = st.locs[id].used;
    if (st.busy || used >= 2) return;
    const round = L.rounds[used];
    if (opts.quick) {
      if (st.quickLeft <= 0) return;
      st.busy = true;
      const pick = await YW.Monet.offer('quickSearch', { title: '免时搜刮', icon: 'video', desc: `这一趟<b>${L.name}</b>不花准备时间（省下 ${round.t} 分钟）。每局可用 ${st.quickLeft} 次。` });
      st.busy = false;
      if (!pick) return;
      st.quickLeft--;
    } else if (st.remaining < round.t) return;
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
    if (!opts.quick) spendTime(round.t);
    else UI.toast(`免时搜刮<small>准备时间没有减少</small>`, 'clock', 2);
    UI.clearBubble();
    const entries = Object.entries(round.loot);
    // the later it gets, the louder the town: the first two searches are always calm
    // ...and a random walker never ends the run: if fleeing this room empty-handed would make leaving
    // impossible (the escape plan depends on it), the town stays quiet for this one
    const critical = !ready() && (() => { st.locs[id].used++; const need = minTimeToLeave(); st.locs[id].used--; return need > st.remaining; })();
    const danger = st.searches < 2 || critical ? 0 : clamp(0.3 + (D.RULES.budget - st.remaining) / D.RULES.budget * 0.7, 0, 1);
    st.searches++;
    // 搜刮现场: open containers one by one; every icon that lands adds its share to the inventory
    const result = await YW.Scav.run(L, used, round.loot, (k, n) => {
      st.inv[k] += n;
      UI.bumpChip(k, st.inv[k]);
      S.bus.fuelGauge = clamp(st.inv.fuel / 34, 0, 1);
      UI.setGoals(st);
    }, { danger, bonus: () => bonusLoot() });
    if (result && result.fled) later(0.6, () => UI.toast(`仓皇逃了出来<small>还有 ${result.left} 处没来得及翻。</small>`, 'zombie', 3, 'warn'));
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

  /* the corner tin: what the run is short of right now */
  function bonusLoot() {
    const want = needs();
    const keys = Object.keys(want).filter((k) => want[k] > 0 && D.MAT[k]);
    const pool = keys.length ? keys : ['wood', 'scrap', 'wire', 'cloth'];
    const k = pool[Math.floor(Math.random() * pool.length)];
    const out = { [k]: k === 'fuel' ? 4 : 3 };
    const k2 = pool.find((x) => x !== k);
    if (k2 && Math.random() < 0.6) out[k2] = 2;
    return out;
  }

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
  G.openBuild = async function (group) {
    // the build list can always be opened; while the bus is moving it is for planning only
    if (!st || !(st.phase === 'prep' || sheltering() || (st.phase === 'road' && !st.road?.ending)) || st.busy || st.fieldTrip ||
        YW.Clock.paused || document.querySelector('#modals .veil')) return;
    if (st.sheet) { G.closeBuild(); return; }
    if (group) UI.selectBuildGroup(group);
    YW.Cabin.cancelActivity();
    UI.closeLocCard();
    st.busy = true; st.here = null;
    UI.clearMarker();
    sync();
    if (canBuildHere() && hero().space !== 'bus') await toBus(BUS.slots.idle);   // the driver stays at the wheel
    st.busy = false;
    st.sheet = true;
    if (!canBuildHere()) UI.toast('车还在开<small>可以先看看要造什么，停车后才能建造。</small>', 'hammer', 2.6);
    renderSheet();
    UI.openSheet(true);
    sync();
    requestAnimationFrame(() => camBus(2.2));
  };
  G.closeBuild = function () {
    if (!st.sheet) return;
    st.sheet = false;
    st.sticky = null;
    S.bus.ghost = null;
    UI.openSheet(false);
    if (YW.Cabin.active()) camCabin();
    else if (sheltering() || st.phase === 'road') roadCam();
    else camOverview(2.2);
    sync();
  };
  G.selectBuildGroup = function (group) {
    if (group !== 'cabin' && group !== 'vehicle') return;
    st.sticky = null;
    S.bus.ghost = null;
    UI.selectBuildGroup(group);
    renderSheet();
  };
  function renderSheet() {
    UI.renderSheet(Object.assign({}, st, { busy: st.busy, parkedNow: canBuildHere(), roadside: roadParked() }), {
      focus: (id, sticky) => {
        const target = id || st.sticky;
        if (target) YW.Cabin.inspectBuild(target);
        S.bus.ghost = target && !st.built[target] ? target : null;
        UI.focusCard(target);
        if (sticky) st.sticky = id;
      },
      build: (id) => G.build(id),
      source: (id) => showRecipeSources(id),
      bigpack: () => buyBigpack(),
      buildAll: () => G.buildAll(),
    });
    if (st.sticky) UI.focusCard(st.sticky);
  }

  function citySources(key) {
    const options = D.LOCS.flatMap((location) => {
      const used = st.locs[location.id].used;
      return location.rounds.flatMap(({ loot }, round) => {
        if (!loot[key]) return [];
        const container = D.SCAV[location.id].rounds[round].find((item) => item.keys.includes(key));
        const time = location.rounds.slice(used, round + 1).reduce((minutes, search) => minutes + search.t, 0);
        return [{
          location, container: container.name, round: round + 1, amount: loot[key], time,
          searched: round < used, available: st.phase === 'prep' && round >= used && time <= st.remaining,
        }];
      });
    });
    return options.sort((a, b) => Number(b.available) - Number(a.available) ||
      Number(a.searched) - Number(b.searched) || a.time - b.time);
  }

  const ROAD_SOURCES = D.DAYS.flatMap((day, index) =>
    D.SITES[day.site].spots.map((spot) => ({ site: D.SITES[day.site], spot, day: index + 1 })));

  async function showRecipeSources(id) {
    if (!st.sheet || st.busy || document.querySelector('#modals .veil')) return;
    const run = st, recipe = R_BY_ID[id];
    const rows = Object.entries(recipe.cost).map(([key, need]) => ({
      key, need, have: st.inv[key] || 0, options: citySources(key),
    }));
    const reachable = rows.filter(({ have, need, options }) => have < need && options[0]?.available);
    const target = (reachable.find((row) => D.FURNISHING_PARTS.includes(row.key)) || reachable[0])?.options[0];
    const nearby = sheltering() ? campSupply() : null;
    const futureCamps = D.DAYS.slice(nearby ? st.day - Number(st.phase === 'dawn') : 0)
      .map(({ camp }) => CAMP_BY_ID[camp]);
    const canSearchCamp = nearby && !st.life.salvaged[nearby.id] && rows.some(({ key, need, have }) => have < need && nearby.loot[key]);
    const body = rows.map(({ key, need, have, options }) => {
      const city = options.find((source) => source.available && source.location === target?.location && source.round <= target.round) || options[0];
      const road = ROAD_SOURCES.find(({ day, spot }) => spot.loot[key] &&
        (st.phase === 'prep' || day > st.day || (st.phase === 'dawn' && day === st.day)));
      let cityLine = '';
      if (city && st.phase === 'prep') {
        const status = city.searched ? '已搜过' : city.available ? '' : '准备时间不足';
        cityLine = `<li>${city.location.name} · ${city.container} <span>第 ${city.round} 趟 · +${city.amount}${status ? ` · ${status}` : ''}</span></li>`;
      }
      const roadLine = road ? `<li>${road.site.name} · ${road.spot.name} <span>第 ${road.day} 天途中 · +${road.spot.loot[key]}</span></li>` : '';
      const camp = (nearby?.loot[key] && !st.life.salvaged[nearby.id] ? nearby : null) ||
        futureCamps.find((source) => source.loot[key] && !st.life.salvaged[source.id]) ||
        (nearby?.loot[key] ? nearby : null);
      const timing = camp && camp === nearby ? (st.life.salvaged[camp.id] ? '已搜刮' : '当前营地') : camp?.when;
      const campLine = camp ? `<li>${camp.name} <span>${timing} · +${camp.loot[key]}</span></li>` : '';
      return `
        <li class="material-source${have < need ? ' missing' : ''}">
          <div>${D.ICON[key]}<b>${D.MAT[key].name}</b><strong>${have}/${need}</strong></div>
          <ul>${nearby ? campLine + roadLine : cityLine + roadLine + campLine}</ul>
        </li>`;
    }).join('');
    const buttons = [{ label: '返回建造', value: null }];
    if (target) buttons.push({ label: `前往${target.location.short}`, value: target.location.id, cls: 'primary' });
    if (canSearchCamp) buttons.push({ label: `搜${nearby.short}`, value: nearby.id, cls: 'primary' });
    const destination = await UI.ask(`${recipe.name} · 材料`, `<ul class="material-sources">${body}</ul>`, buttons, 'recipe-guide');
    if (st !== run || !st.sheet) return;
    if (destination && destination === nearby?.id) {
      if (await G.searchCampSupply()) {
        await G.enterCabin();
        await G.openBuild();
        UI.revealBuildCard(id);
      }
    } else if (destination) {
      YW.Cabin.close();
      G.goLocation(destination);
    } else {
      UI.el.cards.querySelector(`button[data-source="${id}"]`)?.focus({ preventScroll: true });
    }
  }

  G.build = async function (id) {
    const R = R_BY_ID[id];
    if (!R || !st || st.busy || st.fieldTrip || st.built[id]) return;
    if (!canBuildHere()) { UI.toast('停车后才能建造<small>靠边停车、到营地或清晨出发前都可以。</small>', 'hammer', 2.6); return; }
    const atCamp = (sheltering() || roadParked()) && !R.required;
    if (!atCamp && st.phase !== 'prep') return;
    if (!hasMats(R.cost) || (!atCamp && !st.freeBuild && st.remaining < R.t)) return;
    YW.Cabin.inspectBuild(id);
    st.busy = true;
    S.bus.ghost = null; st.sticky = null;
    for (const k in R.cost) st.inv[k] -= R.cost[k];
    UI.setInv(st.inv, { spend: R.cost });
    sync();
    if (id === 'engine') await repairEngine(R);
    else if (bowMounts.some((mount) => mount.id === id)) await installBow(R);
    else if (ROOF_FIXTURES.includes(id)) await roofBuild(id, R);
    else await cabinBuild(id, R);
    st.built[id] = true;
    if (id === 'battery') st.survival.power.charge = POWER.installedCharge;
    st.warmth = Math.min(100, st.warmth + R.warmth);
    if (R.warmth) {
      const [x, y] = ROOF_FIXTURES.includes(id) ? S.busToWorld(BUS.slots[id], BUS.roof - 70) : S.busToWorld(BUS.slots[id], -90);
      UI.floatText(x, y, `家的温度 +${R.warmth}`, 'warmth', 1.8);
      sfx('warmth');
      UI.popHome(id);
    }
    later(0.4, () => UI.bubble(R.line, heroHead, 3.4));
    st.busy = false;
    sync();
    if (atCamp) {
      if (id === 'barrel' && st.phase === 'camp') collectRain();
      UI.setVstat(st.inv.fuel, st.warmth);
      return;
    }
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

  /* ---------------- cabin life ---------------- */
  const CABIN_PLACES = {
    window: [BUS.slots.crossbow + 20, -1],
    bed: [BUS.slots.bed + 6, 1],
    shower: [BUS.slots.shower + 10, 1],   // the right half of the wet room; the toilet takes the left
    table: [BUS.slots.table + 19, -1],   // the stool is on the table's right; sit facing the bowl
    cabinet: [BUS.slots.cabinet - 20, 1],
    fridge: [BUS.slots.fridge + 20, -1],
    wardrobe: [BUS.slots.wardrobe + 17, -1],
    stove: [BUS.slots.stove - 18, 1],
    purifier: [BUS.slots.purifier - 14, 1],
  };

  G.walkCabin = async function (station, action, isCurrent = () => true, keepHold = false) {
    const place = CABIN_PLACES[station], h = hero();
    if (!place || !G.canEnterCabin() || h.space !== 'bus' || !isCurrent()) return false;
    const run = st;
    const keepGoing = () => st === run && YW.Cabin.active() && h.space === 'bus' && isCurrent();
    G.setCabinPose(null);
    const [x, facing] = action === 'watch' ? [BUS.bed.pillowX + 7, 1]
      : action === 'bedRead' ? [BUS.bed.footX - 22, 1]
      : action === 'drawer' ? [BUS.bed.footX + 1, -1] : place;
    const from = h.x;
    const distance = Math.abs(x - from);
    Object.assign(h, { y: 0, hold: keepHold ? h.hold : null, blanket: false, pack: false });
    if (distance > 2) {
      h.state = 'walk'; h.dir = x < from ? -1 : 1;
      await animate(Math.max(0.16, distance / 185), (e) => {
        if (keepGoing()) h.x = lerp(from, x, e);
      }, Ease.inOutSine);
    }
    if (!keepGoing()) return false;
    h.x = x; h.y = 0; h.dir = facing; h.state = 'idle';
    return true;
  };

  G.playCabinPose = (id, seconds, details = {}, each = null) =>
    animate(seconds, (_, progress) => { G.setCabinPose(id, progress, details); each?.(progress); }, Ease.linear);
  G.setCabinHold = (item) => { hero().hold = item; };
  // 洗澡 needs a clean change from the wardrobe first
  G.showerChange = function () {
    const clothing = st.survival.clothing;
    if (!st.built.wardrobe) return { blocked: '先装好衣柜，放好换洗衣服再洗澡。' };
    const fresh = Object.keys(CLOTHES.items).find((id) => id !== clothing.worn && clothing.pieces[id].state === 'clean');
    if (!fresh) return { blocked: '衣柜里没有干净的换洗衣服。先把脏衣服洗好、晾干收回。' };
    return { fresh };
  };

  G.setCabinPose = function (id, progress = 0, details = {}) {
    const previous = hero().lifeActivity?.id;
    const pose = id ? { id, progress, ...details } : null;
    hero().lifeActivity = S.bus.lifeActivity = pose;
    if (id) { hero().pack = false; hero().state = 'idle'; }
    else if (hero().state === 'walk' && hero().space === 'bus') hero().state = 'idle';
    if (!id && previous && st.phase === 'prep' && !YW.Cabin.active() && !st.sheet) camOverview(5);
  };

  G.restoreCabinHero = function () {
    G.setCabinPose(null);
    if (st?.phase === 'road' && S.bus.speed > 5 && hero().space === 'bus') {
      Object.assign(hero(), { x: BUS.slots.driver, y: 0, state: 'drive', dir: 1, pack: false });
    }
    if (st?.phase === 'prep' && !st.sheet) camOverview();
  };
  G.stopProjection = () => {
    if (S.bus.projection) S.bus.projection.playing = false;
    if (hero().lifeActivity?.id === 'watch') G.setCabinPose(null);
  };
  G.projectionBlocked = function () {
    if (!st.built.screen || !G.canUseLife() || !G.lifeInfo().parked) return '等车停稳后再放映。';
    if (!st.built.bed) return '装好小床，就能靠着枕头看放映了。';
    if (!st.built.battery) return '安装生活蓄电池后就能放映。';
    return st.survival.power.charge < POWER.projectionCost ? '放映需要 1 格电。' : '';
  };
  G.toggleProjection = function () {
    const screen = S.bus.projection;
    if (screen.playing) {
      G.stopProjection();
      sfx('thunk');
      return { text: '幕布卷回车顶。', tone: 'success' };
    }
    const blocked = G.projectionBlocked();
    if (blocked) return { text: blocked, tone: 'warn' };
    const power = st.survival.power;
    power.charge -= POWER.projectionCost;
    if (!Survival.hasClimatePower(st)) power.mode = 'off';
    screen.playing = true;
    screen.started = S.t;
    G.setCabinPose('watch', 0);
    sfx('open');
    refreshLife();
    return { text: '正在放映公路短片 · 电量 −1 格', tone: 'success' };
  };
  function cabinOnBoard() {
    return st.phase === 'road' && !st.road.ending && hero().space === 'bus' && !st.busy &&
      !st.road.stop?.active && !st.road.stop?.leaving && st.road.stop?.phase !== 'leaving';
  }
  G.canEnterCabin = function () {
    return !!st && !st.busy && !st.fieldTrip && (st.phase === 'prep' || sheltering() || cabinOnBoard());
  };
  G.enterCabin = async function () {
    if (!G.canEnterCabin() || YW.Clock.paused || document.querySelector('#modals .veil')) return;
    if (st.phase === 'prep' && hero().space !== 'bus') {
      UI.closeLocCard();
      st.busy = true;
      st.here = null;
      sync();
      await toBus(BUS.slots.idle);
      st.busy = false;
      sync();
    }
    if (!G.canEnterCabin()) return;
    if (st.sheet) G.selectBuildGroup('cabin');
    YW.Cabin.open();
  };
  G.cabinActivityBlocked = function (id) {
    const action = D.PRODUCTION[id] || CABIN_ACTIVITIES[id];
    if (!action || !G.canEnterCabin() || st.sheet) return '现在不能使用。';
    if (!st.built[action.needs]) return '先在建造面板装好这件家具。';
    if (action.parked && S.bus.speed > 1) return '等车停稳后再使用。';
    if (id === 'eat') {
      if (st.survival.daily.ration) return '今天已经吃过饭了。';
      return Survival.food(st) ? '' : '车上没有可以吃的食物。';
    }
    const cost = action.cost;
    const missing = Object.entries(cost || {}).filter(([key, count]) => (st.inv[key] || 0) < count);
    if (missing.length) return `缺少${missing.map(([key, count]) => `${count} 份${D.MAT[key].name}`).join('和')}。`;
    return '';
  };
  G.dressAfterShower = function (fresh) {
    const clothing = st.survival.clothing;
    if (!fresh || clothing.worn || clothing.pieces[fresh]?.state !== 'clean') return;
    clothing.worn = fresh;
    hero().outfit = fresh;
    refreshLife();
  };
  G.startCabinShower = function () {
    const blocked = G.cabinActivityBlocked('shower');
    if (blocked) return blocked;
    st.inv.water--;
    Survival.addWaste(st);
    Survival.takeOff(st.survival.clothing);
    refreshLife();
    return '';
  };
  G.completeCabinActivity = function (id, showerStarted = false, fresh = null) {
    const blocked = id === 'shower' ? (showerStarted ? '' : G.startCabinShower()) : G.cabinActivityBlocked(id);
    if (blocked) return { text: blocked, tone: 'warn' };
    if (id === 'shower') G.dressAfterShower(fresh);
    const production = D.PRODUCTION[id];
    const action = production || CABIN_ACTIVITIES[id];
    if (id === 'eat') Survival.eat(st);
    if (id !== 'shower') for (const [key, count] of Object.entries(action.cost || {})) st.inv[key] -= count;
    if (production) {
      const [[key, count]] = Object.entries(production.out);
      st.inv[key] += count;
      if (key === 'water') st.life.purified += count;
      if (key === 'meal') st.life.cooked += count;
      refreshLife();
      sfx(key === 'water' ? 'water' : 'warmth');
      return { text: `${production.name}完成。${D.MAT[key].name} +${count}`, tone: 'success' };
    }
    const mark = id === 'bedRead' ? 'cabin_read' : `cabin_${id}`;
    const gain = st.seen[mark] ? 0 : Math.min(action.warmth, 100 - st.warmth);
    st.seen[mark] = true;
    st.warmth += gain;
    refreshLife();
    sfx(gain ? 'warmth' : 'tick');
    return { text: action.result + (gain ? ` 家的温度 +${gain}` : ''), tone: 'success' };
  };
  G.cabinDefense = function () {
    const gap = S.bus.x - S.horde.x;
    const targets = cabinOnBoard() && S.horde.show > 0.05 && gap <= BOLT_RANGE;
    return {
      gap, targets, bolts: st.road.bolts,
      reload: clamp(((st.road.bowReload.rear || 0) - S.t) / BOLT_RELOAD, 0, 1),
      parked: st.road.stop?.phase === 'parked' && !st.road.stop.leaving,
    };
  };
  G.fireCabinBolt = function (target) {
    const defense = G.cabinDefense();
    if (!defense.targets || !target || S.horde.down.has(target) || !S.horde.list?.includes(target)) return null;
    if (!G.launchBolt([S.horde.x + target.dx, W.GROUND + 6 + target.dy - 44])) return null;
    S.horde.down.set(target, S.t);
    S.horde.x -= 110;
    sfx('boltHit');
    return { hit: true };
  };
  G.boltReady = (direction = 'rear') => !YW.Clock.paused && st.built[D.BOW_MOUNTS[direction]?.id] &&
    st.road.bolts > 0 && (st.road.bowReload[direction] || 0) <= S.t;
  G.launchBolt = function (to, direction = 'rear') {
    if (!G.boltReady(direction)) return false;
    st.road.bolts--;
    st.road.bowReload[direction] = S.t + BOLT_RELOAD;
    S.bus.bowShots[direction] = { at: S.t, from: S.busToWorld(...Art.bowMounts[direction].muzzle), to };
    sfx('crossbow');
    return true;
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
    if (st.phase === 'prep' && !st.freeBuild) spendTime(R.t);
    await workAt(slot, id === 'ac' || id === 'screen' ? -129 : ['lamp', 'purifier', 'wardrobe'].includes(id) ? -110 : -24, 'bus', 1.5);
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
    } else {
      sfx('place');
      await tween(b.built, { [id]: 1 }, 0.55, Ease.outCubic);
    }
  }

  async function roofBuild(id, R) {
    const slot = BUS.slots[id];
    await toRoof(slot + (id === 'garden' ? 64 : -44));
    hero().dir = id === 'garden' ? -1 : 1;
    if (st.phase === 'prep' && !st.freeBuild) spendTime(R.t);
    await workAt(slot, BUS.roof - 30, 'bus', 1.4);
    const b = S.bus;
    if (id === 'garden') {
      await tween(b.built, { garden: 0.5 }, 0.9, Ease.linear);
      S.addTrauma(0.15);
      sfx('place');
      const [x, y] = S.busToWorld(-80, BUS.roof - 40);
      S.burst('dust', x, y, 8, { speed: 50, size: 8, grow: 12, life: 0.7, color: '#8a6a4a', alpha: 0.6, w: 160 });
      await tween(b.built, { garden: 1 }, 1.1, Ease.linear);
    } else if (id === 'barrel') {
      await tween(b.built, { barrel: 0.5 }, 0.55, Ease.linear);
      S.addTrauma(0.22);
      sfx('place');
      const [x, y] = S.busToWorld(BUS.barrel.x + 24, BUS.roof - 14);
      S.burst('dust', x, y, 8, { speed: 60, size: 8, grow: 12, life: 0.6, color: '#c9bca2', alpha: 0.6, w: 40 });
      await tween(b.built, { barrel: 1 }, 0.9, Ease.linear);
    } else {
      sfx('place');
      await tween(b.built, { dryrack: 1 }, 0.65, Ease.outCubic);
    }
    // climb back down for the next job
    await toBus(BUS.slots.idle);
  }

  async function installBow(recipe) {
    const direction = Object.keys(D.BOW_MOUNTS).find((key) => D.BOW_MOUNTS[key].id === recipe.id);
    const mount = Art.bowMounts[direction];
    const [x, y] = S.busToWorld(...mount.workAt);
    const forward = direction === 'rear' || direction === 'front' ? 1 : -1;
    if (direction === 'front') await toRoof(mount.workAt[0] - 24);
    else if (direction === 'right') await toRoof(mount.workAt[0] + 26);
    else if (direction === 'left') await toRoof(mount.workAt[0] + 24);
    else await toWorld(x - forward * 34);
    hero().dir = forward;
    if (st.phase === 'prep' && !st.freeBuild) spendTime(recipe.t);
    await workAt(x, y, 'world', 1.2);
    sfx('place');
    await tween(S.bus.built, { [recipe.id]: 1 }, 0.55, Ease.outCubic);
    await toBus(BUS.slots.idle);
  }

  async function repairEngine(R) {
    const b = S.bus;
    await toWorld(b.x - 296);
    hero().dir = 1;
    await tween(b, { hatch: 1 }, 0.5, Ease.outBack);
    if (!st.freeBuild) spendTime(R.t);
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
      <p>出发会用掉 <b>12 升</b>燃油。${doable.length ? `你还可以造：<b>${doable.map((r) => r.name).join('、')}</b>。` : optional.length ? '剩下的可选项目，材料或时间不够了。' : '车已经准备得很好了。'}</p>
      <p>今晚要用 <b>${D.NIGHT.food} 份口粮</b>和 <b>${D.NIGHT.water} 份净水</b>。安全停车后，还能进车厢用已安装的设备准备晚饭。</p>`;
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
    YW.Cabin.close();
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
    h.pack = false; h.state = 'drive'; h.x = BUS.slots.driver; h.dir = 1;
    S.bus.head = 1;
    S.bus.shake = 1.4; S.addTrauma(0.35);
    sfx('engineStart');
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('smoke', ex, ey, 10, { speed: 80, angle: Math.PI, spread: 1, size: 10, grow: 30, life: 1.4, color: '#5a5650', alpha: 0.7 });
    UI.caption('出发。', '带上这个小小的家，离开这座城。', 3.2);
    UI.radio('紧急通知', '交通封锁开始。所有车辆立即驶离城区——重复，立即驶离——', true);
    startRoad();
    persist();
    UI.show(['radio'], false);
    UI.setVstat(st.inv.fuel, st.warmth);
    st.busy = false;
  }

  /* ---------------- road phase ---------------- */
  function roadWeather() {
    const seed = st.life.nearbySeed >>> 0;
    if (st.day === 2 || st.day === 6 + (seed % 2)) return 'shower';
    if (st.day === 4 + ((seed >>> 5) % 2) || st.day === 8 + ((seed >>> 8) % 2)) return 'evening';
    return 'clear';
  }

  function startRoad() {
    const r = st.road, b = S.bus;
    r.origin = b.x;
    r.weather = roadWeather();
    r.daylight = Math.min(0.28, S.look.tod);
    S.horde.x = b.x - 2600;
    S.horde.show = S.horde.goalShow = 0;
    S.horde.down = new Map();
    S.follow = true;
    S.look.coast = !!today().chapter.coast;
    S.look.rain = 0;
    st.phase = S.phase = 'road';
    Object.assign(b, { running: true, head: 0, speed: 35 });
    spawnSite();
    UI.show(['vstat', 'pauseBtn', 'inv'], true);
    UI.show(['chase'], false);
    UI.setRouteControls();
  }

  function updateRouteWeather(dt, camp) {
    const r = st.road;
    if (!r.weather) return;
    let rain = 0;
    if (!camp) {
      r.weatherAge += dt;
      const age = r.weatherAge;
      if (r.weather === 'shower') rain = 0.82 * clamp((age - 13) / 6, 0, 1) * clamp((57 - age) / 9, 0, 1);
    } else if (r.weather === 'evening') rain = 0.78;
    S.look.rain = U.damp(S.look.rain, rain, 2, dt);
    if (S.look.rain < 0.008) S.look.rain = 0;
    if (S.look.rain > 0.6) collectRain();
  }

  const cruising = (stop) => ['approach', 'passed', 'done'].includes(stop.phase);

  function roadUpdate(dt) {
    const r = st.road, b = S.bus, stop = r.stop;
    if (r.ending || !stop) return;
    const moving = cruising(stop);
    if (moving) r.t += dt;
    // Distance can bring us to late afternoon. Only choosing camp advances to night.
    const progress = clamp((b.x - r.origin) / Math.max(1, r.campPark - r.origin), 0, 1);
    S.look.tod = r.nightDrive ? lerp(0.93, 0.24, U.smooth(progress)) : r.daylight + 0.22 * progress;
    S.look.cityness = clamp(1 - (b.x - 500) / 2500, 0, 1);
    S.look.smoke = clamp(1 - S.look.cityness, 0, 0.72);
    S.look.farHorde = 0;
    updateRouteWeather(dt, false);
    if (moving) {
      b.speed = U.damp(b.speed, S.look.rain > 0.35 ? 195 : 255, 1.3, dt);
      if (stop.phase === 'approach' && S.site.x - b.x < Math.max(830, -parkOffset() + 490)) offerStop();
      else if (stop.phase !== 'approach' && !r.campAsked && b.x >= r.campPark - CAMP_NOTICE) offerCamp();
      else if (stop.phase !== 'approach' && r.campGo && b.x >= r.campPark - 510) beginPark('camp', r.campPark);
      else if (stop.phase !== 'approach' && !r.campGo && !r.pursuit && !r.passedAsked && b.x > r.campPark + 350) passedCamp();
    } else stopDrive();
    if (b.speed > 5 && st.inv.fuel > 0) {
      r.burn += dt * D.RULES.fuelBurn * Math.min(1.2, b.speed / 255);
      if (r.burn >= 1) {
        r.burn -= 1;
        st.inv.fuel--;
        r.fuelUsed++;
        UI.setInv(st.inv);
      }
    }
    if (r.pursuit) {
      S.horde.x = Math.min(S.horde.x + r.hordeV * dt, b.x - 245);
      autoBolt(b.x - S.horde.x);
      const gap = b.x - S.horde.x;
      if (stop.phase === 'parked' || stop.phase === 'leaving') stopChase(gap);
      else if (moving && gap > SHAKE_OFF) {
        clearPursuit();
        UI.toast('甩掉尸群了<small>后面的路上看不见它们了。</small>', 'zombie', 2.6);
      } else {
        // one scale for the meter whether parked or driving: it reads the same gap, so stopping never makes it jump
        UI.setChase(chaseMargin(gap), moving ? '正在甩开尸群' : undefined);
      }
    }
    UI.setVstat(st.inv.fuel, st.warmth);
    UI.setRouteControls();
  }

  // the horde is shaken off once it falls this far behind a moving bus; the chase meter uses the same scale
  // whether the bus is moving or parked, so stopping never makes it jump
  const SHAKE_OFF = 2450, CAMP_NOTICE = 1500;
  const chaseMargin = (gap) => clamp((gap - roadSite().catchGap) / (SHAKE_OFF - roadSite().catchGap), 0, 1);

  // the rear crossbow looks after itself: once the horde closes in on the bus it drops the one in front
  function autoBolt(gap) {
    // as soon as the horde is in bow range (the same range as aiming by hand) the rear bow shoots on its own
    if (!st.built.crossbow || S.horde.show < 0.05 || gap > BOLT_RANGE) return;
    if (st.road.bolts < 1) {
      if (!st.road.emptySaid) { st.road.emptySaid = true; UI.toast('车尾弩没箭了<small>停车后点「生命」里的自动弩补箭（木板 1、废铁 1 补 4 支）。</small>', 'crossbow', 3.4, 'warn'); }
      return;
    }
    // a zombie climbing onto the rear of the bus comes first: the bow keeps its next shot for that one
    if (!G.boltReady('rear') || YW.VehicleDefense.hint()?.direction === 'rear') return;
    const lead = S.horde.list?.filter((z) => !S.horde.down.has(z)).sort((a, b) => b.dx - a.dx)[0];
    if (!lead || !G.launchBolt([S.horde.x + lead.dx, W.GROUND + 6 + lead.dy - 44], 'rear')) return;
    S.horde.down.set(lead, S.t);
    S.horde.x -= 110;
    sfx('boltHit');
    if (!st.road.autoBoltSaid) {
      st.road.autoBoltSaid = true;
      UI.toast('车尾弩自动开火<small>射倒了冲在最前面的僵尸。弩箭用完要回营地补。</small>', 'crossbow', 2.6);
    }
  }

  function clearPursuit() {
    st.road.pursuit = false;
    st.road.hordeV = 0;
    S.horde.goalShow = 0;
    UI.show(['chase'], false);
    hideHold();
  }

  function raiseRoadNoise(spot) {
    const r = st.road;
    // Campsites are on the sheltered side of the road. Those caches can also be reached on foot.
    if (!spot.noisy || r.pursuit || r.stop.place === 'camp') return;
    const site = roadSite();
    const seconds = stopWindow(site);
    r.pursuit = true;
    r.hordeV = site.hordeSpeed;
    r.boardingWave = false;
    S.horde.down = new Map();
    S.horde.x = S.bus.x - site.catchGap - seconds * site.hordeSpeed;
    S.horde.goalShow = 1;
    UI.show(['chase'], true);
    showHold();
    sfx('alert');
    UI.toast('响声引来了尸群<small>还可搜索一会儿，留出回车的时间。</small>', 'zombie', 3.6, 'warn');
  }

  /* ================= roadside searches ================= */
  const roadSite = () => D.SITES[st.road.stop?.siteId || today().site];
  function stopAssistance(site) {
    if (site.id === 'roadBridge' && st.life.bridge.rescue === 'saved') {
      return { seconds: 6, line: '老孟指了个隐蔽的停车位，多出 6 秒搜刮时间。' };
    }
    if (site.id === 'roadSeawall' && st.life.coast.signal === 'repaired') {
      const seconds = D.RULES.tideWindowBonus;
      return { seconds, line: `港湾已提前派人引开尸群，多出 ${seconds} 秒搜刮时间。` };
    }
    return null;
  }
  const stopWindow = (site) => site.safeSeconds + (stopAssistance(site)?.seconds || 0);
  // bus centre relative to the station, so the station stays visible (wide sites park further back)
  const parkOffset = () => Art.SITES[S.site.id]?.park ?? -330;
  const WALK_SPEED = 175;            // matches walkTo() outside

  G.dayTwoPlan = function () {
    const { inv, built } = st;
    const filter = D.PRODUCTION.purify;
    const reservedWater = inv.water + (built.purifier && hasMats(filter.cost) ? filter.out.water : 0);
    if (reservedWater < D.NIGHT.water + 1 || inv.food + inv.veg + inv.meal < D.NIGHT.food) {
      return { id: 'shelves', text: '食水储备吃紧，先去入口拿水和罐头。' };
    }
    if (inv.fuel <= D.RULES.dayTwoFuel + 2) {
      return { id: 'loading', text: '预计够吃一晚，先去装卸区补油，顺带拿电线和废铁。' };
    }
    if (!built.lamp && !hasMats(R_BY_ID.lamp.cost)) {
      return { id: 'loading', text: '装卸区有电线和废铁，带回营地就能装车厢暖灯。' };
    }
    if ((built.garden && inv.seed < 2) || (built.purifier && inv.cloth < 2)) {
      return { id: 'supply', text: '食水和燃油够用，后仓的种子和滤料能补上下一批生产。' };
    }
    return { id: 'loading', text: '食水已备好，可去装卸区补油和车厢建材。' };
  };

  function spawnSite() {
    const b = S.bus;
    const site = roadSite();
    const camp = CAMP_BY_ID[today().camp];
    const width = Art.SITES[site.id].w || 300;
    S.site = { id: site.id, x: b.x + (st.day === 1 ? 2900 : 2300) + width * 0.45, state: 0 };
    // a proper stretch of road between the day's stop and the camp (about twenty seconds at cruising speed):
    // long enough to shake off a horde from the stop before the camp comes up
    S.routeCamp = { id: camp.id, x: S.site.x + Math.max(1050, width / 2 + 720) + 3800, state: st.life.salvaged[camp.id] ? 1 : 0 };
    st.road.campPark = S.routeCamp.x - campParkOffset(camp.id);
    S.field = null;
    st.road.stop = {
      siteId: site.id, phase: 'approach', spots: {}, bag: {}, active: null, abort: false, leaving: false,
      caught: false, banked: {}, lost: {}, warned: false, stopped: false,
    };
    for (const sp of site.spots) st.road.stop.spots[sp.id] = { done: false, progress: 0 };
    UI.toast(`前方：<b>${site.name}</b><small>${today().intro}</small>`, today().icon, 3);
  }

  function spotX(id) { return S.site.x + Art.SITES[S.site.id].spots[id]; }
  function busDoorWorld() { return S.bus.x + BUS.door + 34; }
  const secs = (d) => Math.max(1, Math.round(d / WALK_SPEED + 0.5));

  /* chapters 4–5: the day's stop is a district on a top-down map (js/district.js) instead of one roadside site */
  function enterDistrict() {
    const stop = st.road.stop, r = st.road, site = roadSite(), day = today();
    stop.phase = 'district';
    stop.stopped = true;
    YW.Cabin.close();
    UI.clearBubble();
    let boltSaid = false;
    YW.District.open(site.id, {
      day: st.day, site, ambush: day.ambush, ambushDanger: day.ambushDanger, tough: day.tough,
      doneMap: (st.life.districtDone ||= {}),
      bank(loot, id) {
        for (const [k, n] of Object.entries(loot)) { st.inv[k] = (st.inv[k] || 0) + n; stop.banked[k] = (stop.banked[k] || 0) + n; }
        st.life.districtDone[`${st.day}:${id}`] = true;
        UI.setInv(st.inv); UI.setVstat(st.inv.fuel, st.warmth);
        persist();
      },
      hurt() { if (!G.damageBus('body')) G.loseHealth(10, '尸群扑上了车，生命 −10。'); },
      bolt() {
        if (!st.built.crossbow || r.bolts < 2) return false;
        r.bolts--;
        sfx('crossbow');
        if (!boltSaid) { boltSaid = true; UI.toast('车尾弩自动开火<small>压住了追来的尸群。弩箭用完要回营地补。</small>', 'crossbow', 2.6); }
        return true;
      },
      done(found) {
        stop.phase = 'done';
        S.bus.running = true; S.bus.speed = 60;
        const got = Object.keys(found).length ? UI.lootText(found) : '什么都没拿';
        UI.caption('开出片区。', `这一片带走了：${got}`, 3.2);
        persist(); sync();
      },
    });
  }

  async function offerStop() {
    const stop = st.road.stop;
    const site = roadSite();
    if (today().chapter.id >= 4 && YW.District?.has(site.id)) { enterDistrict(); return; }
    const seconds = stopWindow(site);
    stop.phase = 'offer';
    YW.Clock.paused = true; // reading the offer never costs safety (doc §19.6)
    UI.clearBubble();
    const doorAt = S.site.x + parkOffset() + BUS.door + 34;
    const plan = today().plan ? G.dayTwoPlan() : null;
    const spots = site.spots.map((sp) => `
      <div${plan?.id === sp.id ? ' class="recommended"' : ''}><span class="k">${sp.noisy ? '有响声' : sp.kind}</span><b>${sp.name}</b><span class="loot">${UI.lootText(sp.loot)}</span>
      <span class="t">${sp.dur} 秒 + 往返约 ${secs(Math.abs(spotX(sp.id) - doorAt)) * 2} 秒</span></div>`).join('');
    const fuelLeft = st.inv.fuel;
    const body = `
      <p>${site.desc} ${stopAssistance(site)?.line || ''}</p>
      ${plan ? `<p class="road-plan"><b>按当前库存</b>　${plan.text}</p>` : ''}
      <div class="site-spots">${spots}</div>
      <div class="risk">
        <div>听到响声后，尸群靠近约需<b>${seconds} 秒</b></div>
        <div>车上燃油<b>${fuelLeft} 升</b>开车时会慢慢消耗</div>
      </div>
      <p>停稳后可以步行去前面的营地。离开前把找到的物资带回车上。</p>`;
    const go = await UI.ask(`前方：${site.name}`, body, [{ label: '经过', value: false }, { label: '停车搜刮', value: true, cls: 'primary' }], 'offer');
    YW.Clock.paused = false;
    if (!go) {
      stop.phase = 'passed';
      UI.caption('没有停车。', `燃油还剩 ${st.inv.fuel} 升。`, 2.6);
      return;
    }
    beginPark('site', S.site.x + parkOffset());
    // frame bus + station, and lift the street above the stop strip so the hero stays visible outside
    // wide sites: centre on bus + site together and zoom out until both fit (1120 = road view width)
    const half = (Art.SITES[S.site.id]?.w || 300) / 2, park = parkOffset();
    const span = half - (park + BUS.rear) + 80;
    tween(st.road, { camShift: Math.max(220, (half + BUS.rear - park) / 2 + 110), camLift: -64, camZ: Math.min(1, 1120 / span) }, 2.4, Ease.inOutSine);
  }

  function campParkOffset(id) { return id === 'campHarbor' ? 640 : 407; }

  function beginPark(place, target, reverse = false) {
    const stop = st.road.stop;
    stop.resumePhase = place === 'shoulder' ? stop.phase : 'done';
    stop.place = place;
    stop.rooms = stop.area = stop.roadside = null;   // rooms belong to this parking place
    stop.phase = 'braking';
    stop.target = reverse ? target : Math.max(S.bus.x, target);
    stop.inspecting = false;
    stop.leaving = stop.caught = stop.closeCall = stop.warned = stop.warnedWarn = false;
    if (place !== 'site') {
      const r = st.road;
      tween(r, { camShift: place === 'camp' ? 135 : 65, camLift: 10, camZ: 0.83 }, 1.2, Ease.inOutSine);
    }
  }

  G.routeControl = function () {
    const r = st?.road, stop = r?.stop;
    if (st?.phase !== 'road' || r.ending || !stop || st.fieldTrip || stop.inside || stop.leaving || stop.phase === 'offer') return null;
    const supply = CAMP_BY_ID[today().camp];
    if (stop.phase === 'braking') return { label: '正在靠边停车', detail: '', disabled: true };
    if (stop.phase === 'parked') return stop.place === 'camp' && r.pursuit
      ? { label: '尸群追来了 · 开车走', detail: '甩开它们再回来扎营', disabled: st.busy || !!stop.active }
      : {
        label: stop.place === 'camp' ? (canNightDrive() ? '扎营 / 连夜赶路' : '在这里扎营') : '继续开车',
        detail: stop.place === 'camp' ? supply.name : '也可下车步行',
        disabled: st.busy || !!stop.active,
      };
    if (!cruising(stop)) return null;
    // near the camp the button offers it; otherwise pull over anywhere (also with a horde behind: it keeps coming)
    if (stop.phase !== 'approach' && !r.campGo && Math.abs(S.bus.x - r.campPark) < CAMP_NOTICE)
      return { label: '到营地停车', detail: supply.name, disabled: st.busy };
    return { label: '靠边停车', detail: stop.phase === 'approach' ? roadSite().name : supply.name, disabled: st.busy };
  };

  G.routeAction = function () {
    const control = G.routeControl();
    if (!control || control.disabled || nearInputLocked()) return;
    if (st.road.stop.phase === 'parked') { G.stopLeave(); return; }
    YW.Cabin.close();
    if (control.label === '到营地停车') {
      const r = st.road;
      r.campGo = true;
      if (S.bus.x >= r.campPark - 510) beginPark('camp', r.campPark, S.bus.x > r.campPark);
      return;
    }
    beginPark('shoulder', Math.min(st.road.campPark, S.bus.x + Math.max(60, S.bus.speed * 0.94)));
  };

  function stopDrive() {
    const stop = st.road.stop, b = S.bus;
    if (stop.phase === 'offer') return;
    if (stop.phase === 'braking') {
      const d = stop.target - b.x;
      if (d < -1.5) {   // backing up to a camp we drove past
        b.speed = -Math.min(420, Math.sqrt(2 * 90 * -d) + 25);
        if (-d < 4) { b.x = stop.target; b.speed = 0; parkArrive(); }
        return;
      }
      b.speed = Math.min(Math.max(b.speed, 40), Math.sqrt(2 * 75 * Math.max(0, d)));
      if (d < 1.5) { b.x = stop.target; b.speed = 0; parkArrive(); }
      return;
    }
    b.speed = 0;
  }

  function parkArrive() {
    const stop = st.road.stop, b = S.bus;
    stop.phase = 'parked';
    S.field = stop.place === 'camp' ? Roadside.createArea(today().camp, st.road.campPark, st.life) : null;
    if (stop.place === 'shoulder') shoulderRooms(stop);
    b.shake = 0.5;
    b.running = false;
    b.head = 0;
    if (stop.place === 'site') stop.stopped = true;
    if (st.road.pursuit) showHold();
    // pulled in at the camp on purpose and nothing chasing: camp straight away (熄灯过夜 and the camp jobs appear)
    if (stop.place === 'camp' && !st.road.pursuit) {
      st.busy = true; st.road.ending = true;
      UI.setRouteControls();
      ending();
      return;
    }
    renderStop();
    UI.caption(stop.place === 'camp' ? `到了${CAMP_BY_ID[today().camp].short}。` : '车停稳了。',
      stop.place === 'camp' ? '这里还可以下车走走。准备好了再扎营。' : stop.place === 'shoulder' ? '路边有能进去翻找的地方，进去后可以在几处之间来回。' : '下车步行，找好物资再回车。', 3.1);
  }

  /* 拖住尸群: once per stop, +10 seconds for an ad or 火种 */
  function showHold() {
    const stop = st.road.stop;
    if (stop.held || !st.road.pursuit) return;
    UI.el.holdBtn.innerHTML = `${YW.Monet.icon('video')}<span>拖住尸群<small>+10 秒</small></span>`;
    UI.show('holdBtn', true);
    UI.el.holdBtn.onclick = G.holdHorde;
  }
  function hideHold() { UI.show('holdBtn', false); }
  G.holdHorde = async function () {
    const stop = st.road && st.road.stop;
    if (!stop || !st.road.pursuit || stop.phase !== 'parked' || stop.held || stop.leaving) return;
    YW.Clock.paused = true;
    const pick = await YW.Monet.offer('holdHorde', { title: '拖住尸群', icon: 'video', desc: '把车上的旧闹钟拧响扔到路对面，尸群会被引开 <b>10 秒</b>。每次停车一次。' });
    YW.Clock.paused = false;
    if (!pick || stop.phase !== 'parked') return;
    stop.held = true;
    hideHold();
    S.horde.x -= roadSite().hordeSpeed * 10;
    stop.warned = stop.warnedWarn = false;
    sfx('alert', 1.6);
    UI.toast('闹钟在路对面响起<small>尸群转向了声音，多出 10 秒。</small>', 'clock', 2.6);
  };

  function heroOut() { return hero().space === 'world'; }
  function walkBackSecs() {
    if (!heroOut()) return 0;
    return secs(Math.abs(hero().x - busDoorWorld())) + 1;
  }

  function renderStop() {
    const stop = st.road.stop;
    const show = (stop.place === 'site' || stop.place === 'shoulder' || stop.inspecting) && !st.fieldTrip && !stop.inside;
    UI.show('stopx', show);
    UI.show('inv', !show);
    if (!show) return;
    const site = stop.place === 'shoulder' ? { id: 'shoulder', name: stop.roadside.name } : roadSite();
    const recommended = today().plan && stop.place === 'site' ? G.dayTwoPlan().id : null;
    const v = {
      site,
      spots: roomsOf(stop).map(({ spot: sp }) => Object.assign({}, sp, stop.spots[sp.id], { active: stop.active === sp.id, recommended: sp.id === recommended })),
      bag: stop.bag, busy: !!stop.active, leaving: stop.leaving || stop.phase === 'leaving',
      heroOut: heroOut(), walkBack: walkBackSecs(),
      camping: stop.place === 'camp',
    };
    UI.renderStop(v, { go: (id) => G.stopGo(id), abort: () => G.stopAbort(), leave: () => G.stopLeave(), board: () => G.stopReturn() });
  }

  function stopChase(gap) {
    const stop = st.road.stop;
    const site = roadSite();
    const left = (gap - site.catchGap) / Math.max(1, st.road.hordeV || site.hordeSpeed);
    const forced = left <= site.dangerSeconds ? 'danger' : left <= site.warnSeconds ? 'warn' : 'safe';
    const label = left > 0 ? `还能停约 ${Math.ceil(left)} 秒` : '追上来了！';
    const stt = UI.setChase(chaseMargin(gap), label, forced);
    // 豆包 hears them well before you see them
    if (dogHelps() && !stop.dogWarned && left > 0 && left <= site.warnSeconds + 6) {
      stop.dogWarned = true;
      sfx('bark');
      UI.toast('豆包冲着车后狂叫<small>尸群往这边来了，还有一会儿，但别走太远。</small>', 'dog', 2.8, 'warn');
    }
    if (forced === 'warn' && !stop.warnedWarn) { stop.warnedWarn = true; UI.toast('尸群越来越近了<small>还在外面的话，想想要不要收手。</small>', 'zombie', 2.6); }
    if (forced === 'danger' && !stop.warned) {
      stop.warned = true;
      if (stop.inside) UI.toast('尸群快到车边了<small>现在回车还能带走背包里的物资。</small>', 'zombie', 2.6, 'warn');
      else UI.bubble(heroOut() ? '它们来了！得回车上了！' : '它们来了，该走了。', heroHead, 2.6);
    }
    if (stop.phase === 'parked' && left <= 0 && !stop.leaving) caught();
    else if (stop.leaving && left <= 0) stop.closeCall = true;
    // keep the "walk back" estimate fresh while the hero moves
    if (stop.phase === 'parked' && heroOut() && !st.fieldTrip) {
      const wb = walkBackSecs();
      if (wb !== stop.lastWb) { stop.lastWb = wb; renderStop(); }
    }
    return stt;
  }

  /* search one spot; loot goes into the backpack, not the bus */
  async function searchOutside(spot, status, stop) {
    const h = hero();
    await tween(h, { y: W.BASE + 12 }, 0.36, Ease.inOutSine);
    const startedAt = YW.Clock.t;
    h.state = 'interact';
    h.dir = spotX(spot.id) < h.x ? -1 : 1;
    h.reach = { x: 20, y: -35, amount: 0 };
    sfx('open');
    try {
      while (!stop.abort && status.progress < 1) {
        await wait(0.06);
        if (stop.abort) break;
        status.progress = clamp((YW.Clock.t - startedAt) / spot.dur, 0, 1);
        h.reach.amount = Math.min(1, status.progress * 5);
        UI.stopProgress(spot.id, status.progress);
      }
      return !stop.abort;
    } finally {
      h.reach = null;
      h.state = 'idle';
      await tween(h, { y: W.WALK }, 0.28, Ease.inOutSine);
    }
  }

  /* ---------- connected rooms: once inside, move between them through doors; never along the road ---------- */
  // where small finds stand in a room, and which close-up prop shows each kind
  const EXTRA_PLACES = [[25, 79], [86, 79], [36, 80]];
  const EXTRA_PROP = { crate: ['crate', 12], bag: ['box', 10], tools: ['box', 10], drum: ['drum', 14], can: ['tin', 9], ration: ['tin', 8],
    waterJug: ['box', 10], basket: ['box', 10], reel: ['box', 10], boards: ['lumber', 10], medical: ['box', 10], roll: ['box', 9],
    seedbox: ['tin', 8], creel: ['box', 10], dryBag: ['box', 10], parts: ['tin', 9] };
  const ROADSIDE = [
    { id: 'roadsideWreck', name: '路边废车和小店', rooms: [
      { id: 'rsWreck', name: '抛锚的车', kind: '快速', dur: 5, loot: { fuel: 3, water: 1, cloth: 1 } },
      { id: 'rsShack', name: '路边小店', kind: '深入', dur: 7, loot: { food: 2, scrap: 1, wire: 1 } }] },
    { id: 'roadsideFarm', name: '田边农舍', rooms: [
      { id: 'rsField', name: '田边农具棚', kind: '建材', dur: 6, loot: { wood: 2, seed: 2 } },
      { id: 'rsKitchen', name: '农舍厨房', kind: '食水', dur: 6, loot: { food: 2, water: 1 } }] },
  ];
  function extrasFor(area, index, count) {
    // spread the area's four finds over the rooms
    const per = area.points.filter((_, i) => i % count === index);
    return per.slice(0, 2).map((point, i) => {
      const [prop, height] = EXTRA_PROP[point.type] || ['box', 10];
      const [x, y] = EXTRA_PLACES[i];
      return { key: point.id, name: point.name, prop, place: [x, y, height], seconds: Math.round((point.seconds + 0.6) * 10) / 10, done: !!point.result, point };
    });
  }
  function siteRooms(stop) {
    if (stop.rooms) return stop.rooms;
    const site = roadSite(), area = Roadside.createArea(site.id, 0, st.life);
    stop.area = area;
    return (stop.rooms = site.spots.map((spot, i) => ({ id: spot.id, scene: spot.id, spot, extras: extrasFor(area, i, site.spots.length) })));
  }
  function shoulderRooms(stop) {
    if (stop.rooms) return stop.rooms;
    const place = ROADSIDE[(st.day + Math.floor(S.bus.x / 4000)) % ROADSIDE.length];
    const area = Roadside.createArea(`${place.id}-${st.day}`, 0, st.life);
    const done = (st.life.roadsideDone ||= {});
    stop.roadside = place;
    stop.area = area;
    stop.rooms = place.rooms.map((spot, i) => ({ id: spot.id, scene: spot.id, spot, shoulder: true, extras: extrasFor(area, i, place.rooms.length) }));
    for (const { spot } of stop.rooms) stop.spots[spot.id] = { done: !!done[`${st.day}:${spot.id}`], progress: 0 };
    return stop.rooms;
  }
  const roomsOf = (stop) => stop.place === 'shoulder' ? shoulderRooms(stop) : siteRooms(stop);
  const roomX = (stop, room) => room.shoulder ? S.bus.x + BUS.door + 150 : spotX(room.id);

  G.stopGo = async function (id) {
    const stop = st.road && st.road.stop;
    if (!stop || stop.phase !== 'parked' || stop.place === 'camp' || stop.active || stop.leaving || st.fieldTrip || st.busy || nearInputLocked()) return;
    const rooms = roomsOf(stop);
    let index = rooms.findIndex((room) => room.id === id);
    if (index < 0 || stop.spots[id].done && rooms.every((room) => stop.spots[room.id].done && room.extras.every((x) => x.done))) return;
    stop.inspecting = true;
    stop.active = id; stop.abort = false; stop.stopped = true;
    renderStop();
    const h = hero();
    if (h.space === 'bus') { h.state = 'idle'; h.pack = true; h.dir = -1; }
    let entered = false;
    try {
      // the one walk outside: from the bus to the door
      await toWorld(roomX(stop, rooms[index]));
      if (stop.abort) return;
      h.state = 'walk'; h.dir = 1;
      if (id === 'office') { if (!(S.site.state & 2)) sfx('hammer'); S.site.state |= 2; }
      sfx('door');
      entered = true;
      await tween(h, { alpha: 0, y: W.WALK - 10, scale: 0.92 }, 0.34);
      h.state = 'idle';
      stop.inside = true;
      renderStop();
      let from = null;
      for (;;) {
        const next = await visitRoom(stop, rooms, index, from);
        if (!next || stop.abort) break;
        [index, from] = next;
        stop.active = rooms[index].id;
      }
    } finally {
      YW.Scav.closeRoad();
      stop.inside = false;
      if (entered) {
        h.dir = -1;
        h.state = 'walk';
        await tween(h, { alpha: 1, y: W.WALK, scale: 1 }, 0.3);
        h.state = 'idle';
      }
      stop.active = null; stop.abort = false;
      if (stop.phase === 'parked') renderStop();
    }
    if (!stop.caught && !stop.saidBag && Object.keys(stop.bag).length) {
      stop.saidBag = true;
      UI.toast('东西在背包里<small>回到车上才算真正到手。</small>', 'stack', 3);
    }
  };

  // one room: its main container, its small finds and the doors; resolves [next room, entered from] or null to go out
  function visitRoom(stop, rooms, index, from) {
    const room = rooms[index], spot = room.spot, ss = stop.spots[spot.id];
    const doors = [];
    if (index > 0) doors.push({ side: 'left', label: rooms[index - 1].spot.name, to: index - 1 });
    if (index < rooms.length - 1) doors.push({ side: 'right', label: rooms[index + 1].spot.name, to: index + 1 });
    return new Promise((resolve) => {
      let settled = false, searching = false, cancel = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const open = (enter) => YW.Scav.openRoad({
        id: room.scene, duration: spot.dur, bag: stop.bag, enterFrom: enter, mainDone: ss.done,
        extras: room.extras, doors, backLabel: room.shoulder ? '回到路边' : '返回站外',
        onSearch: () => search(),
        onAbort: () => { if (searching) cancel = true; else stop.abort = true; },
        onBoard: G.stopReturn,
        onExtra: (x) => {
          const loot = Roadside.finish(stop.area, x.point);
          if (loot) bank(loot);
          return loot;
        },
        onDoor: (door) => finish([door.to, door.side === 'left' ? 'right' : 'left']),
      });
      const bank = (loot) => {
        for (const k in loot) stop.bag[k] = (stop.bag[k] || 0) + loot[k];
        const items = Object.values(stop.bag).reduce((a, n) => a + n, 0);
        hero().bag = Math.min(1, 0.35 + items / 18);
      };
      async function search() {
        searching = true; cancel = false;
        raiseRoadNoise(spot);
        let startedAt = YW.Clock.t;
        // from chapter 2 on a walker may wander in halfway through a search (the search clock stops while you fight)
        let ambushAt = Math.random() < (today().ambush || 0) * (D.WEAPONS[st.weapon]?.quiet || 1) ? 0.3 + Math.random() * 0.35 : 2;
        const rescue = spot.id === 'boathouse' && !st.companion;   // 第三章: the cornered dog
        if (rescue) { ambushAt = 0.3; YW.Scav.roadDog?.('cower'); }
        let growled = false;
        while (!stop.abort && !cancel && ss.progress < 1) {
          await wait(0.06);
          if (stop.abort || cancel) break;
          // 豆包 smells it first: a growl a moment before the walker comes in, and it holds it back a little
          if (!growled && !rescue && dogHelps() && ambushAt < 2 && ss.progress >= ambushAt - 0.14) {
            growled = true;
            sfx('bark');
            UI.toast('豆包冲着门口低吼<small>有东西要进来了，准备好。</small>', 'dog', 2.2, 'warn');
          }
          if (ss.progress >= ambushAt) {
            ambushAt = 2;
            const fightStart = YW.Clock.t;
            const outcome = await YW.Scav.roadIntrude((today().ambushDanger || 0.5) * (dogHelps() && !rescue ? 0.55 : 1), { tough: !rescue && Math.random() < (today().tough || 0), rescue,
              onWon: rescue ? () => joinDog('rescued') : null, cancelled: () => stop.abort || cancel });
            startedAt += YW.Clock.t - fightStart;
            if (rescue) joinDog('fled');
            if (outcome === 'fled') { stop.abort = true; break; }
          }
          ss.progress = clamp((YW.Clock.t - startedAt) / spot.dur, 0, 1);
          YW.Scav.roadProgress(ss.progress);
        }
        searching = false;
        if (stop.abort) { ss.progress = 0; finish(null); return; }
        if (cancel) {
          // gave up on this one: the room stays, the container can be tried again
          ss.progress = 0;
          UI.toast(`放弃了${spot.name}`, 'clock', 1.6);
          open(null);
          return;
        }
        ss.done = true; ss.progress = 1;
        if (room.shoulder) st.life.roadsideDone[`${st.day}:${spot.id}`] = true;
        else S.site.state |= 1 << index;
        bank(spot.loot);
        sfx('loot');
        YW.Scav.roadLoot(spot.loot);
        const fetched = dogHelps() ? dogFetch(spot) : null;   // 豆包 brings back one more thing (when fed)
        if (fetched) { bank(fetched); YW.Scav.roadDog?.('fetch', fetched); }
      }
      open(from);
      (async () => { while (!settled) { await wait(0.05); if (stop.abort && !searching) finish(null); } })();
    });
  }

  /* ---------------- 豆包, the companion dog (chapter 3, doc §32) ---------------- */
  function dogFetch(spot) {
    const keys = Object.keys(spot.loot);
    const n = YW.Monet.owned('dogbed') ? 2 : 1, out = {};
    for (let i = 0; i < n; i++) {
      const k = keys[Math.floor(Math.random() * keys.length)];
      out[k] = (out[k] || 0) + (k === 'fuel' ? 3 : 1);
    }
    return out;
  }
  /* 豆包 asks to come along: the player decides. Company, an extra find each search and an early warning when
     zombies come — for a can and a bottle of water every night out of the bus's own stock. */
  const DOG_FOOD = { food: 1, water: 1 };
  async function joinDog(how) {
    if (st.companion || st.said.dogDeclined || st.dogAsking) return;
    st.dogAsking = true;
    const intro = {
      rescued: '小狗缩在你脚边，蹭了蹭你的腿。红围巾上缝着「豆包」两个字。',
      fled: '你冲出船屋，那只系红围巾的小狗也跟着跑了出来，一直跟到车门口。',
      followed: '一只系着红围巾的小狗一路跟着车，跑到了营地，蹲在车门外看着你。',
    }[how] || '一只系着红围巾的小狗蹲在车门外看着你。';
    YW.Clock.hold();
    let take;
    try {
      take = await UI.ask('收留豆包吗？', `<p>${intro}</p>
        <div class="risk">
          <div>陪着你<b>家的温度每晚 +4</b>夜里守在车边，有它在车里就不冷清</div>
          <div>帮你找东西<b>每次搜刮多叼回一样</b>它会去闻一圈，叼回同一处的物资</div>
          <div>提前报警<b>僵尸来前先叫</b>搜刮时僵尸要闯进来，它会先低吼、拖住僵尸；尸群靠近时也会更早冲着车后叫</div>
          <div>要养它<b>每晚 罐头 1、净水 1</b>从车上的口粮里出；不够时它会饿着，第二天就没力气帮忙</div>
        </div>`, [{ label: '不带它', value: false }, { label: '收留豆包', value: true, cls: 'primary' }], 'offer');
    } finally { YW.Clock.release(); st.dogAsking = false; }
    if (!take) {
      st.said.dogDeclined = true;
      UI.toast('豆包没有跟上来<small>它在路边坐了一会儿，转身跑回了码头。</small>', 'dog', 3.2);
      return;
    }
    if (st.companion) return;
    st.companion = 'dog';
    S.dog.space = hero().space; S.dog.x = hero().x - 30; S.dog.y = hero().y;
    sfx('bark');
    const lines = {
      rescued: ['豆包加入了！', '小狗蹭了蹭你的腿。它脖子上的红围巾上缝着「豆包」两个字。'],
      fled: ['豆包跟上来了', '你跑出船屋时，那只小狗也跟着冲了出来，一路跳上了车。'],
      followed: ['豆包加入了', '一只系着红围巾的小狗一路跟着车，跑到了营地。'],
    }[how] || ['豆包加入了', ''];
    if (how === 'rescued') YW.Scav.roadDog?.('join');
    UI.toast(`<b>${lines[0]}</b><small>${lines[1]}<br>每晚要喂它罐头 1、净水 1。吃饱了它就帮你找东西、提前报警。</small>`, 'dog', 5);
  }
  G.joinDog = joinDog;
  // the dog eats after the people: a can and a bottle if the bus has them, otherwise it goes hungry
  // (no extra finds, no early warning tomorrow, and no warmth tonight)
  function feedDog() {
    if (!st.companion) return null;
    const fed = hasMats(DOG_FOOD);
    if (fed) for (const [k, n] of Object.entries(DOG_FOOD)) st.inv[k] -= n;
    st.life.dogHungry = !fed;
    return fed;
  }
  const dogHelps = () => st.companion === 'dog' && !st.life.dogHungry;
  G.dogHelps = () => !!st && dogHelps();

  G.stopAbort = function () {
    const stop = st.road && st.road.stop;
    if (stop && stop.active) stop.abort = true;
  };
  async function settleHero() {
    const stop = st.road.stop;
    if (st.fieldTrip) await stopNearbyMovement(st.fieldTrip);
    if (stop.active) { stop.abort = true; while (stop.active) await wait(0.05); }
  }

  /* walk back, put the backpack in the bus, drive away */
  G.stopLeave = async function () {
    const stop = st.road && st.road.stop;
    if (st.phase !== 'road' || !stop || stop.phase !== 'parked' || stop.leaving || st.busy || YW.Clock.paused) return;
    let drive = false;
    if (stop.place === 'camp' && st.road.pursuit) {
      // no camping with the horde at the door: get going, come back once it is shaken off
      YW.Cabin.close();
      stop.leaving = true;
      hideHold();
      renderStop();
      await settleHero();
      if (stop.caught) return;
      await boardAndBank(BUS.slots.driver - 22);
      if (stop.caught) return;
      st.road.campGo = false;
      st.road.passedAsked = false;
      driveOff(true);
      return;
    }
    if (stop.place === 'camp' && canNightDrive()) {
      const pick = await campChoice(true);
      if (!pick || st.road?.stop !== stop || stop.phase !== 'parked' || stop.leaving) return;
      drive = pick === 'drive';
    }
    YW.Cabin.close();
    stop.leaving = true;
    hideHold();
    renderStop();
    await settleHero();
    if (stop.caught) return;
    await boardAndBank(stop.place === 'camp' ? BUS.slots.idle : BUS.slots.driver - 22);
    if (stop.caught) return;
    if (stop.place === 'camp' && drive) {
      st.fieldTrip = null;
      await nightDrive(true);
    } else if (stop.place === 'camp') {
      st.fieldTrip = null;
      st.busy = true;
      st.road.ending = true;
      UI.setRouteControls();
      await ending();
    } else driveOff(!!stop.closeCall);
  };

  /* ---------- camping is a choice: stop for the night, or drive on through it ---------- */
  const NIGHT_DRIVE_HP = 10;
  // story nights (the floodgate, the harbour) and the very last day still need the stop
  function canNightDrive() {
    const day = today();
    return !!D.dayDef(st.day + 1) && !['gate', 'arrival'].includes(day.nightEvent);
  }
  function campChoice(parked) {
    const camp = CAMP_BY_ID[today().camp];
    const event = { rescue: '今晚桥头有人求救，赶路就顾不上了。', signal: '今晚可以在这里接通海堤信标，赶路就错过了。' }[today().nightEvent] || '';
    const body = `
      <p>${parked ? '车停在' : '前面就是'}${camp.name}。可以停下来扎营过夜，也可以连夜赶路。</p>
      <div class="risk">
        <div>扎营过夜<b>睡一觉</b>生命慢慢恢复，还能搜营地的补给</div>
        <div>连夜赶路<b>生命 −${NIGHT_DRIVE_HP}</b>夜里照常吃喝，半路靠边方便一次，天亮时已在下一段路上</div>
      </div>
      ${event ? `<p class="stopline">${event}</p>` : ''}`;
    const buttons = parked ? [{ label: '再看看', value: null }] : [];
    buttons.push({ label: '连夜赶路', value: 'drive' }, { label: parked ? '扎营过夜' : '去营地停车', value: 'camp', cls: 'primary' });
    return UI.ask(parked ? `在${camp.short}过夜？` : `前方：${camp.name}`, body, buttons, 'offer');
  }
  // the camp is offered, not imposed: the bus keeps driving and the route button turns into 「到营地停车」.
  // Story nights (the floodgate, the harbour) still need the stop, so the bus pulls in by itself then.
  function offerCamp() {
    const r = st.road, camp = CAMP_BY_ID[today().camp];
    r.campAsked = true;
    if (!canNightDrive()) {
      r.campGo = true;
      UI.toast(`前方：${camp.name}<small>今晚必须在这里停：${today().nightEvent === 'gate' ? '要守到水闸打开' : '这是最后一晚'}。</small>`, 'house', 3.6);
      return;
    }
    UI.toast(`前方：${camp.name}<small>想在这里过夜就点上方「到营地停车」；不停也行，接着往前开。</small>`, 'house', 4.2);
    UI.setRouteControls();
  }

  // drove past the camp without stopping: back up to it, or make it a night drive
  async function passedCamp() {
    const r = st.road, camp = CAMP_BY_ID[today().camp];
    r.passedAsked = true;
    YW.Clock.paused = true;
    const night = canNightDrive();
    const pick = await UI.ask(`开过了${camp.short}`, `<p>前面没有能过夜的地方了。可以倒回${camp.name}扎营，也可以连夜赶路。</p>
      <div class="risk"><div>倒回营地<b>睡一觉</b>生命慢慢恢复，还能搜营地的补给</div>
      ${night ? `<div>连夜赶路<b>生命 −${NIGHT_DRIVE_HP}</b>天亮时已在下一段路上</div>` : ''}</div>`,
      [...(night ? [{ label: '连夜赶路', value: 'drive' }] : []), { label: '倒回营地', value: 'camp', cls: 'primary' }], 'offer');
    YW.Clock.paused = false;
    if (st.road !== r || st.phase !== 'road') return;
    if (pick === 'drive') { nightDrive(false); return; }
    r.campGo = true;
    beginPark('camp', r.campPark, true);
  }


  async function nightDrive(parked) {
    const run = st;
    st.busy = true;
    st.road.ending = true;
    YW.Cabin.close();
    YW.SurvivalUI.close();
    UI.setRouteControls();
    if (Survival.fatalCold(st) && await coatDialog(true) !== 'sleep') {
      // too cold to push on without a coat: pull into the camp after all
      st.busy = false;
      st.road.ending = false;
      if (parked) { st.road.stop.leaving = false; renderStop(); }
      else {
        st.road.campGo = true;
        if (S.bus.x > st.road.campPark + 50) beginPark('camp', st.road.campPark, true);   // already past it: back up
      }
      refreshLife();
      return;
    }
    if (run !== st) return;
    if (today().nightEvent === 'rescue') st.life.bridge.rescue = 'bypassed';
    // nobody drives all night without one stop on the shoulder: the day's toilet happens there
    const pulledOver = Survival.relieve(st);
    const report = Survival.settle(st, Survival.freezing(st.day), { sleep: false });
    if (!report) { st.busy = false; return; }
    // no sleep: none of the night's rest, and a tired body on top (it comes back after the next night in camp)
    const h = st.survival;
    report.hpChange -= Survival.hurt(st, NIGHT_DRIVE_HP, true);
    report.harms.push('一夜没睡');
    const before = st.warmth;
    const dogFed = feedDog();
    const dog = dogFed ? 4 + (YW.Monet.owned('dogbed') ? 6 : 0) : 0;
    const change = (report.ration === 'meal' ? D.NIGHT.warmMeal : 0) + dog -
      D.NIGHT.shortfall * (Number(!report.ration) + Number(!report.drink));
    st.warmth = clamp(st.warmth + change, 0, 100);
    st.life.night = { ...report, dog, dogFed, change: st.warmth - before, drove: true, pulledOver };
    if (report.death || !h.hp) { runLost(report.death || '连夜赶路，体力耗尽了。'); return; }
    if (Object.keys(report.lost).length) {
      UI.toast(`新鲜食物变质了<small>${UI.lootText(report.lost)}已丢弃。装上冰箱可保鲜。</small>`, 'fridge', 4.5, 'warn');
    }
    const chapter = today().chapter.id;
    const checkpoint = morningCheckpoint();
    if (!st.m2Preview) YW.Save.save(checkpoint.state);
    st = checkpoint.state;
    S.bus.cargo = st.inv;
    if (checkpoint.delivered) UI.toast(`${st.survival.crew}提前放好了补给<small>净水 +1、罐头 +1</small>`, 'radio', 3.4);
    const reserve = Math.max(0, D.RULES.dayTwoFuel - st.inv.fuel);
    if (reserve > 0) {
      st.inv.fuel += reserve;
      UI.toast(`备用油壶 <b>+${reserve} 升</b><small>够开到下一站。</small>`, 'fuel', 3.4);
    }
    st.phase = 'road';
    st.road = freshRoad(st.morning.bolts);
    st.road.nightDrive = true;
    delete st.said.safe;
    delete st.said.slow;
    UI.show(['nightBtn', 'campProduction', 'morningDeparture'], false);
    UI.setInv(st.inv);
    if (parked) {
      await toBus(BUS.slots.driver);
      S.bus.shake = 0.75;
      sfx('engineStart');
    }
    Object.assign(hero(), { state: 'drive', dir: 1, pack: false, hold: null, x: BUS.slots.driver, space: 'bus' });
    const speed = S.bus.speed;
    startRoad();
    if (!parked) S.bus.speed = Math.max(speed, 35);   // never stopped: keep rolling
    tween(st.road, { camShift: 0, camLift: 0, camZ: 1 }, 1.2, Ease.inOutSine);
    st.busy = false;
    persist();
    UI.caption(`第${dayName(st.day)}天 · 连夜赶路`, (st.life.night.pulledOver ? '半夜靠边方便了一次。' : '') + nightSummary('昨晚'), 4);
    if (today().chapter.id !== chapter) setTimeout(() => chapterCard(today().chapter), 4200);
  }

  G.stopReturn = async function () {
    const stop = st.road.stop;
    if (st.phase !== 'road' || stop?.phase !== 'parked' || stop.leaving || (stop.active && !stop.inside) || st.busy || nearInputLocked()) return;
    stop.leaving = true;
    YW.Cabin.close();
    await settleHero();
    if (stop.caught) return;
    await boardAndBank(BUS.slots.idle);
    st.fieldTrip = null;
    stop.inspecting = false;
    stop.leaving = false;
    renderStop();
    refreshLife();
  };

  async function boardAndBank(slot = BUS.slots.driver - 22) {
    const stop = st.road.stop, h = hero();
    await toBus(slot);
    // Back on board, put the backpack's contents into their places before resuming the drive.
    UI.show('stopx', false);
    UI.show('inv', true);
    await wait(0.35);
    const entries = await unloadBag(stop.bag);
    for (const [k, n] of entries) stop.banked[k] = (stop.banked[k] || 0) + n;
    stop.bag = {};
    h.bag = 0; h.pack = false;
  }

  async function unloadBag(bag) {
    const entries = Object.entries(bag);
    if (entries.length) {
      const [dx, dy] = S.busToWorld(BUS.door - 10, -40);
      const lands = entries.map(([k, n], i) => {
        if (k === 'radio') return wait(0.3 + i * 0.15).then(installRadio);
        const spot = Art.cargoSpot(S.bus, k);
        const dest = spot && S.busToWorld(...spot);
        return UI.fly(dx, dy, k, n, i * 0.15, dest).then(() => { st.inv[k] += n; UI.bumpChip(k, st.inv[k]); });
      });
      sfx('loot');
      await Promise.all(lands);
    }
    return entries;
  }

  function installRadio() {
    const b = S.bus;
    if (st.phase === 'dawn') st.morning.radio = 1;
    tween(b.decor, { radio: 1 }, 1.1, Ease.outCubic);
    const gain = Math.min(D.SITES.roadGas.radioWarmth, 100 - st.warmth);
    st.warmth += gain;
    const [x, y] = S.busToWorld(62, -110);
    UI.floatText(x, y, gain > 0 ? `家的温度 +${gain}` : '车里有歌听了', 'warmth', 1.8);
    sfx('warmth');
    UI.toast('旧收音机放上了架子<small>点收音机换台，还能收听幸存者频段。</small>', 'radio', 3.2);
  }

  /* the horde reached the bus */
  async function caught() {
    const stop = st.road.stop;
    if (stop.caught) return;
    YW.Cabin.close();
    stop.caught = true;
    stop.phase = 'leaving';
    hideHold();
    renderStop();
    S.addTrauma(0.35);
    const outside = heroOut() || stop.active || st.fieldTrip;
    await settleHero();
    let rescued = false;
    if (outside && Object.keys(stop.bag).length) {
      YW.Clock.paused = true;
      const pick = await YW.Monet.offer('rescueBag', { title: '背包要掉了！', icon: 'video', timer: 6,
        desc: `尸群扑上来了。死死抓住背包冲回车上，就能保住 <b>${UI.lootText(stop.bag)}</b>。`, decline: '扔下背包' });
      YW.Clock.paused = false;
      rescued = !!pick;
    }
    if (rescued) {
      UI.caption('抱紧背包，冲！', '', 2);
      hideHold();
      await boardAndBank();
      hero().pack = false;
      driveOff(true);
      return;
    }
    if (outside && Object.keys(stop.bag).length) {
      stop.lost = stop.bag; stop.bag = {};
      if (st.fieldTrip) st.fieldTrip.bag = stop.bag;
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
    st.fieldTrip = null;
    // leaving a camp (the horde got there too): it is offered again once the horde is shaken off
    if (stop.place === 'camp') { st.road.campGo = false; st.road.passedAsked = false; }
    stop.phase = stop.resumePhase;
    stop.leaving = stop.caught = false;
    S.field = null;
    h.state = 'drive'; h.x = BUS.slots.driver; h.dir = 1; h.pack = false;
    b.shake = 1.2; S.addTrauma(0.25);
    sfx('engineStart');
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('smoke', ex, ey, 8, { speed: 80, angle: Math.PI, spread: 1, size: 10, grow: 30, life: 1.3, color: '#5a5650', alpha: 0.7 });
    b.speed = Math.max(b.speed, 60);
    b.running = true;
    if (st.road.pursuit) st.road.hordeV = 135;
    tween(st.road, { camShift: 0, camLift: 0, camZ: 1 }, 2.6, Ease.inOutSine);
    UI.show('stopx', false);
    UI.show('inv', true);
    // what did this stop change? (doc §9.6 重新启程后能看见这次冒险改善了什么)
    const got = stop.banked;
    const lines = [];
    if (got.fuel) lines.push(`油箱多了 ${got.fuel} 升，明天能多走一段路`);
    if (got.radio) lines.push('车里有了一台会唱歌的收音机');
    if (got.food) lines.push(`多了 ${got.food} 个罐头`);
    if (got.water) lines.push(`多了 ${got.water} 份净水`);
    if (got.seed || got.cloth) lines.push('拿到了下次种植和净水的材料');
    if (got.scrap || got.wire) lines.push('零件够再修点东西了');
    if (!lines.length && Object.keys(got).length) lines.push(`带回 ${UI.lootText(got)}`);
    later(1.2, () => {
      if (lines.length) UI.caption(fled ? '惊险，但带回来了。' : '带着东西，继续上路。', lines.slice(0, 2).join('；') + '。', 4);
      else UI.caption(fled ? '什么也没带回来。' : '空手离开。', fled ? '下次早点收手。' : '至少，车还在。', 3.2);
    });
  }

  /* ---------------- explore the shoulder on foot ---------------- */
  function routeFootArea() {
    const site = roadSite(), camp = CAMP_BY_ID[today().camp];
    const main = Roadside.createArea(site.id, S.site.x + parkOffset(), st.life);
    const farther = Roadside.createArea(camp.id, st.road.campPark, st.life);
    return Roadside.connect(main, farther, {
      site: { name: site.short, x: S.site.x - 72 },
      camp: { name: camp.short, x: S.routeCamp.x - 85 },
    });
  }

  const nearInputLocked = () => YW.Clock.paused || !!document.querySelector('#modals .veil');
  const nearbyRoad = () => st.phase === 'road' && st.road.stop?.phase === 'parked' &&
    !st.road.stop.active && !st.road.stop.leaving;
  G.canExploreNearby = () => !!st && !!S.field && !st.busy && !st.fieldTrip && !st.sheet &&
    !YW.Scav.open && !nearInputLocked() && (sheltering() || nearbyRoad());
  G.nearbyReturnSeconds = walkBackSecs;

  G.exploreNearby = async function (id) {
    if (!G.canExploreNearby()) return;
    YW.Cabin.close();
    YW.SurvivalUI.close();
    UI.hideCaption();
    const road = nearbyRoad();
    const trip = st.fieldTrip = {
      area: S.field, road, stage: 'exit', bag: road ? st.road.stop.bag : {},
      point: null, pending: id, progress: 0, destination: 0, exit: null,
    };
    hero().pack = true;
    if (!st.said.nearby) {
      st.said.nearby = true;
      UI.toast('车边也能找补给<small>点路面走动，点散落的物资拿取或翻找。</small>', 'stack', 3.6);
    }
    if (!heroOut()) {
      trip.exit = toWorld(busDoorWorld());
      await trip.exit;
      trip.exit = null;
    }
    if (st.fieldTrip !== trip || trip.stage === 'return') return;
    trip.stage = 'idle';
    const pending = trip.pending;
    if (pending) G.searchNearby(pending);
  };

  function walkNearby(trip, destination, point = null) {
    trip.destination = clamp(destination, trip.area.min, trip.area.max);
    trip.point = point;
    trip.progress = 0;
    trip.stage = 'walk';
    hero().reach = null;
  }

  G.searchNearby = function (id) {
    const trip = st.fieldTrip;
    if (!trip || trip.stage === 'return' || nearInputLocked()) return;
    const point = trip.area.points.find((p) => p.id === id);
    if (!point || point.result || point === trip.point) return;
    if (trip.stage === 'exit') { trip.pending = id; return; }
    walkNearby(trip, point.x + (hero().x < point.x ? -27 : 27), point);
  };

  G.walkRoute = function (id) {
    const trip = st.fieldTrip, target = trip?.area.waypoints?.[id];
    if (!target || !['idle', 'walk', 'search'].includes(trip.stage) || nearInputLocked()) return;
    walkNearby(trip, target.x);
  };

  G.inspectRoadSite = async function () {
    const trip = st.fieldTrip;
    if (!trip?.area.waypoints || trip.stage === 'return' || nearInputLocked()) return;
    await stopNearbyMovement(trip);
    if (st.fieldTrip !== trip || st.road.stop.phase !== 'parked' || st.road.stop.leaving) return;
    st.fieldTrip = null;
    st.road.stop.inspecting = true;
    renderStop();
  };

  function stopNearbyMovement(trip) {
    trip.stage = 'return';
    trip.point = null;
    hero().reach = null;
    if (!trip.exit) hero().state = 'idle';
    return trip.exit;
  }

  G.returnNearby = async function () {
    const trip = st.fieldTrip;
    if (!trip || trip.stage === 'return' || nearInputLocked()) return;
    if (trip.road) { await G.stopReturn(); return; }
    await stopNearbyMovement(trip);
    await toBus(BUS.slots.idle);
    const entries = await unloadBag(trip.bag);
    hero().bag = 0;
    hero().pack = false;
    st.fieldTrip = null;
    refreshLife();
    if (entries.length) UI.toast(`物资已放回车里<small>${UI.lootText(trip.bag)}</small>`, 'stack', 3);
  };

  function updateNearby(dt) {
    const trip = st.fieldTrip;
    if (!trip) return;
    const h = hero();
    if (trip.stage === 'walk') {
      const delta = trip.destination - h.x;
      const ground = trip.point?.y ?? W.WALK;
      const depth = ground - h.y;
      const distance = Math.hypot(delta, depth);
      h.state = distance > 150 ? 'run' : 'walk';
      if (delta) h.dir = Math.sign(delta);
      const step = (h.state === 'run' ? 285 : WALK_SPEED) * dt;
      if (distance > step) {
        h.x += delta * step / distance;
        h.y += depth * step / distance;
        return;
      }
      h.x = trip.destination;
      h.y = ground;
      h.state = 'idle';
      trip.stage = trip.point ? 'search' : 'idle';
      if (!trip.point) return;
      h.dir = trip.point.x < h.x ? -1 : 1;
      h.state = 'interact';
      h.reach = { x: 17, y: -Math.max(9, trip.point.height - 7), amount: 0 };
      sfx('open');
    } else if (trip.stage === 'search') {
      const point = trip.point;
      trip.progress = Math.min(1, trip.progress + dt / point.seconds);
      h.reach.amount = Math.min(1, trip.progress * 5);
      if (trip.progress < 1) return;
      const loot = Roadside.finish(trip.area, point);
      h.state = 'idle';
      h.reach = null;
      trip.stage = 'idle';
      trip.point = null;
      if (!loot) {
        sfx('thunk', 0.8);
        UI.floatText(point.x, point.y - 60, '空的', '', 1.25);
        return;
      }
      for (const [key, count] of Object.entries(loot)) trip.bag[key] = (trip.bag[key] || 0) + count;
      h.bag = Math.min(1, 0.35 + Object.values(trip.bag).reduce((sum, count) => sum + count, 0) / 18);
      const icon = Object.keys(loot)[0];
      S.burst('dust', point.x, point.y - 22, 6, { speed: 54, size: 4, life: 0.5, grow: 8, color: '#d9bd8a', alpha: 0.7 });
      sfx('loot');
      const gained = Object.entries(loot).map(([key, count]) => `${D.MAT[key].name} +${count}`).join(' · ');
      UI.floatText(point.x, point.y - 50, gained, 'warmth', 1.4);
      UI.toast(`${point.name} · 放进背包<small>${UI.lootText(loot)}</small>`, icon, 2.1);
    }
  }

  /* ---------------- M2: growing, cooking and the first night ---------------- */
  function placeCampSupply() {
    const { id } = campSupply();
    S.site = { id, x: S.routeCamp?.id === id ? S.routeCamp.x : S.bus.x + campParkOffset(id), state: st.life.salvaged[id] ? 1 : 0 };
    S.routeCamp = null;
    if ((id === 'campBeacon' && st.life.coast.signal === 'repaired') ||
        (id === 'campFloodgate' && st.life.bridge.gate === 'opened')) S.site.state |= 2;
    S.field = Roadside.createArea(id, S.bus.x, st.life);
  }

  async function visitCampSupply(site, onOpen) {
    const h = hero();
    h.pack = true;
    await toWorld(site.x - 54);
    h.state = 'walk';
    await tween(h, { y: W.BASE + 5 }, 0.42, Ease.inOutSine);
    Object.assign(h, { state: 'interact', dir: 1, reach: { x: 16, y: -45, amount: 0 } });
    await tween(h.reach, { amount: 1 }, 0.25);
    sfx('open');
    onOpen?.();
    h.bag = 0.9;
    await tween(h.reach, { amount: 0 }, 0.32, Ease.inOutSine);
    h.reach = null;
    h.state = 'walk';
    await tween(h, { y: W.WALK }, 0.42, Ease.inOutSine);
    await toBus(BUS.slots.idle);
    h.pack = false; h.bag = 0;
  }

  G.searchCampSupply = async function () {
    if (!sheltering() || st.busy || st.fieldTrip || YW.Clock.paused) return false;
    const supply = campSupply(), site = S.site;
    if (site?.id !== supply.id || st.life.salvaged[supply.id]) return false;
    if (st.sheet) G.closeBuild();
    YW.Cabin.close();
    st.busy = true;
    refreshLife();
    UI.caption(`去${supply.name}找建材。`, '', 2.5, 'above-bus');
    await visitCampSupply(site, () => { site.state |= 1; });

    const [x, y] = S.busToWorld(BUS.door - 10, -37);
    const entries = Object.entries(supply.loot);
    sfx('loot');
    await Promise.all(entries.map(([key, count], i) => {
      const cargo = Art.cargoSpot(S.bus, key);
      return UI.fly(x, y, key, count, i * 0.1, cargo && S.busToWorld(...cargo));
    }));
    for (const [key, count] of entries) {
      st.inv[key] += count;
      UI.bumpChip(key, st.inv[key]);
    }
    if (supply.id === 'campMaintenance' && !S.bus.decor.radio) installRadio();
    st.life.salvaged[supply.id] = true;
    st.busy = false;
    refreshLife();
    UI.toast(`${supply.name}的建材已放回车里<small>${UI.lootText(supply.loot)}</small>`, 'wrench', 4);
    return true;
  };

  function collectRain() {
    if (!st.built.barrel || st.road.rainGot || S.look.rain <= 0.6) return;
    st.road.rainGot = true;
    st.inv.rain += D.RULES.rainGain;
    refreshLife();
    UI.bumpChip('rain', st.inv.rain);
    const [x, y] = S.busToWorld(BUS.slots.barrel, BUS.roof - 90);
    UI.floatText(x, y, `雨水 +${D.RULES.rainGain}`, '', 1.8);
    UI.toast(`雨水 <b>+${D.RULES.rainGain}</b><small>可以浇菜或净化，净化后才能喝。</small>`, 'rain', 3.2);
  }

  G.openCampStation = async function (id) {
    if ((!sheltering() && !(st.phase === 'prep' && id === 'garden')) || st.busy || YW.Clock.paused ||
        st.sheet || !CAMP_FIXTURES.includes(id) || document.querySelector('#modals .veil')) return;
    const recipe = R_BY_ID[id];
    if (!st.built[id]) {
      if (!hasMats(recipe.cost)) {
        await G.enterCabin();
        await G.openBuild(['garden', 'barrel'].includes(id) ? 'vehicle' : 'cabin');
        UI.revealBuildCard(id);
        await showRecipeSources(id);
        return;
      }
      const costs = Object.entries(recipe.cost);
      const required = costs.map(([key, count]) => `${D.MAT[key].name} ${count}`).join('、');
      const buttons = [{ label: '返回营地', value: 'back' }, { label: '安装', value: 'build', cls: 'primary' }];
      const choice = await UI.ask(recipe.name, `<p>安装需要 <b>${required}</b>。</p>`, buttons);
      if (choice === 'build') {
        await G.build(id);
        if (id === 'garden' && st.built.garden && !st.life.crop.planted) sow();
      }
      return;
    }
    if (id === 'garden') {
      G.plantAction();
    } else if (id === 'barrel') {
      G.lifeAction(id);
    } else {
      await G.enterCabin();
      YW.Cabin.selectStation(id);
    }
  };

  function lifeStocks() {
    UI.chips.rain.hidden = !(st.built.barrel || st.built.garden || st.built.purifier || st.inv.rain > 0);
    S.bus.barrelLevel = clamp(st.inv.rain / D.RULES.rainGain, 0, 1);
    S.bus.wasteLevel = st.survival.waste;
    S.bus.clothing = st.survival.clothing;
    hero().outfit = st.survival.clothing.worn;
    hero().quilt = st.survival.coat;
    S.bus.storedQuilt = st.survival.quiltOwned && !st.survival.coat;
    if (sheltering()) {
      UI.el.nightBtn.disabled = st.busy;
      UI.setCampProduction(st);
      UI.setJourney(st);
      UI.setCampSupply(campSupply(), st.life.salvaged, st.busy);
      UI.setWorkbench(st, D.nextWeapon(today().chapter.id, st.weapon));
    }
  }

  /* ---------------- camp workbench: weapons (doc §32) ---------------- */
  G.craftWeapon = async function (id = D.nextWeapon(today().chapter.id, st.weapon)) {
    const W = D.WEAPONS[id];
    if (!sheltering() || st.busy || st.weapon === id || !W) return;
    if (!hasMats(W.cost)) {
      // short of parts: say what is missing, and offer to have it made right now
      const miss = Object.entries(W.cost).filter(([k, n]) => (st.inv[k] || 0) < n).map(([k, n]) => `${D.MAT[k].name} ${st.inv[k] || 0}/${n}`).join('、');
      const pick = await YW.Monet.offer(`${id}Now`, { title: `现在就造好${W.name}`, icon: 'video',
        desc: `还差 ${miss}。${W.desc}${Object.keys(W.cost).some((k) => k.endsWith('part') && (st.inv[k] || 0) < W.cost[k]) ? `<br>${W.where || ''}` : ''}`,
        decline: Object.keys(W.cost).some((k) => k.endsWith('part') && (st.inv[k] || 0) < W.cost[k]) ? '自己去找零件' : '自己去找材料' });
      if (!pick) return;
    } else {
      for (const k in W.cost) st.inv[k] -= W.cost[k];
    }
    st.weapon = id;
    hero().weapon = id;
    sfx('hammer'); setTimeout(() => sfx('finish'), 300);
    UI.setInv(st.inv);
    UI.toast(`造好了一把<b>${W.name}</b><small>${W.desc}</small>`, Object.keys(W.cost).find((k) => k.endsWith('part')) || 'gunpart', 3.6);
    refreshLife();
  };

  // chapter packs (山口补给箱, 湖边补给箱): delivered once the bus is in that chapter and parked
  const CHAPTER_PACKS = [
    { chapter: 2, sku: 'ch2pack', take: () => YW.Monet.takeCh2pack(), line: '第二章的路上会有僵尸闯进停靠点，手枪站在原地就能把它们打退。' },
    { chapter: 3, sku: 'ch3pack', take: () => YW.Monet.takeCh3pack(), line: '猎弩没有声音，一箭就能射退大块头，停靠点也更少招来僵尸。' },
    { chapter: 4, sku: 'ch4pack', take: () => YW.Monet.takeCh4pack(), line: '今晚要守住车头和车尾。有了冲锋枪，扑向车头的僵尸会被自动打退。' },
  ];
  function applyCh2pack() {
    if (!st || st.m2Preview || !sheltering()) return;
    for (const P of CHAPTER_PACKS) {
      if (today().chapter.id < P.chapter) continue;
      const pack = P.take();
      if (!pack) continue;
      for (const k in pack) st.inv[k] = (st.inv[k] || 0) + pack[k];
      UI.setInv(st.inv);
      const name = YW.Monet.PRODUCTS.find((x) => x.sku === P.sku).name;
      UI.toast(`${name}已装车<small>${UI.lootText(pack)}</small>`, YW.Monet.icon(P.sku), 3.6);
    }
    refreshLife();
  }
  YW.Monet.onChange(() => applyCh2pack());

  function refreshLife() {
    if (st.phase === 'prep') sync();
    else {
      lifeStocks();
      UI.setInv(st.inv);
      UI.setVstat(st.inv.fuel, st.warmth);
      persist();
    }
  }

  G.canUseLife = function () {
    return !!st && G.canEnterCabin() && !st.sheet && !YW.Clock.paused && !YW.Scav.open &&
      hero().space === 'bus' && !YW.Cabin.acting() && !document.querySelector('#modals .veil');
  };
  G.canTendGarden = () => st.built.garden && G.canUseLife();

  G.seedAction = async function () {
    if (st.busy || YW.Clock.paused || st.sheet || YW.Scav.open || document.querySelector('#modals .veil')) return;
    if (!st.inv.seed) { UI.toast('没有种子<small>路边小花圃和幸存者广播有补给。</small>', 'seed', 2.6); return; }
    if (!st.built.garden) {
      if (st.phase === 'prep' || sheltering()) await G.openCampStation('garden');
      else UI.toast('停车后安装车顶菜园再播种', 'garden', 2.6);
      return;
    }
    if (hero().space !== 'bus' && st.phase === 'prep') await G.enterCabin();
    if (!G.canTendGarden()) return;
    if (st.life.crop.planted) {
      UI.toast(st.life.crop.growth >= 1 ? '直接点车顶的生菜收获' : '菜箱已经播种<small>点车顶查看或浇水。</small>', 'sprout', 2.4);
      return;
    }
    G.plantAction();
  }

  function projectCrop() {
    const crop = st.life.crop;
    Object.assign(S.bus.plants, {
      planted: crop.planted, growth: crop.growth, thirsty: crop.planted && !crop.wateredBy, wet: S.look.rain,
    });
  }

  function waterSource() {
    return st.inv.rain > 0 ? 'rain' : st.inv.water > 0 ? 'water' : null;
  }

  function coatReserve() {
    const supply = sheltering() ? campSupply() : null;
    return supply?.coatReserve && supply.id === S.site?.id ? supply : null;
  }

  function introduceCold() {
    const freezing = Survival.freezing(st.day);
    if (st.said.coatHint || st.survival.coat || !coatReserve() || Survival.climateMode(st) === 'heat' ||
        !(freezing || Survival.freezing(st.day + 1))) return;
    st.said.coatHint = true;
    const hint = st.survival.quiltOwned ? '行李里有一件棉衣，过夜前记得穿上。' : '点营地的「制作棉衣」。缺的布料可以从防寒布包取。';
    UI.toast(`${freezing ? '今晚' : '明晚'}要降温<small>${hint}</small>`, 'cloth', 4.5, 'warn');
  }

  async function wearQuilt(wear, atMachine = false) {
    const atWardrobe = !atMachine && st.built.wardrobe;
    await toBus(atWardrobe ? CABIN_PLACES.wardrobe[0] : CABIN_PLACES.table[0]);
    hero().dir = atWardrobe ? -1 : CABIN_PLACES.table[1];
    await G.playCabinPose('showCoat', 1.4);
    st.survival.coat = wear;
    if (wear) Survival.heal(st, 'cold');
    G.setCabinPose(null);
  }

  async function coatDialog(riskyNight) {
    const owned = st.survival.quiltOwned;
    const used = Math.min(st.inv.cloth, COAT_CLOTH);
    const missing = COAT_CLOTH - used;
    const reserve = missing ? coatReserve() : null;
    const buttons = [{ label: riskyNight ? '返回营地' : '稍后再做', value: 'back' }];
    if (riskyNight) buttons.push({ label: '仍要过夜', value: 'sleep', cls: 'ghost danger' });
    if (riskyNight && Survival.hasClimatePower(st)) {
      buttons.push({ label: '开暖风过夜', value: 'heat', cls: 'primary' });
    }
    if (owned) buttons.push({ label: '穿上已有的棉衣', value: 'wear', cls: 'primary' });
    else if (!missing || reserve) {
      buttons.push({ label: missing ? '取布料并制作' : '制作并穿上', value: 'make', cls: 'primary' });
    }
    const sourcing = reserve
      ? `${reserve.name}的防寒布包可以补齐缺的 <b>${missing} 份布料</b>。取回后会直接用来缝棉衣。`
      : missing ? `还差 <b>${missing} 份布料</b>。可在补给点搜刮布料，从第二晚的公路养护棚起也有防寒布包。`
        : '做好后会立即穿上，抵御接下来夜里的寒冷。';
    const warning = riskyNight
      ? `<p class="coat-warning">已经连续挨冻 ${st.survival.cold} 晚。继续过夜会因失温死亡。</p>`
      : '';
    const choice = await UI.ask(riskyNight ? '今晚有失温危险' : '制作棉衣', `
      ${warning}${owned ? '<p>随车行李里有一件做好的保暖棉衣。</p>' : `<p><b>便携缝纫机 · 布料 ${st.inv.cloth} / ${COAT_CLOTH} 份</b></p><p>${sourcing}</p>`}`, buttons, 'coat-dialog');
    if (choice === 'heat') {
      st.survival.power.mode = 'heat';
      Survival.heal(st, 'cold');
      return 'sleep';
    }
    if (choice === 'wear') {
      await wearQuilt(true);
      return choice;
    }
    if (choice !== 'make') return choice;
    if (reserve) {
      YW.Cabin.close();
      UI.caption(`去${reserve.short}拿防寒布料。`, `防寒布包里还有缺的 ${missing} 份。`, 3, 'above-bus');
      await visitCampSupply(S.site);
    }
    await toBus(CABIN_PLACES.table[0]);
    hero().dir = CABIN_PLACES.table[1];
    await G.playCabinPose('sew', 3.4, { table: st.built.table });
    st.inv.cloth -= used;
    st.survival.quiltOwned = true;
    await wearQuilt(true, true);
    st.survival.cold = 0;
    sfx('finish');
    const extra = reserve ? `<small>防寒布包补了 ${missing} 份布料。</small>` : '';
    UI.toast(`棉衣做好了，已穿上${extra}`, 'quilt', 3.8);
    return choice;
  }

  G.storeQuilt = async function () {
    if (!G.canUseLife() || !st.built.wardrobe || !st.survival.coat || !G.lifeInfo().parked) return;
    st.busy = true;
    await wearQuilt(false);
    st.busy = false;
    refreshLife();
  };

  G.openCoat = async function () {
    if (!G.canUseLife() || !canBuildHere() || st.survival.coat || st.survival.daily.settled) return;
    YW.SurvivalUI.close();
    st.busy = true;
    refreshLife();
    try { await coatDialog(false); } finally {
      st.busy = false;
      refreshLife();
    }
  };

  G.openClimate = async function () {
    if (!G.canUseLife() || !canBuildHere() || !st.built.ac || YW.Cabin.acting()) return;
    YW.SurvivalUI.close();
    const run = st, power = st.survival.power;
    const charge = Math.floor(power.charge);
    const forecast = Survival.freezing(st.day) ? '今晚降温' : Survival.hot(st.day) ? '今晚闷热' : '今晚气温平稳';
    const powered = Survival.hasClimatePower(st);
    const current = POWER.labels[Survival.climateMode(st)];
    const buttons = [{ label: '返回', value: null }];
    let detail = `暖风能防止失温。闷热的夜里，冷风让休息多恢复 ${POWER.coolRest} 点生命。空调过夜耗电 ${POWER.nightCost} 格。`;
    if (!st.built.battery) {
      detail = '在「建造 → 车内布置」装上生活蓄电池后，空调就能开机。';
    } else if (powered) {
      for (const mode of ['off', 'heat', 'cool']) {
        if (mode !== power.mode) buttons.push({ label: POWER.labels[mode], value: mode, cls: mode === 'off' ? 'ghost' : 'primary' });
      }
    } else {
      detail = `过夜需要 ${POWER.nightCost} 格电。开车后会自动充电。`;
    }
    const mode = await UI.ask('车载冷暖空调',
      `<p><b>${current} · ${forecast}</b></p><p>电量 ${charge}/${POWER.capacity} 格</p><p>${detail}</p>`, buttons, 'climate-dialog');
    if (st !== run || !mode) return;
    power.mode = mode;
    if (mode === 'heat') Survival.heal(st, 'cold');
    sfx('tick');
    refreshLife();
  };

  G.lifeInfo = function () {
    const h = st.survival;
    const bows = mountedBows();
    const boltCapacity = 8 + 4 * bows.length;
    return {
      parked: canBuildHere(),   // prep yard, camp, dawn, or any stop with the bus standing still
      freezing: Survival.freezing(st.day),
      nextCold: !Survival.freezing(st.day) && Survival.freezing(st.day + 1),
      hasFood: !!Survival.food(st),
      hasRadio: S.bus.decor.radio >= 0.6,
      waterSource: waterSource(),
      canCoat: !h.coat && (h.quiltOwned || st.inv.cloth >= COAT_CLOTH || !!coatReserve()),
      bows, boltCapacity,
      canBolts: !!bows.length && st.road.bolts < boltCapacity && hasMats(BOLT_COST),
    };
  };

  const dryWeather = () => S.look.rain <= 0.01;
  const canHandleClothes = () => G.canUseLife() && canBuildHere();
  const clothingPose = (id, garment, seconds) =>
    animate(seconds, (_, progress) => G.setCabinPose(id, progress, { garment }), Ease.linear);

  G.rackStatus = function () {
    const pieces = Object.values(st.survival.clothing.pieces);
    if (pieces.some((piece) => piece.state === 'dry')) return '已干 · 收衣';
    const hanging = pieces.find((piece) => piece.state === 'hanging');
    if (!dryWeather()) return hanging ? '下雨 · 暂停晾晒' : '晾衣架 · 等雨停';
    if (hanging) return `晾晒 ${Math.floor(hanging.dry * 100)}%`;
    return pieces.some((piece) => piece.state === 'wet') ? '晾湿衣' : '晾衣架';
  };

  G.changeClothing = async function (id) {
    const clothing = st?.survival.clothing;
    if (!canHandleClothes() || !st.built.wardrobe || id === clothing.worn || clothing.pieces[id]?.state !== 'clean') return;
    st.busy = true;
    refreshLife();
    try {
      await toBus(BUS.slots.wardrobe + 17);
      hero().dir = -1;
      sfx('open');
      await clothingPose('dress', id, 1.2);
      Survival.takeOff(clothing);
      clothing.worn = id;
      sfx('finish');
      UI.toast(`换上了${CLOTHES.items[id].name}`, 'wardrobe', 2.4);
    } finally {
      G.setCabinPose(null);
      st.busy = false;
      refreshLife();
    }
  };

  /* laundry has no menu: there is only ever one sensible thing to do with the clothes that were taken off.
     洗衣盆 washes every dirty piece; 晾衣架 hangs what is washed, or takes down what is dry (or wet, in the rain). */
  G.openLaundry = async function (rack = false) {
    if (!canHandleClothes() || YW.Cabin.acting()) return;
    const fixture = rack ? 'dryrack' : 'shower';
    if (!st.built[fixture]) {
      await G.openBuild('cabin');
      UI.revealBuildCard(fixture);
      return;
    }
    YW.SurvivalUI.close();
    const clothing = st.survival.clothing;
    const pieces = Object.entries(clothing.pieces).filter(([id]) => id !== clothing.worn);
    const of = (...states) => pieces.filter(([, p]) => states.includes(p.state)).map(([id]) => id);
    const names = (ids) => ids.map((id) => CLOTHES.items[id].name).join('、');
    if (!rack) {
      const dirty = of('dirty');
      if (!dirty.length) { UI.toast('没有要洗的衣服', 'cloth', 2); return; }
      const source = waterSource();
      if (!source) { UI.toast('洗衣服要 1 份雨水或净水', 'water', 2.4, 'warn'); return; }
      st.busy = true; refreshLife();
      try {
        for (const id of dirty) { if (!waterSource()) break; await washPiece(id, waterSource()); }
        sfx('finish');
      } finally { G.setCabinPose(null); st.busy = false; refreshLife(); }
      return;
    }
    const dry = of('dry'), wet = of('wet'), hanging = of('hanging');
    let job;
    if (dry.length) job = { ids: dry, to: 'clean', say: `${names(dry)}晾干了，收进衣柜` };
    else if (wet.length && dryWeather()) job = { ids: wet, to: 'hanging', say: `${names(wet)}挂上晾衣架了<small>晴天晾干后会提醒你收。</small>` };
    else if (wet.length) { UI.toast('外面在下雨<small>洗好的衣服先放着，雨停再晾。</small>', 'rain', 2.4); return; }
    else if (hanging.length) {
      const p = clothing.pieces[hanging[0]];
      UI.toast(`${names(hanging)}正在晾 · ${Math.floor(p.dry * 100)}%<small>${dryWeather() ? '干了会提醒你收。' : '下雨了，晾晒暂停。'}</small>`, 'dryrack', 2.4);
      return;
    } else { UI.toast('没有要晾的衣服<small>脏衣服先在洗衣盆洗好。</small>', 'dryrack', 2.4); return; }
    st.busy = true; refreshLife();
    try {
      YW.Cabin.close();
      await toRoof(BUS.slots.dryrack - 30);
      hero().dir = 1;
      sfx('open');
      for (const id of job.ids) {
        await clothingPose('hang', id, 0.9);
        Object.assign(clothing.pieces[id], { state: job.to, dry: 0 });
      }
      UI.toast(job.say, job.to === 'clean' ? 'wardrobe' : 'dryrack', 2.8);
      G.setCabinPose(null);
      await toBus(BUS.slots.idle);
      sfx('finish');
    } finally { G.setCabinPose(null); st.busy = false; refreshLife(); }
  };

  async function washPiece(id, source = waterSource()) {
    const piece = st.survival.clothing.pieces[id], name = CLOTHES.items[id].name;
    await toBus(BUS.slots.shower + 25);
    hero().dir = -1;
    sfx('water');
    await clothingPose('wash', id, 1.8);
    st.inv[source]--;
    Survival.addWaste(st);
    Object.assign(piece, { state: 'wet', dry: 0 });
    UI.toast(`${name}洗好了<small>${st.built.dryrack ? '雨停时可到车顶晾晒。' : '装好车顶晾衣架就能晾干。'}</small>`, 'cloth', 2.8);
  }
  // right after a shower: the clothes just taken off are in the basin — wash them now?
  // a hot meal is ready: eat it now (that is today's meal), or keep it for tonight / tomorrow
  G.offerMeal = async function () {
    if (!st || st.survival.daily.ration || st.survival.daily.settled || !(st.inv.meal > 0)) return;
    const pick = await UI.ask('热餐做好了', `<p>一碗热乎乎的饭。现在吃了就是今天的一顿饭，生命面板里的「吃饭」会记上；也可以留着，夜里自动当口粮。</p>
      <p class="stopline">吃热餐当晚家的温度 +${D.NIGHT.warmMeal}。</p>`,
      [{ label: '留着', value: false }, { label: '现在趁热吃', value: true, cls: 'primary' }], 'offer');
    if (!pick) return;
    for (let i = 0; i < 40 && document.querySelector('#modals .veil'); i++) await wait(0.05);   // let the dialog fade out
    await G.lifeAction('eat');
  };

  // right after a shower the clothes just taken off go straight into the basin and get washed (if there is water)
  G.offerWash = async function (id) {
    const piece = st.survival.clothing.pieces[id];
    if (!piece || piece.state !== 'dirty' || !canHandleClothes()) return;
    const source = waterSource();
    if (!source) { UI.toast(`换下的${CLOTHES.items[id].name}放进了洗衣盆<small>车上没有雨水或净水，有水了再点洗衣盆。</small>`, 'cloth', 3); return; }
    st.busy = true; refreshLife();
    try { await washPiece(id, source); sfx('finish'); }
    finally { G.setCabinPose(null); st.busy = false; refreshLife(); }
  };

  function updateDrying(dt) {
    if (!st.built.dryrack || !dryWeather()) return;
    for (const [id, piece] of Object.entries(st.survival.clothing.pieces)) {
      if (piece.state !== 'hanging') continue;
      piece.dry = Math.min(1, piece.dry + dt / CLOTHES.drySeconds);
      if (piece.dry < 1) continue;
      piece.state = 'dry';
      UI.toast(`${CLOTHES.items[id].name}晾干了<small>点车顶晾衣架收衣。</small>`, 'dryrack', 3.1);
      persist();
    }
  }

  async function cleanWaste() {
    YW.SurvivalUI.close();
    YW.Cabin.close();
    st.busy = true;
    refreshLife();
    const x = S.bus.x + BUS.slots.waste;
    await toWorld(x - 48);
    hero().dir = 1;
    let drained = false;
    await animate(2.65, (_, progress) => {
      G.setCabinPose('cleanWaste', progress);
      if (drained || progress < 0.62) return;
      drained = true;
      st.survival.waste = st.survival.wasteDays = 0;
      st.survival.wasteHasSewage = false;
      Survival.heal(st, 'waste');
      S.bus.wasteLevel = 0;
      S.burst('drop', x - 30, W.WALK - 9, 9, { speed: 36, size: 3, life: 0.39, color: '#a8b8a3' });
      sfx('water');
    }, Ease.linear);
    G.setCabinPose(null);
    await toBus(BUS.slots.idle);
    st.busy = false;
    UI.toast('车底污水箱已清空', 'check', 2.6);
    refreshLife();
  }

  G.lifeAction = async function (id) {
    if (id === 'coat') return G.openCoat();
    if (id === 'climate') return G.openClimate();
    if (!G.canUseLife() || st.survival.daily.settled) return;
    const h = st.survival, p = G.lifeInfo();
    if (id === 'eat' || id === 'drink') {
      const eating = id === 'eat';
      const available = eating ? !h.daily.ration && Survival.food(st) : !h.daily.drank && st.inv.water >= D.NIGHT.water;
      if (!available) return;
      YW.SurvivalUI.close();
      G.stopProjection();
      st.busy = true;
      const driving = hero().state === 'drive';
      const table = !driving && st.built.table;
      if (!driving) {
        await toBus(table ? CABIN_PLACES.table[0] : BUS.slots.idle);
        hero().dir = table ? CABIN_PLACES.table[1] : 1;
      }
      const seat = driving ? BUS.driverSeat.y - Art.driverBooster() : table ? -17 : null;
      await G.playCabinPose(id, eating ? 3.2 : 2.5, { seat, portable: !table });
      const consumed = eating ? Survival.eat(st) : Survival.drink(st);
      G.restoreCabinHero();
      st.busy = false;
      if (consumed) {
        sfx(eating ? 'warmth' : 'water');
        const key = eating ? h.daily.ration : 'water';
        UI.toast(`${D.MAT[key].name} −1 · 今日已${eating ? '用餐' : '喝水'}`, key, 2.2);
      }
    } else if (id === 'barrel' && st.built.barrel) {
      collectRain();
      UI.toast(`雨水桶 <b>${st.inv.rain}</b> 份<small>可浇菜，用净水器处理后可以饮用。</small>`, 'rain', 2.6);
      return;
    } else if (id === 'bandage' || id === 'medkit') {
      // wounds: medicine heals them all, a strip of cloth only patches up 8 points
      const medicine = id === 'medkit', cost = medicine ? { medkit: 1 } : Survival.BANDAGE;
      if (!h.marks.some((m) => m.id === 'injury') || !hasMats(cost)) return;
      YW.SurvivalUI.close();
      st.busy = true;
      for (const [key, count] of Object.entries(cost)) st.inv[key] -= count;
      UI.setInv(st.inv);
      await G.playCabinPose('sew', 1.6);   // head down, dressing the wound
      G.restoreCabinHero();
      Survival.heal(st, 'injury', medicine ? Infinity : Survival.BANDAGE_HEAL);
      st.busy = false;
      sfx('warmth');
    } else if (id === 'clean' && Survival.hasWasteTank(st.built)) {
      if (!p.parked) { UI.toast('停车后再清理车底污水箱', 'toilet', 2.2); return; }
      if (!h.waste) { UI.toast('污水箱已经清空了', 'check', 1.8); return; }
      await cleanWaste();
      return;
    } else if (id === 'bolts') {
      if (!p.parked || !p.canBolts) return;
      for (const [key, count] of Object.entries(BOLT_COST)) st.inv[key] -= count;
      const count = Math.min(4, p.boltCapacity - st.road.bolts);
      st.road.bolts += count;
      UI.toast(`共用弩箭 <b>+${count}</b>`, 'crossbow', 2.3);
      sfx('finish');
    } else if (id === 'build-toilet' || id === 'build-fridge') {
      if (!p.parked) return;
      YW.SurvivalUI.close();
      await G.openBuild('cabin');
      UI.revealBuildCard(id.slice(6));
      return;
    } else if (id === 'toilet') {
      if (!p.parked || h.daily.relieved) return;
      YW.SurvivalUI.close();
      YW.Cabin.cancelActivity();
      st.busy = true;
      refreshLife();
      if (st.built.toilet) {
        await toBus(BUS.toiletSeat.x);
        hero().dir = 1;
        await animate(2.35, (_, progress) => G.setCabinPose('toilet', progress), Ease.linear);
        Survival.relieve(st);
        G.setCabinPose(null);
        st.busy = false;
        sfx('water');
        UI.toast('已如厕<small>点车底污水箱清理。</small>', 'toilet', 2.6);
      } else {
        await toWorld(S.bus.x + 219);
        const threatened = h.outdoorDay !== st.day && (!h.outdoorDay || st.day % 2 === 1);
        h.outdoorDay = st.day;
        if (threatened) {
          YW.VehicleDefense.startOutdoor();
          return;
        }
        await G.finishOutdoorToilet(true);
        return;
      }
    } else return;
    refreshLife();
  };

  G.finishOutdoorToilet = async function (madeIt, fought = false) {
    if (madeIt) {
      if (fought) {
        const h = hero();
        h.dir = 1;
        await animate(0.34, (_, progress) => { h.attack = progress; });
        h.attack = null;
      }
      Survival.relieve(st);
      UI.toast('已在车外如厕<small>装上马桶可以在车里解决。</small>', 'toilet', 2.8);
    } else G.loseHealth(18, '如厕时撞见僵尸，生命 −18。');
    if (st.phase === 'fail') return;
    await toBus(BUS.slots.idle);
    st.busy = false;
    refreshLife();
  };

  G.setRadio = function (id) {
    if (!G.canUseLife() || !G.lifeInfo().hasRadio) return;
    const radio = st.survival.radio;
    if (id === 'power') radio.on = !radio.on;
    else {
      const station = Survival.TRACKS.find((entry) => entry.id === id);
      if (!station || (station.album && !YW.Monet.owned('roadRecord'))) return;
      radio.station = id;
      radio.on = true;
    }
    sfx('radio');
    persist();
  };

  G.answerRadio = function (id) {
    const signal = Survival.SIGNALS.find((entry) => entry.id === id);
    const h = st.survival, radio = h.radio;
    if (!signal || !G.canUseLife() || !sheltering() || !G.lifeInfo().hasRadio || !radio.on ||
        radio.station !== 'signal' || signal.day > st.day || radio.answered[id] || !hasMats(signal.cost || {})) return;
    radio.answered[id] = true;
    for (const [key, count] of Object.entries(signal.cost || {})) st.inv[key] -= count;
    for (const [key, count] of Object.entries(signal.reward || {})) st.inv[key] += count;
    if (id === 'crew') h.crew = '阿栖';
    sfx('radio');
    UI.toast(signal.reply, 'radio', 3.4);
    refreshLife();
  };

  function updateGarden(dt) {
    if (!st.built.garden) return;
    const crop = st.life.crop;
    if (crop.planted) {
      if (!crop.wateredBy && S.look.rain > 0.6) {
        crop.wateredBy = 'weather';
        UI.toast('雨水浇透了车顶的菜苗', 'sprout', 2.6);
      }
      if (crop.wateredBy && crop.growth < 1) {
        crop.growth = Math.min(1, crop.growth + dt * (1 - SEEDLING_GROWTH) / D.RULES.growSeconds);
        if (crop.growth === 1) {
          sfx('tick');
          UI.toast('车顶的生菜成熟了', 'veg', 2.6);
          persist();
        }
      }
    }
    projectCrop();
  }

  function sow() {
    if (st.inv.seed < 1) return;
    st.inv.seed--;
    st.life.crop = { planted: true, wateredBy: '', growth: SEEDLING_GROWTH };
    projectCrop();
    refreshLife();
    sfx('thunk');
  }

  G.water = function () {
    if (!G.canTendGarden()) return;
    const crop = st.life.crop;
    const source = waterSource();
    if (!crop.planted || crop.wateredBy || !source) return;
    st.inv[source]--;
    crop.wateredBy = source;
    projectCrop();
    refreshLife();
    const [x, y] = S.busToWorld(BUS.slots.garden, BUS.roof - 67);
    S.burst('drop', x, y, 14, { speed: 41, angle: Math.PI / 2, spread: 0.8, grav: 470, life: 0.43,
      size: 3, color: '#91cce8', w: 126, extra: { follow: 1 } });
    sfx('water');
  };

  G.harvest = function () {
    if (!G.canTendGarden() || st.life.crop.growth < 1) return;
    st.life.crop = emptyCrop();
    st.inv.veg += D.RULES.harvestVeg;
    st.life.harvest += D.RULES.harvestVeg;
    projectCrop();
    refreshLife();
    const [x, y] = S.busToWorld(BUS.slots.garden, BUS.roof - 50);
    S.burst('leaf', x, y, 16, { speed: 120, size: 4, life: 1.2, grav: 160,
      color: ['#8fcf6a', '#a4d27a', '#4f8c45'], w: 160, extra: { follow: 1 } });
    UI.fly(x, y, 'veg', D.RULES.harvestVeg, 0);
    sfx('harvest');
    UI.toast('收获生菜 <b>+' + D.RULES.harvestVeg + '</b><small>可以做热餐，菜箱也能再播种。</small>', 'veg', 3);
  };

  G.plantAction = function () {
    if (!G.canTendGarden()) return;
    const crop = st.life.crop;
    if (!crop.planted) sow();
    else if (crop.growth >= 1) G.harvest();
    else if (!crop.wateredBy) G.water();
  };

  function camCamp() {
    Object.assign(st.road, { camZ: 0.78, camLift: 40, camShift: 30 });
    roadCam();
  }

  function enterCamp() {
    st.phase = 'camp';
    // missed the boathouse: the dog follows the bus to the camp anyway
    if (!st.companion && today().site === 'roadDock') setTimeout(() => { if (st.phase === 'camp') joinDog('followed'); }, 1600);
    S.bus.speed = 0;
    S.horde.goalShow = 0;
    placeCampSupply();
    UI.show(['chase', 'stopx', 'morningDeparture', 'routeAction'], false);
    UI.show(['nightBtn', 'inv', 'pauseBtn', 'campProduction'], true);
    introduceCold();
    refreshLife();
    if (!st.said.careIntroduced) {
      st.said.careIntroduced = true;
      UI.toast('睡前看看身体状态<small>每天吃一顿、喝一瓶净水，还要如厕。</small>', 'heart', 4.5);
    }
    applyBigpack();          // bought on the road: unpacked at the first safe stop
    applyCh2pack();
    if (today().chapter.id >= 3) setTimeout(offerDogbed, 5200);
  }

  // first night with 豆包: it has nowhere to sleep (asked once)
  async function offerDogbed() {
    if (st.phase !== 'camp' || st.busy || st.fieldTrip || !st.companion || st.said.dogbed || YW.Monet.owned('dogbed') ||
        document.querySelector('#modals .veil')) return;
    st.said.dogbed = true;
    const p = YW.Monet.PRODUCTS.find((x) => x.sku === 'dogbed');
    const go = await UI.ask(`${YW.Monet.icon('dogbed')} ${p.name}`, `<p>豆包在车门边转了好几圈，找不到能睡的地方。</p><p class="stopline">${p.desc}</p>`,
      [{ label: '先不用', value: false }, { label: `¥${p.price} 给它一个窝`, value: true, cls: 'primary' }]);
    if (go && await YW.Monet.buy('dogbed')) { sfx('bark'); UI.toast('豆包钻进了新窝，尾巴摇个不停', 'dog', 3); }
  }

  function roadReport() {
    const stop = st.road.stop;
    return {
      siteId: roadSite().id, stopped: !!stop?.stopped, banked: stop?.banked || {}, lost: stop?.lost || {},
      fuelUsed: st.road.fuelUsed,
    };
  }

  function morningCheckpoint() {
    const morning = {
      x: S.bus.x, radio: S.bus.decor.radio > 0 ? 1 : 0,
      bolts: st.road.bolts, firstLeg: roadReport(),
    };
    const state = {
      ...st, day: st.day + 1, phase: 'dawn', busy: false, morning,
      inv: { ...st.inv }, survival: Survival.create(st.survival), road: freshRoad(morning.bolts),
    };
    Survival.newDay(state);
    const h = state.survival;
    const delivered = !!h.crew && h.delivery !== state.day;
    if (delivered) {
      h.delivery = state.day;
      state.inv.water++;
      state.inv.food++;
    }
    return { state, delivered };
  }

  function advanceToMorning({ state, delivered } = morningCheckpoint()) {
    YW.Cabin.close();
    st = state;
    S.bus.cargo = st.inv;
    enterDawn();
    if (delivered) UI.toast(`${st.survival.crew}提前放好了补给<small>净水 +1、罐头 +1</small>`, 'radio', 3.4);
  }

  function enterDawn() {
    st.phase = 'dawn';
    S.phase = 'road';
    S.follow = true;
    const b = S.bus;
    Object.assign(b, { x: st.morning.x, speed: 0, head: 0, running: false, shake: 0, nameP: 1 });
    b.decor.radio = st.morning.radio || 0;
    Object.assign(S.look, { tod: 0.19, rain: 0, flash: 0, powerCut: 0, cityness: 0, smoke: 0.13, farHorde: 0, sirens: 0,
      coast: !!D.dayDef(st.day - 1)?.chapter.coast });
    placeCampSupply();
    S.horde.x = b.x - 2500;
    S.horde.show = S.horde.goalShow = 0;
    Object.assign(hero(), { x: BUS.slots.bed + 28, y: 0, state: 'idle', dir: 1, pack: false, hold: null });
    UI.show(['nightBtn', 'chase', 'stopx'], false);
    UI.show(['morningDeparture', 'inv', 'vstat', 'pauseBtn', 'campProduction'], true);
    camCamp();
    S.snapCam();
    introduceCold();
    refreshLife();
    applyBigpack();
    applyCh2pack();
    const sub = st.life.night ? nightSummary('昨晚') : '车上的家具、作物和库存都留了下来。';
    UI.caption('天亮了。', sub, 3.6, 'above-bus');
  }

  G.departDayTwo = async function () {
    if (st?.phase !== 'dawn' || st.busy || st.fieldTrip || YW.Clock.paused || document.querySelector('#modals .veil')) return;
    YW.Cabin.close();
    // A single emergency can gets a stranded player to the next stop.
    const reserve = Math.max(0, D.RULES.dayTwoFuel - st.inv.fuel);
    if (reserve > 0) {
      st.inv.fuel += reserve;
      UI.toast(`备用油壶 <b>+${reserve} 升</b><small>够开到下一站，优先留意装卸区。</small>`, 'fuel', 3.4);
    }
    st.busy = true;
    st.phase = 'depart';
    S.phase = 'depart';
    st.road = freshRoad(st.morning.bolts);
    delete st.said.safe;
    delete st.said.slow;
    UI.show(['morningDeparture', 'campProduction'], false);
    UI.setInv(st.inv);
    await toBus(BUS.slots.driver);
    const b = S.bus;
    Object.assign(hero(), { state: 'drive', dir: 1, pack: false, hold: null });
    b.shake = 0.75;
    startRoad();
    st.busy = false;
    sfx('engineStart');
    UI.caption(`第${dayName(st.day)}天 · 上路`, today().go || '继续往西，沿途留意能补给的地方。', 3);
  };

  async function ending() {
    const b = S.bus;
    clearPursuit();
    Object.assign(b, { speed: 0, running: false, head: 0 });
    Object.assign(hero(), { state: 'idle', y: 0, pack: false, hold: null, blanket: false });
    const camp = CAMP_BY_ID[today().camp];
    UI.caption(`在${camp.short}扎营。`, '停一晚，明天再上路。', 2.9);
    const seconds = S.reduceMotion ? 0.1 : 2.2;
    tween(S.look, { rain: st.road.weather === 'evening' ? 0.78 : 0 }, seconds, Ease.inOutSine);
    await tween(S.look, { tod: 0.85 }, seconds, Ease.inOutSine);
    if (st.day === 1) {
      tween(b, { nameP: 1 }, 1.8, Ease.inOutSine);
      UI.toast('这辆车有了名字：<b>余温号</b>', 'bus', 3.4);
    }
    st.busy = false;
    enterCamp();
    camCamp();
    if (today().night) UI.caption(...today().night, 3.8, 'above-bus');
  }

  async function bridgeNight(kind) {
    const bridge = st.life.bridge;
    let withWater = false;
    if (kind === 'rescue') {
      const voice = S.bus.decor.radio > 0.6 ? '收音机里传来一个声音。' : '桥下有人挥着手电。';
      const buttons = [{ label: '先向水闸撤离', value: 'skip' }];
      if (st.inv.water > 0) buttons.push({ label: '带 1 瓶净水接应', value: 'water' });
      buttons.push({ label: '接应老孟', value: 'rescue', cls: 'primary' });
      sfx('radio');
      const choice = await UI.ask('断桥求救', `
        <p>${voice}「我叫老孟，守桥的。你们能在车边等我一会儿吗？」</p>
        <p>留在桥头就得守住车头和车尾。带一瓶净水，他能更快走到车门边。</p>`, buttons, 'bridge-choice');
      if (choice === 'skip') {
        bridge.rescue = 'bypassed';
        return;
      }
      withWater = choice === 'water';
      if (withWater) st.inv.water--;
    }
    YW.Cabin.close();
    UI.hideCaption();
    hero().state = 'idle';
    const result = await YW.Bridge.start(kind, { water: withWater, assisted: bridge.rescue === 'saved' });
    if (result.status === 'cancelled') return;
    bridge.repelled += result.hits;
    bridge.breaches += result.breaches;
    if (kind === 'rescue') {
      bridge.rescue = result.status;
      if (bridge.rescue === 'saved') {
        st.warmth = Math.min(100, st.warmth + 8);
        sfx('warmth');
        UI.toast('老孟上车了<small>他知道水闸怎么开，也知道断桥附近哪里能停车。</small>', 'wrench', 4.5);
      } else UI.toast('余温号先撤离了<small>老孟退回了工棚，车队继续往水闸走。</small>', 'radio', 4.1, 'warn');
    } else {
      bridge.gate = result.status;
      S.site.state |= 2;
      sfx('finish');
      UI.caption('闸门打开了。', bridge.rescue === 'saved' ? '老孟在车窗边喊了一声，照他说的走！' : '余温号沿着检修道绕过断桥。', 3.2, 'above-bus');
      const b = S.bus;
      await walkTo(BUS.slots.driver, 'bus');
      Object.assign(hero(), { state: 'drive', dir: 1 });
      Object.assign(b, { running: true, head: 1 });
      sfx('engineStart');
      await tween(b, { speed: 240 }, 1.1, Ease.inQuad);
      await wait(2.9);
      await tween(b, { speed: 0 }, 0.85, Ease.outCubic);
      b.running = false;
      b.head = 0;
    }
  }

  async function signalHarbor() {
    YW.Cabin.close();
    UI.hideCaption();
    const cost = { wire: 1, scrap: 1 };
    const assisted = st.life.bridge.rescue === 'saved';
    const buttons = [{ label: '在堤边摇手灯', value: 'hand' }];
    if (assisted) buttons.push({ label: '请老孟接通信标', value: 'help', cls: 'primary' });
    else if (hasMats(cost)) buttons.push({ label: '用备件修信标', value: 'repair', cls: 'primary' });
    const line = assisted ? '老孟认得线路，可以帮你把坏掉的信标接好。'
      : '修好信标需要 1 电线和 1 废铁。也可以在堤边用手摇灯，请港湾指路。';
    sfx('radio');
    const choice = await UI.ask('海对岸的灯光',
      `<p>港湾在等回信。信标接通后，他们会提前派人引开尸群，明天多出 <b>${D.RULES.tideWindowBonus} 秒</b>搜刮时间。</p>
       <p>${line}</p>`, buttons, 'coast-choice');
    const repaired = choice !== 'hand';
    if (choice === 'repair') {
      for (const [key, amount] of Object.entries(cost)) st.inv[key] -= amount;
    }
    st.life.coast.signal = repaired ? 'repaired' : 'hand';
    if (repaired) S.site.state |= 2;
    refreshLife();
    sfx(repaired ? 'finish' : 'radio');
    UI.caption(repaired ? '信标亮了。' : '海湾回了两下灯。', repaired
      ? '收到。明早退潮时，装卸点见。'
      : '沿着海堤走，退潮时能看到港口。', 3.3, 'above-bus');
    await wait(2.8);
  }

  async function reachHarbor() {
    YW.Cabin.close();
    const buttons = [{ label: '留下来帮忙系船', value: 'berth' }];
    if (st.inv.veg > 0) buttons.push({ label: '分享 1 份生菜', value: 'table' });
    if (st.inv.seed > 0) buttons.push({ label: '留下 1 包种子', value: 'garden' });
    const welcome = await UI.ask('港湾给余温号留了位置',
      '<p>码头的人正收缆绳、准备晚饭。他们在堤里给你留了个车位，问你要不要一起搭把手。</p>', buttons, 'coast-choice');
    if (welcome === 'table') st.inv.veg--;
    if (welcome === 'garden') st.inv.seed--;
    st.life.coast.welcome = welcome;
    refreshLife();

    const b = S.bus, dock = S.site.x;
    S.site.state |= 2;
    UI.caption('港湾的灯一盏盏亮起来。', '有人站在码头边，朝余温号挥手。', 4.4, 'above-bus');
    await walkTo(BUS.slots.driver, 'bus');
    Object.assign(hero(), { state: 'drive', dir: 1 });
    Object.assign(b, { running: true, head: 1 });
    sfx('engineStart');
    tween(S.look, { rain: 0, tod: 0.18 }, 3.6, Ease.inOutSine);
    tween(st.road, { camZ: 0.8, camLift: 37, camShift: 310 }, 3.6, Ease.inOutSine);
    await tween(b, { speed: 112 }, 0.8, Ease.inQuad);
    await wait(2.2);
    await tween(b, { speed: 0 }, 0.9, Ease.outCubic);
    st.life.coast.arrival = { x: b.x, dock, radio: b.decor.radio > 0.6 ? 1 : 0 };
  }

  // 熄灯: with a bed, walk over, lie down under the blanket and sleep; without one, doze off sitting by the door
  async function lightsOut() {
    const h = hero();
    YW.Cabin.close();
    if (st.built.bed) {
      await toBus(BUS.slots.bed + 6);
      h.dir = -1; h.pack = false; h.hold = null; h.blanket = true; h.closedEyes = true;
      h.state = 'sleep'; h.sleepProgress = 0;
      await animate(1.1, (_, k) => { h.sleepProgress = k; }, Ease.inOutSine);
    } else {
      await toBus(BUS.slots.idle);
      h.state = 'sit'; h.closedEyes = true;
    }
    if (S.bus.lampOn != null) await animate(0.8, (_, k) => { S.bus.lampOn = 1 - k; });
    await wait(1.2);
    h.closedEyes = false; h.blanket = false; h.sleepProgress = 0; h.state = 'idle';
    if (st.built.lamp) S.bus.lampOn = 1;
  }

  G.endNight = async function () {
    if (st?.phase !== 'camp' || st.busy || st.fieldTrip || st.sheet || YW.Clock.paused || document.querySelector('#modals .veil')) return;
    const run = st;
    G.stopProjection();
    st.busy = true;
    const event = today().nightEvent;
    YW.SurvivalUI.close();
    refreshLife();
    if (Survival.fatalCold(st) && await coatDialog(true) !== 'sleep') {
      st.busy = false;
      refreshLife();
      return;
    }
    if (event === 'rescue' || event === 'gate') await bridgeNight(event);
    else if (event === 'signal') await signalHarbor();
    if (run !== st || st.phase !== 'camp') return;
    const report = Survival.settle(st, Survival.freezing(st.day));
    if (!report) { st.busy = false; return; }
    const before = st.warmth;
    const dogFed = feedDog();
    const dog = dogFed ? 4 + (YW.Monet.owned('dogbed') ? 6 : 0) : 0;
    const change = (report.ration === 'meal' ? D.NIGHT.warmMeal : 0) + dog -
      D.NIGHT.shortfall * (Number(!report.ration) + Number(!report.drink));
    st.warmth = clamp(st.warmth + change, 0, 100);
    st.life.night = { ...report, dog, dogFed, change: st.warmth - before };
    refreshLife();
    if (report.death) { runLost(report.death); return; }
    if (Object.keys(report.lost).length) {
      UI.toast(`新鲜食物变质了<small>${UI.lootText(report.lost)}已丢弃。装上冰箱可保鲜。</small>`, 'fridge', 4.5, 'warn');
    }
    if (event === 'arrival') {
      await reachHarbor();
      if (run === st && st.phase === 'camp') showCoastEnd(true);
      return;
    }
    await lightsOut();
    try { await YW.Monet.interstitial('night'); } finally {
      if (!today().last) advanceToMorning();
      else showEnd();
    }
  };

  function nightSummary(when = '今晚') {
    const night = st.life.night;
    const food = night.ration ? night.autoFood === false ? '已用餐' : `${D.MAT[night.ration].name} −${D.NIGHT.food}` : `${when}缺口粮`;
    const water = night.drink ? night.autoWater === false ? '已喝水' : `净水 −${D.NIGHT.water}` : `${when}缺净水`;
    const warmth = night.change ? ` · 家的温度 ${night.change > 0 ? '+' : '−'}${Math.abs(night.change)}` : '';
    const health = night.hpChange < 0 ? ` · ${night.harms.join('、')}，生命 ${night.hpChange}`
      : night.hpChange > 0 ? ` · 睡了一觉，生命 +${night.hpChange}` : '';
    const climate = night.climate && night.climate !== 'off' ? ` · ${POWER.labels[night.climate]}耗电 ${POWER.nightCost} 格` : '';
    const dog = night.dogFed === false ? ' · 没东西喂豆包，它饿着肚子' : night.dogFed || night.dog ? ' · 豆包吃了罐头和水，守在车边' : '';
    return food + ' · ' + water + dog + climate + warmth + health;
  }

  /* 车况: what a zombie does when it reaches the bus where no crossbow covers it. The front one cracks the
     windscreen, the sides and rear dent the body. Each level lets the cold in (家的温度 −5 / −4); patching it up
     gives the warmth back. Fully broken (level 3), the next one gets at the people inside. */
  const WRECK = {
    glass: { name: '挡风玻璃', warmth: 5, cost: { cloth: 1, wood: 1 }, hit: '撞裂了挡风玻璃', fix: '用木板和布料封补裂缝', states: ['完好', '有裂痕', '裂得厉害', '碎了'] },
    body: { name: '车身', warmth: 4, cost: { scrap: 2 }, hit: '撞瘪了车身', fix: '敲平补焊', states: ['完好', '有凹痕', '撞瘪了', '破了洞'] },
  };
  G.WRECK = WRECK;
  G.damageBus = function (part) {
    const w = st.survival.wreck, W = WRECK[part];
    if (w[part] >= 3) return false;
    w[part]++;
    st.warmth = Math.max(0, st.warmth - W.warmth);
    S.bus.shake = 1; S.addTrauma(0.3);
    sfx(part === 'glass' ? 'thunk' : 'batHit');
    UI.toast(`僵尸${W.hit}<small>${W.name}${W.states[w[part]]} · 家的温度 −${W.warmth}。停车后点车上的「修${W.name}」标签，下车用${Object.keys(W.cost).map((k) => D.MAT[k].name).join('和')}补好，温度就加回来。</small>`, 'wrench', 4, 'warn');
    UI.setVstat(st.inv.fuel, st.warmth);
    persist();
    return true;
  };
  const repairCost = (part) => Object.fromEntries(Object.entries(WRECK[part].cost).map(([k, n]) => [k, n * st.survival.wreck[part]]));
  G.repairBus = async function () {
    const w = st?.survival?.wreck;
    if (!w || st.busy || YW.Clock.paused || document.querySelector('#modals .veil')) return;
    const parts = Object.keys(WRECK).filter((part) => w[part] > 0);
    const parked = canBuildHere();
    const rows = Object.entries(WRECK).map(([part, W]) => `<div>${W.name}<b>${W.states[w[part]]}${w[part] ? ` · 家的温度 −${W.warmth * w[part]}` : ''}</b></div>`).join('');
    const buttons = [{ label: '关闭', value: null }];
    for (const part of parts) {
      const cost = repairCost(part), ok = parked && hasMats(cost);
      buttons.push({ label: `修${WRECK[part].name} · ${Object.entries(cost).map(([k, n]) => `${D.MAT[k].name} ${n}`).join('、')}`, value: part, cls: ok ? 'primary' : 'ghost', disabled: !ok });
    }
    YW.Clock.hold();
    let pick;
    try {
      pick = await UI.ask('车况', `<div class="risk">${rows}</div>
        <p>${parts.length ? '没装自动弩的方向，僵尸扑上车就会撞坏那一侧：车头撞挡风玻璃，两侧和车尾撞车身。修好后家的温度加回来。' : '车子完好。车头、两侧都装上自动弩，僵尸就扑不上来。'}</p>
        ${parts.length && !parked ? '<p class="stopline">停车后才能修。</p>' : ''}`, buttons, 'offer');
    } finally { YW.Clock.release(); }
    if (!pick || !WRECK[pick]) return;
    await wait(0.3);
    await G.repairPart(pick);
  };
  // where the damage is on the bus (bus-local): the windscreen hit at the front, the first dent on the near side
  Art.WRECK_AT = { glass: [262, -96], body: [-196, 12] };
  // the hero gets out, walks to the damage and patches it with a hammer: boards and cloth over the cracked
  // windscreen, the dents knocked flat and welded with scrap. The lost warmth comes back.
  G.repairPart = async function (part) {
    const w = st?.survival?.wreck, W = WRECK[part];
    if (!w || !W || !w[part] || st.busy || st.fieldTrip) return;
    if (!canBuildHere()) { UI.toast(`停车后才能修${W.name}`, 'wrench', 2.4); return; }
    const cost = repairCost(part);
    if (!hasMats(cost)) {
      UI.toast(`修${W.name}还缺材料<small>需要 ${Object.entries(cost).map(([k, n]) => `${D.MAT[k].name} ${n}（有 ${st.inv[k] || 0}）`).join('、')}</small>`, 'wrench', 3.2, 'warn');
      return;
    }
    YW.Cabin.close();
    YW.SurvivalUI.close();
    st.busy = true;
    try {
      const [lx, ly] = Art.WRECK_AT[part];
      const front = part === 'glass';
      await toWorld(S.bus.x + lx + (front ? 30 : -6));
      hero().dir = front ? -1 : 1;
      const [wx, wy] = S.busToWorld(lx, ly);
      for (const [k, n] of Object.entries(cost)) st.inv[k] -= n;
      UI.setInv(st.inv, { spend: cost });
      await workAt(wx, wy, 'world', 1.8);
      const back = W.warmth * w[part];
      w[part] = 0;
      st.warmth = Math.min(100, st.warmth + back);
      sfx('finish');
      UI.toast(`${W.name}修好了<small>${W.fix}。家的温度 +${back}</small>`, 'wrench', 3);
      UI.setVstat(st.inv.fuel, st.warmth);
      persist();
      await toBus(BUS.slots.idle);
    } finally { st.busy = false; sync(); }
  };

  G.loseHealth = function (points, message) {
    Survival.hurt(st, points);
    if (st.survival.hp) {
      UI.toast(`${message}<small>伤口用 1 份布料包扎就能恢复，点「生命」查看。</small>`, 'heart', 3.8, 'warn');
      persist();
    } else runLost(message);
  };

  async function runLost(reason) {
    YW.District.close();   // stop the district map at once: its horde must not keep hurting behind the dialog
    YW.Cabin.close();
    YW.SurvivalUI.close();
    YW.VehicleDefense.reset();
    YW.Bridge.reset();
    st.phase = 'fail';
    S.bus.speed = 0;
    S.bus.running = false;
    S.horde.goalShow = 0;
    UI.show(['vstat', 'chase', 'pauseBtn', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture', 'routeAction'], false);
    sfx('fail');
    const save = st.m2Preview ? null : YW.Save.load();
    const buttons = [{ label: '返回标题', value: 'title', cls: save ? 'ghost' : 'primary' }];
    if (save) buttons.push({ label: '从检查点重试', value: 'retry', cls: 'primary' });
    const choice = await UI.ask('旅程结束 · 生命 0', `<p>第${dayName(st.day)}天，${reason}</p>`, buttons);
    resetRunUI();
    if (choice === 'retry') {
      st = fresh();
      resetScene();
      resume(save);
    } else G.boot();
  }

  function stopSummary(stop) {
    const tail = `行驶消耗 <b>${stop.fuelUsed || 0} 升</b>燃油。`;
    const name = D.SITES[stop.siteId].name;
    if (!stop.stopped) return `${name}：没有停车。${tail}`;
    const got = Object.keys(stop.banked).length ? `带回 <b>${UI.lootText(stop.banked)}</b>` : '什么也没带回来';
    const lost = Object.keys(stop.lost).length ? `，被追上时丢了 ${UI.lootText(stop.lost)}` : '';
    return `${name}：${got}${lost}。${tail}`;
  }

  function chapterCard(chapter) {
    UI.caption(`${chapter.name} · ${chapter.title}`, chapter.opening || '', 4.2);
    const P = CHAPTER_PACKS.find((x) => x.chapter === chapter.id);
    // a chapter pack is offered once; after the player turns one down, later packs wait quietly in the shop
    if (P && !YW.Monet.owned(P.sku) && !st.said[P.sku] && !st.said.packDeclined) {
      st.said[P.sku] = true;
      setTimeout(async () => {
        if (st.phase !== 'dawn' || document.querySelector('#modals .veil')) return;
        const p = YW.Monet.PRODUCTS.find((x) => x.sku === P.sku);
        const go = await UI.ask(`${YW.Monet.icon(P.sku)} ${p.name}`, `<p>${p.desc}</p><p class="stopline">${P.line}</p>`,
          [{ label: '先不用', value: false }, { label: `¥${p.price} 购买`, value: true, cls: 'primary' }]);
        if (go) await YW.Monet.buy(P.sku);
        else st.said.packDeclined = true;
      }, 4600);
    }
  }

  function showCoastEnd(recordArrival = false) {
    const { arrival, welcome } = st.life.coast;
    const endings = {
      garden: ['码头上有了新苗', '你把种子交给了照料菜圃的人。等海风暖一点，他们会在余温号旁边留一格给你。'],
      table: ['今晚加一道菜', '车顶长出来的生菜上了码头的长桌。有人端来一锅热汤，招手叫你坐下。'],
      berth: ['给余温号留个位置', '你帮忙拉住最后一根缆绳。停车位边的灯亮着，从这里可以看见海。'],
    };
    const [line, story] = endings[welcome];
    Object.assign(S.bus, { x: arrival.x, speed: 0, running: false, head: 0, nameP: 1 });
    S.bus.decor.radio = arrival.radio;
    Object.assign(hero(), { x: BUS.slots.idle, space: 'bus', y: 0, state: 'idle', hold: null, pack: false });
    S.site = { id: 'campHarbor', x: arrival.dock, state: (st.life.salvaged.campHarbor ? 1 : 0) | 2 };
    S.field = null;
    S.phase = 'road';
    S.follow = true;
    S.horde.show = S.horde.goalShow = 0;
    Object.assign(S.look, { coast: true, rain: 0, tod: 0.18, flash: 0, cityness: 0, smoke: 0, sirens: 0, farHorde: 0 });
    Object.assign(st.road, { camZ: 0.8, camLift: 37, camShift: 310 });
    roadCam();
    if (!recordArrival) S.snapCam();
    UI.hideCaption();
    UI.show(['chase', 'vstat', 'inv', 'pauseBtn', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture'], false);
    st.phase = 'end';
    if (recordArrival && !st.m2Preview) YW.Save.save(st);
    sfx('finish');
    const riders = [st.companion && '豆包', st.life.bridge.rescue === 'saved' && '老孟', st.survival.crew].filter(Boolean);
    const v = UI.modal(`
      <div class="mh"><h2>第五章完成 · 海边安全区</h2></div>
      <div class="mb">
        <h3>${line}</h3>
        <p>${story}</p>
        <div class="sum">
          <div><span>旅程天数</span><b>${st.day}<small> 天</small></b></div>
          <div><span>家的温度</span><b>${st.warmth}<small>/100</small></b></div>
          <div><span>生命值</span><b>${st.survival.hp}<small>/100</small></b></div>
        </div>
        ${riders.length ? `<p class="stopline">一起抵达 · <b>${riders.join('、')}</b></p>` : ''}
        <p class="winter-lead">第一场雪快到了。港湾的暖房早已住满，余温号的柴油也撑不过一冬。港湾的人说，松溪谷的崖下有一处干燥的岩洞，坡下的河结了冰也能凿洞钓鱼。</p>
        <div class="row">
          <button class="btn ghost sm" id="harborLookBtn">看看港湾</button>
          <button class="btn ghost sm" id="againBtn">返回标题</button>
          <button class="btn primary" id="winterGoBtn">第六章 · 去松溪谷</button>
        </div>
      </div>`, 'end coast-end');
    const button = v.querySelector('#againBtn');
    const next = v.querySelector('#winterGoBtn');
    next.addEventListener('click', () => enterWinter(st.m2Preview ? YW.Save.loadWinterPreview() : null, !!st.m2Preview));
    button.addEventListener('click', () => { resetRunUI(); G.boot(); });
    const summary = v.querySelector('.coast-end');
    const look = v.querySelector('#harborLookBtn');
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn primary coast-back';
    back.textContent = '回到结局';
    back.hidden = true;
    v.appendChild(back);
    const view = (open) => {
      summary.hidden = open;
      back.hidden = !open;
      v.classList.toggle('coast-view', open);
      (open ? back : look).focus({ preventScroll: true });
    };
    look.onclick = () => view(true);
    back.onclick = () => view(false);
    back.onkeydown = (e) => { if (e.key === 'Escape') view(false); };
    setTimeout(() => next.focus({ preventScroll: true }), 100);
  }

  function showEnd() {
    const chapter = today().chapter, next = D.dayDef(st.day + 1);
    const checkpoint = next ? morningCheckpoint() : null;
    if (checkpoint && !st.m2Preview) YW.Save.save(checkpoint.state);
    YW.Cabin.close();
    st.phase = 'end';
    sfx('finish');
    UI.show(['chase', 'vstat', 'pauseBtn', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture'], false);
    const I = D.ICON;
    const built = D.RECIPES.map((R) => `<div class="${st.built[R.id] ? '' : 'no'}">${I[R.id]}${R.name.replace('一张', '').replace('一盏', '')}</div>`).join('');
    const chips = D.MAT_ORDER.concat(['rain']).filter((k) => st.inv[k] > 0).map((k) => `<span>${I[k]}${D.MAT[k].name}<b>${st.inv[k]}</b></span>`).join('') || '<span>空空的背包</span>';
    const produced = [[st.life.harvest, '收获生菜'], [st.life.purified, '净化出净水'], [st.life.cooked, '做成热餐']]
      .filter(([count]) => count > 0).map(([count, label]) => `${label} ${count} 份`).join(' · ');
    const bridge = st.life.bridge;
    const wishes = [];
    if (st.inv.fuel < D.RULES.nextDayFuel) wishes.push('找到更多燃油');
    if (!st.built.lamp) wishes.push('给车里装一盏灯');
    if (!st.built.bed) wishes.push('造一张能睡的床');
    if (!st.companion) wishes.push('找一个能做伴的家伙');
    wishes.push('在车顶装太阳能板', bridge.rescue === 'saved' ? '和老孟一起修车' : '留意附近的呼救信号', '把车顶都种上菜');
    const v = UI.modal(`
      <div class="mh"><h2>${chapter.name}完成 · ${chapter.title}</h2></div>
      <div class="mb">
        <p>${bridge.gate === 'opened' ? '闸门升起来，余温号带着灯光绕过断桥，开到了河的另一边。' : '余温号又平安过了一晚。今天带回的东西，已经收进车厢。'}</p>
        ${next ? `<div class="next-chapter"><span>下一章</span><b>${next.chapter.name} · ${next.chapter.title}</b><small>${next.chapter.teaser || ''}</small></div>`
          : ''}
        <div class="sum">
          <div><span>准备用时</span><b>${st.spent}<small> 分钟</small></b></div>
          <div><span>剩余时间</span><b>${st.remaining}<small> 分钟</small></b></div>
          <div><span>家的温度</span><b>${st.warmth}<small>/100</small></b></div>
        </div>
        <div class="lbl2">车上有了</div>
        <div class="built">${built}</div>
        <p class="stopline"><b>过夜补给</b>　${nightSummary()}</p>
        ${bridge.gate === 'opened' ? `<p class="stopline"><b>${bridge.rescue === 'saved' ? '老孟随车过桥' : '车队沿检修道过桥'}</b>　两晚累计击退 ${bridge.repelled} 只僵尸${bridge.breaches ? ` · 车身遭撞 ${bridge.breaches} 次` : ''}</p>` : ''}
        ${produced ? `<p class="stopline"><b>一路的收成</b>　${produced}</p>` : ''}
        <div class="lbl2">过夜后剩余物资</div>
        <div class="chips">${chips}</div>
        ${st.morning?.firstLeg && !st.m2Preview ? `<p class="stopline">${stopSummary(st.morning.firstLeg)}</p>` : ''}
        <p class="stopline">${stopSummary(roadReport())}</p>
        <p class="wish">下一段路想做的事：${wishes.slice(0, 3).map((w) => `<b>${w}</b>`).join(' · ')}</p>
        <div class="row">${next ? '<button class="btn ghost" id="againBtn">返回标题</button><button class="btn primary" id="nextChapterBtn">继续旅程</button>'
          : '<button class="btn primary" id="againBtn">返回标题</button>'}</div>
      </div>`, 'end');
    const btn = v.querySelector('#againBtn');
    const go = v.querySelector('#nextChapterBtn');
    setTimeout(() => (go || btn).focus({ preventScroll: true }), 100);
    btn.addEventListener('click', () => { resetRunUI(); G.boot(); });
    // the bus, its furniture and stock roll on into the next chapter's first morning
    go?.addEventListener('click', () => { v.remove(); advanceToMorning(checkpoint); chapterCard(next.chapter); });
  }

  /* ---------------- per-frame hook ---------------- */
  S.onUpdate = function (dt) {
    if (!st) return;
    const bus = S.bus;
    const screen = bus.projection;
    if (screen.playing) {
      if (st.busy || st.sheet || !YW.Cabin.active() || !G.lifeInfo().parked) G.stopProjection();
      else if (hero().lifeActivity?.id === 'watch' && hero().lifeActivity.progress < 1) {
        G.setCabinPose('watch', clamp((S.t - screen.started) / 0.65, 0, 1));
      }
    }
    const drop = Number(screen.playing);
    if (screen.drop !== drop) {
      screen.drop = U.damp(screen.drop, drop, 7, dt);
      if (Math.abs(screen.drop - drop) < 0.003) screen.drop = drop;
    }
    const drawer = Number(bus.cabinStockOpen === 'bedDrawer');
    if (bus.drawerOpen !== drawer) {
      bus.drawerOpen = U.damp(bus.drawerOpen, drawer, 13, dt);
      if (Math.abs(bus.drawerOpen - drawer) < 0.004) bus.drawerOpen = drawer;
    }
    if (st.phase === 'road') {
      roadUpdate(dt);
      if (st.built.battery && S.bus.running && S.bus.speed > 5 && st.inv.fuel > 0) {
        const power = st.survival.power;
        power.charge = Math.min(POWER.capacity, power.charge + dt / POWER.driveSecondsPerUnit);
      }
    } else if (st.phase === 'camp') updateRouteWeather(dt, true);
    updateNearby(dt);
    YW.VehicleDefense.update(dt);
    YW.Bridge.update(dt);
    if (st.phase === 'prep' || st.phase === 'road' || sheltering()) {
      updateGarden(dt);
      updateDrying(dt);
    }
    if (YW.Bridge.active()) camBridge();
    else if (st.fieldTrip) camNearby();
    else if (camLifeTask()) return;
    else if (YW.Cabin.active()) camCabin();
    else if (S.follow) roadCam();
    // keep title/intro camera alive
    if (st.phase === 'title') { S.camGoal.cx = 6 + Math.sin(S.t * 0.15) * 18; }
  };

  /* ---------------- input ---------------- */
  G.tap = function (sx, sy) {
    if (!st) return;
    if (st.phase === 'winter') { YW.Winter.tap(sx, sy); return; }
    const [wx, wy] = S.toWorld(sx, sy);
    const b = S.bus;
    if (YW.Bridge.tap(wx, wy)) return;
    const trip = st.fieldTrip;
    if (trip || G.canExploreNearby()) {
      const point = S.field?.points.find((p) => Math.abs(wx - p.x) < 32 && wy >= p.y - p.height - 12 && wy <= p.y + 12);
      if (point && !point.result) { if (trip) G.searchNearby(point.id); else G.exploreNearby(point.id); return; }
      if (trip) {
        if (!nearInputLocked() && ['idle', 'walk', 'search'].includes(trip.stage) && wy >= W.WALK - 10) walkNearby(trip, wx);
        return;
      }
    }
    if (YW.VehicleDefense.tap(wx, wy) || YW.SurvivalUI.tap(wx, wy)) return;
    if (st.phase === 'road' && st.built.crossbow && G.canUseLife() && G.cabinDefense().targets) {
      const target = S.horde.list?.find((zombie) => !S.horde.down.has(zombie) && Math.abs(wx - S.horde.x - zombie.dx) < 25 &&
        Math.abs(wy - (W.GROUND - 31 + zombie.dy)) < 36);
      if (target) { G.fireCabinBolt(target); return; }
    }
    if (YW.Cabin.active()) { YW.Cabin.tap?.(wx, wy); return; }
    if (st.built.crossbow && G.canEnterCabin()) {
      const [bx, by] = S.busToWorld(0, 0);
      const [x, y, w, h] = Art.rearBowBounds;
      if (wx >= bx + x && wx <= bx + x + w && wy >= by + y && wy <= by + y + h) {
        G.enterCabin().then(() => YW.Cabin.selectStation('window'));
        return;
      }
    }
    const inBus = wx > b.x - 285 && wx < b.x + 290 && wy > S.floorY() - 270 && wy < W.GROUND + 4;
    if (sheltering()) {
      if (inBus) G.enterCabin();
      else if (S.site && Math.abs(wx - S.site.x) < 92 && wy >= W.BASE - 128 && wy <= W.BASE + 15) G.searchCampSupply();
      return;
    }
    if (st.phase === 'road') {
      const stop = st.road.stop;
      if (stop?.phase === 'parked' && wy >= W.BASE - 95 && wy <= W.BASE + 7) {
        const spot = roadSite().spots.find(({ id }) => Math.abs(wx - spotX(id)) < 24);
        if (spot) { G.stopGo(spot.id); return; }
      }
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
    if (st.phase === 'winter') { YW.Winter.key(e); return; }
    if (!modal && e.key === 'Escape' && YW.SurvivalUI.close(true)) { e.preventDefault(); return; }
    if (!modal && YW.Bridge.active() && e.key === ' ' && !e.target?.closest?.('button')) {
      e.preventDefault();
      YW.Bridge.attackClosest();
      return;
    }
    if (!modal && !YW.Clock.paused) {
      const trip = st.fieldTrip;
      if (trip && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        if (['idle', 'walk', 'search'].includes(trip.stage)) {
          const x = trip.stage === 'walk' && !trip.point ? trip.destination : hero().x;
          walkNearby(trip, x + (e.key === 'ArrowLeft' ? -120 : 120));
        }
        return;
      }
      if (trip && e.key.toLowerCase() === 'e') { e.preventDefault(); G.returnNearby(); return; }
      if (trip && /^[1-4]$/.test(e.key)) {
        const points = [...trip.area.points].sort((a, b) => Math.abs(a.x - hero().x) - Math.abs(b.x - hero().x));
        e.preventDefault(); G.searchNearby(points[+e.key - 1]?.id); return;
      }
      if (e.key.toLowerCase() === 'f' && G.canExploreNearby()) { e.preventDefault(); G.exploreNearby(); return; }
      if (e.key.toLowerCase() === 'p' && G.routeControl()) { e.preventDefault(); G.routeAction(); return; }
    }
    if (!modal && YW.Cabin.active()) {
      YW.Cabin.handleKey(e);
      return;
    }
    if (!modal && !YW.Scav.open && e.key.toLowerCase() === 'v' && G.canEnterCabin()) {
      e.preventDefault();
      G.enterCabin();
      return;
    }
    if (e.key === 'Escape') {
      if (UI._menu) { UI._menu.close('go'); return; }
      if (modal?.querySelector('.recipe-guide')) {
        modal.querySelector('button[data-i="0"]').click();
        return;
      }
      if (UI.locCardOpen()) { UI.closeLocCard(); sync(); return; }
      if (st.sheet) { G.closeBuild(); return; }
      if (!modal && (st.phase === 'road' || st.phase === 'prep' || sheltering())) { G.pause(); return; }
    }
    const stop = st.road && st.road.stop;
    if (!modal && YW.Scav.handleRoadKey?.(e)) return;
    if (!modal && st.phase === 'road' && stop && stop.phase === 'parked') {
      const sp = /^[1-3]$/.test(e.key) ? roadSite().spots[+e.key - 1] : null;
      if (sp) { if (stop.active === sp.id) G.stopAbort(); else G.stopGo(sp.id); }
      else if (e.key === 'Enter' && !e.target?.closest?.('button')) G.stopLeave();
      else if (e.key.toLowerCase() === 'e') G.stopReturn();
      return;
    }
    if (YW.Scav.open) {
      if (!modal && (e.key === 'Enter' || e.key === ' ') && !e.target?.closest?.('button:not(:disabled)')) {
        e.preventDefault();
        YW.Scav.next?.();
      }
      return;
    }
    if (modal || st.phase !== 'prep') return;
    if (e.key >= '1' && e.key <= '4') G.goLocation(D.LOCS[+e.key - 1].id);
    else if (e.key === 'b' || e.key === 'B') G.openBuild();
    else if ((e.key === 'Enter' || e.key === ' ') && UI.locCardOpen() && document.activeElement === document.body) G.search(UI._loc.id);
  };
  G.pause = async function () {
    if (!st || YW.Clock.paused || UI._menu) return;
    const outdoor = YW.VehicleDefense.hint()?.outdoor;
    if (!(st.phase === 'road' || outdoor || YW.Bridge.active() || (!st.busy && (sheltering() || st.phase === 'prep')))) return;
    if (document.querySelector('#modals .veil')) return;
    if (st.phase === 'prep') { UI.closeLocCard(); if (st.sheet) G.closeBuild(); }
    YW.Clock.paused = true;
    let choice = await UI.menu(st.phase === 'road');
    while (choice === 'shop') { await YW.Monet.openShop(); choice = await UI.menu(st.phase === 'road'); }
    YW.Clock.paused = false;
    if (choice === 'restart') G.restart();
    else if (st.phase === 'prep') sync();
  };
  /* app hidden / closed: keep progress and stop the chase (doc §22.4 切后台后安全暂停) */
  G.onHide = function () {
    if (!st) return;
    persist();
    if (st.phase === 'road' || sheltering() || YW.Cabin.active()) G.pause();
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
