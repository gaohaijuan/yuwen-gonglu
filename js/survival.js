/* Daily care, perishable stock, and the survivor radio messages. */
(function () {
  'use strict';
  const YW = window.YW;
  const { NIGHT, CLOTHES, POWER } = YW.DATA;
  const RULES = { thirst: 3, hunger: 5, cold: 3, toilet: 4, waste: 3, freshness: 5, coatCloth: 3 };
  const FOODS = ['meal', 'veg', 'food'];
  const FRESH = ['veg', 'meal'];
  const TRACKS = [
    { id: 'rain', name: '雨夜留声', song: '车窗上的雨', step: 0.52, voice: 'triangle',
      notes: [72, 76, 79, 76, 74, 0, 72, 69, 67, 69, 72, 0, 76, 79, 81, 79, 76, 74, 72, 0] },
    { id: 'road', name: '公路音乐台', song: '向西的车轮', step: 0.29, voice: 'triangle',
      notes: [65, 69, 72, 74, 72, 0, 69, 72, 67, 71, 74, 76, 74, 0, 71, 74, 69, 72, 76, 79, 76, 74, 72, 0] },
    { id: 'signal', name: '幸存者联络频段' },
    { id: 'porch', name: '公路唱片 · 第一面', song: '门廊的灯', step: 0.43, voice: 'sine', album: true,
      notes: [76, 79, 83, 84, 0, 83, 79, 74, 76, 79, 81, 83, 81, 79, 76, 0, 74, 76, 79, 76, 74, 71, 72, 0] },
    { id: 'lake', name: '公路唱片 · 第二面', song: '湖上清晨', step: 0.63, voice: 'triangle', album: true,
      notes: [67, 72, 0, 76, 74, 72, 71, 0, 65, 69, 0, 72, 76, 74, 67, 0, 69, 74, 79, 76, 72, 0] },
  ];
  const SIGNALS = [
    { id: 'marker', day: 1, label: '路况播报', name: '西行补给联络',
      text: '这里是西行互助台。看到营地旁的白色反光带了吗？我们在那里放了瓶装水和一包种子。',
      action: '按坐标取补给', reward: { water: 2, seed: 1 }, reply: '反光带下面真的有个补给袋。' },
    { id: 'sos', day: 3, label: '求救', name: '护林员阿禾',
      text: '车台收到请回答。我躲在护林站，水已经喝完了。能在营地路牌下放一瓶水吗？我有一盒旧冰箱备件。',
      action: '留 1 瓶水援助', cost: { water: 1 }, reward: { cooler: 1, cloth: 2 }, reply: '阿禾取走了水，按约留下一盒备件和两卷布。' },
    { id: 'crew', day: 5, label: '招募', name: '领航员阿栖',
      text: '我是阿栖，守着湖边电台。我认识下一段路，你们有空就回个信号。我可以加入车队，从这里给你们报路和准备补给。',
      action: '邀请阿栖加入车队', reply: '阿栖加入了车队，答应在明早的出发点提前放好补给。' },
  ];
  const FATAL = {
    thirst: '连续三天没喝净水，死于脱水。',
    hunger: '连续五天没吃东西，死于饥饿。',
    cold: '连续三个寒夜没有保暖，死于失温。',
    toilet: '连续四天没有如厕，身体撑不住了。',
    waste: '污水箱的如厕废水连续三晚没有清理，死于严重污染。',
    condition: '饥饿、寒冷或卫生问题耗尽了生命值。',
  };
  const DAILY = () => ({ ration: '', drank: false, relieved: false, settled: false });
  const GARMENT_STATES = ['clean', 'dirty', 'wet', 'hanging', 'dry'];

  /* 生命账: every point taken off health is written down with its cause, and comes back once that cause is dealt with.
     condition marks return in full when fixed; injuries come back by bandaging (cloth 1) or a few nights' sleep;
     fatigue from driving all night comes back with the next proper night's sleep. */
  const MARKS = {
    thirst: { label: '缺水', fix: '喝一瓶净水就恢复', kind: 'condition' },
    hunger: { label: '饥饿', fix: '吃一顿饭就恢复', kind: 'condition' },
    cold: { label: '受冻', fix: '穿上棉衣、开暖风，或睡一个不冷的夜就恢复', kind: 'condition' },
    toilet: { label: '一直没如厕', fix: '去如厕就恢复', kind: 'condition' },
    waste: { label: '污水箱太脏', fix: '清理车底污水箱就恢复', kind: 'condition' },
    injury: { label: '受伤', fix: '用急救药品全部恢复；用布料包扎恢复 8 点；不处理就靠每晚睡觉慢慢好', kind: 'injury' },
    fatigue: { label: '连夜赶路没睡', fix: '在营地好好睡一晚就恢复', kind: 'fatigue' },
  };
  const BANDAGE = { cloth: 1 }, BANDAGE_HEAL = 8;
  function mark(st, id, amount) {
    const h = st.survival, take = Math.min(Math.round(amount), h.hp);
    if (take <= 0) return 0;
    h.hp -= take;
    const m = h.marks.find((x) => x.id === id);
    if (m) m.amount += take; else h.marks.push({ id, amount: take });
    return take;
  }
  // give back what a mark took (all of it, or up to `limit` points); tells the game so it can say so
  function heal(st, id, limit = Infinity) {
    const h = st.survival, m = h.marks.find((x) => x.id === id);
    if (!m) return 0;
    const back = Math.min(m.amount, limit, 100 - h.hp);
    m.amount -= Math.min(m.amount, limit);
    if (m.amount <= 0) h.marks.splice(h.marks.indexOf(m), 1);
    h.hp += back;
    if (back > 0) YW.Survival.onHeal?.(MARKS[id].label, back);
    return back;
  }

  function createClothing(saved) {
    const worn = saved?.worn === null || Object.hasOwn(CLOTHES.items, saved?.worn) ? saved.worn : CLOTHES.first;
    const pieces = Object.fromEntries(Object.keys(CLOTHES.items).map((id) => {
      const piece = saved?.pieces?.[id];
      const state = id !== worn && GARMENT_STATES.includes(piece?.state) ? piece.state : 'clean';
      const dry = state === 'dry' ? 1 : state === 'hanging' ? YW.U.clamp(Number(piece.dry) || 0, 0, 1) : 0;
      return [id, { state, dry }];
    }));
    return { worn, pieces };
  }

  function takeOff(clothing) {
    if (clothing.worn) Object.assign(clothing.pieces[clothing.worn], { state: 'dirty', dry: 0 });
    clothing.worn = null;
  }

  function create(saved) {
    const power = saved?.power;
    return {
      hp: 100, thirst: 0, hunger: 0, cold: 0, toilet: 0, wasteDays: 0, waste: 0, coat: false,
      outdoorDay: 0, crew: '', delivery: 0, ...saved,
      quiltOwned: !!(saved?.quiltOwned || saved?.coat),
      // Before the shared tank, all stored waste came from the toilet.
      wasteHasSewage: !!saved?.waste && (saved.wasteHasSewage ?? true),
      power: {
        charge: YW.U.clamp(Number(power?.charge) || 0, 0, POWER.capacity),
        mode: Object.hasOwn(POWER.labels, power?.mode) ? power.mode : 'off',
      },
      clothing: createClothing(saved?.clothing),
      // the bus's own wounds: a cracked windscreen and a dented body (0..3 each), see Game.damageBus
      wreck: { glass: YW.U.clamp(Math.round(saved?.wreck?.glass) || 0, 0, 3), body: YW.U.clamp(Math.round(saved?.wreck?.body) || 0, 0, 3) },
      marks: Array.isArray(saved?.marks) ? saved.marks.filter((m) => MARKS[m?.id] && m.amount > 0).map((m) => ({ id: m.id, amount: Math.round(m.amount) })) : [],
      daily: { ...DAILY(), ...saved?.daily },
      fresh: Object.fromEntries(FRESH.map((key) => [key, (saved?.fresh?.[key] || []).map((batch) => ({ ...batch }))])),
      radio: { station: 'rain', on: true, answered: {}, ...saved?.radio },
    };
  }

  function trackStock(st) {
    for (const key of FRESH) {
      const queue = st.survival.fresh[key];
      const change = (st.inv[key] || 0) - queue.reduce((sum, batch) => sum + batch.count, 0);
      if (change > 0) {
        const last = queue[queue.length - 1];
        if (last?.day === st.day) last.count += change;
        else queue.push({ day: st.day, count: change });
      }
      let used = -change;
      while (used > 0 && queue.length) {
        const take = Math.min(used, queue[0].count);
        queue[0].count -= take;
        used -= take;
        if (!queue[0].count) queue.shift();
      }
    }
  }

  function food(st) { return FOODS.find((key) => st.inv[key] >= NIGHT.food); }

  function eat(st) {
    const d = st.survival.daily;
    if (d.ration || d.settled) return false;
    const ration = food(st);
    if (!ration) return false;
    st.inv[ration] -= NIGHT.food;
    d.ration = ration;
    trackStock(st);
    heal(st, 'hunger');
    return true;
  }

  function drink(st) {
    const d = st.survival.daily;
    if (d.drank || d.settled || st.inv.water < NIGHT.water) return false;
    st.inv.water -= NIGHT.water;
    d.drank = true;
    heal(st, 'thirst');
    return true;
  }

  function relieve(st) {
    const h = st.survival;
    if (h.daily.relieved || h.daily.settled) return false;
    h.daily.relieved = true;
    if (st.built.toilet) addWaste(st, true);
    heal(st, 'toilet');
    return true;
  }

  const hasWasteTank = (built) => !!(built.toilet || built.shower);
  function addWaste(st, sewage = false) {
    st.survival.waste++;
    if (sewage) st.survival.wasteHasSewage = true;
  }

  const hasClimatePower = (st) => !!(st.built.battery && st.built.ac && st.survival.power.charge >= POWER.nightCost);
  const climateMode = (st) => hasClimatePower(st) ? st.survival.power.mode : 'off';
  const freezing = (day) => !!YW.DATA.dayDef(day)?.freezing;
  const hot = (day) => !!YW.DATA.dayDef(day)?.hot;
  const coldTonight = (st) => freezing(st.day) && !st.survival.coat && climateMode(st) !== 'heat';

  function spoil(st) {
    const lost = {};
    if (st.built.fridge) return lost;
    for (const key of FRESH) {
      const queue = st.survival.fresh[key];
      while (queue.length && st.day - queue[0].day + 1 >= RULES.freshness) {
        const { count } = queue.shift();
        lost[key] = (lost[key] || 0) + count;
        st.inv[key] -= count;
      }
    }
    return lost;
  }

  function settle(st, freezing, { sleep = true } = {}) {
    const h = st.survival, d = h.daily;
    if (d.settled) return null;
    trackStock(st);
    const autoFood = eat(st), autoWater = drink(st);
    d.settled = true;
    const climate = climateMode(st);
    if (climate !== 'off') h.power.charge -= POWER.nightCost;
    if (!hasClimatePower(st)) h.power.mode = 'off';
    const cold = freezing && !h.coat && climate !== 'heat';
    h.thirst = d.drank ? 0 : h.thirst + 1;
    h.hunger = d.ration ? 0 : h.hunger + 1;
    h.cold = cold ? h.cold + 1 : 0;
    h.toilet = d.relieved ? 0 : h.toilet + 1;
    h.wasteDays = h.wasteHasSewage ? h.wasteDays + 1 : 0;
    const harms = [
      ['thirst', h.thirst, 12, '缺水'], ['hunger', h.hunger, 6, '饥饿'],
      ['cold', h.cold, 9, '寒冷'], ['toilet', h.toilet, 3, '未如厕'], ['waste', h.wasteDays, 5, '污物未清'],
    ];
    const missing = harms.filter(([, days]) => days > 0);
    const fatal = missing.find(([type, days]) => days >= RULES[type]);
    const lost = spoil(st);
    const before = h.hp;
    if (!cold) heal(st, 'cold');                     // a night that was not cold gives the frost back
    const damage = missing.reduce((sum, [, days, base]) => sum + base + (days - 1) * 2, 0);
    for (const [type, days, base] of missing) mark(st, type, base + (days - 1) * 2);
    if (!damage && sleep) {
      // a quiet night: the sleep itself mends fatigue, then wounds a little, then anything left unexplained
      let rest = restPoints(st) + (climate === 'cool' && hot(st.day) ? POWER.coolRest : 0);
      heal(st, 'fatigue');
      rest -= heal(st, 'injury', rest);
      const loose = 100 - h.hp - h.marks.reduce((sum, m) => sum + m.amount, 0);
      if (rest > 0 && loose > 0) h.hp += Math.min(rest, loose);
    }
    if (fatal) h.hp = 0;
    return {
      ration: d.ration, drink: d.drank, autoFood, autoWater, lost, climate, hp: h.hp, hpChange: h.hp - before,
      harms: missing.map(([, , , label]) => label), death: h.hp ? '' : FATAL[fatal?.[0] || 'condition'],
    };
  }

  function freshRemaining(st) {
    const oldest = Math.min(...FRESH.map((key) => st.survival.fresh[key][0]?.day ?? Infinity));
    return Number.isFinite(oldest) ? Math.max(1, RULES.freshness - (st.day - oldest)) : null;
  }

  const newDay = (st) => { st.survival.daily = DAILY(); };
  const fatalCold = (st) => coldTonight(st) && st.survival.cold + 1 >= RULES.cold;
  const hurt = (st, points, fatigue = false) => mark(st, fatigue ? 'fatigue' : 'injury', points);
  // how well a night's sleep mends you depends on how homely the bus is (家的温度): that is what the furniture,
  // the warm light and a whole windscreen are for
  const REST = [[70, 10, '睡得好'], [40, 6, '睡得一般'], [0, 2, '睡不好']];
  const restTier = (st) => REST.find(([min]) => (st.warmth ?? 0) >= min);
  const restPoints = (st) => restTier(st)[1];
  YW.Survival = { RULES, MARKS, BANDAGE, BANDAGE_HEAL, REST, restTier, restPoints, mark, heal, hurt, TRACKS, SIGNALS, create, takeOff, trackStock, food, eat, drink, relieve, settle, freshRemaining, newDay,
    hasWasteTank, addWaste, hasClimatePower, climateMode, hot, freezing, coldTonight, fatalCold };
})();
