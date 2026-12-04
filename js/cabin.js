/* 余温公路 — interact with furnishings in the cutaway view. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Art, DATA: D, Game: G, Scene: S, UI, U } = YW;
  const { CLOTHES } = D;
  const C = (YW.Cabin = {});
  const stations = [
    { id: 'window', item: 'crossbow', name: '车尾弩', bounds: Art.rearBowBounds, actions: ['defend'] },
    { id: 'bed', item: 'bed', name: '小床', bounds: [-218, -63, 116, 63], actions: ['rest', 'bedRead', 'drawer'] },
    { id: 'wardrobe', item: 'wardrobe', name: '衣柜', bounds: Art.storageBounds.wardrobe, actions: ['wardrobe'] },
    { id: 'shower', item: 'shower', name: '淋浴间', bounds: [-80, -114, 31, 114], actions: ['shower', 'washClothes'] },
    { id: 'table', item: 'table', name: '小餐桌', bounds: [-56, -57, 54, 57], actions: ['eat', 'drink', 'read', 'coat'] },
    { id: 'cabinet', item: 'cabinet', name: '储物柜', bounds: Art.storageBounds.cabinet, actions: ['storage'] },
    { id: 'fridge', item: 'fridge', name: '车载冰箱', bounds: Art.storageBounds.fridge, actions: ['fridge', 'drink'] },
    { id: 'stove', item: 'stove', name: '小灶台', bounds: [53, -75, 52, 75], actions: ['cook', 'cookVeg'] },
    { id: 'purifier', item: 'purifier', name: '净水器', bounds: [-2, -127, 28, 50], actions: ['purify'] },
    { id: 'screen', item: 'screen', name: '幕布', bounds: Art.screenBounds, actions: ['project'] },
    { id: 'ac', item: 'ac', name: '空调', bounds: Art.powerBounds.ac, actions: ['climate'] },
    { id: 'battery', item: 'battery', name: '蓄电池', bounds: Art.powerBounds.battery, actions: ['batteryCheck'] },
    { id: 'toilet', item: 'toilet', name: '马桶', bounds: [-104, -60, 24, 60], actions: ['toilet'] },
    { id: 'dryrack', item: 'dryrack', name: '晾衣架', bounds: Art.rackBounds, actions: ['dryrack'] },
  ];
  const activities = {
    eat: { label: '坐下吃饭', doing: '正在吃饭', duration: 2.8 },
    drink: { label: '喝一瓶净水' },
    coat: { label: '用缝纫机做棉衣' },
    read: { label: '读几页书', doing: '正在看书', duration: 3.0, sound: 'page' },
    bedRead: { label: '坐床上看书', doing: '坐在床上看书', duration: 5.2, sound: 'page' },
    drawer: { label: '打开床底抽屉', doing: '拉开床底抽屉', duration: 0.82 },
    rest: { label: '躺一会儿', doing: '正在小睡', duration: 3.4 },
    shower: { label: '洗澡 · 净水 1', doing: '拉上浴帘', duration: 6.5 },
    washClothes: { label: '洗衣服' },
    dryrack: { label: '管理屋顶衣服' },
    cook: { doing: '正在煮饭', sound: 'simmer' },
    cookVeg: { doing: '正在煮菜粥', sound: 'simmer' },
    purify: { doing: '正在滤水', sound: 'water' },
    defend: { label: '守住车尾', doing: '正在瞄准', duration: 0.68 },
    storage: { label: '打开储物柜', doing: '打开柜门', duration: 0.46 },
    fridge: { label: '打开冰箱', doing: '打开冰箱门', duration: 0.46 },
    wardrobe: { label: '打开衣柜', doing: '打开衣柜门', duration: 0.65 },
    toilet: { label: '使用马桶' },
    climate: { label: '空调设置' },
    batteryCheck: { label: '查看蓄电池' },
    project: { label: '放下幕布 · 放映' },
  };
  const serviceLabels = { drink: '正在喝水', eat: '正在用餐', sew: '正在用缝纫机缝制棉衣', showCoat: '整理保暖棉衣', toilet: '坐下如厕', dress: '正在换衣', wash: '正在搓洗' };
  const el = {};
  let selected, action, storageOpen = null, feedbackUntil = 0, entryShown = false;
  const sound = (name) => name && YW.Audio?.sfx(name);
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const setHidden = (node, hidden) => { if (node.hidden !== hidden) node.hidden = hidden; };
  const setDisabled = (button, disabled) => { if (button.disabled !== disabled) button.disabled = disabled; };
  const storageGroups = { storage: 'cabinet', fridge: 'fridge', wardrobe: 'wardrobe', drawer: 'bedDrawer' };
  const storageAction = (id) => !!storageGroups[id];
  const stockCount = (st, key) => key === 'radio' ? Number(S.bus.decor?.radio > 0.5) : st.inv[key] || 0;
  const stockTitles = { cabinet: '储物柜', fridge: '冰箱', wardrobe: '衣柜', parts: '配件', util: '随车' };
  function stockTitle(st, id) {
    if (id === 'cabinet' && !st.built.cabinet) return '材料箱';
    if (id === 'fridge' && !st.built.fridge) return '补给架';
    return stockTitles[id];
  }
  const inputLocked = () => YW.Clock.paused || G.state().busy || G.state().sheet || !!document.querySelector('#modals .veil');

  function actionButton(id) {
    const recipe = D.PRODUCTION[id];
    if (!recipe) return `<button data-action="${id}">${activities[id].label}</button>`;
    const inputs = Object.entries(recipe.cost).map(([key, count]) =>
      `<span data-stock="${key}" data-need="${count}">${D.ICON[key]}<b></b></span>`).join('');
    const output = Object.entries(recipe.out).map(([key, count]) =>
      `<span title="${D.MAT[key].name}">${D.ICON[key]}<b>+${count}</b></span>`).join('');
    return `<button class="cabin-recipe" data-action="${id}"><strong>${recipe.name}</strong><small>${inputs}<i aria-hidden="true">→</i>${output}</small></button>`;
  }

  C.init = function () {
    const root = document.createElement('section');
    root.className = 'cabin-view';
    root.hidden = true;
    root.setAttribute('aria-label', '车厢生活');
    root.innerHTML = `
      <header class="cabin-head">
        <div class="cabin-title paper">${D.ICON.house}<strong>车厢生活</strong></div>
        <div class="cabin-status paper"></div>
        <div class="cabin-tools">
          <button class="cabin-leave" hidden>回车出发</button>
          <button class="cabin-night" hidden>熄灯过夜</button>
          <button class="cabin-build">建造</button>
          <button class="cabin-pause" aria-label="暂停">${D.ICON.pause}</button>
          <button class="cabin-exit">退出车厢</button>
        </div>
      </header>
      <div class="cabin-stock" aria-label="车厢物资统计">
        ${Object.entries(D.CABIN_STOCK).map(([id, keys]) => `<div class="cabin-stock-group paper" data-group="${id}">
          <strong></strong>${keys.map((key) => key === 'seed'
            ? `<button type="button" class="cabin-stock-seed" data-count="seed">${D.ICON.seed}种子 <b>0</b></button>`
            : `<span data-count="${key}">${D.ICON[key]}<b>0</b></span>`).join('')}
        </div>`).join('')}
      </div>
      <div class="cabin-marker" aria-hidden="true" hidden></div>
      <div class="cabin-inventory paper" aria-label="车内库存" hidden></div>
      <div class="cabin-bottom">
        <div class="cabin-feedback" role="status" aria-atomic="true" hidden></div>
        <div class="cabin-activity" hidden><strong role="status"></strong><progress max="1" aria-label="当前活动进度"></progress></div>
        <div class="cabin-controls" hidden>
          ${stations.flatMap((station) => station.actions.map(actionButton)).join('')}
          <button data-action="build">安装设施</button>
        </div>
        <nav class="cabin-nav" aria-label="车内设施">${stations.map((station) =>
          `<button data-station="${station.id}" aria-pressed="false">${D.ICON[station.item]}<span>${station.name}</span></button>`).join('')}</nav>
      </div>`;
    UI.el.ui.insertBefore(root, UI.el.modals);
    el.root = root;
    for (const id of ['leave', 'night', 'build', 'pause', 'exit', 'status', 'stock', 'marker', 'feedback', 'activity', 'inventory', 'controls', 'nav', 'bottom']) {
      el[id] = root.querySelector(`.cabin-${id}`);
    }
    el.doing = el.activity.querySelector('strong');
    el.progress = el.activity.querySelector('progress');
    el.buttons = [...el.nav.querySelectorAll('button')];
    el.actions = [...el.controls.querySelectorAll('button')].map((button) => ({
      button, id: button.dataset.action,
      stock: [...button.querySelectorAll('[data-stock]')].map((item) => ({
        item, cell: item.querySelector('b'), key: item.dataset.stock, need: Number(item.dataset.need),
      })),
    }));
    el.stockGroups = [...el.stock.querySelectorAll('[data-group]')].map((group) => ({
      group,
      id: group.dataset.group,
      title: group.querySelector('strong'),
      counts: [...group.querySelectorAll('[data-count]')].map((row) => ({ row, key: row.dataset.count, value: row.querySelector('b') })),
    }));
    el.storedItems = [...D.CABIN_STOCK.cabinet, ...D.CABIN_STOCK.fridge, ...D.CABIN_STOCK.parts].map((key) => {
      const row = document.createElement('span');
      row.className = 'cabin-item';
      row.dataset.resource = key;
      row.innerHTML = `${D.ICON[key]}<span>${key === 'water' ? '瓶装净水' : D.MAT[key].name}</span><b></b>`;
      el.inventory.append(row);
      return { key, row, value: row.querySelector('b') };
    });
    el.wardrobe = document.createElement('div');
    el.wardrobe.className = 'wardrobe-clothes';
    el.wardrobe.hidden = true;
    el.wardrobe.innerHTML = `<strong class="wardrobe-worn"></strong>` + Object.entries(CLOTHES.items).map(([id, item]) =>
      `<div class="wardrobe-piece"><i style="--garment:${item.color}"></i><b>${item.name}</b><small></small>
        <button type="button" data-wear="${id}">换上${item.name}</button></div>`).join('');
    el.quilt = document.createElement('div');
    el.quilt.className = 'wardrobe-piece';
    el.quilt.innerHTML = `${D.ICON.quilt}<b>保暖棉衣 ×1</b><small></small><button type="button"></button>`;
    el.quiltStatus = el.quilt.querySelector('small');
    el.quiltButton = el.quilt.querySelector('button');
    el.quiltButton.addEventListener('click', () => G.state().survival.coat ? G.storeQuilt() : G.openCoat());
    el.wardrobe.append(el.quilt);
    el.inventory.append(el.wardrobe);
    el.drawer = document.createElement('div');
    el.drawer.className = 'bed-drawer-stock';
    el.drawer.hidden = true;
    el.drawer.innerHTML = '<strong>床底抽屉</strong>' + D.BED_DRAWER.map(({ id, name, count }) =>
      `<span class="cabin-item">${D.ICON[id]}<span>${name}</span><b>${count}</b></span>`).join('');
    el.inventory.append(el.drawer);
    el.worn = el.wardrobe.querySelector('.wardrobe-worn');
    el.garments = [...el.wardrobe.querySelectorAll('[data-wear]')].map((button) => {
      button.addEventListener('click', () => G.changeClothing(button.dataset.wear));
      return { button, id: button.dataset.wear, status: button.parentElement.querySelector('small') };
    });
    el.build.addEventListener('click', () => G.openBuild('cabin'));
    el.exit.addEventListener('click', () => C.close(true));
    el.pause.addEventListener('click', () => G.pause());
    el.leave.addEventListener('click', () => {
      if (G.state().phase === 'dawn') G.departDayTwo();
      else G.routeAction();
    });
    el.night.addEventListener('click', () => G.endNight());
    el.stock.querySelector('.cabin-stock-seed').addEventListener('click', () => G.seedAction());
    el.controls.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button) use(button.dataset.action);
    });
    el.nav.addEventListener('click', (event) => {
      const button = event.target.closest('[data-station]');
      if (button) select(button.dataset.station);
    });
  };

  C.active = () => !!el.root && !el.root.hidden;
  C.stationId = () => selected?.id;
  C.acting = () => !!action;
  C.showering = () => action?.id === 'shower';
  C.stockBottom = () => el.stock.offsetTop + el.stock.offsetHeight;
  C.controlsTop = () => el.bottom.offsetTop;
  C.selectStation = (id) => { if (C.active()) select(id); };
  C.open = function () {
    if (C.active()) return;
    selected = null;
    feedbackUntil = 0;
    el.root.hidden = false;
    document.body.classList.add('in-cabin');
    updateControls();
    el.exit.focus({ preventScroll: true });
    sound('door');
  };
  C.close = function (restoreFocus = false) {
    if (!C.active()) return;
    C.cancelActivity();
    setStorage(null);
    G.stopProjection();
    el.root.hidden = true;
    document.body.classList.remove('in-cabin');
    G.restoreCabinHero();
    if (restoreFocus) {
      const button = G.state().sheet ? UI.el.cabinSheetLink : UI.el.cabinToggle;
      button?.focus({ preventScroll: true });
    }
  };
  C.cancelActivity = function () {
    if (!action) return;
    const was = action;
    action = null;
    G.setCabinHold(null);
    if (was.id === 'shower' && was.showerStarted && was.progress < 1) G.dressAfterShower(was.fresh);
    G.setCabinPose(null);
  };
  C.inspectBuild = function (id) {
    if (!C.active()) return;
    const station = stations.find((spot) => spot.item === id);
    if (station) select(station.id);
  };

  function setStorage(group) {
    storageOpen = S.bus.cabinStockOpen = group;
  }

  function select(id) {
    if (action || G.state().busy) return;
    const station = stations.find((item) => item.id === id);
    if (!station || station === selected) return;
    G.stopProjection();
    selected = station;
    feedbackUntil = 0;
    setStorage(null);
    updateControls();
  }

  function step(dir) {
    if (inputLocked() || action) return;
    const index = selected ? stations.indexOf(selected) : (dir > 0 ? -1 : 0);
    select(stations[(index + dir + stations.length) % stations.length].id);
  }

  C.handleKey = function (event) {
    if (!C.active()) return false;
    const key = event.key.toLowerCase();
    if (key === 'escape' && G.state().sheet) G.closeBuild();
    else if (key === 'escape' || key === 'v') C.close(true);
    else if (key === 'b') G.openBuild('cabin');
    else if (key === 'arrowleft') step(-1);
    else if (key === 'arrowright') step(1);
    else if (key === 'e' && selected) use(G.state().built[selected.item] ? selected.actions[0] : 'build');
    else return false;
    event.preventDefault();
    return true;
  };

  C.tap = function (wx, wy) {
    if (inputLocked() || action) return;
    const [bx, by] = S.busToWorld(0, 0);
    const x = wx - bx, y = wy - by;
    const contains = ([left, top, w, h]) => x >= left && x <= left + w && y >= top && y <= top + h;
    const [sx, sy, sw, sh] = Art.screenBounds;
    const projector = G.state().built.screen && contains([sx, sy, sw, sh + S.bus.projection.drop * 49]);
    const local = projector ? stations.find(({ id }) => id === 'screen') : stations.find(({ bounds }) => contains(bounds));
    if (local) {
      select(local.id);
      if (G.state().built[local.item] && (['bed', 'shower', 'ac', 'battery', 'screen'].includes(local.id) ||
          storageAction(local.actions[0]))) {
        use(local.id === 'bed' && contains(Art.bedDrawerBounds) ? 'drawer' : local.actions[0]);
      }
      return;
    }
    if (selected?.id === 'window' && x < Art.BUS.rear) {
      const target = S.horde.list.find((zombie) => !S.horde.down.has(zombie) &&
        Math.abs(wx - S.horde.x - zombie.dx) <= 22 &&
        Math.abs(wy - (Art.W.GROUND - 31 + (zombie.dy || 0))) <= 38);
      if (target) use('defend', target);
    }
  };

  function note(text, tone) {
    setText(el.feedback, text);
    el.feedback.dataset.tone = tone;
    feedbackUntil = S.t + 3.1;
    el.feedback.hidden = false;
  }

  function defenseBlocked() {
    const phase = G.state().phase;
    if (phase === 'prep') return '上路后可在车尾守住追来的尸群。';
    if (phase === 'camp') return '今晚可以安心休息。';
    if (phase === 'dawn') return '清晨营地暂时安全。';
    const defense = G.cabinDefense();
    if (!defense.bolts) return '弩箭用完了。';
    if (defense.reload > 0) return '弩箭正在装填。';
    if (!defense.targets) return '尸群还没靠近。';
    return '';
  }

  async function use(id, target = null) {
    if (inputLocked() || action || !selected) return;
    const st = G.state(), station = selected;
    if (!st.built[station.item]) {
      if (['prep', 'camp', 'dawn'].includes(st.phase)) {
        await G.openBuild(station.id === 'window' ? 'vehicle' : 'cabin');
        UI.revealBuildCard(station.item);
      }
      return;
    }
    if (!station.actions.includes(id)) return;
    if (id === 'project') {
      if (!S.bus.projection.playing) {
        const blocked = G.projectionBlocked();
        if (blocked) { note(blocked, 'warn'); return; }
        const walk = { id: 'watch', walking: true };
        action = walk;
        setText(el.doing, '走向床头');
        updateControls();
        const reached = await G.walkCabin('bed', 'watch', () => action === walk);
        if (action !== walk) return;
        action = null;
        if (!reached) return;
      }
      const result = G.toggleProjection();
      note(result.text, result.tone);
      updateControls();
      return;
    }
    if (id === 'coat') { G.openCoat(); return; }
    if (id === 'drink') {
      if (st.survival.daily.drank || !st.inv.water) { note(st.survival.daily.drank ? '今天已经喝过水了。' : '车上缺净水。', 'warn'); return; }
      G.lifeAction('drink'); return;
    }
    if (id === 'toilet') { G.lifeAction(id); return; }
    if (id === 'climate') { G.openClimate(); return; }
    if (id === 'batteryCheck') {
      note(`${powerStatus(st)} 格 · 开车时自动充电`);
      sound('tick');
      return;
    }
    if (id === 'washClothes' || id === 'dryrack') { G.openLaundry(id === 'dryrack'); return; }
    if (storageAction(id) && storageOpen === storageGroups[id]) {
      setStorage(null);
      sound('thunk');
      updateControls();
      return;
    }
    const change = id === 'shower' ? G.showerChange() : null;
    const blocked = id === 'defend' ? defenseBlocked() : storageAction(id) ? '' : G.cabinActivityBlocked(id) || change?.blocked;
    if (blocked) { note(blocked, 'warn'); return; }
    setStorage(null);
    const job = { id, target, progress: 0, walking: true,
      duration: D.PRODUCTION[id]?.duration || activities[id].duration };
    feedbackUntil = 0;
    action = job;
    if (id === 'shower') {
      // 1. fetch the clean change from the wardrobe and carry it over
      job.garment = st.survival.clothing.worn;
      job.fresh = change.fresh;
      setText(el.doing, '走向衣柜');
      updateControls();
      if (!await G.walkCabin('wardrobe', 'wardrobe', () => action === job)) { if (action === job) C.cancelActivity(); return; }
      setText(el.doing, `拿出${CLOTHES.items[job.fresh].name}`);
      sound('open');
      await G.playCabinPose('wardrobe', 1.15, { take: job.fresh }, (p) => { if (p > 0.6) G.setCabinHold('clothes:' + job.fresh); });
      if (action !== job) return;
      G.setCabinPose(null);
      sound('thunk');
      await YW.wait(0.45);   // a beat holding the folded clothes before heading over
      if (action !== job) return;
    }
    setText(el.doing, `走向${station.name}`);
    updateControls();
    const reached = await G.walkCabin(station.id, id, () => action === job, id === 'shower');
    if (id === 'shower') G.setCabinHold(null);   // the change goes up on the hook by the shower
    if (action !== job) return;
    if (!reached) { C.cancelActivity(); return; }
    job.walking = false;
    G.setCabinPose(id, 0);
    setText(el.doing, activities[id].doing);
    sound(activities[id].sound);
    updateControls();
  }

  function advanceAction(dt) {
    if (!action || action.walking || !dt || inputLocked()) return;
    action.progress = U.clamp(action.progress + dt / action.duration, 0, 1);
    if (action.id === 'shower') {
      const p = action.progress, timing = CLOTHES.shower;
      if (!action.showerStarted && p >= timing.waterOn) {
        const blocked = G.startCabinShower();
        if (blocked) { C.cancelActivity(); note(blocked, 'warn'); return; }
        action.showerStarted = true;
        sound('shower');
      }
      const running = !!action.showerStarted && p < timing.waterOff;
      G.setCabinPose('shower', p, { garment: action.garment, fresh: action.fresh, running });
      setText(el.doing, p < timing.undress ? '挂好干净衣服，进去拉上浴帘' : p < timing.waterOn ? '在帘子后脱下衣服，搭在帘杆上'
        : running ? '放水冲洗' : p < timing.dressed ? '关水擦干' : `换上${CLOTHES.items[action.fresh].name}`);
    } else G.setCabinPose(action.id, action.progress);
    if (storageAction(action.id)) {
      if (!storageOpen && action.progress >= 0.54) {
        setStorage(storageGroups[action.id]);
        sound('open');
      }
    } else if (action.id === 'defend') {
      if (action.progress >= 0.64 && !action.fired) {
        action.fired = true;
        const target = action.target && !S.horde.down.has(action.target) ? action.target
          : S.horde.list.reduce((nearest, zombie) => !S.horde.down.has(zombie) && (!nearest || zombie.dx > nearest.dx) ? zombie : nearest, null);
        const result = target && G.fireCabinBolt(target);
        if (result) note(result.hit ? '击退了车后的僵尸。' : '僵尸躲开了。', result.hit ? 'success' : 'warn');
        else note(defenseBlocked() || '附近暂时没有可以瞄准的目标。', 'warn');
      }
    } else if (action.progress >= 1) {
      const done = action;
      const result = G.completeCabinActivity(done.id, done.showerStarted, done.fresh);
      note(result.text, result.tone);
      if (done.id === 'shower' && done.garment) { C.cancelActivity(); G.offerWash(done.garment); return; }
      // cooking only makes the meal: say so, and offer to sit down and eat it now
      if ((done.id === 'cook' || done.id === 'cookVeg') && result.tone === 'success') { C.cancelActivity(); G.offerMeal(); return; }
    }
    if (action.progress >= 1) C.cancelActivity();
  }

  function markStation(st) {
    setHidden(el.marker, !selected || st.sheet || !!action);
    if (el.marker.hidden) return;
    const [left, top, w, h] = selected.bounds;
    const [x, y] = UI.worldToUI(...S.busToWorld(left, top));
    const [right, bottom] = UI.worldToUI(...S.busToWorld(left + w, top + h));
    el.marker.style.transform = `translate(${x}px,${y}px)`;
    el.marker.style.width = right - x + 'px';
    el.marker.style.height = bottom - y + 'px';
    const built = String(!!st.built[selected.item]);
    if (el.marker.dataset.built !== built) el.marker.dataset.built = built;
  }

  const powerStatus = (st) => `电量 ${Math.floor(st.survival.power.charge)}/${D.POWER.capacity}`;

  function updateControls() {
    const st = G.state(), camp = st.phase === 'camp', dawn = st.phase === 'dawn', defense = G.cabinDefense();
    const built = !!selected && !!st.built[selected.item];
    const canInstall = st.phase === 'prep' || camp || dawn;
    el.root.classList.toggle('is-building', st.sheet);
    setHidden(el.build, !canInstall || st.sheet);
    setDisabled(el.build, st.busy);
    const travel = G.routeControl();
    setHidden(el.leave, !dawn && !travel);
    setDisabled(el.leave, !!action || st.busy || !!travel?.disabled);
    setText(el.leave, dawn ? '第二天出发' : travel?.label || '');
    setHidden(el.night, !camp);
    setDisabled(el.night, st.busy || !!action);
    if (camp) setText(el.night, UI.nightAction(st.day));
    const nightStock = camp ? UI.nightStock(st) : null;
    const fuel = dawn ? UI.dayFuel(st.inv) : null;
    const status = st.phase === 'prep' ? `距封城 ${UI.fmtTime(st.remaining)} · 家的温度 ${st.warmth}`
      : nightStock ? `${UI.nightLabel(st.day)} · ${nightStock.text}`
      : fuel ? `第${UI.dayName(st.day)}天清晨 · 燃油 ${fuel.fuel} 升${fuel.reserve ? ' · 有应急油' : ''}`
      : st.road.pursuit ? `${UI.el.chaseLbl.textContent} · ${UI.el.chaseState.textContent}`
      : defense.parked ? '车已停稳' : '沿路行驶';
    setText(el.status, st.built.battery ? `${status} · ${powerStatus(st)}` : status);
    const level = st.phase === 'prep' ? (st.remaining <= 40 ? 'warn' : 'safe')
      : nightStock ? (nightStock.short ? 'warn' : 'safe')
      : fuel ? (fuel.reserve ? 'warn' : 'safe') : st.road.pursuit ? UI.el.chaseState.classList[1] || 'safe' : 'safe';
    if (el.status.dataset.state !== level) el.status.dataset.state = level;
    const showControls = !!selected && !action && !st.sheet && (built || canInstall);
    setHidden(el.controls, !showControls);
    if (showControls) for (const { id, button, stock } of el.actions) {
      const visible = built ? selected.actions.includes(id) : id === 'build';
      setHidden(button, !visible);
      if (!visible) continue;
      setDisabled(button, st.busy || (id === 'defend' && (camp || dawn)) ||
        (['washClothes', 'dryrack', 'climate'].includes(id) && !G.lifeInfo().parked) ||
        (id === 'toilet' && (!G.lifeInfo().parked || st.survival.daily.relieved)));
      if (id === 'coat') {
        setText(button, st.survival.coat ? '保暖棉衣 ×1 · 已穿上' : st.survival.quiltOwned ? '穿上棉衣' : '用缝纫机做棉衣');
        setDisabled(button, st.busy || st.survival.coat || !G.lifeInfo().parked);
      }
      if (id === 'dryrack') setText(button, G.rackStatus());
      if (id === 'climate') setText(button, `空调设置 · ${D.POWER.labels[YW.Survival.climateMode(st)]}`);
      if (id === 'project') setText(button, S.bus.projection.playing ? '收起幕布' : '放下幕布 · 放映 1 格电');
      if (id === 'defend') setText(button, camp ? '今晚可以安心休息' : dawn ? '营地暂时安全'
        : defense.reload > 0 ? '装填中…'
        : `${st.road.pursuit ? '击退僵尸' : '车尾弩'} · ${defense.bolts} 支弩箭`);
      if (storageAction(id)) {
        const isOpen = storageOpen === storageGroups[id];
        setText(button, isOpen ? `关上${activities[id].label.slice(2)}` : activities[id].label);
        const expanded = String(isOpen);
        if (button.getAttribute('aria-expanded') !== expanded) button.setAttribute('aria-expanded', expanded);
      }
      if (id === 'build') setText(button, `安装${selected.name}`);
      for (const { item, cell, key, need } of stock) {
        const count = st.inv[key] || 0;
        const quantity = `${count}/${need}`;
        const lack = String(count < need);
        if (item.dataset.lack !== lack) item.dataset.lack = lack;
        if (item.title !== `${D.MAT[key].name} ${quantity}`) item.title = `${D.MAT[key].name} ${quantity}`;
        setText(cell, quantity);
      }
    }
    const pose = S.bus.lifeActivity;
    const service = !action && serviceLabels[pose?.id];
    setHidden(el.feedback, S.t >= feedbackUntil || !!action || !!service);
    setHidden(el.activity, !action && !service);
    if (action) {
      if (action.walking) el.progress.removeAttribute('value');
      else el.progress.value = action.progress;
    } else if (service) {
      setText(el.doing, service);
      el.progress.value = pose.progress;
    }
    setHidden(el.stock, st.sheet);
    if (!st.sheet) for (const { group, id, title, counts } of el.stockGroups) {
      const empty = id === 'wardrobe' ? !st.built.wardrobe
        : id === 'parts' && !counts.some(({ key }) => stockCount(st, key) > 0);
      setHidden(group, empty);
      if (empty) continue;
      setText(title, stockTitle(st, id));
      for (const { row, key, value } of counts) {
        const amount = stockCount(st, key);
        setHidden(row, (key === 'radio' || id === 'parts') && !amount ||
          id === 'cabinet' && key === 'cloth' && st.built.wardrobe);
        setText(value, String(amount));
        const quantity = `${key === 'water' ? '瓶装净水' : D.MAT[key].name} ${amount} ${D.MAT[key].unit || '份'}`;
        const tip = key === 'seed' ? `${quantity} · 点击播种` : quantity;
        if (row.title !== tip) {
          row.title = tip;
          row.setAttribute('aria-label', tip);
        }
      }
    }
    setHidden(el.inventory, !storageOpen || st.sheet);
    setHidden(el.wardrobe, storageOpen !== 'wardrobe');
    setHidden(el.drawer, storageOpen !== 'bedDrawer');
    if (!el.inventory.hidden) {
      const top = C.stockBottom() + (['wardrobe', 'bedDrawer'].includes(storageOpen) ? 47 : 6) + 'px';
      if (el.inventory.style.top !== top) el.inventory.style.top = top;
      for (const { key, row, value } of el.storedItems) {
        const inCabinet = storageOpen === 'cabinet';
        const amount = stockCount(st, key);
        const belongs = inCabinet
          ? (D.CABIN_STOCK.cabinet.includes(key) && (key !== 'cloth' || !st.built.wardrobe) ||
            D.CABIN_STOCK.parts.includes(key) && amount > 0)
          : D.CABIN_STOCK[storageOpen]?.includes(key);
        setHidden(row, !belongs);
        if (belongs) setText(value, String(amount));
      }
      if (storageOpen === 'wardrobe') {
        const clothing = st.survival.clothing;
        setHidden(el.quilt, !st.survival.quiltOwned);
        setText(el.quiltStatus, st.survival.coat ? '正在穿' : '收在衣柜');
        setText(el.quiltButton, st.survival.coat ? '脱下收好' : '穿上');
        setDisabled(el.quiltButton, st.busy || !!action || !G.lifeInfo().parked);
        setText(el.worn, `正在穿 ${(CLOTHES.items[clothing.worn] || CLOTHES.base).name}`);
        for (const { id, button, status } of el.garments) {
          const worn = clothing.worn === id, state = clothing.pieces[id].state;
          setText(status, worn ? '正在穿' : CLOTHES.labels[state]);
          setHidden(button, worn || state !== 'clean');
          setDisabled(button, st.busy || !!action || !G.lifeInfo().parked);
        }
      }
    }
    for (let i = 0; i < stations.length; i++) {
      const button = el.buttons[i], station = stations[i];
      const current = String(selected === station);
      if (button.getAttribute('aria-pressed') !== current) button.setAttribute('aria-pressed', current);
      const available = String(!!st.built[station.item]);
      if (button.dataset.built !== available) button.dataset.built = available;
      setDisabled(button, !!action || st.busy);
    }
    markStation(st);
  }

  C.frame = function (dt) {
    const available = G.canEnterCabin();
    if (entryShown !== available) {
      entryShown = available;
      UI.show('cabinToggle', available);
    }
    if (!C.active()) return;
    advanceAction(dt);
    updateControls();
  };
})();
