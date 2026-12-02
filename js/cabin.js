/* 余温公路 — interact with furnishings in the cutaway view. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Art, DATA: D, Game: G, Scene: S, UI, U } = YW;
  const C = (YW.Cabin = {});
  const stations = [
    { id: 'window', item: 'crossbow', name: '车尾窗', bounds: [-222, -94, 61, 42], actions: ['defend'] },
    { id: 'bed', item: 'bed', name: '小床', bounds: [-218, -63, 116, 63], actions: ['rest'] },
    { id: 'wardrobe', item: 'wardrobe', name: '衣柜', bounds: Art.storageBounds.wardrobe, actions: ['wardrobe'] },
    { id: 'shower', item: 'shower', name: '淋浴间', bounds: [-104, -102, 53, 102], actions: ['shower'] },
    { id: 'table', item: 'table', name: '小餐桌', bounds: [-56, -57, 54, 57], actions: ['eat', 'read'] },
    { id: 'cabinet', item: 'cabinet', name: '储物柜', bounds: Art.storageBounds.cabinet, actions: ['storage'] },
    { id: 'fridge', item: 'fridge', name: '车载冰箱', bounds: Art.storageBounds.fridge, actions: ['fridge'] },
    { id: 'stove', item: 'stove', name: '小灶台', bounds: [53, -75, 52, 75], actions: ['cook', 'cookVeg'] },
    { id: 'purifier', item: 'purifier', name: '净水器', bounds: [-49, -141, 55, 66], actions: ['purify'] },
    { id: 'toilet', item: 'toilet', name: '马桶', bounds: [107, -49, 20, 49], actions: ['toilet'] },
  ];
  const activities = {
    eat: { label: '坐下吃饭', doing: '正在吃饭', duration: 2.8 },
    read: { label: '读几页书', doing: '正在看书', duration: 3.0, sound: 'page' },
    rest: { label: '躺一会儿', doing: '正在小睡', duration: 3.4 },
    shower: { label: '洗澡 · 净水 1', doing: '正在洗澡', duration: 3.1, sound: 'shower' },
    cook: { doing: '正在煮饭', sound: 'simmer' },
    cookVeg: { doing: '正在煮菜粥', sound: 'simmer' },
    purify: { doing: '正在滤水', sound: 'water' },
    defend: { label: '守住车尾', doing: '正在瞄准', duration: 0.68 },
    storage: { label: '打开储物柜', doing: '打开柜门', duration: 0.46 },
    fridge: { label: '打开冰箱', doing: '打开冰箱门', duration: 0.46 },
    wardrobe: { label: '打开衣柜', doing: '打开衣柜门', duration: 0.65 },
    toilet: { label: '使用马桶' },
  };
  const el = {};
  let selected, action, storageOpen = null, feedbackUntil = 0, entryShown = false;
  const sound = (name) => name && YW.Audio?.sfx(name);
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const setHidden = (node, hidden) => { if (node.hidden !== hidden) node.hidden = hidden; };
  const setDisabled = (button, disabled) => { if (button.disabled !== disabled) button.disabled = disabled; };
  const storageAction = (id) => id === 'storage' || id === 'fridge' || id === 'wardrobe';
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
    for (const id of ['leave', 'night', 'build', 'pause', 'exit', 'status', 'stock', 'marker', 'feedback', 'activity', 'inventory', 'controls', 'nav']) {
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
    el.build.addEventListener('click', () => G.openBuild('cabin'));
    el.exit.addEventListener('click', () => C.close(true));
    el.pause.addEventListener('click', () => G.pause());
    el.leave.addEventListener('click', () => {
      if (G.state().phase === 'dawn') G.departDayTwo();
      else G.stopLeave();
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
  C.stockBottom = () => el.stock.offsetTop + el.stock.offsetHeight;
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
    action = null;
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
    if (action) return;
    const station = stations.find((item) => item.id === id);
    if (!station || station === selected) return;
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
    const local = stations.find(({ bounds: [left, top, w, h] }) =>
      x >= left && x <= left + w && y >= top && y <= top + h);
    if (local) {
      select(local.id);
      if (G.state().built[local.item] && (local.id === 'bed' || local.id === 'shower' || storageAction(local.actions[0]))) use(local.actions[0]);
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
        await G.openBuild('cabin');
        UI.revealBuildCard(station.item);
      }
      return;
    }
    if (!station.actions.includes(id)) return;
    if (id === 'toilet') { G.lifeAction(id); return; }
    if (storageAction(id) && storageOpen === station.id) {
      setStorage(null);
      sound('thunk');
      updateControls();
      return;
    }
    const blocked = id === 'defend' ? defenseBlocked() : storageAction(id) ? '' : G.cabinActivityBlocked(id);
    if (blocked) { note(blocked, 'warn'); return; }
    const job = { id, station: station.id, target, progress: 0, walking: true,
      duration: D.PRODUCTION[id]?.duration || activities[id].duration };
    feedbackUntil = 0;
    action = job;
    setText(el.doing, `走向${station.name}`);
    updateControls();
    const reached = await G.walkCabin(station.id, id, () => action === job);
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
    G.setCabinPose(action.id, action.progress);
    if (storageAction(action.id)) {
      if (!storageOpen && action.progress >= 0.54) {
        setStorage(action.station);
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
      const result = G.completeCabinActivity(action.id);
      note(result.text, result.tone);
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

  function updateControls() {
    const st = G.state(), camp = st.phase === 'camp', dawn = st.phase === 'dawn', defense = G.cabinDefense();
    const built = !!selected && !!st.built[selected.item];
    const canInstall = st.phase === 'prep' || camp || dawn;
    el.root.classList.toggle('is-building', st.sheet);
    setHidden(el.build, !canInstall || st.sheet);
    setDisabled(el.build, st.busy);
    setHidden(el.leave, !dawn && !defense.parked);
    setDisabled(el.leave, !!action || st.busy);
    setText(el.leave, dawn ? '第二天出发' : '回车出发');
    setHidden(el.night, !camp);
    setDisabled(el.night, st.busy || !!action);
    if (camp) setText(el.night, UI.nightAction(st.day));
    const nightStock = camp ? UI.nightStock(st) : null;
    const fuel = dawn ? UI.dayFuel(st.inv) : null;
    setText(el.status, st.phase === 'prep' ? `距封城 ${UI.fmtTime(st.remaining)} · 家的温度 ${st.warmth}`
      : nightStock ? `${UI.nightLabel(st.day)} · ${nightStock.text}`
      : fuel ? `第${UI.dayName(st.day)}天清晨 · 燃油 ${fuel.fuel} 升${fuel.reserve ? ' · 有应急油' : ''}`
      : `${UI.el.chaseLbl.textContent} · ${UI.el.chaseState.textContent}`);
    const level = st.phase === 'prep' ? (st.remaining <= 40 ? 'warn' : 'safe')
      : nightStock ? (nightStock.short ? 'warn' : 'safe')
      : fuel ? (fuel.reserve ? 'warn' : 'safe') : UI.el.chaseState.classList[1] || 'safe';
    if (el.status.dataset.state !== level) el.status.dataset.state = level;
    const showControls = !!selected && !action && !st.sheet && (built || canInstall);
    setHidden(el.controls, !showControls);
    if (showControls) for (const { id, button, stock } of el.actions) {
      const visible = built ? selected.actions.includes(id) : id === 'build';
      setHidden(button, !visible);
      if (!visible) continue;
      setDisabled(button, st.busy || (id === 'defend' && (camp || dawn)) ||
        (id === 'toilet' && (!G.lifeInfo().parked || st.survival.daily.relieved)));
      if (id === 'defend') setText(button, st.phase === 'prep' ? `车窗弩 · ${defense.bolts} 支弩箭`
        : camp ? '今晚可以安心休息' : dawn ? '营地暂时安全'
        : defense.reload > 0 ? '装填中…' : `击退僵尸 · ${defense.bolts} 支弩箭`);
      if (storageAction(id)) {
        const isOpen = storageOpen === selected.id;
        setText(button, isOpen ? `关上${activities[id].label.slice(2)}` : activities[id].label);
        const expanded = String(isOpen);
        if (button.getAttribute('aria-expanded') !== expanded) button.setAttribute('aria-expanded', expanded);
      }
      if (id === 'build') setText(button, `安装${selected.id === 'window' ? '车窗弩' : selected.name}`);
      for (const { item, cell, key, need } of stock) {
        const count = st.inv[key] || 0;
        const quantity = `${count}/${need}`;
        const lack = String(count < need);
        if (item.dataset.lack !== lack) item.dataset.lack = lack;
        if (item.title !== `${D.MAT[key].name} ${quantity}`) item.title = `${D.MAT[key].name} ${quantity}`;
        setText(cell, quantity);
      }
    }
    setHidden(el.feedback, S.t >= feedbackUntil || !!action);
    setHidden(el.activity, !action);
    if (action) {
      if (action.walking) el.progress.removeAttribute('value');
      else el.progress.value = action.progress;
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
    if (!el.inventory.hidden) {
      const top = C.stockBottom() + 6 + 'px';
      if (el.inventory.style.top !== top) el.inventory.style.top = top;
      for (const { key, row, value } of el.storedItems) {
        const inCabinet = storageOpen === 'cabinet';
        const amount = stockCount(st, key);
        const belongs = inCabinet
          ? (D.CABIN_STOCK.cabinet.includes(key) && (key !== 'cloth' || !st.built.wardrobe) ||
            D.CABIN_STOCK.parts.includes(key) && amount > 0)
          : D.CABIN_STOCK[storageOpen].includes(key);
        setHidden(row, !belongs);
        if (belongs) setText(value, String(amount));
      }
    }
    for (let i = 0; i < stations.length; i++) {
      const button = el.buttons[i], station = stations[i];
      const current = String(selected === station);
      if (button.getAttribute('aria-pressed') !== current) button.setAttribute('aria-pressed', current);
      const available = String(!!st.built[station.item]);
      if (button.dataset.built !== available) button.dataset.built = available;
      setDisabled(button, !!action);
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
