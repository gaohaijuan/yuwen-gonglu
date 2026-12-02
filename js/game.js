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
  const CABIN_ACTIVITIES = {
    rest: { needs: 'bed', warmth: 3, result: '被子里还留着一点暖意。' },
    read: { needs: 'table', warmth: 2, result: '在车里安静地读了几页书。' },
    eat: { needs: 'table', warmth: 4, result: '坐下来好好吃了一顿。' },
    shower: { needs: 'shower', warmth: 4, cost: { water: 1 }, parked: true, result: '冲掉了一身尘土。净水 −1' },
  };
  const BOLT_COUNT = 5;
  const BOLT_RELOAD = 1.5;
  const BOLT_RANGE = 1650;
  const SEEDLING_GROWTH = 0.12;
  const CAMP_FIXTURES = ['garden', 'barrel', 'purifier', 'stove'];
  const CAMP_BY_ID = Object.fromEntries(D.CAMP_SUPPLIES.map((c) => [c.id, c]));
  const today = () => D.dayDef(st.day) || D.DAYS[D.DAYS.length - 1];
  const emptyCrop = () => ({ planted: false, wateredBy: '', growth: 0 });
  const freshRoad = (bolts = BOLT_COUNT) => ({
    t: 0, rainGot: false, ending: false, hordeV: 0, flashes: 0, camShift: 0, camZ: 1, camLift: 0,
    stop: null, burn: 0, fuelUsed: 0, bolts, reloadUntil: 0,
  });
  const sheltering = () => st?.phase === 'camp' || st?.phase === 'dawn';
  // the camp the bus is parked at: tonight's, or last night's while it is still morning
  const campSupply = () => CAMP_BY_ID[(D.dayDef(st.phase === 'dawn' ? st.day - 1 : st.day) || today()).camp];
  const nextCamp = () => CAMP_BY_ID[(D.dayDef(st.day + (st.phase === 'dawn' ? 0 : 1)) || {}).camp];

  const dayName = (n) => '零一二三四五六七八九十'[n] || String(n);

  function fresh() {
    return {
      phase: 'title', day: 1, morning: null, remaining: D.RULES.budget, spent: 0,
      inv: Object.fromEntries(D.MAT_ORDER.concat('rain').map((key) => [key, 0])),
      locs: { garage: { used: 0 }, store: { used: 0 }, gas: { used: 0 }, nursery: { used: 0 } },
      built: Object.fromEntries(D.RECIPES.map((recipe) => [recipe.id, false])),
      warmth: 0, busy: false, seen: {}, here: null, sheet: false, said: {}, hero: Art.heroId(),
      quickLeft: 2, searches: 0, moreTime: false, freeBuild: false, weapon: 'bat',   // freeBuild: 新手大礼包, building costs no prep time   // monetised boosts and scavenging danger (doc §27)
      life: { crop: emptyCrop(), harvest: 0, purified: 0, cooked: 0, night: null, salvaged: {} },
      road: freshRoad(),
    };
  }

  /* ---------------- scene reset ---------------- */
  function resetScene() {
    YW.Cabin.close();
    YW.Scav.closeRoad?.();
    const b = S.bus;
    Object.assign(b, { x: 0, speed: 0, shake: 0, engine: 0, running: false, hatch: 0, head: 0, board: 0, nameP: 0, lampOn: 0, flicker: null, ghost: null, barrelLevel: 0, fuelGauge: 0, steer: 0 });
    b.built = Object.fromEntries(D.RECIPES.filter((recipe) => !recipe.required).map((recipe) => [recipe.id, 0]));
    b.plants = { planted: false, growth: 0, wet: 0, thirsty: false };
    b.decor = { radio: 0 };
    b.cargo = st.inv;
    S.site = null;
    Object.assign(S.hero, { space: 'bus', x: BUS.slots.idle, y: 0, dir: 1, state: 'idle', phase: 0, bag: 0, alpha: 1, hold: null, pack: true, blanket: false, smile: false, scale: 1, sleepProgress: 0 });
    Object.assign(S.look, { tod: 0.06, rain: 0, flash: 0, powerCut: 0, cityness: 1, smoke: 0, farHorde: 0, sirens: 0 });
    S.horde.x = -1600; S.horde.show = 0; S.horde.goalShow = 0;
    S.horde.down = new Map();
    S.hero.lifeActivity = b.lifeActivity = b.lifeShot = b.cabinStockOpen = null;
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
    if (!st.m2Preview && (st.phase === 'prep' || st.phase === 'dawn') && !st.busy) YW.Save.save(st);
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
    plantUI();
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
  function camCabin() {
    if (st.sheet) { camBus(5); return; }
    const { x, speed } = S.bus;
    const top = Math.max(72, YW.Cabin.stockBottom() + 9) * UI.s, bottom = 142 * UI.s;
    const rear = st.phase === 'road' && YW.Cabin.stationId?.() === 'window'
      ? clamp(x - S.horde.x + 90, 360, 910) : 300;
    const focus = S.frameRect(x - rear, S.floorY() - (st.built.garden ? 230 : 193), x + 300, W.GROUND + 6,
      { x: 0, y: top, w: S.vw, h: Math.max(1, S.vh - top - bottom) }, 6);
    focus.cx += speed / 6;
  }
  G.onResize = function () {
    if (!st) return;
    S.cam.zBase = Math.min(S.vw / 1060, S.vh / 395);
    if (YW.Cabin.active()) camCabin();
    else if (['road', 'camp', 'dawn', 'end', 'depart'].includes(st.phase)) roadCam();
    else if (st.sheet) camBus();
    else if (st.phase === 'intro' && st.introZoom) introCam();
    else camOverview();
  };

  /* background score follows the story (audio.js MOODS) */
  G.audioMood = function () {
    if (!st) return 'prep';
    if (st.phase === 'dawn' || st.phase === 'end' || st.phase === 'fail' || st.road.ending) return 'warm';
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
    const gift = YW.Monet.claimDaily();
    if (gift) later(1.4, () => UI.toast(`每日补给 +${gift} 火种<small>${YW.Monet.passActive ? '含公路月卡 30 火种' : '每天打开都能领'}</small>`, YW.Monet.icon('spark'), 3.2));
    UI.title(save).then((choice) => {
      if (choice === 'continue' && save) resume(save);
      else if (choice === 'm2') G.startM2();
      else { YW.Save.clear(); pickHero().then(intro); }
    });
  };

  G.startM2 = function () {
    resetRunUI();
    const save = YW.Save.load();
    Art.setHero(save?.hero || YW.Save.pref('hero') || Art.heroId());
    st = fresh();
    st.m2Preview = true;
    resetScene();
    const b = S.bus;
    const items = ['engine', 'bed', 'lamp', ...CAMP_FIXTURES];
    for (const id of items) {
      st.built[id] = true;
      if (id !== 'engine') b.built[id] = 1;
      st.warmth = Math.min(100, st.warmth + R_BY_ID[id].warmth);
    }
    Object.assign(st.inv, { wood: 4, cloth: 2, seed: 2, rain: D.RULES.rainGain, fuel: 18 });
    st.road.rainGot = st.road.ending = true;
    Object.assign(b, { x: 3400, engine: 1, lampOn: 1, nameP: 1, board: 1 });
    Object.assign(S.look, { tod: 0.91, rain: 0.8, cityness: 0, powerCut: 0.8 });
    Object.assign(hero(), { pack: false, x: BUS.slots.idle });
    S.phase = 'road';
    S.follow = true;
    camCamp();
    S.snapCam();
    enterCamp();
    UI.caption('M2 · 雨夜营地', '在车顶播种，用净水器备水，灶台会把生菜煮成热餐。', 5, 'above-bus');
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
    sync();
    UI.caption('继续准备。', `距离封城还有 ${UI.fmtTime(st.remaining)}。`, 3);
    checkFeasible();
  }

  function resetRunUI() {
    YW.Cabin.close();
    UI.closeLocCard(); UI.clearMarker(); UI.clearBubble(); UI.hideCaption(); UI.openSheet(false);
    document.getElementById('modals').querySelectorAll('.veil, .title').forEach((v) => v.remove());
    UI.show(['timer', 'radio', 'goals', 'dock', 'actions', 'inv', 'vstat', 'chase', 'pauseBtn', 'plant', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture'], false);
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
    if (!st || !YW.Monet.bigpackPending() || !(st.phase === 'prep' || sheltering())) return false;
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
    const paused = YW.Clock.paused;
    YW.Clock.paused = true;
    await YW.Monet.buy('bigpack');
    YW.Clock.paused = paused;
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
    if (!st || (st.phase !== 'prep' && !sheltering()) || st.busy || YW.Clock.paused ||
        document.querySelector('#modals .veil')) return;
    if (st.sheet) { G.closeBuild(); return; }
    if (group) UI.selectBuildGroup(group);
    YW.Cabin.cancelActivity();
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
    st.sticky = null;
    S.bus.ghost = null;
    UI.openSheet(false);
    if (YW.Cabin.active()) camCabin();
    else if (sheltering()) roadCam();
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
    UI.renderSheet(Object.assign({}, st, { busy: st.busy }), {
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
      const camp = D.CAMP_SUPPLIES.find((source) => source.loot[key] && !st.life.salvaged[source.id] &&
        (!nearby || source === nearby || source === nextCamp())) || (nearby?.loot[key] ? nearby : null);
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
    if (!R || !st || st.busy || st.built[id]) return;
    const atCamp = sheltering() && !R.required;
    if (!atCamp && st.phase !== 'prep') return;
    if (!hasMats(R.cost) || (!atCamp && !st.freeBuild && st.remaining < R.t)) return;
    YW.Cabin.inspectBuild(id);
    st.busy = true;
    S.bus.ghost = null; st.sticky = null;
    for (const k in R.cost) st.inv[k] -= R.cost[k];
    UI.setInv(st.inv, { spend: R.cost });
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
    shower: [BUS.slots.shower, 1],
    table: [BUS.slots.table - 19, 1],
    cabinet: [BUS.slots.cabinet - 20, 1],
    fridge: [BUS.slots.fridge + 20, -1],
    wardrobe: [BUS.slots.wardrobe + 17, -1],
    stove: [BUS.slots.stove - 18, 1],
    purifier: [BUS.slots.purifier - 19, 1],
  };

  G.walkCabin = async function (station, action, isCurrent = () => true) {
    const place = CABIN_PLACES[station], h = hero();
    if (!place || !G.canEnterCabin() || h.space !== 'bus' || !isCurrent()) return false;
    const run = st;
    const keepGoing = () => st === run && YW.Cabin.active() && h.space === 'bus' && isCurrent();
    G.setCabinPose(null);
    const [x, facing] = place;
    const from = h.x;
    const distance = Math.abs(x - from);
    Object.assign(h, { y: 0, hold: null, blanket: false, pack: false });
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

  G.setCabinPose = function (id, progress = 0) {
    const pose = id ? { id, progress } : null;
    hero().lifeActivity = S.bus.lifeActivity = pose;
    if (id) { hero().pack = false; hero().state = 'idle'; }
    else if (hero().state === 'walk' && hero().space === 'bus') hero().state = 'idle';
  };

  G.restoreCabinHero = function () {
    G.setCabinPose(null);
    if (st?.phase === 'road' && S.bus.speed > 5 && hero().space === 'bus') {
      Object.assign(hero(), { x: BUS.slots.driver, y: 0, state: 'drive', dir: 1, pack: false });
    }
    if (st?.phase === 'prep' && !st.sheet) camOverview();
  };
  function cabinOnBoard() {
    return st.phase === 'road' && !st.road.ending && hero().space === 'bus' && !st.busy &&
      !st.road.stop?.active && !st.road.stop?.leaving && st.road.stop?.phase !== 'leaving';
  }
  G.canEnterCabin = function () {
    return !!st && !st.busy && (st.phase === 'prep' || sheltering() || cabinOnBoard());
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
    const cost = id === 'eat' ? { [st.inv.meal > 0 ? 'meal' : 'food']: 1 } : action.cost;
    const missing = Object.entries(cost || {}).filter(([key, count]) => (st.inv[key] || 0) < count);
    if (missing.length) return `缺少${missing.map(([key, count]) => `${count} 份${D.MAT[key].name}`).join('和')}。`;
    return '';
  };
  G.completeCabinActivity = function (id) {
    const blocked = G.cabinActivityBlocked(id);
    if (blocked) return { text: blocked, tone: 'warn' };
    const production = D.PRODUCTION[id];
    const action = production || CABIN_ACTIVITIES[id];
    const cost = id === 'eat' ? { [st.inv.meal > 0 ? 'meal' : 'food']: 1 } : action.cost;
    for (const [key, count] of Object.entries(cost || {})) st.inv[key] -= count;
    if (production) {
      const [[key, count]] = Object.entries(production.out);
      st.inv[key] += count;
      if (key === 'water') st.life.purified += count;
      if (key === 'meal') st.life.cooked += count;
      refreshLife();
      sfx(key === 'water' ? 'water' : 'warmth');
      return { text: `${production.name}完成。${D.MAT[key].name} +${count}`, tone: 'success' };
    }
    const mark = `cabin_${id}`;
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
      reload: clamp((st.road.reloadUntil - S.t) / BOLT_RELOAD, 0, 1),
      parked: st.road.stop?.phase === 'parked' && !st.road.stop.leaving,
    };
  };
  G.fireCabinBolt = function (target) {
    const defense = G.cabinDefense();
    if (YW.Clock.paused || !st.built.crossbow || !defense.targets || !defense.bolts || defense.reload > 0) return null;
    if (target && (S.horde.down.has(target) || !S.horde.list.includes(target))) return null;
    st.road.bolts--;
    st.road.reloadUntil = S.t + BOLT_RELOAD;
    const from = S.busToWorld(-222, -82);
    S.bus.lifeShot = { at: S.t, from,
      to: target ? [S.horde.x + target.dx, W.GROUND + 6 + target.dy - 44] : [from[0] - 440, from[1] + 14] };
    sfx('crossbow');
    if (target) {
      S.horde.down.set(target, S.t);
      S.horde.x -= 110;
      sfx('boltHit');
    }
    return { hit: !!target };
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
    await workAt(slot, ['lamp', 'crossbow', 'purifier', 'wardrobe'].includes(id) ? -110 : -24, 'bus', 1.5);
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
    await toRoof(slot + (id === 'barrel' ? -44 : 64));
    hero().dir = id === 'barrel' ? 1 : -1;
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
    st.busy = false;
    plantUI();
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
    const timeOfDay = st.day >= 2 ? 0.19 + t * 0.017 : todFor(st.spent) + t * 0.0075;
    S.look.tod = Math.min(0.95, Math.max(S.look.tod, timeOfDay));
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
    // a walker leaps onto the bonnet once per road (doc §27 节奏): tap to shake it off
    if (!holding && !r.ambush && !r.ending && !r.ambushAt && stop && (stop.phase === 'done' || stop.phase === 'passed')) r.ambushAt = t + 4 + Math.random() * 3;
    if (!holding && !r.ambush && r.ambushAt && t > r.ambushAt) { r.ambush = true; ambush(); }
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
    if (t > 23) collectRain();
    // ending
    if (t > 40 && !r.ending) { r.ending = true; ending(); }
    UI.setVstat(st.inv.fuel, st.warmth);
  }

  /* ================= road ambush (QTE) ================= */
  async function ambush() {
    const b = S.bus, r = st.road;
    const kinds = Art.zombieKinds();
    b.clinger = { kind: kinds[Math.floor(Math.random() * kinds.length)], t0: S.t, hit: 0, off: 0, phase: Math.random() * 6 };
    S.addTrauma(0.3); b.shake = 1;
    sfx('thunk', 0.6); sfx('alert');
    const ok = await UI.qte({ title: '甩掉车头的僵尸！', hint: '连点画面 / 连按空格', taps: 7, secs: 3.6,
      onTap: (n) => { b.clinger.hit = 1; b.shake = 0.7; S.addTrauma(0.08); sfx('thunk', 0.8 + n * 0.07); } });
    let shaken = ok;
    if (!ok) {
      YW.Clock.paused = true;
      const pick = await YW.Monet.offer('shakeOff', { title: '它在砸挡风玻璃！', icon: 'video', timer: 5,
        desc: '再不甩掉，玻璃一碎，<b>燃油 -3</b>、<b>家的温度 -5</b>。猛打方向盘撞向护栏，能把它甩下去。', decline: '硬扛' });
      YW.Clock.paused = false;
      shaken = !!pick;
      if (!pick) {
        st.inv.fuel = Math.max(0, st.inv.fuel - 3); st.warmth = Math.max(0, st.warmth - 5);
        UI.setInv(st.inv); S.addTrauma(0.5); sfx('fail');
        UI.toast('挡风玻璃裂了<small>燃油 -3，家的温度 -5</small>', 'zombie', 3, 'warn');
      }
    }
    if (shaken) { UI.toast('甩下去了！', 'zombie', 1.8); sfx('pop', 0.6); }
    await tween(b.clinger, { off: 1 }, 0.7, Ease.inCubic);
    b.clinger = null;
    r.ambushDone = true;
  }

  /* ================= roadside searches ================= */
  const roadSite = () => D.SITES[st.road.stop?.siteId || today().site];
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
    S.site = { id: site.id, x: b.x + 1500, state: 0 };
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

  async function offerStop() {
    const stop = st.road.stop;
    const site = roadSite();
    stop.phase = 'offer';
    YW.Clock.paused = true; // reading the offer never costs safety (doc §19.6)
    UI.clearBubble();
    const doorAt = S.site.x + parkOffset() + BUS.door + 34;
    const plan = today().plan ? G.dayTwoPlan() : null;
    const spots = site.spots.map((sp) => `
      <div${plan?.id === sp.id ? ' class="recommended"' : ''}><span class="k">${sp.kind}</span><b>${sp.name}</b><span class="loot">${UI.lootText(sp.loot)}</span>
      <span class="t">${sp.dur} 秒 + 往返约 ${secs(Math.abs(spotX(sp.id) - doorAt)) * 2} 秒</span></div>`).join('');
    const fuelLeft = st.inv.fuel;
    const body = `
      <p>${site.desc}</p>
      ${plan ? `<p class="road-plan"><b>按当前库存</b>　${plan.text}</p>` : ''}
      <div class="site-spots">${spots}</div>
      <div class="risk">
        <div>停稳后尸群追到车边<b>约 ${site.safeSeconds} 秒</b></div>
        <div>车上燃油<b>${fuelLeft} 升</b>开车时会慢慢消耗</div>
      </div>
      <p style="font-size:13px">停车时尸群会一直逼近。东西要<b>带回车上</b>才算到手，来不及就放弃，马上出发。</p>`;
    const go = await UI.ask(`前方：${site.name}`, body, [{ label: '经过', value: false }, { label: '停车搜刮', value: true, cls: 'primary' }], 'offer');
    YW.Clock.paused = false;
    if (!go) {
      stop.phase = 'passed';
      UI.caption('没有停车。', `燃油还剩 ${st.inv.fuel} 升。`, 2.6);
      return;
    }
    stop.phase = 'braking';
    stop.stopped = true;
    stop.target = S.site.x + parkOffset();
    // frame bus + station, and lift the street above the stop strip so the hero stays visible outside
    // wide sites: centre on bus + site together and zoom out until both fit (1120 = road view width)
    const half = (Art.SITES[S.site.id]?.w || 300) / 2, park = parkOffset();
    const span = half - (park + BUS.rear) + 80;
    tween(st.road, { camShift: Math.max(220, (half + BUS.rear - park) / 2 + 110), camLift: -64, camZ: Math.min(1, 1120 / span) }, 2.4, Ease.inOutSine);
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
    const site = roadSite();
    stop.phase = 'parked';
    b.shake = 0.5;
    // the horde is now a readable countdown: safeSeconds at hordeSpeed until it reaches the bus
    S.horde.x = b.x - (site.catchGap + site.safeSeconds * site.hordeSpeed);
    st.road.hordeV = site.hordeSpeed;
    S.horde.goalShow = 1;
    UI.show(['plant', 'inv'], false);
    renderStop();
    showHold();
    UI.caption('停稳了。', `尸群还在后面，大约 ${site.safeSeconds} 秒后追到车边。`, 3.2);
  }

  /* 拖住尸群: once per stop, +10 seconds for an ad or 火种 */
  function showHold() {
    const stop = st.road.stop;
    if (stop.held) return;
    UI.el.holdBtn.innerHTML = `${YW.Monet.icon('video')}<span>拖住尸群<small>+10 秒</small></span>`;
    UI.show('holdBtn', true);
    UI.el.holdBtn.onclick = G.holdHorde;
  }
  function hideHold() { UI.show('holdBtn', false); }
  G.holdHorde = async function () {
    const stop = st.road && st.road.stop;
    if (!stop || stop.phase !== 'parked' || stop.held || stop.leaving) return;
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
    const site = roadSite();
    const recommended = today().plan ? G.dayTwoPlan().id : null;
    const v = {
      site,
      spots: site.spots.map((sp) => Object.assign({}, sp, stop.spots[sp.id], { active: stop.active === sp.id, recommended: sp.id === recommended })),
      bag: stop.bag, busy: !!stop.active, leaving: stop.leaving || stop.phase === 'leaving',
      heroOut: heroOut(), walkBack: walkBackSecs(),
    };
    UI.show('stopx', !stop.inside);
    UI.renderStop(v, { go: (id) => G.stopGo(id), abort: () => G.stopAbort(), leave: () => G.stopLeave() });
  }

  function stopChase(gap) {
    const stop = st.road.stop;
    const site = roadSite();
    const left = (gap - site.catchGap) / site.hordeSpeed;
    const forced = left <= site.dangerSeconds ? 'danger' : left <= site.warnSeconds ? 'warn' : 'safe';
    const label = left > 0 ? `还能停约 ${Math.ceil(left)} 秒` : '追上来了！';
    const stt = UI.setChase(clamp(left / site.safeSeconds, 0, 1), label, forced);
    if (forced === 'warn' && !stop.warnedWarn) { stop.warnedWarn = true; UI.toast('尸群越来越近了<small>还在外面的话，想想要不要收手。</small>', 'zombie', 2.6); }
    if (forced === 'danger' && !stop.warned) {
      stop.warned = true;
      if (stop.inside) UI.toast('尸群快到车边了<small>现在回车还能带走背包里的物资。</small>', 'zombie', 2.6, 'warn');
      else UI.bubble(heroOut() ? '它们来了！得回车上了！' : '它们来了，该走了。', heroHead, 2.6);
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
    const site = roadSite(), index = site.spots.findIndex((spot) => spot.id === id);
    const spot = site.spots[index];
    const ss = stop.spots[id];
    if (!spot || ss.done) return;
    stop.active = id; stop.abort = false;
    renderStop();
    const h = hero();
    if (h.space === 'bus') { h.state = 'idle'; h.pack = true; h.dir = -1; }
    const office = id === 'office';
    let entered = false;
    let done = false;
    try {
      await toWorld(spotX(id));
      if (!stop.abort) {
        h.state = 'walk';
        h.dir = 1;
        if (office) {
          if (!(S.site.state & 2)) sfx('hammer');
          S.site.state |= 2;
        }
        sfx('door');
        entered = true;
        await tween(h, { alpha: 0, y: W.WALK - 10, scale: 0.92 }, 0.34);
        h.state = 'idle';
      }
      if (!stop.abort) {
        let started = false;
        stop.inside = true;
        renderStop();
        YW.Scav.openRoad({
          id, duration: spot.dur, bag: stop.bag,
          onSearch: () => { started = true; },
          onAbort: G.stopAbort,
          onLeave: G.stopLeave,
        });
        while (!started && !stop.abort) await wait(0.05);
        let startedAt = YW.Clock.t;
        // from chapter 2 on, a walker may wander in halfway through a search: bat it (or shoot it) away,
        // or run and leave the spot; the search clock stops while you fight, the horde's does not
        let ambushAt = Math.random() < (today().ambush || 0) ? 0.3 + Math.random() * 0.35 : 2;
        while (!stop.abort && ss.progress < 1) {
          await wait(0.06);
          if (stop.abort) break;
          if (ss.progress >= ambushAt) {
            ambushAt = 2;
            const fightStart = YW.Clock.t;
            const outcome = await YW.Scav.roadIntrude(today().ambushDanger || 0.5, { tough: Math.random() < (today().tough || 0) });
            startedAt += YW.Clock.t - fightStart;
            if (outcome === 'fled') { stop.abort = true; break; }
          }
          ss.progress = clamp((YW.Clock.t - startedAt) / spot.dur, 0, 1);
          YW.Scav.roadProgress(ss.progress);
        }
        done = !stop.abort;
      }
      if (done) {
        ss.done = true; ss.progress = 1;
        for (const k in spot.loot) stop.bag[k] = (stop.bag[k] || 0) + spot.loot[k];
        S.site.state |= 1 << index;
        const items = Object.values(stop.bag).reduce((a, n) => a + n, 0);
        h.bag = Math.min(1, 0.35 + items / 18);
        sfx('loot');
        YW.Scav.roadLoot(spot.loot);
        const showLootUntil = YW.Clock.t + 0.85;
        while (!stop.abort && YW.Clock.t < showLootUntil) await wait(0.05);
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
      if (!done) ss.progress = 0;
      stop.active = null; stop.abort = false;
      if (stop.phase === 'parked') renderStop();
    }
    if (done && !stop.caught && !stop.saidBag) {
      stop.saidBag = true;
      UI.toast('东西在背包里<small>回到车上才算真正到手。</small>', 'stack', 3);
    } else if (!done && !stop.caught && !stop.leaving) {
      UI.toast(`放弃了${spot.name}`, 'clock', 1.8);
    }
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
    YW.Cabin.close();
    stop.leaving = true;
    hideHold();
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
    // Back on board, put the backpack's contents into their places before resuming the drive.
    UI.show('stopx', false);
    UI.show('inv', true);
    await wait(0.35);
    const entries = Object.entries(stop.bag);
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
      for (const [k, n] of entries) stop.banked[k] = (stop.banked[k] || 0) + n;
      stop.bag = {};
    }
    h.bag = 0; h.pack = false;
  }

  function installRadio() {
    const b = S.bus;
    tween(b.decor, { radio: 1 }, 1.1, Ease.outCubic);
    const gain = Math.min(D.SITES.roadGas.radioWarmth, 100 - st.warmth);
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
    YW.Cabin.close();
    stop.caught = true;
    stop.phase = 'leaving';
    hideHold();
    renderStop();
    S.addTrauma(0.35);
    const outside = heroOut() || stop.active;
    if (stop.active) { stop.abort = true; while (stop.active) await wait(0.05); }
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
    h.state = 'drive'; h.x = BUS.slots.driver; h.dir = 1; h.pack = false;
    b.shake = 1.2; S.addTrauma(0.25);
    sfx('engineStart');
    const [ex, ey] = S.busToWorld(-276, 38);
    S.burst('smoke', ex, ey, 8, { speed: 80, angle: Math.PI, spread: 1, size: 10, grow: 30, life: 1.3, color: '#5a5650', alpha: 0.7 });
    b.speed = Math.max(b.speed, 60);
    st.road.hordeV = 150; // they keep chasing for a while, then fall behind (t > 34 slows them)
    tween(st.road, { camShift: 0, camLift: 0, camZ: 1 }, 2.6, Ease.inOutSine);
    UI.show('stopx', false);
    UI.show('inv', true);
    plantUI();
    // what did this stop change? (doc §9.6 重新启程后能看见这次冒险改善了什么)
    const got = stop.banked;
    const lines = [];
    if (got.fuel) lines.push(`油箱多了 ${got.fuel} 升，明天能多走一段路`);
    if (got.radio) lines.push('车里有了一台会唱歌的收音机');
    if (got.food) lines.push(`多了 ${got.food} 个罐头`);
    if (got.water) lines.push(`多了 ${got.water} 份净水`);
    if (got.seed || got.cloth) lines.push('拿到了下次种植和净水的材料');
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

  /* ---------------- M2: growing, cooking and the first night ---------------- */
  function placeCampSupply() {
    const { id } = campSupply();
    S.site = { id, x: S.bus.x + 407, state: st.life.salvaged[id] ? 1 : 0 };
  }

  G.searchCampSupply = async function () {
    if (!sheltering() || st.busy || YW.Clock.paused) return false;
    const supply = campSupply(), site = S.site;
    if (site?.id !== supply.id || st.life.salvaged[supply.id]) return false;
    if (st.sheet) G.closeBuild();
    YW.Cabin.close();
    st.busy = true;
    refreshLife();
    UI.caption(`去${supply.name}找建材。`, '', 2.5, 'above-bus');

    const h = hero();
    h.pack = true;
    await toWorld(site.x - 54);
    h.state = 'walk';
    await tween(h, { y: W.BASE + 5 }, 0.42, Ease.inOutSine);
    Object.assign(h, { state: 'interact', dir: 1, reach: { x: 16, y: -45, amount: 0 } });
    await tween(h.reach, { amount: 1 }, 0.25);
    sfx('open');
    site.state = 1;
    h.bag = 0.9;
    await tween(h.reach, { amount: 0 }, 0.32, Ease.inOutSine);
    h.reach = null;
    h.state = 'walk';
    await tween(h, { y: W.WALK }, 0.42, Ease.inOutSine);
    await toBus(BUS.slots.idle);
    h.pack = false; h.bag = 0;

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
    if (!sheltering() || st.busy || YW.Clock.paused || !CAMP_FIXTURES.includes(id) ||
        document.querySelector('#modals .veil')) return;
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
      if (choice === 'build') G.build(id);
      return;
    }
    if (id === 'garden') {
      G.plantAction();
    } else if (id === 'barrel') {
      collectRain();
      UI.toast(`桶里有 <b>${st.inv.rain}</b> 份雨水<small>去净水器处理后可以做饭或饮用。</small>`, 'rain', 2.6);
    } else {
      await G.enterCabin();
      YW.Cabin.selectStation(id);
    }
  };

  function lifeStocks() {
    UI.chips.rain.hidden = !(st.built.barrel || st.built.garden || st.built.purifier || st.inv.rain > 0);
    S.bus.barrelLevel = clamp(st.inv.rain / D.RULES.rainGain, 0, 1);
    if (sheltering()) {
      UI.el.nightBtn.disabled = st.busy;
      UI.setCampProduction(st);
      UI.setJourney(st);
      UI.setCampSupply(campSupply(), st.life.salvaged, st.busy);
      UI.setWorkbench(st, today().chapter.id >= 2 || st.inv.gunpart > 0);
    }
  }

  /* ---------------- camp workbench: weapons (doc §32) ---------------- */
  G.craftWeapon = async function (id = 'pistol') {
    const W = D.WEAPONS[id];
    if (!sheltering() || st.busy || st.weapon === id || !W) return;
    if (!hasMats(W.cost)) {
      // short of parts: say what is missing, and offer to have it made right now
      const miss = Object.entries(W.cost).filter(([k, n]) => (st.inv[k] || 0) < n).map(([k, n]) => `${D.MAT[k].name} ${st.inv[k] || 0}/${n}`).join('、');
      const pick = await YW.Monet.offer('pistolNow', { title: `现在就造好${W.name}`, icon: 'video',
        desc: `还差 ${miss}。${W.desc}<br>枪械零件在收费站的警车、山脚护林站和林场小屋里能找到。`, decline: '自己去找零件' });
      if (!pick) return;
    } else {
      for (const k in W.cost) st.inv[k] -= W.cost[k];
    }
    st.weapon = id;
    hero().weapon = id;
    sfx('hammer'); setTimeout(() => sfx('finish'), 300);
    UI.setInv(st.inv);
    UI.toast(`造好了一把<b>${W.name}</b><small>${W.desc}</small>`, 'gunpart', 3.6);
    if (st.phase === 'dawn') YW.Save.save(st);
    refreshLife();
  };

  // 山口补给箱: delivered once the bus is in chapter 2 and parked
  function applyCh2pack() {
    if (!st || today().chapter.id < 2 || !sheltering()) return;
    const pack = YW.Monet.takeCh2pack();
    if (!pack) return;
    for (const k in pack) st.inv[k] = (st.inv[k] || 0) + pack[k];
    UI.setInv(st.inv);
    UI.toast(`山口补给箱已装车<small>${UI.lootText(pack)}</small>`, YW.Monet.icon('ch2pack'), 3.6);
    refreshLife();
  }
  YW.Monet.onChange(() => applyCh2pack());

  function refreshLife() {
    if (st.phase === 'prep') sync();
    else {
      lifeStocks();
      UI.setInv(st.inv);
      UI.setVstat(st.inv.fuel, st.warmth);
      plantUI();
      persist();
    }
  }

  function gardenVisible() {
    if (!st.built.garden || st.sheet || !(['prep', 'road'].includes(st.phase) || sheltering())) return false;
    const phase = st.road.stop?.phase;
    return st.phase !== 'road' || phase !== 'parked' && phase !== 'braking' && phase !== 'leaving';
  }

  function canTendGarden() {
    return gardenVisible() && !st.busy && !heroOut() && !YW.Clock.paused;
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

  function plantUI() {
    const visible = gardenVisible();
    UI.show('plant', visible);
    if (!visible) return;
    UI.el.plant.dataset.mode = st.phase;
    const crop = st.life.crop;
    const enabled = canTendGarden();
    if (!crop.planted) {
      UI.setPlant({ name: '车顶小菜园 · 空箱', growth: null, btn: '播种', enabled: enabled && st.inv.seed > 0,
        sub: !enabled ? '回车上再照料' : st.inv.seed > 0 ? '用 1 份种子种一批生菜' : '缺少种子，可去路边小花圃寻找' });
    } else if (crop.growth >= 1) {
      UI.setPlant({ name: '生菜 · 成熟', growth: 1, btn: '收获', enabled,
        sub: '收获 ' + D.RULES.harvestVeg + ' 份生菜，可继续播种' });
    } else if (crop.wateredBy) {
      UI.setPlant({ name: '生菜 · 生长中', growth: crop.growth, btn: '生长中…', enabled: false,
        sub: crop.wateredBy === 'weather' ? '雨已浇透菜箱，等它长大' : '已经浇透，约 ' + D.RULES.growSeconds + ' 秒成熟' });
    } else {
      const source = waterSource();
      UI.setPlant({ name: '生菜 · 缺水', growth: crop.growth, btn: source ? '浇水' : '等雨来', enabled: enabled && !!source,
        sub: source ? '使用 1 份' + D.MAT[source].name : '下雨时菜箱会自动湿润' });
    }
  }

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
    plantUI();
    if (sheltering()) UI.setCampProduction(st);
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
    if (!canTendGarden()) return;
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
    if (!canTendGarden() || st.life.crop.growth < 1) return;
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
    if (!canTendGarden()) return;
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
    S.bus.speed = 0;
    S.horde.goalShow = 0;
    placeCampSupply();
    UI.show(['chase', 'stopx', 'morningDeparture'], false);
    UI.show(['nightBtn', 'inv', 'pauseBtn', 'campProduction'], true);
    refreshLife();
    applyBigpack();          // bought on the road: unpacked at the first safe stop
  }

  function roadReport() {
    const stop = st.road.stop;
    return {
      siteId: roadSite().id, stopped: !!stop?.stopped, banked: stop?.banked || {}, lost: stop?.lost || {},
      fuelUsed: st.road.fuelUsed,
    };
  }

  function advanceToMorning() {
    YW.Cabin.close();
    st.morning = {
      x: S.bus.x, radio: S.bus.decor.radio > 0 ? 1 : 0,
      bolts: st.road.bolts, firstLeg: roadReport(),
    };
    st.day += 1;
    st.road = freshRoad(st.morning.bolts);
    enterDawn();
  }

  function enterDawn() {
    st.phase = 'dawn';
    S.phase = 'road';
    S.follow = true;
    const b = S.bus;
    Object.assign(b, { x: st.morning.x, speed: 0, head: 0, running: false, shake: 0, nameP: 1 });
    b.decor.radio = st.morning.radio || 0;
    Object.assign(S.look, { tod: 0.19, rain: 0.16, flash: 0, powerCut: 0, cityness: 0, smoke: 0.13, farHorde: 0, sirens: 0 });
    placeCampSupply();
    S.horde.x = b.x - 2500;
    S.horde.show = S.horde.goalShow = 0;
    Object.assign(hero(), { x: BUS.slots.bed + 28, y: 0, state: 'idle', dir: 1, pack: false, hold: null });
    UI.show(['nightBtn', 'chase', 'stopx'], false);
    UI.show(['morningDeparture', 'inv', 'vstat', 'pauseBtn', 'campProduction'], true);
    camCamp();
    S.snapCam();
    refreshLife();
    const sub = st.life.night ? nightSummary('昨晚') : '车上的家具、作物和库存都留了下来。';
    UI.caption('天亮了。', sub, 3.6, 'above-bus');
  }

  G.departDayTwo = async function () {
    if (st?.phase !== 'dawn' || st.busy || YW.Clock.paused || document.querySelector('#modals .veil')) return;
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
    UI.show(['morningDeparture', 'campProduction', 'plant'], false);
    UI.setInv(st.inv);
    await toBus(BUS.slots.driver);
    const b = S.bus;
    Object.assign(hero(), { state: 'drive', dir: 1, pack: false, hold: null });
    Object.assign(b, { head: 1, running: true, shake: 0.75 });
    S.horde.x = b.x - 700;
    S.horde.down = new Map();
    S.horde.goalShow = 1;
    st.road.hordeV = 185;
    st.phase = 'road';
    S.phase = 'road';
    st.busy = false;
    tween(b, { speed: 255 }, 2.8, Ease.inQuad);
    sfx('engineStart');
    UI.show(['chase', 'vstat', 'pauseBtn'], true);
    UI.caption(`第${dayName(st.day)}天 · 上路`, today().go || '继续往西，沿途留意能补给的地方。', 3);
    plantUI();
  };

  async function ending() {
    YW.Cabin.close();
    const b = S.bus;
    UI.caption('雨越下越大。找个地方，停下来过夜吧。', '', 3.4);
    tween(b, { speed: 0 }, 4.5, Ease.outCubic);
    await wait(4.6);
    b.running = false;
    b.head = 0;
    S.bus.shake = 0.4;
    const h = hero();
    Object.assign(h, { state: 'idle', y: 0, pack: false, hold: null, blanket: false, smile: false });
    if (st.built.bed) {
      await walkTo(CABIN_PLACES.bed[0], 'bus');
      Object.assign(h, { state: 'sleep', dir: 1, sleepProgress: 0 });
      await tween(h, { sleepProgress: 1 }, S.reduceMotion ? 0.01 : 0.82, Ease.inOutSine);
    } else {
      await walkTo(-70, 'bus');
      h.state = 'sit'; h.y = 0; h.dir = -1;
    }
    const full = st.built.bed && st.built.lamp;
    const line = st.day >= 2 ? (today().night || [`第${dayName(st.day)}晚。`, `${campSupply().name}里也许还有能用的东西。`])
      : full ? ['外面下着大雨，车里很暖和。', '这是离开小镇后的第一晚。']
      : st.built.lamp ? ['有灯，却没有床。', '靠着车厢睡一晚吧。下次多带点布和木板。']
      : st.built.bed ? ['有一张床，车里还缺灯。', '去营地检修棚找电线和废铁吧。']
      : ['车里又冷又黑。', '去营地检修棚找点建材，先把床或灯装上一样。'];
    UI.caption(line[0], line[1], 5, 'above-bus');
    await wait(2.2);
    if (st.day === 1) {
      tween(b, { nameP: 1 }, 1.8, Ease.inOutSine);
      UI.toast('这辆车有了名字：<b>余温号</b>', 'bus', 3.4);
    }
    st.road.camZ = 1; st.road.camLift = 0; st.road.camShift = 0;
    tween(st.road, { camZ: 0.78, camLift: 40, camShift: 30 }, 4, Ease.inOutSine);
    enterCamp();
  }

  G.endNight = function () {
    if (st?.phase !== 'camp' || st.busy || YW.Clock.paused || document.querySelector('#modals .veil')) return;
    const ration = ['meal', 'food', 'veg'].find((key) => st.inv[key] >= D.NIGHT.food);
    const drink = st.inv.water >= D.NIGHT.water;
    if (ration) st.inv[ration] -= D.NIGHT.food;
    if (drink) st.inv.water -= D.NIGHT.water;
    const before = st.warmth;
    const change = (ration === 'meal' ? D.NIGHT.warmMeal : 0) - D.NIGHT.shortfall * (Number(!ration) + Number(!drink));
    st.warmth = clamp(st.warmth + change, 0, 100);
    st.life.night = { ration, drink, change: st.warmth - before };
    UI.setInv(st.inv);
    // the chapter goes on to the next morning; after its last night comes the chapter end screen
    YW.Monet.interstitial('night').then(() => { if (!today().last) advanceToMorning(); else showEnd(); });
  };

  function nightSummary(when = '今晚') {
    const night = st.life.night;
    const food = night.ration ? `${D.MAT[night.ration].name} −${D.NIGHT.food}` : `${when}缺口粮`;
    const water = night.drink ? `净水 −${D.NIGHT.water}` : `${when}缺净水`;
    const warmth = night.change ? ` · 家的温度 ${night.change > 0 ? '+' : '−'}${Math.abs(night.change)}` : '';
    return food + ' · ' + water + warmth;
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
    applyCh2pack();
    if (chapter.id === 2 && !YW.Monet.owned('ch2pack') && !st.said.ch2pack) {
      st.said.ch2pack = true;
      setTimeout(async () => {
        if (st.phase !== 'dawn' || document.querySelector('#modals .veil')) return;
        const p = YW.Monet.PRODUCTS.find((x) => x.sku === 'ch2pack');
        const go = await UI.ask(`${YW.Monet.icon('ch2pack')} ${p.name}`, `<p>${p.desc}</p><p class="stopline">第二章的路上会有僵尸闯进停靠点，手枪站在原地就能把它们打退。</p>`,
          [{ label: '先不用', value: false }, { label: `¥${p.price} 购买`, value: true, cls: 'primary' }]);
        if (go) await YW.Monet.buy('ch2pack');
      }, 4600);
    }
  }

  function showEnd() {
    const chapter = today().chapter, next = D.dayDef(st.day + 1);
    YW.Cabin.close();
    st.phase = 'end';
    sfx('finish');
    UI.show(['chase', 'vstat', 'pauseBtn', 'plant', 'stopx', 'nightBtn', 'campProduction', 'morningDeparture'], false);
    const I = D.ICON;
    const built = D.RECIPES.map((R) => `<div class="${st.built[R.id] ? '' : 'no'}">${I[R.id]}${R.name.replace('一张', '').replace('一盏', '')}</div>`).join('');
    const chips = D.MAT_ORDER.concat(['rain']).filter((k) => st.inv[k] > 0).map((k) => `<span>${I[k]}${D.MAT[k].name}<b>${st.inv[k]}</b></span>`).join('') || '<span>空空的背包</span>';
    const produced = [[st.life.harvest, '收获生菜'], [st.life.purified, '净化出净水'], [st.life.cooked, '做成热餐']]
      .filter(([count]) => count > 0).map(([count, label]) => `${label} ${count} 份`).join(' · ');
    const wishes = [];
    if (st.inv.fuel < D.RULES.nextDayFuel) wishes.push('找到更多燃油');
    if (!st.built.lamp) wishes.push('给车里装一盏灯');
    if (!st.built.bed) wishes.push('造一张能睡的床');
    wishes.push('在车顶装太阳能板', '救一个会修车的人', '把车顶都种上菜');
    const v = UI.modal(`
      <div class="mh"><h2>${st.m2Preview ? 'M2 试玩完成' : `${chapter.name}完成 · ${chapter.title}`}</h2></div>
      <div class="mb">
        <p>余温号又平安过了一晚。今天带回的东西，已经收进车厢。</p>
        <div class="sum">
          <div><span>准备用时</span><b>${st.spent}<small> 分钟</small></b></div>
          <div><span>剩余时间</span><b>${st.remaining}<small> 分钟</small></b></div>
          <div><span>家的温度</span><b>${st.warmth}<small>/100</small></b></div>
        </div>
        <div class="lbl2">车上有了</div>
        <div class="built">${built}</div>
        <p class="stopline"><b>过夜补给</b>　${nightSummary()}</p>
        ${produced ? `<p class="stopline"><b>一路的收成</b>　${produced}</p>` : ''}
        <div class="lbl2">过夜后剩余物资</div>
        <div class="chips">${chips}</div>
        ${st.morning?.firstLeg && !st.m2Preview ? `<p class="stopline">${stopSummary(st.morning.firstLeg)}</p>` : ''}
        <p class="stopline">${stopSummary(roadReport())}</p>
        <p class="wish">下一段路想做的事：${wishes.slice(0, 3).map((w) => `<b>${w}</b>`).join(' · ')}</p>
        ${next ? `<div class="next-chapter"><span>下一章</span><b>${next.chapter.name} · ${next.chapter.title}</b><small>${next.chapter.teaser || ''}</small></div>` : ''}
        <div class="row">${next ? '<button class="btn ghost" id="againBtn">返回标题</button><button class="btn primary" id="nextChapterBtn">继续旅程</button>'
          : '<button class="btn primary" id="againBtn">返回标题</button>'}</div>
      </div>`, 'end');
    const btn = v.querySelector('#againBtn');
    const go = v.querySelector('#nextChapterBtn');
    setTimeout(() => (go || btn).focus({ preventScroll: true }), 100);
    btn.addEventListener('click', () => { resetRunUI(); G.boot(); });
    // the bus, its furniture and stock roll on into the next chapter's first morning
    go?.addEventListener('click', () => { v.remove(); advanceToMorning(); chapterCard(next.chapter); });
  }

  /* ---------------- per-frame hook ---------------- */
  S.onUpdate = function (dt) {
    if (!st) return;
    if (st.phase === 'road') roadUpdate(dt);
    if (st.phase === 'prep' || st.phase === 'road' || sheltering()) updateGarden(dt);
    if (YW.Cabin.active()) camCabin();
    else if (S.follow) roadCam();
    // keep title/intro camera alive
    if (st.phase === 'title') { S.camGoal.cx = 6 + Math.sin(S.t * 0.15) * 18; }
  };

  /* ---------------- input ---------------- */
  G.tap = function (sx, sy) {
    if (!st) return;
    const [wx, wy] = S.toWorld(sx, sy);
    const b = S.bus;
    if (YW.Cabin.active()) { YW.Cabin.tap?.(wx, wy); return; }
    const inBus = wx > b.x - 285 && wx < b.x + 290 && wy > S.floorY() - 270 && wy < W.GROUND + 4;
    if (gardenVisible() && inBus && wy < S.floorY() + BUS.roof + 10 &&
      Math.abs(wx - b.x - BUS.slots.garden) < 110) {
      G.plantAction();
      return;
    }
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
      else if (e.key === 'Enter' || e.key === 'e' || e.key === 'E') G.stopLeave();
      return;
    }
    if (YW.Scav.open) {
      if ((e.key === 'Enter' || e.key === ' ') && !e.target?.closest?.('.sc-cont:not(:disabled)')) {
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
    if (!(st.phase === 'road' || (sheltering() && !st.busy) || (st.phase === 'prep' && !st.busy))) return;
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
