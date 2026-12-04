/* Chapter six: 松溪谷. Winter in a cave behind the bus, then a palisaded camp that grows into a village.
   Why a cave: the bus heater burns diesel and the battery lasts one night of light; a steel cabin is no place
   for an open fire. A dry cave with a smoke crack can hold a fire, and the bus parked across its mouth is a wall. */
(function () {
  'use strict';
  const YW = window.YW, { UI, Scene: S, U } = YW;
  const I = YW.DATA.ICON;
  const SKU = 'winterLanterns';
  const SPRING_DAY = 8;
  const names = { wood: '原木', fuel: '柴火', straw: '稻草', stone: '山石', iron: '旧铁', food: '食物', seed: '菜种', diesel: '柴油' };
  const icons = { wood: 'wood', fuel: 'firewood', straw: 'straw', stone: 'scrap', iron: 'hardware', food: 'food', seed: 'seed', diesel: 'fuel' };
  const BLOCK_DIESEL = 3, HEATER_DIESEL = 4;
  const COMFORT = 8;   // below this the cave is too cold to sleep through: health drops 3 per degree
  // the cave's sleeping room: bedrolls → log bunks → a cleared back chamber
  const rooms = [
    { name: '一张地铺', beds: 1 },
    { name: '木床铺', beds: 3, cost: { wood: 4 } },
    { name: '里间', beds: 5, cost: { wood: 3, iron: 2 } },
  ];
  // walls: Kingdom-style palisade ends on both sides of the camp; spring moves the right one out to the river
  const walls = [
    { name: '无遮挡' },
    { name: '尖木桩栅栏', cost: { wood: 8 }, note: '两道削尖的原木桩，左边挡住林子，右边挡住河滩。游荡者进不了营地。' },
    { name: '加固栅栏门', cost: { wood: 4, iron: 3 }, note: '加铁箍，换上能闩死的木门。大块头也撞不开。' },
    { name: '瞭望台', cost: { wood: 5, stone: 2 }, note: '门边搭一座瞭望台。尸群还没到栅栏，就能先在台上放倒几个。' },
  ];
  const visitors = [
    { id: 'he', name: '阿禾', role: '拾柴 · 菜园', day: 3, color: '#7d9869',
      story: '「我在山那边看见你们的烟，还有一圈尖木桩。霜冻毁了我的地，种子还留着几粒。」',
      winter: '每天去林边拾回柴火 2。', spring: '开春后照料菜园，菜长得快一倍。' },
    { id: 'xu', name: '许师傅', role: '木工', day: 4, color: '#a7765a',
      story: '「我在工棚里熬了两个月。给我一张铺，我会伐木，也会搭房子。」',
      winter: '每天带回原木 2。', spring: '开春后搭木屋少用 3 根原木。' },
    { id: 'lan', name: '兰姐', role: '捕鱼', day: 5, color: '#718b9f',
      story: '「我以前在这条河上打鱼。冰面哪里厚、哪里有鱼窝，我都知道。」',
      winter: '冰洞凿开后，每天钓回食物 2。', spring: '开春后照看鱼塘，鱼长得快一倍。' },
  ];
  const byId = Object.fromEntries(visitors.map(person => [person.id, person]));
  const winterSky = [
    { name: '阴晴', low: -5, snow: 0 }, { name: '小雪', low: -8, snow: 0.35 },
    { name: '风雪', low: -13, snow: 1 }, { name: '晴冷', low: -6, snow: 0 },
    { name: '小雪', low: -8, snow: 0.35 }, { name: '风雪', low: -11, snow: 0.8 }, { name: '阴冷', low: -7, snow: 0 },
  ];
  const springSky = [{ name: '回暖', low: 2, snow: 0 }, { name: '细雨', low: 4, snow: 0 }, { name: '晴', low: 6, snow: 0 }, { name: '倒春寒', low: -2, snow: 0 }];
  // who comes in the night: walkers are held by any palisade, a brute breaks a plain one
  const THREAT = { 2: 'walkers', 4: 'walkers', 6: 'brute', 7: 'walkers' };
  const threatOf = (day) => THREAT[day] || (day >= SPRING_DAY && day % 3 === 0 ? (day % 2 ? 'brute' : 'walkers') : null);
  const gathering = {
    forest: { label: '林边', title: '林边枯木', verb: '去林边伐木', out: { wood: 4, fuel: 2, straw: 1 }, scene: 'wForest', dur: 6,
      note: '挑站着枯死的松树砍，木头干，劈开就能烧。树下还能扯一把干草。' },
    kiln: { label: '旧砖窑', title: '旧砖窑', verb: '进砖窑搜找', out: { iron: 3, stone: 2, straw: 3 }, scene: 'wKiln', dur: 8, danger: 0.45,
      note: '窑里留着铁条、窑门的铁件，还有当年垫砖坯的稻草。里面黑，可能躲着僵尸。' },
  };
  const labels = { cave: '岩洞', fire: '火塘', logs: '柴堆', scree: '碎石坡', wall: '栅栏', river: '冰河', garden: '菜园', pond: '鱼塘', cabin: '木屋', guest: '来访者' };
  let root, el, home, hooks, focus, job, effect, walker, dog, time, nightLight, modal, showDecor, saved, busy, busX, driving = false;
  const SHOW = { wood: 'wood', stone: 'stone', iron: 'iron', seed: 'seed', food: 'food', fuel: 'firewood', straw: 'straw' };
  const shown = (loot) => Object.fromEntries(Object.entries(loot).map(([k, n]) => [SHOW[k], n]));
  const BUILD = new Set(['cave', 'wall', 'garden', 'pond', 'cabin', 'river', 'scree', 'logs']);
  const H = (YW.Winter = {});
  H.debug = (patch) => {   // test hook
    if (patch) { Object.assign(home, patch); if ('blocked' in patch) busX = YW.WinterArt.spotX(home.blocked ? 'cave' : 'arrive'); render(); }
    return home;
  };
  const spring = () => home.day >= SPRING_DAY;
  const getSky = () => spring() ? springSky[(home.day - SPRING_DAY) % springSky.length] : winterSky[(home.day - 1) % winterSky.length];
  const describe = (values) => Object.entries(values).map(([key, n]) => names[key] + ' ' + n).join(' · ');
  const have = (cost) => Object.entries(cost).every(([id, n]) => home.stock[id] >= n);
  const add = (stock) => { for (const [id, n] of Object.entries(stock)) home.stock[id] += n; };
  const beds = () => rooms[home.room].beds + home.cabins * 4;
  const portions = () => home.people.length + 1;
  const guarded = () => home.wall > 0 && !home.broken;
  const waiting = () => visitors.find((p) => !home.people.includes(p.id) && home.day >= p.day && guarded() && beds() > portions());
  const knocking = () => visitors.find((p) => !home.people.includes(p.id) && home.day >= p.day);
  const working = (id) => home.people.includes(id) && home.fed;
  // inside the cave: rock keeps the worst of the frost off, the bus and the plank wall stop the draught
  // sleeping on bare rock costs warmth; a straw bed lifts you off it, a straw quilt keeps the heat in
  const warmth = () => getSky().low + (home.cave ? 8 : 0) + (home.blocked ? 3 : 0) + (home.sealed ? 4 : 0) +
    home.fire * 5 + (home.coat ? 2 : 0) + (home.heater ? 8 : 0) + (home.strawBed ? 0 : -3) + (home.strawQuilt ? 3 : 0);
  const signed = (n) => (n > 0 ? '+' : '') + n + '°C';
  const locked = () => !!job || modal || busy || YW.Clock.paused || !!document.querySelector('#modals .veil');
  const validInt = (value, min, max = Infinity) => Number.isInteger(value) && value >= min && value <= max;
  H.valid = (d) => d?.v === 2 && ['survey', 'day', 'night'].includes(d.phase) && validInt(d.day, 1, 1000000) &&
    validInt(d.cave, 0, 1) && validInt(d.room, 0, 2) && validInt(d.wall, 0, 4) && validInt(d.hp, 1, 100) &&
    validInt(d.fire, 0, 3) && validInt(d.garden, 0, 1) && validInt(d.crop, -1, 2) && validInt(d.pond, 0, 1) &&
    validInt(d.fish, -1, 2) && validInt(d.cabins, 0, 1) &&
    Object.keys(names).every(key => validInt(d.stock?.[key], 0)) && Array.isArray(d.picked) &&
    Array.isArray(d.people) && new Set(d.people).size === d.people.length && d.people.every(id => Object.hasOwn(byId, id)) &&
    Array.isArray(d.report) && d.report.every(line => typeof line === 'string');

  function create(st) {
    const stock = { wood: 2, fuel: 2, straw: 0, stone: 0, iron: 0, seed: 2, food: 4, diesel: 0 };
    const carry = { wood: 4, scrap: 2, seed: 3, food: 4 };
    for (const [key, cap] of Object.entries(carry)) stock[key === 'scrap' ? 'iron' : key] += U.clamp(Math.floor(st.inv?.[key] || 0), 0, cap);
    // whatever diesel survived the coast run; never less than enough to park across the cave mouth once
    stock.diesel = U.clamp(Math.floor(st.inv?.fuel || 0), BLOCK_DIESEL + 2, 20);
    const welcome = st.life?.coast?.welcome;
    if (welcome === 'garden') stock.seed++;
    if (welcome === 'table') stock.food++;
    if (welcome === 'berth') stock.wood++;
    return { v: 2, day: 1, phase: 'survey', cave: 0, blocked: false, sealed: false, room: 0, fire: 0, heater: false,
      strawBed: false, strawQuilt: false, wall: 0, broken: false, hole: false, garden: 0, crop: -1, pond: 0, fish: -1, cabins: 0, village: false, fed: true,
      stock, picked: [], people: [], report: [], decor: false, hp: st.survival?.hp || 100, coat: !!st.survival?.coat };
  }

  function available(id) {
    if (home.phase === 'night') return false;
    if (home.phase === 'survey') return id === 'cave';
    if (id === 'cave') return true;
    if (!home.cave) return id === 'forest' || id === 'scree';
    if (id === 'fire') return !spring() || warmth() - home.fire * 5 < COMFORT;
    if (id === 'guest') return !!knocking();
    if (id === 'kiln') return !home.cabins;
    // the woodpile and the palisade stand where the bus is parked on arrival: they come once it is across the cave mouth
    if (id === 'logs' || id === 'wall') return home.blocked;
    if (['garden', 'pond', 'cabin'].includes(id)) return spring() && home.wall >= 4;
    return true;
  }

  const offer = (title, detail, verb, change, options = {}) => ({ title, detail, verb, change, ...options });

  function activity(id) {
    if (gathering[id]) {
      const { title, note, verb, out } = gathering[id];
      if (home.picked.includes(id)) return offer(title, '今天已经去过了。明早再走一趟。');
      return offer(title, note + ' 预计带回 ' + describe(out), verb, null, { gather: true });
    }
    if (id === 'cave') return caveTask();
    if (id === 'fire') {
      const lit = home.fire;
      return offer('洞里的火塘', `顶上的石缝把烟抽出去。已添 ${lit}/3 捆柴，洞里现在 ${signed(warmth())}${lit < 3 ? `，再添一捆能到 ${signed(warmth() + 5)}` : ''}。到 ${COMFORT}°C 才睡得暖。`,
        lit < 3 ? (lit ? '再添一捆柴' : '生火') : '', () => { home.fire++; }, { cost: { fuel: 1 }, reward: '火更旺了', sound: 'flame' });
    }
    if (id === 'scree') {
      if (home.picked.includes('scree')) return offer('碎石坡', '能撬的石块今天都撬下来了。');
      return offer('碎石坡', '崖脚落下的碎石，垒火塘、砌鱼塘、压木屋地基都用得上。', '撬石块',
        () => { home.picked.push('scree'); add({ stone: 3 }); }, { reward: '+山石 3', sound: 'thunk' });
    }
    if (id === 'river') return riverTask();
    if (id === 'logs') return offer('柴堆', `原木 ${home.stock.wood}、柴火 ${home.stock.fuel}。一根原木劈开是 2 捆柴。原木也要留着立栅栏、搭铺位。`,
      home.stock.wood ? '劈一根原木' : '', () => { add({ fuel: 2 }); }, { cost: { wood: 1 }, reward: '+柴火 2', sound: 'thunk' });
    if (id === 'wall') return wallTask();
    if (id === 'garden') {
      if (!home.garden) return offer('菜园', '栅栏里翻一块地，垒上石边。', '开出菜园', () => { home.garden = 1; },
        { cost: { wood: 2, stone: 4 }, reward: '菜园翻好了' });
      if (home.crop < 0) return offer('菜园', '地化开了，可以播种。两晚就能收。', '播种', () => { home.crop = 0; },
        { cost: { seed: 1 }, sound: 'place', reward: '种下了' });
      if (home.crop === 2) return offer('菜成熟了', '摘下来今晚就能吃，还能留一粒种子。', '收菜', () => { home.crop = -1; add({ food: 3, seed: 1 }); },
        { reward: '+食物 3 · 菜种 1', sound: 'loot', ready: true });
      return offer('菜园', `菜苗 ${home.crop}/2，过夜后再来看。`);
    }
    if (id === 'pond') {
      if (!home.pond) return offer('鱼塘', '在河湾边挖一口塘，用石块垒出进水口，河水自己流进来。', '挖鱼塘', () => { home.pond = 1; },
        { cost: { stone: 6, wood: 2 }, reward: '鱼塘挖好了' });
      if (home.fish < 0) return offer('鱼塘', '从河里捞几条活鱼放进去，三晚后能捞。', '放鱼苗', () => { home.fish = 0; },
        { cost: { food: 1 }, sound: 'place', reward: '鱼苗下塘了' });
      if (home.fish === 2) return offer('鱼长大了', '捞一半，留一半接着养。', '捞鱼', () => { home.fish = 1; add({ food: 3 }); },
        { reward: '+食物 3', sound: 'loot', ready: true });
      return offer('鱼塘', `塘里的鱼 ${home.fish}/2，过夜后再来看。`);
    }
    if (id === 'cabin') {
      const cost = { wood: working('xu') ? 7 : 10, stone: 5 };
      if (home.cabins) return offer('木屋', `木屋能睡 4 个人，加上洞里一共 ${beds()} 张床。旧砖窑的砖砌成了灶台。`);
      return offer('木屋', '开春不用再全挤在洞里。拆掉旧砖窑，窑砖拿来压地基、砌灶台，再用原木搭一间能睡 4 人的木屋。', '拆砖窑，搭木屋',
        () => { home.cabins = 1; }, { cost, reward: '木屋搭好了' });
    }
    const person = knocking();
    if (id === 'guest' && person) {
      const room = beds() > portions(), safe = guarded();
      const why = !safe ? '先把栅栏立起来（或修好），营地安全了再请人进来。' : !room ? '洞里没有空铺了，先打木床铺。' : '';
      return offer(person.name + ' · ' + person.role, person.story + (why ? ' ' + why : ' ' + person.winter),
        '请进营地', () => { home.people.push(person.id); }, { disabled: !!why, cost: { food: 1 }, sound: 'finish', reward: person.name + '住进来了' });
    }
    return offer('松溪谷', '看一看四周。');
  }

  function caveTask() {
    if (home.phase === 'survey') return offer('溪边岩洞', '崖底有一处干燥的岩洞，洞口不宽。先进去看看里面有没有东西。', '进洞查看', null, { survey: true });
    if (!home.cave) return offer('溪边岩洞', '洞里还没清干净。', '再进去清理', null, { survey: true });
    if (!home.blocked) return offer('把余温号堵在洞口', `倒车横停在洞口，车身就是一堵铁墙。只开这一小段，用柴油 ${BLOCK_DIESEL} 升。`,
      '倒车堵住洞口', () => { home.blocked = true; }, { cost: { diesel: BLOCK_DIESEL }, reward: '洞口堵上了', drive: true });
    if (!home.sealed) return offer('车身两头还漏风', '车头、车尾和石壁之间各有一道缝，夜里风往洞里灌。钉上木板墙，留一扇小门进出。', '钉木板墙',
      () => { home.sealed = true; }, { cost: { wood: 5 }, reward: '风挡住了 +4°C' });
    if (!home.strawBed) return offer('铺稻草床', '石头地又冷又硬，睡在上面洞里体感 −3°C。用进洞时捡的稻草铺一张厚厚的地铺，再扎一个稻草枕头。',
      '铺稻草床', () => { home.strawBed = true; }, { cost: { straw: 2 }, reward: '稻草床铺好了' });
    if (!home.strawQuilt) return offer('编稻草被', '把稻草编成一床厚被子，夜里盖着，洞里体感 +3°C。', '编稻草被',
      () => { home.strawQuilt = true; }, { cost: { straw: 3 }, reward: '稻草被编好了 +3°C' });
    const next = rooms[home.room + 1];
    if (next) return offer('洞里的铺位', `现在是${rooms[home.room].name}，能睡 ${rooms[home.room].beds} 人。${next.name}能睡 ${next.beds} 人。`,
      home.room ? '清出里间' : '打木床铺', () => { home.room++; }, { cost: next.cost, reward: next.name + '弄好了' });
    return offer('岩洞', `洞里有${rooms[home.room].name}，能睡 ${rooms[home.room].beds} 人。火塘、铺位、余温号，都在石壁里。`);
  }

  function riverTask() {
    if (spring()) {
      if (home.picked.includes('river')) return offer('松溪', '今天的网已经收过了。');
      return offer('松溪', '冰化了，在河湾下一张网。', '下网捕鱼', () => { home.picked.push('river'); add({ food: 2 }); },
        { reward: '+食物 2', sound: 'loot' });
    }
    if (!home.hole) return offer('结冰的河', '冰面有一掌厚。用斧头和铁条凿个冰洞，以后天天能下钩。', '凿冰洞',
      () => { home.hole = true; }, { reward: '冰洞凿开了' });
    if (home.picked.includes('river')) return offer('冰洞', '今天钓过了。冰洞明早还得再敲开一层薄冰。');
    const n = getSky().snow >= 0.8 ? 2 : 3;
    return offer('冰洞', `蹲在冰洞边下钩。${n === 2 ? '风雪天鱼不爱咬钩。' : ''}预计食物 ${n}。`, '冰钓',
      () => { home.picked.push('river'); add({ food: n }); }, { reward: '+食物 ' + n, sound: 'loot', fish: true });
  }

  function wallTask() {
    if (home.broken) return offer('栅栏被撞开一段', '昨夜大块头撞断了几根木桩。不修的话，下一拨尸群会直接进来。', '修栅栏',
      () => { home.broken = false; }, { cost: { wood: 2 }, reward: '栅栏修好了' });
    if (spring() && home.wall === 3) return offer('把栅栏往外扩', '开春要种地、挖塘、搭木屋。把右边那道栅栏挪到河边，圈出一大片地。河边土软，门柱底下要垫山石。', '扩建栅栏',
      () => { home.wall = 4; }, { cost: { wood: 10, stone: 4 }, reward: '营地扩大了' });
    const next = walls[home.wall + 1];
    if (!next || home.wall >= 3) return offer(walls[Math.min(home.wall, 3)].name, home.wall >= 4 ? '栅栏圈住了岩洞、菜园、鱼塘和木屋。' : '营地两头都有栅栏，门边有瞭望台。');
    const forecast = threatOf(home.day) ? ' 今晚林子里有动静。' : '';
    return offer(next.name, next.note + forecast, '立' + next.name, () => { home.wall++; }, { cost: next.cost, reward: next.name + '完工' });
  }

  function save() { saved = hooks.save(home); }

  function weatherLine() {
    const sky = getSky(), t = threatOf(home.day);
    const noise = t === 'brute' ? ' · 林子里有沉重的脚步声' : t ? ' · 傍晚有游荡者的动静' : '';
    return `${spring() ? '春' : '冬'} · ${sky.name}　夜里 ${signed(sky.low)}${home.phase === 'day' ? noise : ''}`;
  }

  function render() {
    root.dataset.phase = home.phase;
    root.dataset.season = spring() ? 'spring' : 'winter';
    el.day.textContent = (spring() ? '开春' : '入冬') + '第 ' + home.day + ' 天';
    el.weather.textContent = weatherLine();
    el.heat.textContent = signed(warmth());
    el.heat.dataset.cold = warmth() < COMFORT;
    el.hp.textContent = home.hp;
    el.residents.textContent = portions() + '/' + beds();
    el.decorate.disabled = !home.cave || !!job;
    el.residentsButton.title = home.people.map(id => byId[id].name + ' · ' + byId[id].role).join('、') || '当前铺位';
    for (const [key, text] of Object.entries(el.stock)) text.textContent = home.stock[key];
    for (const [id, button] of Object.entries(el.spots)) {
      button.hidden = !available(id);
      if (button.hidden) continue;
      const name = id === 'guest' ? knocking()?.name : id === 'river' && spring() ? '松溪' : id === 'river' && home.hole ? '冰洞'
        : id === 'cave' && home.phase === 'survey' ? '溪边岩洞' : labels[id] || gathering[id].label;
      button.textContent = name;
      button.disabled = !!job || busy;
      button.dataset.ready = !!activity(id).ready || (id === 'wall' && home.broken);
      button.setAttribute('aria-pressed', String(focus === id));
    }
    el.tasks.hidden = home.phase === 'night';
    el.report.hidden = home.phase !== 'night';
    el.rest.hidden = home.phase === 'survey';
    el.rest.disabled = !!job || busy;
    el.rest.textContent = home.phase === 'night' ? (home.strawBed ? '躺下睡觉' : '在地上睡') : '准备过夜';
    if (home.phase === 'night') {
      el.reportTitle.textContent = '岩洞里的第 ' + home.day + ' 晚';
      el.reportLines.replaceChildren(...home.report.map(line => Object.assign(document.createElement('li'), { textContent: line })));
      return;
    }
    if (!available(focus)) focus = 'cave';
    const task = activity(focus);
    el.title.textContent = task.title;
    el.detail.textContent = task.detail;
    const cost = task.verb && task.cost;
    el.cost.hidden = !cost;
    el.cost.textContent = cost ? describe(cost) : '';
    el.cost.dataset.missing = !!cost && !have(cost);
    if (cost) el.cost.setAttribute('aria-label', (have(cost) ? '所需材料 ' : '材料不足 ') + describe(cost));
    el.go.hidden = !task.verb;
    el.go.disabled = !!job || busy || !!task.disabled || (!!cost && !have(cost));
    el.go.textContent = job ? '正在动手…' : task.verb || '';
  }

  // one tap does it: if there is something to do here and it can be afforded, the hero goes and does it;
  // otherwise the strip below just explains (what is missing, or why not)
  function select(id) {
    if (!available(id) || locked()) return;
    focus = id;
    render();
    const task = activity(id);
    if (task.verb && !task.disabled && !(task.cost && !have(task.cost))) act();
  }

  /* once the bus stands across the cave mouth the only way in or out is the small door in the left plank wall:
     every walk between inside and outside goes through it */
  const doorX = () => busX - 292 * YW.WinterArt.busScale() + 18 * YW.WinterArt.scale();
  const INSIDE = new Set(['cave', 'fire']);
  function route(to, inside) {
    const pts = [walker.x];
    const through = home.blocked && inside !== !!walker.inside;
    if (through) pts.push(doorX());
    pts.push(to);
    return { pts, inside, through, len: pts.slice(1).reduce((s, x, i) => s + Math.abs(x - pts[i]), 0) };
  }
  function along(r, q) {
    let left = r.len * q;
    for (let i = 1; i < r.pts.length; i++) {
      const seg = Math.abs(r.pts[i] - r.pts[i - 1]);
      if (left <= seg || i === r.pts.length - 1) {
        if (r.through && i > 1) walker.inside = r.inside;   // past the door
        return U.lerp(r.pts[i - 1], r.pts[i], seg ? U.clamp(left / seg, 0, 1) : 1);
      }
      left -= seg;
    }
    return r.pts[r.pts.length - 1];
  }

  function act() {
    if (locked() || !available(focus)) return;
    const task = activity(focus);
    if (!task.verb || task.disabled || (task.cost && !have(task.cost))) return;
    const A = YW.WinterArt, k = A.scale();
    const to = (task.drive ? busX : A.spotX(focus)) + standOff(focus, task) * k;
    const from = walker.x;
    const path = route(to, !task.drive && INSIDE.has(focus) && home.blocked);
    const travel = U.clamp(path.len / (190 * k), 0.25, 4);
    const work = task.gather || task.survey ? 0 : task.drive ? 0.3 : task.fish ? 2.4 : BUILD.has(focus) ? 1.25 : 0.5;
    job = { id: focus, task, from, to, path, started: time, travel, duration: travel + work };
    YW.Audio.sfx('tap');
    render();
  }

  // where the hero stands to work on a spot (world units from its centre)
  function standOff(id, task) {
    if (task?.drive) return YW.Art.BUS.door * YW.WinterArt.busScale() / YW.WinterArt.scale() + 26;   // by the bus door
    // cave and fire: inside the cave (behind the bus once it blocks the mouth), beside the hearth, not in it
    return { cave: 40, fire: -48, wall: -45, scree: 60, river: -45, forest: 70, kiln: -130, logs: -55,
      guest: -50, garden: -80, pond: -95, cabin: -120 }[id] ?? -60;
  }

  /* a close-up search room: walk in, rummage, maybe fight, carry the haul back to camp */
  async function searchRoom({ scene, dur, out, danger = 0, ambushAt = null, tough = 0.35, place = null, flip = false }) {
    const Scav = YW.Scav;
    busy = true;
    render();
    let started = false, left = false;
    Scav.openRoad({ id: scene, duration: dur, bag: {}, place, flip, onSearch: () => { started = true; }, onAbort: () => { left = true; }, onLeave: () => { left = true; },
      backLabel: '回到营地' });
    const scav = document.querySelector('.scav');
    if (scav) {
      scav.querySelector('.sc-return').textContent = '回到营地';
      scav.querySelector('.sc-board').style.display = 'none';
      const tip = scav.querySelector('.sc-bag small'); if (tip) tip.textContent = '回到营地就收进库存';
    }
    const relabel = () => { const b = document.querySelector('.scav .sc-return'); if (b) b.textContent = '回到营地'; };
    while (!started && !left && H.active()) await YW.wait(0.05);
    let done = false;
    if (started && !left) {
      let t0 = YW.Clock.t, ambush = ambushAt ?? (danger && Math.random() < danger ? 0.35 + Math.random() * 0.3 : 2);
      for (;;) {
        await YW.wait(0.05);
        if (left || !H.active()) break;
        const p = U.clamp((YW.Clock.t - t0) / dur, 0, 1);
        if (p >= ambush) {
          ambush = 2;
          const f0 = YW.Clock.t;
          const result = await Scav.roadIntrude(0.6, { tough: Math.random() < tough, cancelled: () => left });
          t0 += YW.Clock.t - f0;
          if (result === 'fled') { left = true; break; }
        }
        Scav.roadProgress(p);
        if (p >= 1) { done = true; break; }
      }
    }
    let haul = null;
    if (done) {
      haul = { ...out };
      if (hooks.state?.()?.companion === 'dog') {
        const keys = Object.keys(haul), key = keys[Math.floor(Math.random() * keys.length)];
        haul[key] += 1;
        YW.Audio.sfx('loot');
        Scav.roadLoot(shown(out)); relabel();
        await YW.wait(0.9);
        Scav.roadDog?.('fetch', shown({ [key]: 1 }));
        await YW.wait(1.9);
      } else {
        YW.Audio.sfx('loot');
        Scav.roadLoot(shown(out)); relabel();
        await YW.wait(1.3);
      }
    }
    Scav.closeRoad();
    busy = false;
    return haul;
  }

  async function gather(id) {
    const G = gathering[id];
    // the forest edge: a different dead tree each day (further along the treeline, lying the other way)
    const tree = id === 'forest' ? { place: [[64, 79, 30], [42, 80, 27], [70, 78, 33], [52, 79, 29]][home.day % 4], flip: home.day % 2 === 0 } : {};
    const haul = await searchRoom({ scene: G.scene, dur: G.dur, out: G.out, danger: G.danger || 0, ...tree });
    if (!H.active()) return;
    if (haul) {
      home.picked.push(id);
      add(haul);
      save();
      // carry it home: a bundle of wood on the shoulder (or a sack from the kiln), set down by the woodpile
      const A = YW.WinterArt;
      walker.carry = '+' + describe(haul);
      walker.load = id === 'forest' ? 'wood' : 'sack';
      walker.route = walker.inside && home.blocked ? [[doorX(), false]] : [];
      walker.route.push([A.spotX('logs') + 40 * A.scale(), null]);
    }
    render();
  }

  // first look inside: the reasoning, then the cave itself (someone's leftovers, and one thing still in there)
  async function survey() {
    if (home.phase === 'survey') {
      modal = true;
      const go = await UI.ask('为什么要找岩洞',
        `<p>余温号的暖风烧柴油，电池只够点一夜灯。铁皮车厢里不能生明火，这个冬天只能靠柴火过。</p>
         <p>这处岩洞三面是石壁，顶上有道石缝能把烟抽走，洞口不宽，余温号正好能横着堵住。坡下是结冰的河，林边有枯木。</p>
         <p>先进去看看，洞里不一定是空的。</p>`,
        [{ label: '再看看', value: false }, { label: '进洞查看', value: true, cls: 'primary' }], 'winter-dialog');
      modal = false;
      if (!go || !H.active()) { render(); return; }
    }
    const haul = await searchRoom({ scene: 'wCave', dur: 5, out: { fuel: 2, iron: 1, straw: 2 }, ambushAt: 0.4, tough: 0 });
    if (!H.active()) return;
    if (haul) {
      home.cave = 1;
      home.phase = 'day';
      add(haul);
      effect = { id: 'cave', time, label: '洞清干净了 +' + describe(haul) };
      focus = 'cave';
      UI.toast('洞里干燥，石缝通风。<small>下一步：把余温号倒进洞口。</small>', 'house', 4);
      save();
    }
    render();
  }

  // reverse the bus across the cave mouth
  async function drive(task) {
    busy = true;
    for (const [key, n] of Object.entries(task.cost)) home.stock[key] -= n;
    render();
    const A = YW.WinterArt, from = busX, to = A.spotX('cave'), door = () => busX + YW.Art.BUS.door * A.busScale();
    // climb in through the door, take the wheel
    YW.Audio.sfx('door');
    for (let q = 0; q < 1 && H.active(); q += 0.08) { walker.x = U.lerp(walker.x, door(), 0.35); walker.alpha = 1 - q; await YW.wait(0.03); }
    walker.hidden = true; walker.alpha = 1;
    driving = true;
    await YW.wait(0.35);
    YW.Audio.sfx('engineStart');
    const t0 = time, dur = 2.8;
    while (time - t0 < dur && H.active()) {
      busX = U.lerp(from, to, U.Ease.inOutSine(U.clamp((time - t0) / dur, 0, 1)));
      walker.x = walker.dest = door();   // the camera rides along with the driver
      await YW.wait(0.016);
    }
    if (!H.active()) return;
    busX = to;
    task.change();
    YW.Audio.sfx('door');
    await YW.wait(0.3);
    driving = false;
    // and climb out again at the door, stepping off to the side
    walker.hidden = false;
    walker.x = door(); walker.alpha = 0;
    for (let q = 0; q <= 1 && H.active(); q += 0.1) { walker.alpha = q; await YW.wait(0.03); }
    walker.alpha = 1;
    walker.dest = door() + 50 * A.scale();
    walker.dir = 1;
    effect = { id: 'cave', time, label: task.reward };
    YW.Audio.sfx('thunk');
    YW.Scene.addTrauma?.(0.1);
    busy = false;
    save();
    render();
  }

  function commit(action) {
    const { task } = action;
    job = null;
    if (task.gather) { gather(action.id); return; }
    if (task.survey) { survey(); return; }
    if (task.drive) { drive(task); return; }
    if (task.cost) for (const [key, n] of Object.entries(task.cost)) home.stock[key] -= n;
    task.change();
    effect = { id: action.id, time, label: task.reward || '' };
    YW.Audio.sfx(task.sound === 'flame' ? 'lamp' : task.sound || 'place');
    if (BUILD.has(action.id) && !task.fish && action.id !== 'scree') { YW.Audio.sfx('finish'); YW.Scene.addTrauma?.(0.12); }
    if (action.id === 'guest' && home.people.length === visitors.length) UI.toast('松溪谷的营地住进了四个人。', 'house', 4);
    checkVillage();
    save();
    render();
  }

  function checkVillage() {
    if (home.village || !home.cabins || !home.garden || !home.pond || home.people.length < 3) return;
    home.village = true;
    setTimeout(() => {
      if (!H.active()) return;
      modal = true;
      UI.ask('松溪村', `<p>一圈栅栏，一口岩洞，${home.cabins} 间木屋，地里有菜，塘里有鱼。山那边看见炊烟的人，正一个个往这边走。</p>
        <p>余温号停在洞口，柴油一滴没多用。这里不再是营地，是一个村子了。</p>`,
        [{ label: '继续建设', value: true, cls: 'primary' }], 'winter-dialog').then(() => { modal = false; });
    }, 900);
  }

  function night() {
    const sky = getSky();
    const need = portions(), eaten = Math.min(home.stock.food, need);
    home.stock.food -= eaten;
    home.fed = eaten === need;
    const degree = warmth();
    const cold = Math.min(28, Math.max(0, (COMFORT - degree) * 3));
    const hungry = (need - eaten) * 9;
    const lines = [`洞里体感 ${signed(degree)}${home.heater ? '（开了余温号的暖风）' : ''}。吃了 ${eaten}/${need} 份食物。`];
    let loss = cold + hungry, raid = 0;
    // the night visitors
    const threat = threatOf(home.day);
    if (threat) {
      if (!home.blocked) {
        raid = 25; home.stock.food = Math.max(0, home.stock.food - 2);
        lines.push('洞口敞着，半夜有僵尸摸进洞里。打退了，但所有人都挂了彩，食物也被踩烂了 2 份。');
      } else if (!guarded()) {
        const scattered = Math.min(home.stock.fuel, 2);
        home.stock.fuel -= scattered; raid = 8;
        lines.push(`没有栅栏，尸群围着余温号拍了半夜。没人睡踏实${scattered ? `，洞外的柴堆也被踢散了 ${scattered} 捆` : ''}。`);
      } else if (threat === 'brute' && home.wall === 1) {
        home.broken = true; raid = 3;
        lines.push('一个大块头撞断了一段木桩，被余温号挡在洞外。天亮后得修栅栏。');
      } else if (home.wall >= 3) {
        add({ iron: 1 });
        lines.push('瞭望台上提前看到了尸群，在栅栏后放倒了几个，从它们身上拆下旧铁 1。');
      } else lines.push(threat === 'brute' ? '大块头撞了几下加固的栅栏门，没撞开，天亮前走了。' : '游荡者在尖木桩外转了一圈，进不来，走了。');
    } else if (home.day === 1) lines.push('夜里远处有嚎叫声。明天最好先立起栅栏。');
    if (home.heater) home.heater = false;
    // the residents' day's work counts once everyone has eaten
    if (home.fed && !spring()) {
      if (home.people.includes('he')) { add({ fuel: 2 }); lines.push('阿禾拾回柴火 2。'); }
      if (home.people.includes('xu')) { add({ wood: 2 }); lines.push('许师傅带回原木 2。'); }
      if (home.people.includes('lan') && home.hole) { add({ food: 2 }); lines.push('兰姐在冰洞钓回食物 2。'); }
    }
    if (home.fed && spring() && home.people.includes('xu')) { add({ wood: 2 }); lines.push('许师傅带回原木 2。'); }
    if (home.crop >= 0 && home.crop < 2) {
      home.crop = Math.min(2, home.crop + (working('he') ? 2 : 1));
      lines.push(home.crop === 2 ? '菜成熟了，明早就能收。' : '菜苗多长了一截。');
    }
    if (home.fish >= 0 && home.fish < 2) {
      home.fish = Math.min(2, home.fish + (working('lan') ? 2 : 1));
      if (home.fish === 2) lines.push('塘里的鱼长大了。');
    }
    loss += raid;
    if (loss) lines.push([cold && '冻', hungry && '饿', raid && '夜里的袭扰'].filter(Boolean).join('、') + `让生命下降 ${loss} 点。`);
    home.hp = Math.min(100, home.hp + (loss ? -loss : 5));
    if (home.hp <= 0) {
      home.hp = 30;
      lines.push('你倒下了。港湾的人顺着烟找过来，把你背回暖房缓了过来。');
    }
    home.report = lines;
    home.phase = 'night';
    save();
    render();
  }

  // at night: the hero gets up from the fire, lies down on the straw bed under the straw quilt, and sleeps till dawn
  let sleeping = 0;
  async function sleep() {
    if (busy || modal || home.phase !== 'night') return;
    busy = true; render();
    for (let q = 0; q <= 1; q += 0.04) { sleeping = q; await YW.wait(0.03); }
    sleeping = 1;
    await YW.wait(1.6);
    busy = false;
    morning();
    sleeping = 0;
  }
  H.sleepTap = (x, y) => { if (home?.phase === 'night' && YW.WinterArt.onBed(x, y)) sleep(); };

  function morning() {
      home.day++;
      home.fire = 0;
      home.picked = [];
      home.phase = 'day';
      if (home.day === SPRING_DAY) {
        UI.toast('开春了。<small>河上的冰化了，地也软了。把栅栏往外扩，就能种地、挖塘、搭木屋。</small>', 'seed', 5);
        home.hole = false;
      }
      focus = knocking() && guarded() ? 'guest' : home.broken ? 'wall' : 'fire';
      save();
      render();
  }

  async function rest() {
    if (locked() || home.phase === 'survey') return;
    if (home.phase === 'night') { sleep(); return; }
    modal = true;
    const canHeat = home.blocked && home.stock.diesel >= HEATER_DIESEL;
    const threat = threatOf(home.day);
    const warn = [];
    if (!home.blocked) warn.push('<p><b>洞口还敞着。</b>夜里有东西摸进来就麻烦了，先把余温号倒进洞口。</p>');
    if (threat && home.blocked && !guarded()) warn.push(`<p>${threat === 'brute' ? '林子里有沉重的脚步声' : '傍晚有游荡者的动静'}，营地还没有${home.broken ? '修好的' : ''}栅栏。</p>`);
    if (warmth() < COMFORT) warn.push(`<p>洞里不到 ${COMFORT}°C，夜里冻得睡不踏实，会掉生命。再添柴${canHeat ? '，或开余温号的暖风' : ''}。</p>`);
    if (home.stock.food < portions()) warn.push('<p>食物不够，去冰洞钓鱼。</p>');
    const buttons = [{ label: '再准备一下', value: false }];
    if (canHeat && warmth() < COMFORT) buttons.push({ label: `开暖风过夜 · 柴油 ${HEATER_DIESEL}`, value: 'heat' });
    buttons.push({ label: '就这样过夜', value: true, cls: 'primary' });
    const pick = await UI.ask('准备过夜',
      `<p>洞里预计 <b>${signed(warmth())}</b>，今晚要吃 <b>${portions()} 份食物</b>。柴油还剩 ${home.stock.diesel} 升，省着用。</p>${warn.join('')}`,
      buttons, 'winter-dialog');
    modal = false;
    if (!pick || !H.active()) return;
    if (pick === 'heat') { home.stock.diesel -= HEATER_DIESEL; home.heater = true; }
    night();
  }

  async function decorate() {
    if (locked()) return;
    const owned = YW.Monet.owned(SKU);
    const product = YW.Monet.PRODUCTS.find(p => p.sku === SKU);
    modal = true;
    showDecor = true;
    const choice = await UI.ask(product.name, '<p>洞口挂一串暖灯、一圈松枝花环。可以随时收起。</p>',
      [{ label: '关闭预览', value: 'back' }, { label: owned ? (home.decor ? '收起装饰' : '挂上装饰') : '¥' + product.price + ' 解锁装饰', value: 'apply', cls: 'primary' }], 'winter-dialog');
    if (H.active() && choice === 'apply' && (owned || await YW.Monet.buy(SKU))) {
      home.decor = owned ? !home.decor : true;
      save();
    }
    showDecor = false;
    modal = false;
  }

  async function roster() {
    if (locked()) return;
    modal = true;
    const list = home.people.map(id => {
      const p = byId[id];
      return `<p><b>${p.name} · ${p.role}</b><br>${spring() ? p.spring : p.winter}</p>`;
    }).join('');
    await UI.ask('营地的人',
      `<p>洞里${rooms[home.room].name} ${rooms[home.room].beds} 张${home.cabins ? `，木屋 ${home.cabins * 2} 张` : ''}。每晚要备 ${portions()} 份食物。大家吃饱了才干得动活。</p>${list}`,
      [{ label: '回到营地', value: true, cls: 'primary' }], 'winter-dialog');
    modal = false;
  }

  async function menu() {
    if (locked()) return;
    modal = true;
    YW.Clock.hold();
    try {
      const choice = await UI.ask('松溪谷',
        saved ? '<p>已记录今天的建设、搜寻和住户。</p>' : '<p>本机存档暂时不可用。留在营地可以保留当前进度。</p>',
        [{ label: '返回标题', value: 'title' }, { label: '继续建设', value: 'back', cls: 'primary' }], 'winter-dialog');
      if (choice === 'title') hooks.leave();
    } finally {
      modal = false;
      YW.Clock.release();
    }
  }

  function mount() {
    root = document.createElement('section');
    root.id = 'winter';
    root.className = 'winter';
    root.setAttribute('aria-label', '第六章 松溪谷');
    root.innerHTML = `
      <header class="winter-top">
        <div class="winter-location"><span data-w="day"></span><h1>松溪谷</h1><small data-w="weather"></small></div>
        <div class="winter-metrics">
          <div>洞里体感<strong data-w="heat"></strong></div>
          <div>生命<strong data-w="hp"></strong></div>
          <button type="button" data-w="residentsButton">铺位<strong data-w="residents"></strong></button>
        </div>
        <div class="winter-menu"><button type="button" data-w="decorate">营地装饰</button><button type="button" class="winter-pause" aria-label="暂停">${I.pause}</button></div>
      </header>
      <div class="winter-stock" aria-label="营地库存">${Object.entries(names).map(([key, name]) =>
        `<div>${I[icons[key]] || I.stack}<span>${name}</span><b data-stock="${key}"></b></div>`).join('')}</div>
      <div class="winter-landmarks">${[...Object.keys(gathering), ...Object.keys(labels)].map(id =>
        `<button type="button" data-spot="${id}" class="winter-spot" hidden></button>`).join('')}</div>
      <footer class="winter-bottom">
        <section class="winter-task" data-w="tasks" aria-label="当前地点">
          <div><h2 data-w="title"></h2><p data-w="detail"></p><small data-w="cost"></small></div>
          <button type="button" class="winter-go" data-w="go"></button>
        </section>
        <section class="winter-night-report" data-w="report" hidden>
          <h2 data-w="reportTitle"></h2><ul data-w="reportLines"></ul>
        </section>
        <button type="button" class="winter-rest" data-w="rest"></button>
      </footer>`;
    el = Object.fromEntries([...root.querySelectorAll('[data-w]')].map(node => [node.dataset.w, node]));
    el.stock = Object.fromEntries([...root.querySelectorAll('[data-stock]')].map(node => [node.dataset.stock, node]));
    el.spots = Object.fromEntries([...root.querySelectorAll('[data-spot]')].map(node => [node.dataset.spot, node]));
    for (const [id, node] of Object.entries(el.spots)) node.onclick = () => select(id);
    root.querySelector('.winter-pause').onclick = menu;
    el.decorate.onclick = decorate;
    el.residentsButton.onclick = roster;
    el.go.onclick = act;
    el.rest.onclick = rest;
    UI.el.ui.insertBefore(root, UI.el.modals);
  }

  H.open = function (st, checkpoint, callbacks) {
    hooks = callbacks;
    if (checkpoint?.stock && !Number.isInteger(checkpoint.stock.straw)) checkpoint.stock.straw = 0;
    home = H.valid(checkpoint) ? checkpoint : create(st);
    focus = 'cave';
    time = 0;
    nightLight = home.phase === 'night' ? 1 : 0;
    job = effect = null;
    modal = showDecor = busy = false;
    const A = YW.WinterArt;
    A.layout(S.vw, S.vh);
    busX = home.blocked ? A.spotX('cave') : A.spotX('arrive');
    const startX = home.blocked ? busX + 300 * A.scale() : busX - 330 * A.scale();
    walker = { x: startX, dir: -1, dest: startX, state: 'idle', seed: 12, scale: 1, pack: true, weapon: st.weapon, outfit: st.survival?.coat ? 'coat' : 'jacket' };
    dog = st.companion === 'dog' ? { x: startX + 40, dir: -1, state: 'sit', phase: 0 } : null;
    mount();
    document.body.classList.add('in-winter');
    render();
    save();
    if (home.phase === 'survey') UI.toast('第六章 · 松溪谷<small>车里暖风烧柴油，电池只够一夜。找个能生火、能守住的地方过冬。</small>', 'house', 5);
  };

  H.active = () => !!root;
  H.busy = () => !!root && (!!job || busy || modal);   // test hook: something is still playing out
  H.state = () => home;
  H.close = function () {
    if (!root) return;
    root.remove();
    document.body.classList.remove('in-winter');
    root = el = home = hooks = job = effect = null;
  };
  H.key = function (e) {
    if (e.key === 'Escape') { e.preventDefault(); menu(); }
  };
  H.tap = function (x, y) {
    if (home?.phase === 'night' && !locked()) { H.sleepTap(x, y); return; }
    if (locked() || home.phase === 'night' || y < S.vh * 0.47) return;
    const A = YW.WinterArt;
    // tapping the thing itself (the scree, the ice hole, the fire…) works like tapping its label
    const k = A.scale(), ground = A.groundY();
    if (y < ground + 30 * k) {
      const near = Object.keys(el.spots).filter((id) => !el.spots[id].hidden && id !== 'guest')
        .map((id) => ({ id, d: Math.abs(A.toScreenX(A.spotX(id)) - x) })).filter((s) => s.d < 60 * k).sort((a, b) => a.d - b.d)[0];
      if (near) { select(near.id); return; }
    }
    const dest = U.clamp(A.toValleyX(x), 40, A.walkLimit(spring()) - 40);
    walker.route = walker.inside && home.blocked ? [[doorX(), false], [dest, null]] : null;
    walker.dest = walker.route ? walker.route[0][0] : dest;
  };
  H.debugWalker = () => walker;
  H.frame = function (dt) {
    time += dt;
    nightLight = U.damp(nightLight, home.phase === 'night' ? 1 : 0, 4, dt);
    const A = YW.WinterArt;
    const k = A.scale(), px0 = walker.x;
    let building = null;
    walker.reach = null;
    if (job) {
      const elapsed = time - job.started;
      const px = walker.x;
      walker.x = along(job.path, U.Ease.inOutSine(U.clamp(elapsed / job.travel, 0, 1)));
      if (Math.abs(walker.x - px) > 0.01) walker.dir = walker.x > px ? 1 : -1;
      walker.dest = walker.x;
      const atWork = elapsed >= job.travel;
      const builds = BUILD.has(job.id) && !job.task.fish;
      walker.state = atWork ? (builds ? 'work' : 'idle') : 'walk';
      walker.hold = atWork && builds ? 'hammer' : null;
      if (atWork) {
        walker.dir = (job.task.drive ? busX : A.spotX(job.id)) >= walker.x ? 1 : -1;
        if (job.task.fish) {
          // crouched over the hole, a hand on the short rod; a tug now and then
          const tug = Math.max(0, Math.sin((elapsed - job.travel) * 5)) * 3;
          walker.reach = { x: 17, y: -24 + tug, amount: U.clamp((elapsed - job.travel) / 0.3, 0, 1) };
        } else if (builds) {
          building = { id: job.id, q: (elapsed - job.travel) / (job.duration - job.travel) };
          if (Math.floor(elapsed * 3.2) !== Math.floor((elapsed - dt) * 3.2)) YW.Audio.sfx('hammer');
        }
      }
      if (elapsed >= job.duration) { walker.state = 'idle'; walker.hold = null; commit(job); }
    } else if (!busy) {
      if (walker.route?.length) {
        const [x, flip] = walker.route[0];
        walker.dest = x;
        if (Math.abs(x - walker.x) < 2) { walker.route.shift(); if (flip != null) walker.inside = flip; }
      }
      if (walker.carry && !walker.route?.length && Math.abs(walker.dest - walker.x) < 3) {
        effect = { id: 'logs', time, label: walker.carry };
        walker.carry = null;
        YW.Audio.sfx('thunk');
      }
      const d = walker.dest - walker.x;
      walker.state = Math.abs(d) > 2 ? 'walk' : 'idle';
      if (walker.state === 'walk') walker.dir = Math.sign(d);
      walker.x += Math.sign(d) * Math.min(Math.abs(d), dt * 175 * k);
    }
    const moved = Math.abs(walker.x - px0) / k;
    if (walker.state === 'walk') walker.phase = (walker.phase || 0) + (moved > 0.01 ? moved * Math.PI / YW.Art.heroStride('walk') : dt * 9);
    if (dog) {
      const want = walker.x - walker.dir * 42 * k, dd = want - dog.x;
      if (Math.abs(dd) > 6 * k) { dog.x += Math.sign(dd) * Math.min(Math.abs(dd), dt * (Math.abs(dd) > 120 * k ? 260 : 170) * k); dog.dir = Math.sign(dd); dog.state = Math.abs(dd) > 120 * k ? 'run' : 'walk'; dog.phase += dt * (dog.state === 'run' ? 15 : 9); }
      else { dog.state = 'sit'; dog.dir = walker.x >= dog.x ? 1 : -1; }
    }
    if (effect && time - effect.time > 1.6) effect = null;
    // spot labels ride with the camera; off-screen ones pin to the nearer edge, stacked, with an arrow
    const edge = { l: [], r: [] }, placed = [];
    for (const [id, button] of Object.entries(el.spots)) {
      if (button.hidden) continue;
      const at = A.labelAt(id, home), side = at.x < 0.1 ? 'l' : at.x > 0.9 ? 'r' : '';
      if (side) edge[side].push({ button, at, d: side === 'l' ? -at.x : at.x });
      else placed.push({ button, x: at.x, y: at.y, side });
    }
    for (const side of ['l', 'r']) edge[side].sort((a, b) => a.d - b.d).forEach((e, i) =>
      placed.push({ button: e.button, x: side === 'l' ? 0.055 : 0.945, y: 0.36 + i * 0.075, side }));
    for (const { button, x, y: label, side } of placed) {
      const point = `${(100 * x).toFixed(1)}% ${(100 * label).toFixed(1)}% ${side}`;
      if (button.dataset.pos === point) continue;
      button.dataset.pos = point;
      button.dataset.edge = side;
      button.style.left = (x * 100) + '%';
      button.style.top = (label * 100) + '%';
    }
    A.draw(S, { dt, dog, building, home, walker, effect, time, sky: getSky(), spring: spring(), busX, driving, sleeping, night: nightLight, job,
      decor: showDecor || (home.decor && YW.Monet.owned(SKU)), guest: knocking(), people: home.people.map(id => byId[id]) });
  };
})();
