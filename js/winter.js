/* Chapter six: an explicit day/night loop in the valley below the snow line. */
(function () {
  'use strict';
  const YW = window.YW, { UI, Scene: S, U } = YW;
  const I = YW.DATA.ICON;
  const SKU = 'winterLanterns';
  const names = { wood: '木料', stone: '山石', iron: '旧铁', brick: '红砖', seed: '菜种', food: '食物', fuel: '柴火' };
  const icons = { wood: 'wood', stone: 'scrap', iron: 'hardware', brick: 'stack', seed: 'seed', food: 'food', fuel: 'm_spark' };
  const shelters = [
    { name: '空地', beds: 0, insulation: 0 },
    { name: '挡风棚', beds: 1, insulation: 3, cost: { wood: 4 } },
    { name: '木屋', beds: 2, insulation: 7, cost: { wood: 8, stone: 4 } },
    { name: '砖屋', beds: 3, insulation: 12, cost: { brick: 9, wood: 4, stone: 4 } },
    { name: '扩建砖屋', beds: 4, insulation: 15, cost: { brick: 8, wood: 6, iron: 4 } },
  ];
  const visitors = [
    { id: 'he', name: '阿禾', role: '菜园', house: 2, day: 2, color: '#7d9869',
      story: '「霜冻毁了我原来那块地。我还留着几粒种子，有空床的话，我能帮你照料菜园。」',
      benefit: '有饭吃时帮忙照看耐寒菜，让幼苗长得更快。' },
    { id: 'xu', name: '许师傅', role: '木工', house: 3, day: 4, color: '#a7765a',
      story: '「我从山那边的工棚来。只要有张床，我还能做木工，也知道哪堆料能用。」',
      benefit: '有饭吃时每天带回木料 2、山石 1。' },
    { id: 'lan', name: '兰姐', role: '鱼池', house: 4, day: 5, color: '#718b9f',
      story: '「下雪后我就一直在找个落脚处。鱼池怎么过冬我熟，能给我留间屋吗？」',
      benefit: '有饭吃时会清理鱼池薄冰，让鱼更快长大。' },
  ];
  const byId = Object.fromEntries(visitors.map(person => [person.id, person]));
  const skies = [
    { name: '阴晴', low: -5, snow: 0 }, { name: '小雪', low: -8, snow: 0.35 },
    { name: '风雪', low: -13, snow: 1 }, { name: '晴冷', low: -6, snow: 0 },
    { name: '小雪', low: -8, snow: 0.35 }, { name: '风雪', low: -11, snow: 0.8 }, { name: '阴冷', low: -7, snow: 0 },
  ];
  const gathering = {
    forest: { label: '林边', title: '倒木和枯枝', verb: '去林边拾柴', out: { wood: 5, fuel: 4 }, note: '倒木能建房，干枯枝可以添进火炉。', scene: 'wForest', dur: 6 },
    stream: { label: '溪边', title: '溪边石滩', verb: '去溪边翻找', out: { stone: 4, food: 2 }, note: '搬走山石，顺手收下溪边能用的食材。', scene: 'wCreek', dur: 6 },
    kiln: { label: '旧砖窑', title: '旧砖窑', verb: '进砖窑搜找', out: { brick: 5, iron: 3 }, note: '挑出还能用的旧砖和铁条。窑洞里黑，可能躲着僵尸。', scene: 'wKiln', dur: 9, danger: 0.45 },
  };
  const labels = { claim: '勘察空地', house: '安家', fire: '火塘', garden: '菜园', pond: '鱼池', fence: '栅栏', guest: '来访者' };
  let root, el, home, hooks, focus, job, effect, walker, dog, time, nightLight, modal, showDecor, saved, gatheringNow;
  // home stock keys → the item names and icons used by the search rooms (D.MAT)
  const SHOW = { wood: 'wood', stone: 'stone', iron: 'iron', brick: 'brick', seed: 'seed', food: 'food', fuel: 'firewood' };
  const shown = (loot) => Object.fromEntries(Object.entries(loot).map(([k, n]) => [SHOW[k], n]));
  const BUILD = new Set(['house', 'garden', 'pond', 'fence']);
  const H = (YW.Winter = {});
  H.debug = (patch) => { if (patch) { Object.assign(home, patch); render(); } return home; };   // test hook
  const getSky = () => skies[(home.day - 1) % skies.length];
  const describe = (values) => Object.entries(values).map(([key, n]) => names[key] + ' ' + n).join(' · ');
  const have = (cost) => Object.entries(cost).every(([id, n]) => home.stock[id] >= n);
  const add = (stock) => { for (const [id, n] of Object.entries(stock)) home.stock[id] += n; };
  const beds = () => shelters[home.house].beds;
  const waiting = () => visitors.find((person) => !home.people.includes(person.id) && home.house >= person.house && home.day >= person.day);
  const warmth = () => getSky().low + shelters[home.house].insulation + home.fire * (home.house >= 2 ? 6 : 5) + (home.coat ? 2 : 0);
  const signed = (n) => (n > 0 ? '+' : '') + n + '°C';
  const portions = () => home.people.length + 1;
  const locked = () => !!job || modal || gatheringNow || YW.Clock.paused || !!document.querySelector('#modals .veil');
  const validInt = (value, min, max = Infinity) => Number.isInteger(value) && value >= min && value <= max;
  H.valid = (d) => d?.v === 1 && ['survey', 'day', 'night'].includes(d.phase) && validInt(d.day, 1, 1000000) &&
    validInt(d.house, 0, 4) && validInt(d.hp, 1, 100) && validInt(d.fire, 0, 3) && validInt(d.garden, 0, 2) &&
    validInt(d.pond, 0, 2) && validInt(d.fence, 0, 2) && validInt(d.crop, -1, 2) && validInt(d.fish, 0, 2) &&
    Object.keys(names).every(key => validInt(d.stock?.[key], 0)) && Array.isArray(d.picked) &&
    Array.isArray(d.people) && new Set(d.people).size === d.people.length && d.people.every(id => Object.hasOwn(byId, id)) &&
    Array.isArray(d.report) && d.report.every(line => typeof line === 'string');

  function create(st) {
    const stock = { wood: 3, stone: 1, iron: 0, brick: 0, seed: 2, food: 4, fuel: 2 };
    const carry = { wood: 4, scrap: 2, seed: 2, food: 3 };
    for (const [key, cap] of Object.entries(carry)) stock[key === 'scrap' ? 'iron' : key] += U.clamp(Math.floor(st.inv?.[key] || 0), 0, cap);
    const welcome = st.life?.coast?.welcome;
    if (welcome === 'garden') stock.seed++;
    if (welcome === 'table') stock.food++;
    if (welcome === 'berth') stock.wood++;
    return { v: 1, day: 1, phase: 'survey', house: 0, fire: 0, garden: 0, crop: -1, pond: 0, fish: 0,
      ice: false, fence: 0, stock, picked: [], people: [], report: [], decor: false, hp: st.survival?.hp || 100, coat: !!st.survival?.coat };
  }

  function available(id) {
    if (home.phase === 'survey') return id === 'claim';
    if (home.phase === 'night') return false;
    if (id === 'claim') return false;
    if (id === 'kiln') return home.house >= 2;
    if (id === 'guest') return !!waiting();
    return home.house > 0 || id === 'house' || id === 'fire' || Object.hasOwn(gathering, id);
  }

  function offer(title, detail, verb, change, options = {}) {
    return { title, detail, verb, change, ...options };
  }

  function activity(id) {
    if (gathering[id]) {
      const { title, note, verb, out } = gathering[id];
      if (home.picked.includes(id)) return offer(title, '这一带今天已经找过了。明早可以再走一趟。');
      return offer(title, note + ' 预计获得 ' + describe(out), verb, () => { home.picked.push(id); add(out); },
        { reward: '+' + describe(out), sound: 'loot' });
    }
    if (id === 'claim') return offer('松溪谷的向阳空地', '背靠松林，溪水从坡下经过。余温号停在这里，先搭一处能挡风的住处。', '勘察并安家', () => {
      home.phase = 'day';
      focus = 'house';
    });
    if (id === 'house') {
      const next = shelters[home.house + 1];
      const current = shelters[home.house];
      if (!next) return offer(current.name, `可住 ${current.beds} 人，挡风保温 ${current.insulation}°C。屋里有了分开的床位和炉边长桌。`);
      return offer(current.name, `${next.name}可住 ${next.beds} 人，夜里保温 +${next.insulation}°C。`, home.house ? '升级成' + next.name : '搭挡风棚', () => { home.house++; },
        { cost: next.cost, reward: next.name + '完工', sound: 'place' });
    }
    if (id === 'fire') return offer(home.house >= 2 ? '室内炉火' : '石圈火塘',
      `已放 ${home.fire}/3 捆柴。今夜预计 ${signed(warmth())}，柴火会烧到天亮。`, home.fire < 3 ? (home.fire ? '添一捆柴' : '点燃炉火') : '',
      () => { home.fire++; }, { cost: { fuel: 1 }, reward: '炉火更暖了', sound: 'flame' });
    if (id === 'garden') {
      if (!home.garden) return offer('耐寒小菜园', '用木框垒出高畦，种下耐寒菜，经过两晚长成。', '造小菜园',
        () => { home.garden = 1; }, { cost: { wood: 3, stone: 1 }, sound: 'place' });
      if (home.crop < 0) return offer('小菜园', '这里可以播耐寒菜。', '播种', () => { home.crop = 0; }, { cost: { seed: 1 }, sound: 'place' });
      if (home.crop === 2) return offer('耐寒菜已成熟', '采下的菜今晚就能吃。也会收回一粒种子。', '收菜', () => { home.crop = -1; add({ food: 3, seed: 1 }); }, { reward: '+食物 3 · 菜种 1', sound: 'loot' });
      return home.garden === 1
        ? offer('菜苗 ' + (home.crop ? '已长叶' : '刚播种'), '风雪夜会暂缓生长，给菜畦装上防风玻璃盖。', '加保温盖',
          () => { home.garden = 2; }, { cost: { wood: 2, iron: 2 }, sound: 'place' })
        : offer('保温菜畦', `已有 ${home.crop}/2 段生长，过夜后再来看。`);
    }
    if (id === 'pond') {
      if (!home.pond) return offer('溪水小鱼池', '围一块浅水，由溪水补给，放养的小鱼会慢慢长大。', '造小鱼池',
        () => { home.pond = 1; }, { cost: { wood: 2, stone: 4 }, sound: 'place' });
      if (home.ice) return offer('鱼池结了薄冰', '敲开冰面让鱼透气，流水重新露出来后就能长大。', '破冰', () => { home.ice = false; }, { reward: '鱼池通气了', sound: 'thunk' });
      if (home.fish === 2) return offer('鱼长大了', '捞出长大的鱼，留些小鱼继续养。', '捞鱼', () => { home.fish = 0; add({ food: 4 }); }, { reward: '+食物 4', sound: 'loot' });
      return home.pond === 1
        ? offer('小鱼池', `小鱼 ${home.fish}/2 段生长。加挡风棚后，风雪夜池面也能保持畅通。`, '加鱼池挡风棚',
          () => { home.pond = 2; }, { cost: { wood: 3, iron: 1 }, sound: 'place' })
        : offer('有挡风棚的鱼池', `小鱼 ${home.fish}/2 段生长，过夜后再来看。`);
    }
    if (id === 'fence') {
      if (!home.fence) return offer('围出院子', '风雪天野物会靠近储物堆，先围一圈木栅栏。', '造小木栅栏',
        () => { home.fence = 1; }, { cost: { wood: 4 }, sound: 'place' });
      if (home.fence === 1) return offer('木栅栏', '木栏能挡住大部分野物，换成铁栅栏可以护住整晚的库存。', '升级铁栅栏',
        () => { home.fence = 2; }, { cost: { iron: 6, brick: 1 }, sound: 'place' });
      return offer('铁栅栏', '结实的铁栏护住了院子和食物。');
    }
    const person = waiting();
    if (id === 'guest' && person) {
      const canInvite = beds() > portions() && warmth() >= 0;
      return offer(person.name + ' · ' + person.role,
        canInvite ? person.story + person.benefit : person.story + ' 添柴让屋内达到 0°C，留出空床再邀请。',
        '邀请入住', () => { home.people.push(person.id); focus = 'house'; },
        { disabled: !canInvite, cost: { food: 1 }, sound: 'finish', reward: person.name + '住进来了' });
    }
    return offer('松溪谷', '看一看院子四周。');
  }

  function save() {
    saved = hooks.save(home);
  }

  function render() {
    const sky = getSky();
    root.dataset.phase = home.phase;
    el.day.textContent = '冬季第 ' + home.day + ' 天';
    el.weather.textContent = sky.name + '　今夜 ' + signed(sky.low);
    el.heat.textContent = signed(warmth());
    el.heat.dataset.cold = warmth() < 0;
    el.hp.textContent = home.hp;
    el.residents.textContent = (home.house ? portions() : 0) + '/' + beds();
    el.decorate.disabled = !home.house || !!job;
    el.residentsButton.title = home.people.map(id => byId[id].name + ' · ' + byId[id].role).join('、') || '当前床位';
    for (const [key, text] of Object.entries(el.stock)) text.textContent = home.stock[key];
    for (const [id, button] of Object.entries(el.spots)) {
      button.hidden = !available(id);
      if (button.hidden) continue;
      const name = id === 'house' && home.house ? shelters[home.house].name
        : id === 'fire' && home.house >= 2 ? '炉火'
        : id === 'guest' ? waiting()?.name : labels[id] || gathering[id].label;
      button.textContent = name;
      button.disabled = !!job;
      button.dataset.ready = (id === 'garden' && home.crop === 2) || (id === 'pond' && home.fish === 2 && !home.ice);
      button.setAttribute('aria-pressed', String(focus === id));
    }
    el.tasks.hidden = home.phase === 'night';
    el.report.hidden = home.phase !== 'night';
    el.rest.hidden = home.phase === 'survey';
    el.rest.disabled = !!job;
    el.rest.textContent = home.phase === 'night' ? '迎接清晨' : '准备过夜';
    if (home.phase === 'night') {
      el.reportTitle.textContent = '松溪谷的第 ' + home.day + ' 晚';
      el.reportLines.replaceChildren(...home.report.map(line => Object.assign(document.createElement('li'), { textContent: line })));
      return;
    }
    const task = activity(focus);
    el.title.textContent = task.title;
    el.detail.textContent = task.detail;
    const cost = task.verb && task.cost;
    el.cost.hidden = !cost;
    el.cost.textContent = cost ? describe(cost) : '';
    el.cost.dataset.missing = !!cost && !have(cost);
    if (cost) el.cost.setAttribute('aria-label', (have(cost) ? '所需材料 ' : '材料不足 ') + describe(cost));
    el.go.hidden = !task.verb;
    el.go.disabled = !!job || !!task.disabled || (!!cost && !have(cost));
    el.go.textContent = job ? '正在动手…' : task.verb || '';
  }

  function select(id) {
    if (!available(id) || locked()) return;
    focus = id;
    render();
  }

  function act() {
    if (locked() || !available(focus)) return;
    const task = activity(focus);
    if (!task.verb || task.disabled || (task.cost && !have(task.cost))) return;
    const A = YW.WinterArt, k = A.scale();
    const to = A.spotX(focus, home.house) + standOff(focus) * k;
    const from = walker.x;
    const travel = U.clamp(Math.abs(to - from) / (190 * k), 0.25, 3.2);
    const work = gathering[focus] ? 0 : BUILD.has(focus) ? 1.25 : 0.5;
    job = { id: focus, task, from, to, started: time, travel, duration: travel + work };
    YW.Audio.sfx('tap');
    render();
  }

  // where the hero stands to work on a spot (world units from its centre)
  function standOff(id) {
    return { house: home.house ? -70 : -130, garden: -85, pond: -110, fence: -40, fire: -55, forest: 70, stream: -60, kiln: -130, guest: 50, claim: -130 }[id] ?? -60;
  }

  /* gathering is a real search: walk in, open the close-up room, rummage, carry the haul home */
  async function gather(id) {
    const G = gathering[id], Scav = YW.Scav;
    gatheringNow = true;
    render();
    let started = false, left = false;
    Scav.openRoad({ id: G.scene, duration: G.dur, bag: {}, onSearch: () => { started = true; }, onAbort: () => { left = true; }, onLeave: () => { left = true; } });
    const scav = document.querySelector('.scav');
    if (scav) {
      scav.querySelector('.sc-return').textContent = '回到院子';
      scav.querySelector('.sc-board').style.display = 'none';
      const tip = scav.querySelector('.sc-bag small'); if (tip) tip.textContent = '回到院子就收进库存';
    }
    const relabel = () => { const b = document.querySelector('.scav .sc-return'); if (b) b.textContent = '回到院子'; };
    while (!started && !left && H.active()) await YW.wait(0.05);
    let done = false;
    if (started && !left) {
      let t0 = YW.Clock.t, ambush = G.danger && Math.random() < G.danger ? 0.35 + Math.random() * 0.3 : 2;
      for (;;) {
        await YW.wait(0.05);
        if (left || !H.active()) break;
        const p = U.clamp((YW.Clock.t - t0) / G.dur, 0, 1);
        if (p >= ambush) {
          ambush = 2;
          const f0 = YW.Clock.t;
          const out = await Scav.roadIntrude(0.6, { tough: Math.random() < 0.35, cancelled: () => left });
          t0 += YW.Clock.t - f0;
          if (out === 'fled') { left = true; break; }
        }
        Scav.roadProgress(p);
        if (p >= 1) { done = true; break; }
      }
    }
    if (done) {
      const haul = { ...G.out };
      // 豆包 noses out one more thing from the same pile
      if (hooks.state?.()?.companion === 'dog') {
        const keys = Object.keys(haul), key = keys[Math.floor(Math.random() * keys.length)];
        haul[key] += 1;
        YW.Audio.sfx('loot');
        Scav.roadLoot(shown(G.out)); relabel();
        await YW.wait(0.9);
        Scav.roadDog?.('fetch', shown({ [key]: 1 }));
        await YW.wait(1.9);
      } else {
        YW.Audio.sfx('loot');
        Scav.roadLoot(shown(G.out)); relabel();
        await YW.wait(1.3);
      }
      home.picked.push(id);
      add(haul);
      effect = { id, time, label: '+' + describe(haul) };
      save();
    }
    Scav.closeRoad();
    gatheringNow = false;
    walker.dir = -walker.dir;
    render();
  }

  function commit(action) {
    const { task } = action;
    if (gathering[action.id]) { job = null; gather(action.id); return; }
    if (task.cost) for (const [key, n] of Object.entries(task.cost)) home.stock[key] -= n;
    task.change();
    job = null;
    effect = { id: action.id, time, label: task.reward || '' };
    YW.Audio.sfx(task.sound === 'flame' ? 'lamp' : task.sound || 'place');
    if (BUILD.has(action.id)) { YW.Audio.sfx('finish'); YW.Scene.addTrauma?.(0.12); }
    save();
    render();
    if (home.people.length === visitors.length && action.id === 'guest') {
      UI.toast('松溪谷成了四个人的家。', 'house', 4);
    }
  }

  function night() {
    const sky = getSky(), degree = warmth();
    const need = portions(), eaten = Math.min(home.stock.food, need);
    home.stock.food -= eaten;
    const cold = Math.min(28, Math.max(0, -degree * 3));
    const hungry = (need - eaten) * 9;
    const loss = cold + hungry;
    home.hp = Math.min(100, home.hp + (loss ? -loss : 5));
    home.report = [`屋内体感 ${signed(degree)}。吃了 ${eaten}/${need} 份食物。`];
    if (loss) home.report.push(`${cold ? '失温' : ''}${cold && hungry ? '和' : ''}${hungry ? '饥饿' : ''}让生命下降 ${loss} 点。`);
    if (home.hp <= 0) {
      home.hp = 30;
      home.report.push('港湾的人带你去暖房缓过来。明早可以回松溪谷继续搭建。');
    }
    const fed = eaten === need;
    if (home.crop >= 0 && home.crop < 2) {
      if (home.garden === 2 || sky.low >= -8) {
        home.crop = Math.min(2, home.crop + (fed && home.people.includes('he') ? 2 : 1));
        home.report.push(home.crop === 2 ? '菜成熟了，明早就能收。' : '菜苗多长了一层叶。');
      } else home.report.push('风雪盖住了菜畦，菜苗今晚暂停生长。');
    }
    if (home.pond) {
      const tended = fed && home.people.includes('lan');
      home.ice = !tended && home.pond === 1 && (home.ice || sky.low <= -10);
      if (!home.ice) {
        home.fish = Math.min(2, home.fish + (tended ? 2 : 1));
        if (home.fish === 2) home.report.push('池里的鱼长大了。');
      } else home.report.push('鱼池结冰了，天亮后可以破冰。');
    }
    if (fed && home.people.includes('xu')) {
      add({ wood: 2, stone: 1 });
      home.report.push('许师傅带回木料 2、山石 1。');
    }
    if (sky.snow >= 0.8) {
      const taken = Math.min(home.stock.food, [2, 1, 0][home.fence]);
      home.stock.food -= taken;
      if (taken) home.report.push('雪地有小兽的脚印，少了 ' + taken + ' 份食物。');
      else if (home.fence === 2) home.report.push('铁栅栏外留下脚印，院子里的库存平安。');
    }
    home.phase = 'night';
    save();
    render();
  }

  async function rest() {
    if (locked() || home.phase === 'survey') return;
    if (home.phase === 'night') {
      home.day++;
      home.fire = 0;
      home.picked = [];
      home.phase = 'day';
      focus = waiting() ? 'guest' : 'fire';
      save();
      render();
      return;
    }
    modal = true;
    const degree = warmth();
    const pick = await UI.ask('准备过夜',
      `<p>预计屋内体感 <b>${signed(degree)}</b>，今晚需要 <b>${portions()} 份食物</b>。</p>
       ${degree < 0 ? '<p>温度太低，睡下前可先去添柴或升级住处。</p>' : ''}
       ${home.stock.food < portions() ? '<p>食物不够，可以再去溪边或者收菜、捞鱼。</p>' : ''}`,
      [{ label: '再准备一下', value: false }, { label: '就这样过夜', value: true, cls: 'primary' }], 'winter-dialog');
    modal = false;
    if (pick && H.active()) night();
  }

  async function decorate() {
    if (locked()) return;
    const owned = YW.Monet.owned(SKU);
    const product = YW.Monet.PRODUCTS.find(p => p.sku === SKU);
    modal = true;
    showDecor = true;
    const choice = await UI.ask(product.name, '<p>门廊花环、窗边暖灯和一串手做的小灯。可在家园里随时切换。</p>',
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
      const person = byId[id];
      return `<p><b>${person.name} · ${person.role}</b><br>${person.benefit}</p>`;
    }).join('');
    await UI.ask('松溪谷的住户',
      `<p>${home.house ? '你住在' + shelters[home.house].name + '。' : '先搭一间挡风棚。'} 每晚需要备好 ${portions()} 份食物。</p>${list}`,
      [{ label: '回到院子', value: true, cls: 'primary' }], 'winter-dialog');
    modal = false;
  }

  async function menu() {
    if (locked()) return;
    modal = true;
    YW.Clock.hold();
    try {
      const choice = await UI.ask('松溪谷',
        saved ? '<p>已记录今天完成的建造、搜寻和住户。</p>' : '<p>本机存档暂时不可用。留在家园可以保留当前进度。</p>',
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
    root.setAttribute('aria-label', '第六章 冬季家园');
    root.innerHTML = `
      <header class="winter-top">
        <div class="winter-location"><span data-w="day"></span><h1>松溪谷</h1><small data-w="weather"></small></div>
        <div class="winter-metrics">
          <div>今夜体感<strong data-w="heat"></strong></div>
          <div>生命<strong data-w="hp"></strong></div>
          <button type="button" data-w="residentsButton">床位<strong data-w="residents"></strong></button>
        </div>
        <div class="winter-menu"><button type="button" data-w="decorate">家园装饰</button><button type="button" class="winter-pause" aria-label="暂停">${I.pause}</button></div>
      </header>
      <div class="winter-stock" aria-label="家园库存">${Object.entries(names).map(([key, name]) =>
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
    home = H.valid(checkpoint) ? checkpoint : create(st);
    focus = home.phase === 'survey' ? 'claim' : home.house ? 'fire' : 'house';
    time = 0;
    nightLight = home.phase === 'night' ? 1 : 0;
    job = effect = null;
    modal = showDecor = false;
    YW.WinterArt.layout(S.vw, S.vh);
    const startX = YW.WinterArt.spotX('bus') + 300 * YW.WinterArt.scale();
    walker = { x: startX, dir: 1, dest: startX, state: 'idle', seed: 12, scale: 1, pack: true, weapon: st.weapon, outfit: st.survival?.coat ? 'coat' : 'jacket' };
    dog = st.companion === 'dog' ? { x: startX - 40, dir: 1, state: 'sit', phase: 0 } : null;
    mount();
    document.body.classList.add('in-winter');
    render();
    save();
    if (home.phase === 'survey') UI.toast('第六章 · 雪线下的家', 'house', 3.5);
  };

  H.active = () => !!root;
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
    if (locked() || home.phase === 'night' || y < S.vh * 0.47) return;
    const A = YW.WinterArt;
    walker.dest = U.clamp(A.toValleyX(x), 40, A.worldWidth() - 40);
  };
  H.frame = function (dt) {
    time += dt;
    nightLight = U.damp(nightLight, home.phase === 'night' ? 1 : 0, 4, dt);
    const A = YW.WinterArt;
    const k = A.scale(), px0 = walker.x;
    let building = null;
    if (job) {
      const elapsed = time - job.started;
      walker.dir = job.to >= job.from ? 1 : -1;
      walker.x = U.lerp(job.from, job.to, U.Ease.inOutSine(U.clamp(elapsed / job.travel, 0, 1)));
      walker.dest = walker.x;
      const working = elapsed >= job.travel;
      walker.state = working ? (BUILD.has(job.id) ? 'work' : 'idle') : 'walk';
      walker.hold = working && BUILD.has(job.id) ? 'hammer' : null;
      if (working) {
        walker.dir = A.spotX(job.id, home.house) >= walker.x ? 1 : -1;
        if (BUILD.has(job.id)) {
          building = { id: job.id, q: (elapsed - job.travel) / (job.duration - job.travel) };
          if (Math.floor(elapsed * 3.2) !== Math.floor((elapsed - dt) * 3.2)) YW.Audio.sfx('hammer');
        }
      }
      if (elapsed >= job.duration) { walker.state = 'idle'; walker.hold = null; commit(job); }
    } else if (!gatheringNow) {
      const d = walker.dest - walker.x;
      walker.state = Math.abs(d) > 2 ? 'walk' : 'idle';
      if (walker.state === 'walk') walker.dir = Math.sign(d);
      walker.x += Math.sign(d) * Math.min(Math.abs(d), dt * 175 * k);
    }
    // the stride follows the distance walked (in hero units), like the road scenes
    const moved = Math.abs(walker.x - px0) / k;
    if (walker.state === 'walk') walker.phase = (walker.phase || 0) + (moved > 0.01 ? moved * Math.PI / YW.Art.heroStride('walk') : dt * 9);
    // 豆包 trots after the hero and sits when it catches up
    if (dog) {
      const want = walker.x - walker.dir * 42 * k, dd = want - dog.x;
      if (Math.abs(dd) > 6 * k) { dog.x += Math.sign(dd) * Math.min(Math.abs(dd), dt * (Math.abs(dd) > 120 * k ? 260 : 170) * k); dog.dir = Math.sign(dd); dog.state = Math.abs(dd) > 120 * k ? 'run' : 'walk'; dog.phase += dt * (dog.state === 'run' ? 15 : 9); }
      else { dog.state = 'sit'; dog.dir = walker.x >= dog.x ? 1 : -1; }
    }
    if (effect && time - effect.time > 1.5) effect = null;
    // spot labels ride along with the camera; ones off screen pin to the nearer edge, stacked, with an arrow
    const edge = { l: [], r: [] }, placed = [];
    for (const [id, button] of Object.entries(el.spots)) {
      if (button.hidden) continue;
      const at = A.labelAt(id, home.house), side = at.x < 0.1 ? 'l' : at.x > 0.9 ? 'r' : '';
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
    A.draw(S, { dt, dog, building, home, walker, effect, time, sky: getSky(), night: nightLight, decor: showDecor || (home.decor && YW.Monet.owned(SKU)), guest: waiting(), people: home.people.map(id => byId[id]) });
  };
})();
