/* 余温公路 demo — DOM UI: HUD, cards, build sheet, toasts, fly-to-inventory, modals. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, D = YW.DATA, I = D.ICON;
  const { clamp } = U;

  const UI = (YW.UI = { s: 1, w: 960, h: 540 });
  let root, frame;
  const el = {};
  const anchored = new Set();
  const compactStock = new Set(['veg', 'meal', ...D.FURNISHING_PARTS, 'gunpart', 'bowpart', 'smgpart']);
  const campStations = [
    { id: 'barrel', name: '雨水桶' },
    { id: 'purifier', name: '净水器' },
    { id: 'stove', name: '灶台' },
  ].map((station) => ({ ...station, cost: D.RECIPES.find((recipe) => recipe.id === station.id).cost }));
  let campButtons;
  let buildGroup = 'vehicle';
  let sheetGroup;

  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  const fmtTime = (m) => `${Math.floor(m / 60)}:${String(Math.max(0, Math.round(m % 60))).padStart(2, '0')}`;
  UI.fmtTime = fmtTime;

  UI.init = function () {
    frame = document.getElementById('ui-frame');
    root = document.getElementById('ui');
    root.innerHTML = `
      <div class="timer paper fx gone" id="timer">
        <span class="radio-ico">${I.radio}</span>
        <span class="lbl">距离封城</span>
        <span class="pill"><b id="timeVal">3:00</b></span>
        <span class="delta" id="timeDelta"></span>
      </div>
      <div class="radio paper fx gone" id="radio">
        <span class="mega">${I.mega}</span>
        <span class="tag" id="radioTag">广播：</span>
        <div class="ticker"><span id="radioText"></span></div>
        <span class="wave"><i></i><i></i><i></i><i></i><i></i></span>
      </div>
      <div class="goals paper fx gone mini" id="goals" role="button" aria-label="出发条件，点击展开或收起">
        <span class="pill-head">出发条件</span>
        <div class="goal" id="gEngine"><span class="tick">${I.check}</span><span class="t">修好发动机</span><span class="s" id="gEngineS"></span></div>
        <div class="goal" id="gFuel"><span class="tick">${I.check}</span><span class="t">燃油 <span class="num" id="gFuelN">0</span>/12 升</span><span class="s" id="gFuelS"></span></div>
        <div class="warm" id="warm">
          <div class="row">${I.house}<span>家的温度</span><b><span id="warmN">0</span><small>/100</small></b></div>
          <div class="bar warmth"><i id="warmBar"></i></div>
          <div class="homes" id="homes">
            <i data-id="bed" title="床">${I.bed}</i><i data-id="lamp" title="暖灯">${I.lamp}</i><i data-id="garden" title="菜园">${I.garden}</i><i data-id="barrel" title="雨水桶">${I.barrel}</i>
          </div>
        </div>
      </div>
      <div class="vstat paper fx gone" id="vstat">
        <div class="line">${I.fuel}<span>燃油</span><b class="num"><span id="vFuel">12</span> 升</b></div>
        <button type="button" class="line car-line" id="vCarBtn">${I.wrench}<span>车况</span><b class="ok" id="vCar">良好</b></button>
        <div class="line" style="display:block">
          <div class="row" style="display:flex;align-items:center;gap:8px">${I.house}<span style="flex:1;font-weight:700">家的温度</span><b class="num"><span id="vWarm">0</span><small style="font-size:12px;color:var(--ink-2)">/100</small></b></div>
          <div class="bar warmth"><i id="vWarmBar"></i></div>
        </div>
      </div>
      <div class="chase paper fx gone" id="chase">
        <span class="zico">${I.zombie}</span>
        <span class="lbl" id="chaseLbl">尸群距离</span>
        <span class="state safe" id="chaseState">安全</span>
        <div class="track"><span class="mark" id="chaseMark" style="left:70%"></span></div>
        <span class="bico">${I.bus}</span>
      </div>
      <button class="night-btn paper fx gone" id="nightBtn" aria-label="熄灯过夜" aria-describedby="nightStock">
        ${I.lamp}<span><strong>熄灯过夜</strong><small id="nightStock"></small></span>
      </button>
      <section class="morning-departure fx gone" id="morningDeparture" aria-label="第二天行程">
        <button class="day-go paper" id="dayGoBtn" aria-label="第二天出发" aria-describedby="dayGoStock">
          ${I.wheel}<span><strong id="dayGoLabel">第二天出发</strong><small id="dayGoStock" aria-live="polite"></small></span>
        </button>
      </section>
      <button class="day-go paper route-action fx gone" id="routeAction" type="button">
        ${I.wheel}<span><strong></strong><small></small></span>
      </button>
      <section class="camp-production paper fx gone" id="campProduction" aria-labelledby="campProductionTitle">
        <div class="camp-heading">
          <h2 id="campProductionTitle">营地生活</h2>
          <button id="campSupplyBtn" type="button">${I.wrench}<span>搜检修棚</span></button>
          <button id="workbenchBtn" type="button" hidden>${I.gunpart}<span>造手枪</span></button>
        </div>
        <div class="camp-stations">${campStations.map(({ id, name }) => `
          <button data-camp-station="${id}" type="button">
            ${I[id]}<span><b>${name}</b><small></small></span>
          </button>`).join('')}
          <button id="campCoatBtn" type="button">${I.cloth}<span><b>制作棉衣</b><small></small></span></button>
        </div>
      </section>
      <button class="cabin-toggle paper fx gone" id="cabinToggle" aria-label="查看车厢生活" title="进入车厢（V）">${I.house}<span>进车厢</span></button>
      <button class="pause-btn paper fx gone" id="pauseBtn" aria-label="暂停">${I.pause}</button>
      <button class="wallet-btn paper fx" id="walletBtn" aria-label="补给站">${(I.m_spark || "").replace("<svg", "<svg class=\"mi\"")}<b id="walletN">0</b><span class="plus">+</span></button>
      <button class="hold-btn paper fx gone" id="holdBtn" type="button"></button>
      <div class="toasts" id="toasts"></div>
      <div id="anchors"></div>
      <div class="caption hide" id="caption"></div>
      <div class="bottom" id="bottom">
        <div class="dock fx gone" id="dock"></div>
        <div class="inv paper fx gone" id="inv"></div>
        <div class="actions fx gone" id="actions">
          <button class="act build" id="buildBtn">${I.hammer}<span>建造</span></button>
          <button class="act go" id="goBtn" disabled>${I.wheel}<span>出发</span><span class="sub" id="goSub">先修车加油</span></button>
        </div>
        <div class="stopx paper fx gone" id="stopx"></div>
      </div>
      <div class="sheet paper" id="sheet">
        <div class="head">
          <svg class="h" viewBox="0 0 32 32">${I.hammer.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
          <h3>建造</h3>
          <div class="sheet-tabs" role="group" aria-label="建造类别">
            <button class="sheet-tab" data-group="vehicle" aria-pressed="true">车辆整备</button>
            <button class="sheet-tab" data-group="cabin" aria-pressed="false">车内布置</button>
          </div>
          <span class="sub" id="sheetSub">消耗材料和准备时间</span>
          <button class="cabin-sheet-link" id="cabinSheetLink">车厢生活</button>
          <button class="bigpack-link" id="bigpackBtn" hidden></button>
          <button class="close" id="sheetClose" aria-label="关闭">${I.close}</button>
        </div>
        <div class="cards" id="cards"></div>
      </div>
      <div id="flyLayer"></div>
      <div id="modals"></div>
      <div class="rotate" id="rotate"><div>${I.rotate}<p>横过手机，体验会更好。</p><button class="btn ghost" id="rotateGo">继续竖屏</button></div></div>
    `;
    for (const id of ['timer', 'timeVal', 'timeDelta', 'radio', 'radioTag', 'radioText', 'goals', 'gEngine', 'gEngineS', 'gFuel', 'gFuelN', 'gFuelS', 'warm', 'warmN', 'warmBar', 'homes',
      'vstat', 'vFuel', 'vWarm', 'vWarmBar', 'vCar', 'vCarBtn', 'chase', 'chaseState', 'chaseMark', 'chaseLbl', 'stopx', 'nightBtn', 'nightStock', 'morningDeparture', 'dayGoBtn', 'dayGoStock', 'campProduction', 'campProductionTitle', 'campSupplyBtn', 'workbenchBtn', 'cabinToggle', 'pauseBtn', 'walletBtn', 'walletN', 'holdBtn', 'toasts', 'anchors', 'caption', 'bottom', 'dock', 'inv', 'actions', 'buildBtn', 'goBtn', 'goSub',
      'sheet', 'sheetSub', 'cabinSheetLink', 'bigpackBtn', 'sheetClose', 'cards', 'flyLayer', 'modals', 'rotate', 'rotateGo']) {
      el[id] = document.getElementById(id);
    }
    UI.el = el;
    el.routeAction = document.getElementById('routeAction');
    el.routeAction.addEventListener('click', () => YW.Game.routeAction());
    el.campCoatBtn = document.getElementById('campCoatBtn');
    el.campCoatBtn.addEventListener('click', () => YW.Game.openCoat());
    el.nightBtn.addEventListener('click', () => YW.Game.endNight());
    el.dayGoBtn.addEventListener('click', () => YW.Game.departDayTwo());
    el.campSupplyBtn.addEventListener('click', () => YW.Game.searchCampSupply());
    el.workbenchBtn.addEventListener('click', () => YW.Game.craftWeapon());
    campButtons = campStations.map(({ id, cost }) => {
      const button = el.campProduction.querySelector(`[data-camp-station="${id}"]`);
      button.addEventListener('click', () => YW.Game.openCampStation(id));
      return { id, cost, button, status: button.querySelector('small') };
    });
    el.sheet.querySelector('.sheet-tabs').addEventListener('click', (event) => {
      const button = event.target.closest('[data-group]');
      if (button) YW.Game.selectBuildGroup(button.dataset.group);
    });
    el.ui = root;
    // goals panel: collapsed pill by default; tap toggles, completed goals peek it open for a moment
    el.goals.insertAdjacentHTML('beforeend', '<span class="toggle" id="goalsToggle">展开 ▾</span>');
    el.goals.addEventListener('click', () => { UI.goalsPinned = el.goals.classList.contains('mini'); setGoalsMini(!UI.goalsPinned); });
    // dock
    el.dock.innerHTML = D.LOCS.map((L, i) => `
      <button class="loc-btn paper" data-loc="${L.id}" aria-label="${L.name}">
        ${I[L.id]}<span class="n">${L.short}</span>
        <span class="m"><span class="pips"><i></i><i></i></span></span>
      </button>`).join('');
    // inventory
    const keys = D.MAT_ORDER.concat(['rain']);
    el.inv.innerHTML = keys.map((k) => {
      const tag = k === 'seed' ? 'button' : 'div';
      const hint = k === 'seed' ? ' type="button" title="点击种子播种" aria-label="点击种子播种"' : '';
      return `<${tag}${hint} class="chip zero${k === 'rain' ? ' rain' : ''}${compactStock.has(k) ? ' extra' : ''}" data-k="${k}"${k === 'rain' || compactStock.has(k) ? ' hidden' : ''}>${I[k]}<b>0</b><small>${D.MAT[k].chip || D.MAT[k].name}</small></${tag}>`;
    }).join('');
    UI.chips = {};
    el.inv.querySelectorAll('.chip').forEach((c) => (UI.chips[c.dataset.k] = c));
    // ticker
    UI.ticker = { x: 0, w: 0, text: '' };
    el.rotateGo.addEventListener('click', () => { el.rotate.classList.remove('armed'); UI.rotateDismissed = true; });
  };

  UI.layout = function () {
    const r = frame.getBoundingClientRect();
    UI.rect = r;
    const s = clamp(Math.min(r.width / 960, r.height / 540), 0.78, 2);
    UI.s = s; UI.w = r.width / s; UI.h = r.height / s;
    root.style.width = UI.w + 'px';
    root.style.height = UI.h + 'px';
    root.style.transform = `scale(${s})`;
    const portrait = r.height > r.width && r.width < 720;
    el.rotate.classList.toggle('armed', portrait && !UI.rotateDismissed);
  };
  UI.worldToUI = function (x, y) {
    const [sx, sy] = YW.Scene.toScreen(x, y);
    return [(sx - UI.rect.left) / UI.s, (sy - UI.rect.top) / UI.s];
  };
  UI.center = function (node) {
    const r = node.getBoundingClientRect();
    return [(r.left + r.width / 2 - UI.rect.left) / UI.s, (r.top + r.height / 2 - UI.rect.top) / UI.s];
  };
  UI.sheetHeight = function () { return el.sheet.getBoundingClientRect().height; };

  UI.show = function (ids, on) {
    for (const id of [].concat(ids)) el[id] && el[id].classList.toggle('gone', !on);
  };

  /* ---------- timer ---------- */
  UI.setTime = function (remaining, delta) {
    el.timeVal.textContent = fmtTime(remaining);
    el.timer.classList.toggle('calm', false);
    if (delta) {
      el.timeDelta.textContent = `−${delta} 分钟`;
      el.timeDelta.classList.remove('show'); void el.timeDelta.offsetWidth; el.timeDelta.classList.add('show');
      el.timer.classList.remove('tick'); void el.timer.offsetWidth; el.timer.classList.add('tick');
    }
  };
  UI.countTime = function (from, to, dur) {
    UI.setTime(from, from - to);
    const t0 = performance.now();
    return new Promise((res) => {
      const step = (now) => {
        const k = clamp((now - t0) / (dur * 1000), 0, 1);
        const e = 1 - Math.pow(1 - k, 3);
        el.timeVal.textContent = fmtTime(Math.round(from + (to - from) * e));
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  };

  /* ---------- radio ticker ---------- */
  UI.radio = function (tag, text, alert) {
    el.radioTag.textContent = tag + '：';
    el.radio.classList.toggle('alert', !!alert);
    if (UI.ticker.text === text) return;
    UI.ticker.text = text;
    el.radioText.textContent = text + '　　　　';
    UI.ticker.x = 30;
    UI.ticker.w = el.radioText.scrollWidth;
  };

  /* ---------- goals & warmth ---------- */
  UI.setGoals = function (st) {
    const engineDone = st.built.engine;
    el.gEngine.classList.toggle('done', engineDone);
    el.gEngineS.innerHTML = engineDone ? '车可以发动了' : `需要 <b>废铁 ${D.RECIPES[0].cost.scrap}</b>、<b>电线 ${D.RECIPES[0].cost.wire}</b> · 老周修理铺`;
    const fuel = st.inv.fuel;
    const fuelOk = fuel >= D.RULES.fuelNeed;
    el.gFuel.classList.toggle('done', fuelOk);
    el.gFuelN.textContent = Math.min(fuel, 99);
    el.gFuelS.innerHTML = fuelOk ? `出发会用掉 ${D.RULES.fuelNeed} 升` : '远山加油站有油';
    el.warmN.textContent = st.warmth;
    el.warmBar.style.transform = `scaleX(${st.warmth / 100})`;
    el.homes.querySelectorAll('i').forEach((i) => i.classList.toggle('on', !!st.built[i.dataset.id]));
  };
  function setGoalsMini(mini) {
    el.goals.classList.toggle('mini', mini);
    const t = document.getElementById('goalsToggle');
    if (t) t.textContent = mini ? '展开 ▾' : '收起 ▴';
  }
  UI.setGoalsMini = setGoalsMini;
  UI.peekGoals = function (sec) {
    if (UI.goalsPinned) return;
    clearTimeout(UI._peekT);
    setGoalsMini(false);
    UI._peekT = setTimeout(() => { if (!UI.goalsPinned) setGoalsMini(true); }, (sec || 3) * 1000);
  };
  UI.flashGoal = function (id) {
    UI.peekGoals(3.2);
    const g = id === 'engine' ? el.gEngine : el.gFuel;
    g.classList.remove('flash'); void g.offsetWidth; g.classList.add('flash');
  };
  UI.popHome = function (id) {
    const i = el.homes.querySelector(`[data-id="${id}"]`);
    if (!i) return;
    i.classList.add('pop'); setTimeout(() => i.classList.remove('pop'), 450);
    el.warm.classList.add('glow'); setTimeout(() => el.warm.classList.remove('glow'), 1400);
  };

  /* ---------- inventory ---------- */
  UI.setInv = function (inv, opts) {
    opts = opts || {};
    for (const k in UI.chips) {
      const c = UI.chips[k];
      const v = inv[k] || 0;
      const b = c.querySelector('b');
      if (c._roll && c._roll.to !== v) { cancelAnimationFrame(c._roll.raf); c._roll = null; }
      if (!c._roll && b.textContent !== String(v)) {
        b.textContent = v;
        if (opts.spend && opts.spend[k]) { c.classList.remove('spend'); void c.offsetWidth; c.classList.add('spend'); }
      }
      c.classList.toggle('zero', v <= 0);
      if (compactStock.has(k)) c.hidden = v <= 0;
      c.classList.toggle('need', !!(opts.need && opts.need[k]));
    }
  };
  UI.bumpChip = function (k, value) {
    const c = UI.chips[k];
    if (!c) return;
    if (value !== undefined) {
      rollNumber(c, value);
      c.classList.toggle('zero', value <= 0);
      if (compactStock.has(k)) c.hidden = value <= 0;
    }
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  };
  // gains roll up over ~0.4 s (outCubic) and float a small "+N"; spending snaps straight down
  function rollNumber(c, value) {
    const b = c.querySelector('b');
    const from = c._roll ? c._roll.to : +b.textContent || 0;
    if (c._roll) cancelAnimationFrame(c._roll.raf);
    c._roll = null;
    if (!(value > from)) { b.textContent = value; return; }
    const plus = h(`<i class="chip-plus">+${value - from}</i>`);
    c.appendChild(plus);
    setTimeout(() => plus.remove(), 900);
    const t0 = performance.now(), dur = Math.min(520, 260 + (value - from) * 30);
    const roll = (c._roll = { to: value, raf: 0 });
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
      b.textContent = Math.round(from + (value - from) * e);
      if (t < 1 && c._roll === roll) roll.raf = requestAnimationFrame(step);
      else if (c._roll === roll) c._roll = null;
    };
    roll.raf = requestAnimationFrame(step);
  }

  /* ---------- dock & actions ---------- */
  UI.setDock = function (locState, suggest, here) {
    el.dock.querySelectorAll('.loc-btn').forEach((b) => {
      const id = b.dataset.loc;
      const used = locState[id].used;
      b.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('used', i < used));
      b.classList.toggle('empty', used >= 2);
      b.classList.toggle('suggest', suggest === id);
      b.classList.toggle('here', here === id);
    });
  };
  UI.setActions = function (o) {
    el.goBtn.disabled = !o.ready;
    el.goBtn.classList.toggle('ready', !!o.ready);
    el.goSub.textContent = o.sub || '';
    el.buildBtn.classList.toggle('suggest', !!o.buildSuggest);
    el.buildBtn.disabled = !!o.buildLocked;
  };

  /* ---------- toasts ---------- */
  UI.toast = function (html, icon, dur, cls) {
    const t = h(`<div class="toast paper ${cls || ''}">${icon ? I[icon] || icon : ''}<div>${html}</div></div>`);
    el.toasts.appendChild(t);
    while (el.toasts.children.length > 3) el.toasts.firstElementChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 420); }, (dur || 2.6) * 1000);
    return t;
  };

  /* ---------- fly loot from world to chip ---------- */
  UI.lootChip = function (key) {
    const chip = UI.chips[key];
    if (compactStock.has(key)) chip.hidden = false;
    return chip;
  };
  UI.fly = function (wx, wy, k, n, delay, destination) {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!UI.chips[k] || el.inv.classList.contains('gone') || document.body.classList.contains('in-cabin')) { resolve(); return; }
        const chip = UI.lootChip(k);
        const [x0, y0] = UI.worldToUI(wx, wy);
        const [x1, y1] = destination ? UI.worldToUI(...destination) : UI.center(chip);
        const f = h(`<div class="fly">${I[k]}<i>+${n}</i></div>`);
        el.flyLayer.appendChild(f);
        const arc = destination ? 46 : 120 + Math.random() * 60;
        const mx = (x0 + x1) / 2 + (Math.random() - 0.5) * 80, my = Math.min(y0, y1) - arc;
        const frames = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1;
          const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1;
          const sc = t < 0.2 ? 0.3 + t * 4.5 : t > 0.85 ? 1.2 - (t - 0.85) * 3 : 1.2;
          frames.push({ transform: `translate(${x}px, ${y}px) scale(${sc})`, offset: t });
        }
        const anim = f.animate(frames, { duration: 820, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' });
        anim.onfinish = () => { f.remove(); resolve(); };
      }, (delay || 0) * 1000);
    });
  };

  /* ---------- world-anchored: marker, bubble, float text, location card ---------- */
  function anchor(node, getPos, opts) {
    const a = { node, getPos, opts: opts || {} };
    el.anchors.appendChild(node);
    anchored.add(a);
    place(a);
    return a;
  }
  function unanchor(a) { if (!a) return; anchored.delete(a); a.node.remove(); }
  function place(a) {
    const p = a.getPos();
    if (!p) return;
    let [x, y] = UI.worldToUI(p[0], p[1]);
    if (a.opts.clamp) {
      const w = a.node.offsetWidth, hh = a.node.offsetHeight;
      const cx = clamp(x, w / 2 + 12, UI.w - w / 2 - 12);
      const cy = clamp(y, hh + 66, UI.h - 12);
      a.node.style.setProperty('--tail', `${clamp(50 + ((x - cx) / w) * 100, 12, 88)}%`);
      x = cx; y = cy;
      a.node.style.transform = `translate(${x - w / 2}px, ${y - hh}px)`;
      return;
    }
    if (a.opts.rise) y -= a.opts.rise();
    a.node.style.transform = `translate(${x}px, ${y}px)`;
    if (a.opts.keepIn) {
      // slide a centred child (bubble / tip) sideways so it never leaves the screen; its tail keeps pointing at x
      const c = a.opts.keepIn;
      const w = c.offsetWidth;
      const dx = clamp(x, w / 2 + 10, UI.w - w / 2 - 10) - x;
      c.style.setProperty('--dx', `${dx}px`);
    }
  }
  UI.frame = function (dt) {
    for (const a of anchored) place(a);
    // ticker
    const tk = UI.ticker;
    if (tk.text && !el.radio.classList.contains('gone')) {
      tk.x -= dt * 52;
      const box = el.radioText.parentElement.clientWidth;
      if (tk.x < -tk.w) tk.x = box;
      el.radioText.style.transform = `translate(${tk.x}px, -50%)`;
    }
  };

  UI.marker = function (getPos, tip) {
    UI.clearMarker();
    const node = h(`<div class="anchor marker"><div class="pin">${I.pin}</div>${tip ? `<div class="tip paper">${tip}</div>` : ''}</div>`);
    UI._marker = anchor(node, getPos, { keepIn: node.querySelector('.tip') });
  };
  UI.clearMarker = function () { unanchor(UI._marker); UI._marker = null; };

  UI.bubble = function (text, getPos, dur) {
    UI.clearBubble();
    const node = h(`<div class="anchor"><div class="bubble paper"><span class="tx"></span><span class="cursor"></span></div></div>`);
    const a = anchor(node, getPos, { keepIn: node.querySelector('.bubble') });
    UI._bubble = a;
    const tx = node.querySelector('.tx');
    let i = 0;
    const chars = Array.from(text);
    const typer = setInterval(() => {
      i++;
      tx.textContent = chars.slice(0, i).join('');
      if (i >= chars.length) { clearInterval(typer); const c = node.querySelector('.cursor'); c && c.remove(); }
    }, 55);
    a.timer = setTimeout(() => { node.style.opacity = '0'; setTimeout(() => { if (UI._bubble === a) UI._bubble = null; unanchor(a); }, 400); }, (dur || 3.2) * 1000);
    a.typer = typer;
    return a;
  };
  UI.clearBubble = function () {
    const a = UI._bubble;
    if (!a) return;
    clearTimeout(a.timer); clearInterval(a.typer); unanchor(a); UI._bubble = null;
  };

  UI.floatText = function (wx, wy, text, cls, dur) {
    const node = h(`<div class="anchor"><div class="ftext ${cls || ''}">${text}</div></div>`);
    const t0 = performance.now();
    const D2 = (dur || 1.4) * 1000;
    const a = anchor(node, () => [wx, wy], { rise: () => ((performance.now() - t0) / D2) * 46 });
    node.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: D2, fill: 'forwards' });
    node.firstElementChild.animate([{ transform: 'translate(-50%,-50%) scale(.5)' }, { transform: 'translate(-50%,-50%) scale(1.15)', offset: 0.18 }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: D2, fill: 'forwards' });
    setTimeout(() => unanchor(a), D2 + 50);
  };

  UI.caption = function (text, sub, dur, position) {
    clearTimeout(UI._capT);
    el.caption.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
    el.caption.classList.toggle('above-bus', position === 'above-bus');
    el.caption.classList.remove('hide');
    if (dur) UI._capT = setTimeout(() => el.caption.classList.add('hide'), dur * 1000);
  };
  UI.hideCaption = function () { clearTimeout(UI._capT); el.caption.classList.add('hide'); };

  /* ---------- location card ---------- */
  UI.locCard = function (L, used, remaining, needs, getPos, handlers) {
    UI.closeLocCard();
    const round = L.rounds[Math.min(used, 1)];
    const done = used >= 2;
    const lootHtml = done ? '<span>已经搜空了</span>' : Object.entries(round.loot).map(([k, v]) =>
      `<span class="${needs[k] ? 'hit' : ''}">${I[k]}${D.MAT[k].name}<b>${v}</b></span>`).join('');
    const short = !done && remaining < round.t;
    const warn = done ? '这里已经没有更多东西了。' : short ? `准备时间只剩 ${remaining} 分钟，不够搜这一次。` : '';
    const node = h(`
      <div class="loc-card paper enter">
        <div class="hd">${I[L.id]}<h4>${L.name}</h4><span class="round">${done ? '已搜空' : `第 ${used + 1}/2 次`}</span></div>
        <div class="bd">
          <p class="desc">${L.desc}</p>
          <div class="loot">${lootHtml}</div>
          ${done ? '' : `<div class="row">${I.timer} 耗时 <span class="num">${round.t}</span> 分钟　${I.stack} 剩余 <span class="num">${2 - used}</span>/2 次</div>`}
          ${warn ? `<div class="warn-line">${warn}</div>` : ''}
          <div class="foot">
            <button class="btn ghost" data-a="leave">离开</button>
            ${done ? '' : `<button class="btn primary" data-a="search" ${short ? 'disabled' : ''}>搜刮 · <span class="num">${round.t}</span> 分钟</button>`}
          </div>
          ${!done && handlers.quick ? `<button class="quick-search" data-a="quick">${YW.Monet.icon('video')}<span>免时搜刮</span><small>不花时间 · 本局剩 ${handlers.quickLeft} 次</small></button>` : ''}
        </div>
      </div>`);
    node.querySelector('[data-a="leave"]').onclick = handlers.leave;
    const sb = node.querySelector('[data-a="search"]');
    if (sb) sb.onclick = handlers.search;
    const qb = node.querySelector('[data-a="quick"]');
    if (qb) qb.onclick = handlers.quick;
    UI._loc = anchor(node, getPos, { clamp: true });
    UI._loc.id = L.id;
    setTimeout(() => sb && !sb.disabled && sb.focus({ preventScroll: true }), 60);
  };
  UI.closeLocCard = function () { unanchor(UI._loc); UI._loc = null; };
  UI.locCardOpen = () => !!UI._loc;

  /* ---------- build sheet ---------- */
  UI.selectBuildGroup = function (group) {
    buildGroup = group;
    el.sheet.querySelectorAll('[data-group]').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.group === group);
    });
  };
  UI.renderSheet = function (st, handlers) {
    const scroll = sheetGroup === buildGroup ? el.cards.scrollLeft : 0;
    const focused = document.activeElement.closest('#cards button')?.dataset.id;
    sheetGroup = buildGroup;
    const atCamp = st.phase === 'camp' || st.phase === 'dawn' || !!st.roadside;
    const moving = st.parkedNow === false;
    el.sheetSub.textContent = moving ? '车还在开：先看看要造什么，停车后才能建造' : st.freeBuild ? '新手大礼包：本局建造不花准备时间' : atCamp ? '使用车上库存安装' : '消耗材料和准备时间';
    // 新手大礼包 entry: buy it (¥0.1), or once owned, build everything that is left in one go
    const left = D.RECIPES.filter((R) => !st.built[R.id] && !(atCamp && R.required)).length;
    const bp = el.bigpackBtn, M = YW.Monet;
    bp.hidden = st.freeBuild ? left === 0 : M.owned('bigpack');
    bp.innerHTML = st.freeBuild ? `${M.icon('bigpack')}一键全部建好<small>还剩 ${left} 样</small>` : `${M.icon('bigpack')}新手大礼包<small>¥0.1 一次建齐</small>`;
    bp.disabled = !!st.busy;
    bp.onclick = () => (st.freeBuild ? handlers.buildAll && handlers.buildAll() : handlers.bigpack && handlers.bigpack());
    const cabin = (R) => R.category === 'cabin' || R.id === 'bed' || R.id === 'lamp';
    el.cards.innerHTML = D.RECIPES.filter((R) => cabin(R) === (buildGroup === 'cabin')).map((R) => {
      const done = st.built[R.id];
      const mats = Object.entries(R.cost).map(([k, v]) => {
        const have = st.inv[k] || 0;
        return `<span class="${have >= v ? 'ok' : 'lack'}" title="${D.MAT[k].name}">${I[k]}<em>${D.MAT[k].name}</em><b>${have}/${v}</b></span>`;
      }).join('');
      const lack = Object.entries(R.cost).filter(([k, v]) => (st.inv[k] || 0) < v).map(([k]) => D.MAT[k].name);
      const timeShort = !atCamp && !st.freeBuild && st.remaining < R.t;
      const why = done ? '' : moving ? '停车后才能建造' : lack.length ? `缺少${lack.join('、')}` : timeShort ? '准备时间不够了' : '';
      const can = !done && !moving && !lack.length && !timeShort && !st.busy && !(atCamp && R.required);
      return `
        <div class="rc ${done ? 'done' : ''}" data-id="${R.id}">
          <div class="top"><div class="art">${I[R.id]}</div><div class="name">${R.name}</div></div>
          ${done ? `<div class="eff">${R.eff}</div>` : `<div class="mats">${mats}</div>`}
          <div class="meta"><span>${atCamp || moving ? '停车安装' : st.freeBuild ? `${I.timer}不花时间` : `${I.timer}${R.t} 分钟`}</span>${R.required ? '<span class="req">出发必需</span>' : R.warmth ? `<span class="w">${I.house}+${R.warmth}</span>` : ''}</div>
          <div class="why" title="${why}">${why}</div>
          <div class="recipe-buttons">
            ${done ? '' : `<button class="btn ghost" data-source="${R.id}" ${st.busy ? 'disabled' : ''}>找材料</button>`}
            <button class="btn primary" data-id="${R.id}" ${can ? '' : 'disabled'}>${done ? '✓ 已完成' : '建造'}</button>
          </div>
        </div>`;
    }).join('');
    el.cards.querySelectorAll('.rc').forEach((c) => {
      const id = c.dataset.id;
      const btn = c.querySelector('button[data-id]');
      const source = c.querySelector('button[data-source]');
      c.addEventListener('pointerenter', () => handlers.focus(id));
      c.addEventListener('pointerleave', () => handlers.focus(null));
      btn.addEventListener('focus', () => handlers.focus(id));
      btn.addEventListener('click', () => handlers.build(id));
      source?.addEventListener('click', () => {
        handlers.focus(id, true);
        handlers.source(id);
      });
      c.addEventListener('click', (e) => { if (!e.target.closest('button')) handlers.focus(id, true); });
    });
    el.cards.scrollLeft = scroll;
    if (focused) el.cards.querySelector(`button[data-id="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
  };
  UI.focusCard = function (id) {
    el.cards.querySelectorAll('.rc').forEach((c) => c.classList.toggle('focus', c.dataset.id === id));
  };
  UI.revealBuildCard = function (id) {
    el.cards.querySelector(`.rc[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  UI.openSheet = function (on) { el.sheet.classList.toggle('open', on); };

  /* ---------- road widgets ---------- */
  UI.setChase = function (margin, label, forced) {
    // margin 0 (caught) .. 1 (far)
    const st = forced || (margin < 0.26 ? 'danger' : margin < 0.52 ? 'warn' : 'safe');
    const lbl = label || '尸群距离';
    if (el.chaseLbl.textContent !== lbl) el.chaseLbl.textContent = lbl;
    el.chaseState.className = 'state ' + st;
    el.chaseState.textContent = st === 'danger' ? '危急' : st === 'warn' ? '警戒' : '安全';
    el.chaseMark.style.left = `${clamp(margin, 0.02, 0.98) * 100}%`;
    return st;
  };
  UI.setVstat = function (fuel, warmth) {
    el.vFuel.textContent = fuel;
    // 车况: the worst wound shows, and the row turns into a repair button
    const w = YW.Game.state()?.survival?.wreck, G = YW.Game;
    if (w && G.WRECK) {
      const part = w.glass >= w.body ? 'glass' : 'body', lvl = w[part];
      const text = lvl ? `${G.WRECK[part].name}${G.WRECK[part].states[lvl]}` : '良好';
      if (el.vCar.textContent !== text) el.vCar.textContent = text;
      el.vCar.className = lvl ? 'bad' : 'ok';
    }
    el.vWarm.textContent = warmth;
    el.vWarmBar.style.transform = `scaleX(${warmth / 100})`;
  };
  UI.nightStock = function (st) {
    const { inv, survival: { daily, wasteHasSewage } } = st;
    const food = (inv.meal || 0) + (inv.food || 0) + (inv.veg || 0);
    const water = inv.water || 0;
    const cold = YW.Survival.coldTonight(st);
    const outstanding = !daily.relieved ? ' · 待如厕' : wasteHasSewage ? ' · 污水箱待清' : '';
    const climate = YW.Survival.climateMode(st);
    const temperature = YW.Survival.fatalCold(st) ? ' · 失温危险' : cold ? ' · 今晚需保暖'
      : climate !== 'off' ? ` · ${D.POWER.labels[climate]}` : '';
    return {
      short: (!daily.ration && food < D.NIGHT.food) || (!daily.drank && water < D.NIGHT.water) || cold || !!outstanding,
      text: `${daily.ration ? '已用餐' : '口粮 ' + food} · ${daily.drank ? '已喝水' : '净水 ' + water}${temperature}${outstanding}`,
    };
  };
  UI.dayName = (n) => '零一二三四五六七八九十'[n] || String(n);
  UI.nightLabel = (day) => `第${UI.dayName(day)}晚`;
  UI.nightAction = (day) => ({
    rescue: '接听桥边呼救', gate: '守车等开闸', signal: '给港湾送信号', arrival: '进入海边安全区',
  })[D.dayDef(day)?.nightEvent] || '熄灯过夜';
  UI.setNight = function (st) {
    const action = UI.nightAction(st.day);
    el.nightBtn.querySelector('strong').textContent = action;
    el.nightBtn.setAttribute('aria-label', action);
    const stock = UI.nightStock(st);
    const line = `${UI.nightLabel(st.day)} · ${stock.text}`;
    if (el.nightStock.textContent !== line) el.nightStock.textContent = line;
    el.nightBtn.classList.toggle('short', stock.short);
  };
  UI.dayFuel = function (inv) {
    const fuel = inv.fuel || 0;
    const minimum = D.RULES.dayTwoFuel;
    return { fuel, minimum, reserve: Math.max(0, minimum - fuel) };
  };
  UI.setRouteControls = function () {
    const control = YW.Game.routeControl();
    UI.show('routeAction', !!control);
    if (!control) return;
    const button = el.routeAction;
    const title = button.querySelector('strong'), detail = button.querySelector('small');
    if (title.textContent !== control.label) title.textContent = control.label;
    if (detail.textContent !== control.detail) detail.textContent = control.detail;
    if (button.disabled !== control.disabled) button.disabled = control.disabled;
  };
  UI.setJourney = function (st) {
    if (st.phase === 'camp') UI.setNight(st);
    const dawn = st.phase === 'dawn';
    const n = '零一二三四五六七八九十'[st.day] || st.day;
    const title = dawn ? `第${n}天 · 营地准备` : `第${n}晚 · 营地生活`;
    const go = document.getElementById('dayGoLabel');
    if (go && go.textContent !== `第${n}天出发`) go.textContent = `第${n}天出发`;
    if (el.campProductionTitle.textContent !== title) el.campProductionTitle.textContent = title;
    if (!dawn) return;
    const { fuel, minimum, reserve } = UI.dayFuel(st.inv);
    const day = D.dayDef(st.day), site = day && D.SITES[day.site];
    const plan = day?.plan ? YW.Game.dayTwoPlan?.() : null;
    const recommended = site?.spots.find((spot) => spot.id === plan?.id);
    const label = reserve ? `燃油 ${fuel} / ${minimum} 升 · 可用应急油`
      : `燃油 ${fuel} 升 · ${recommended ? '优先找' + recommended.name : '前往' + (site?.short || site?.name || '下一站')}`;
    if (el.dayGoStock.textContent !== label) el.dayGoStock.textContent = label;
    el.dayGoBtn.classList.toggle('reserve', reserve > 0);
    el.dayGoBtn.disabled = st.busy;
  };
  UI.setCampSupply = function (supply, salvaged, busy) {
    const button = el.campSupplyBtn;
    const taken = !!salvaged[supply.id];
    const label = taken ? `${supply.short}已搜刮` : `搜${supply.short}`;
    if (button.lastElementChild.textContent !== label) button.lastElementChild.textContent = label;
    button.title = taken ? label : UI.lootText(supply.loot);
    button.disabled = taken || busy;
  };
  // camp workbench: shows the next weapon's parts until it is made (id null = nothing to make)
  UI.setWorkbench = function (st, id) {
    const b = el.workbenchBtn, W = D.WEAPONS[id];
    b.hidden = !W;
    if (b.hidden) return;
    const part = Object.keys(W.cost).find((k) => k.endsWith('part'));
    const have = st.inv[part] || 0, need = W.cost[part];
    const ready = Object.entries(W.cost).every(([k, n]) => (st.inv[k] || 0) >= n);
    // say what is actually missing: the parts first, otherwise the first short material (parts may be done already)
    const short = Object.entries(W.cost).find(([k, n]) => k !== part && (st.inv[k] || 0) < n);
    const label = ready ? `造${W.name}` : have < need ? `${W.name} 零件 ${have}/${need}`
      : `${W.name} · 缺${D.MAT[short[0]].name} ${short[1] - (st.inv[short[0]] || 0)}`;
    if (b.dataset.w !== id) { b.dataset.w = id; b.firstElementChild.outerHTML = I[part]; }
    if (b.lastElementChild.textContent !== label) b.lastElementChild.textContent = label;
    b.classList.toggle('ready', ready);
    b.title = W.desc;
    b.disabled = st.busy;
  };
  UI.setCampProduction = function (st) {
    const { inv, built } = st;
    const statuses = {
      barrel: `雨水 ${inv.rain || 0} 份`,
      purifier: `净水 ${inv.water || 0} 份`,
      stove: `热餐 ${inv.meal || 0} 份`,
    };
    for (const { id, cost, button, status } of campButtons) {
      const missing = built[id] ? [] : Object.entries(cost).filter(([key, need]) => (inv[key] || 0) < need)
        .map(([key, need]) => D.MAT[key].name + (need - (inv[key] || 0)));
      const label = built[id] ? statuses[id] : missing.length ? `缺 ${missing.join('、')}` : '点击安装';
      const state = built[id] ? 'ready' : missing.length ? 'missing' : 'build';
      if (status.textContent !== label) status.textContent = label;
      if (button.dataset.state !== state) button.dataset.state = state;
      if (button.disabled !== st.busy) button.disabled = st.busy;
    }
    const coat = el.campCoatBtn;
    const worn = st.survival.coat;
    const need = YW.Survival.RULES.coatCloth;
    const name = worn ? '棉衣 ×1' : st.survival.quiltOwned ? '穿上棉衣' : '制作棉衣';
    const info = worn ? '已穿上' : st.survival.quiltOwned ? '已收好 1 件' : `布料 ${inv.cloth}/${need}`;
    const title = coat.querySelector('b'), status = coat.querySelector('small');
    if (title.textContent !== name) title.textContent = name;
    if (status.textContent !== info) status.textContent = info;
    coat.dataset.state = worn ? 'ready' : inv.cloth < need ? 'missing' : 'build';
    coat.classList.toggle('cold', !worn && YW.Survival.climateMode(st) !== 'heat' &&
      (YW.Survival.freezing(st.day) || YW.Survival.freezing(st.day + 1)));
    coat.disabled = st.busy || worn;
  };

  /* ---------- roadside stop panel ---------- */
  const lootIcons = (loot) => Object.entries(loot).map(([k, n]) => `<span title="${D.MAT[k].name}">${I[k]}${k === 'radio' ? '' : `<b>${n}</b>`}</span>`).join('');
  UI.lootText = (loot) => Object.entries(loot).map(([k, n]) => (k === 'radio' ? D.MAT[k].name : `${D.MAT[k].name} ${n}`)).join('、');
  UI.renderStop = function (v, handlers) {
    const spots = v.spots.map((p) => {
      const btn = p.done ? '<button class="btn sm" disabled>已搜完</button>'
        : p.active ? `<button class="btn ghost sm" data-a="abort" ${v.leaving ? 'disabled' : ''}>放弃</button>`
        : `<button class="btn primary sm" data-a="go" data-id="${p.id}" ${v.busy || v.leaving ? 'disabled' : ''}>前往</button>`;
      return `
        <div class="spot ${p.done ? 'done' : ''} ${p.active ? 'active' : ''}${p.recommended && !p.done ? ' recommended' : ''}" data-id="${p.id}">
          <div class="l"><span class="k">${p.noisy ? '有响声' : p.recommended && !p.done ? '优先' : p.kind}</span><b>${p.name}</b><span class="loot">${lootIcons(p.loot)}</span></div>
          <div class="r"><span class="t">${I.timer}${p.dur} 秒</span>${btn}</div>
          <div class="prog"><i style="transform:scaleX(${p.progress || 0})"></i></div>
        </div>`;
    }).join('');
    const bag = Object.keys(v.bag).length ? lootIcons(v.bag) : '<em>空的</em>';
    const returnLabel = v.camping ? '回车扎营' : '回车出发';
    const buttons = v.heroOut || v.busy ? `<div class="stop-actions">
      ${v.heroOut && !v.busy ? `<button class="btn ghost sm" data-a="board" ${v.leaving ? 'disabled' : ''}>只回车</button>` : ''}
      <button class="btn green sm" data-a="leave" ${v.leaving ? 'disabled' : ''}>${v.leaving ? '正在回车…' : returnLabel}</button>
    </div>` : '';
    el.stopx.dataset.spotCount = v.spots.length;
    el.stopx.innerHTML = `
      <div class="hd">${v.site.id === 'roadMarket' ? I.store : v.spots[0].outside ? I.wrench : I.gas}<b>${v.site.name}</b><span class="tag">停车中</span>
        ${v.spots.length === 3 ? '<span class="stop-keys">按 1–3 前往</span>' : ''}</div>
      <div class="spots">${spots}</div>
      <div class="bag"><span class="lb">背包<small>${v.heroOut ? `回车约 ${v.walkBack} 秒` : '回车后入库'}</small></span><span class="items">${bag}</span></div>
      ${buttons}`;
    el.stopx.querySelectorAll('[data-a="go"]').forEach((b) => (b.onclick = () => handlers.go(b.dataset.id)));
    const ab = el.stopx.querySelector('[data-a="abort"]');
    if (ab) ab.onclick = handlers.abort;
    const leave = el.stopx.querySelector('[data-a="leave"]'), board = el.stopx.querySelector('[data-a="board"]');
    if (leave) leave.onclick = handlers.leave;
    if (board) board.onclick = handlers.board;
  };
  UI.stopProgress = (id, progress) => {
    const bar = el.stopx.querySelector(`.spot[data-id="${id}"] .prog i`);
    if (bar) bar.style.transform = `scaleX(${progress})`;
  };
  /* ---------- modals ---------- */
  UI.modal = function (html, cls) {
    const v = h(`<div class="veil"><div class="modal paper ${cls || ''}">${html}</div></div>`);
    el.modals.appendChild(v);
    return v;
  };
  UI.closeModal = function (v) {
    if (!v) return;
    v.style.opacity = '0';
    setTimeout(() => v.remove(), 450);
  };
  UI.ask = function (title, body, buttons, cls) {
    return new Promise((resolve) => {
      const v = UI.modal(`<div class="mh"><h2>${title}</h2></div><div class="mb">${body}<div class="row">${buttons.map((b, i) => `<button class="btn ${b.cls || 'ghost'}" data-i="${i}"${b.disabled ? ' disabled' : ''}>${b.label}</button>`).join('')}</div></div>`, cls);
      v.querySelectorAll('button[data-i]').forEach((b) => b.addEventListener('click', () => { UI.closeModal(v); resolve(buttons[+b.dataset.i].value); }));
      const primary = v.querySelector('.btn.primary') || v.querySelector('button');
      setTimeout(() => primary && primary.focus({ preventScroll: true }), 80);
      UI._modalOpen = v;
    });
  };

  /* pause / menu: continue, sound toggle, restart (restart needs a second tap) */
  UI.menu = function (road) {
    return new Promise((resolve) => {
      const label = () => `${I.speaker}声音：${YW.Audio.muted ? '关' : '开'}`;
      const mlabel = () => `♪ 音乐：${YW.Audio.musicOn ? '开' : '关'}`;
      const { phase, m2Preview } = YW.Game.state();
      const detail = road ? '追赶、天气和作物生长都停下来了。'
        : m2Preview ? '试玩暂停了。原来的行程存档会保留。'
        : phase === 'dawn' ? '清晨的营地是续玩起点，车上的设施、物资和作物都会保存。'
        : phase === 'camp' ? '夜晚的作物生长和车厢活动都暂停了。'
        : '准备时间只在搜刮和建造时消耗，打开菜单时不会流逝。进度会自动保存在这台设备上。';
      const v = UI.modal(`<div class="mh"><h2>${road ? '已暂停' : '菜单'}</h2></div><div class="mb">
        <p>${detail}</p>
        <div class="menu-list">
          <button class="btn primary" data-a="go">继续</button>
          <button class="btn ghost" data-a="sound">${label()}</button>
          <button class="btn ghost" data-a="music">${mlabel()}</button>
          <button class="btn ghost shop-entry" data-a="shop">${YW.Monet.icon('spark')}补给站<small>${YW.Monet.sparks} 火种</small></button>
          <button class="btn ghost" data-a="restart">重新开始</button>
        </div></div>`, 'menu');
      const close = (c) => { if (UI._menu !== api) return; UI._menu = null; UI.closeModal(v); resolve(c); };
      const api = { close };
      UI._menu = api;
      v.querySelector('[data-a="go"]').onclick = () => close('go');
      const snd = v.querySelector('[data-a="sound"]');
      snd.onclick = () => { YW.Audio.unlock(); YW.Audio.toggle(); snd.innerHTML = label(); };
      const mus = v.querySelector('[data-a="music"]');
      mus.onclick = () => { YW.Audio.unlock(); YW.Audio.toggleMusic(); mus.innerHTML = mlabel(); };
      v.querySelector('[data-a="shop"]').onclick = () => close('shop');
      const rs = v.querySelector('[data-a="restart"]');
      rs.onclick = () => {
        if (rs.dataset.armed) close('restart');
        else { rs.dataset.armed = '1'; rs.textContent = '再点一次，放弃当前进度'; rs.classList.add('warn'); }
      };
      setTimeout(() => v.querySelector('[data-a="go"]').focus({ preventScroll: true }), 80);
    });
  };

  /* quick-time event: tap / Space N times before the ring runs out (road ambush) */
  UI.qte = function ({ title, hint, taps, secs, onTap }) {
    return new Promise((resolve) => {
      const v = h(`<div class="qte" role="alert">
          <div class="qte-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" cx="60" cy="60" r="52" style="animation-duration:${secs}s"/></svg><b class="qte-n">${taps}</b></div>
          <div class="qte-t"><b>${title}</b><span>${hint}</span></div>
        </div>`);
      el.ui.insertBefore(v, el.flyLayer);
      let n = 0, done = false;
      const count = v.querySelector('.qte-n');
      const end = (ok) => {
        if (done) return; done = true;
        window.removeEventListener('keydown', key, true);
        v.classList.add(ok ? 'win' : 'lose');
        setTimeout(() => v.remove(), 420);
        resolve(ok);
      };
      const tap = () => {
        if (done || YW.Clock.paused) return;
        n++;
        count.textContent = Math.max(0, taps - n);
        const ring = v.querySelector('.qte-ring');
        ring.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'cubic-bezier(.34,1.56,.64,1)' });
        count.animate([{ transform: 'scale(1.5)', color: '#ffd58c' }, { transform: 'scale(1)', color: '#fff4dc' }], { duration: 220, easing: 'ease-out' });
        const ripple = h('<i class="qte-ripple"></i>');
        ring.appendChild(ripple);
        ripple.animate([{ transform: 'scale(0.9)', opacity: 0.9 }, { transform: 'scale(1.55)', opacity: 0 }], { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' })
          .finished.then(() => ripple.remove(), () => ripple.remove());
        onTap && onTap(n);
        if (n >= taps) end(true);
      };
      const key = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) tap(); } };
      window.addEventListener('keydown', key, true);
      v.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
      // the ring pauses with the game clock (menus, ads)
      let left = secs, last = performance.now();
      const loop = () => {
        if (done) return;
        const now = performance.now();
        if (!YW.Clock.paused) left -= (now - last) / 1000;
        v.querySelector('.fg').style.animationPlayState = YW.Clock.paused ? 'paused' : 'running';
        last = now;
        if (left <= 0) end(false); else requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
  };

  /* character select: cards with the illustrated full-body figure */
  UI.pickHero = function (list, current) {
    return new Promise((resolve) => {
      let sel = Math.max(0, list.findIndex((x) => x.id === current));
      const v = h(`
        <div class="pick">
          <div class="eyebrow">选择你的身份</div>
          <h2>谁坐上这辆大巴？</h2>
          <div class="cards">${list.map((x, i) => `
            <button class="pc" data-i="${i}" style="--d:${i * 0.08}s">
              <div class="ph"><img style="--s:${YW.Art.heroScale(x.id)}" src="${YW.Art.heroPortrait(x.id)}" alt="" draggable="false"></div>
              <div class="nm">${x.name}<span>${x.age} 岁</span></div>
              <div class="tg">${x.tag}</div>
              <div class="bio">${x.bio}</div>
              <div class="key">${i + 1}</div>
            </button>`).join('')}
          </div>
          <div class="go"><button class="btn primary" id="pickGo">就是${list[sel].name}</button><span class="hint">←/→ 或 1–${list.length} 选择 · Enter 确认</span></div>
        </div>`);
      el.modals.appendChild(v);
      const cards = [...v.querySelectorAll('.pc')];
      const goBtn = v.querySelector('#pickGo');
      const mark = (i, sound) => {
        sel = i;
        cards.forEach((c, j) => c.classList.toggle('on', j === i));
        goBtn.textContent = `就是${list[i].name}`;
        if (sound) YW.Audio.sfx && YW.Audio.sfx('tick', 1 + i * 0.12);
      };
      mark(sel);
      const done = () => {
        window.removeEventListener('keydown', onKey, true);
        YW.Audio.sfx && YW.Audio.sfx('pop', 1.1);
        cards[sel].classList.add('chosen');
        v.classList.add('out');
        setTimeout(() => v.remove(), 650);
        resolve(list[sel].id);
      };
      const onKey = (e) => {
        if (e.key === 'ArrowLeft') mark((sel + list.length - 1) % list.length, true);
        else if (e.key === 'ArrowRight') mark((sel + 1) % list.length, true);
        else if (e.key >= '1' && e.key <= String(list.length)) mark(+e.key - 1, true);
        else if (e.key === 'Enter' || e.key === ' ') done();
        else return;
        e.preventDefault(); e.stopPropagation();
      };
      window.addEventListener('keydown', onKey, true);
      cards.forEach((c, i) => {
        c.addEventListener('click', () => { if (sel === i) done(); else mark(i, true); });
        c.addEventListener('dblclick', () => { mark(i); done(); });
      });
      goBtn.addEventListener('click', done);
    });
  };

  UI.title = function (save) {
    const arrived = save?.checkpoint === 'arrival';
    const winter = save?.checkpoint === 'winter';
    const trial = YW.Save.loadWinterPreview();
    const dawn = save?.checkpoint === 'dawn' && save.day >= 2;
    const dn = dawn ? UI.dayName(save.day) : '';
    const chap = dawn && D.dayDef(save.day)?.chapter;
    const continueLabel = winter ? '继续松溪谷' : arrived ? '继续旅程' : dawn ? `继续第${dn}天` : '继续准备';
    return new Promise((resolve) => {
      const v = h(`
        <div class="title" id="titleScreen">
          <div class="eyebrow">${winter ? '第六章 · 雪线下的家' : arrived ? '旅程完成 · 海边安全区' : dawn ? `${chap ? chap.name + ' · ' : ''}第${dn}天 · 清晨` : '序章 · 最后三小时'}</div>
          <h1><span>余</span><span>温</span><span>公</span><span>路</span></h1>
          <div class="tagline">外面的世界越来越<em>危险</em>，车里却越来越<em>温暖</em>。</div>
          <div class="start">
            <div class="campaign-start">
              ${save ? `<button class="btn primary" id="contBtn">${continueLabel}</button><button class="btn ghost light" id="startBtn">重新开始</button>`
                : '<button class="btn primary" id="startBtn">开始准备</button>'}
              <div class="meta">${winter ? `松溪谷 · 冬季第 <b>${save.life.winter.day}</b> 天` : arrived ? '余温号已在港湾停稳。' : dawn ? `已保存车辆与库存 · 燃油 <b>${save.inv.fuel || 0}</b> 升<br>继续会回到第${dn}天清晨的营地`
                : save ? `存档：距离封城 <b>${fmtTime(save.remaining)}</b> · 家的温度 <b>${save.warmth}</b>/100<br>继续会回到出发前的准备阶段`
                : '<b>从离开小镇开始</b><br>搜集物资、布置大巴，带着家往西走'}</div>
            </div>
            <div class="m2-start">
              <button class="btn green" id="m2Btn" title="从第一晚营地起步">${I.sprout}<span>直接试玩 M2</span></button>
              <button class="btn ghost light" id="bridgeBtn" title="从第七天清晨开始">${I.wheel}<span>试玩第四章</span></button>
              <button class="btn ghost light" id="coastBtn" title="从第九天清晨开始">${I.lamp}<span>试玩第五章</span></button>
              <button class="btn ghost light" id="winterBtn">${I.house}<span>${trial ? '继续家园试玩' : '试玩第六章'}</span></button>
            </div>
          </div>
          <div class="title-footer">
            <div class="keys">键盘：1–4 前往地点 · B 打开建造 · Enter 确认 · Esc 菜单 · M 静音</div>
            <button class="title-shop" id="shopBtn">${YW.Monet.icon('starter')}<span><b>补给站</b><small>新手补给箱 · 去广告 · 月卡</small></span></button>
          </div>
        </div>`);
      el.modals.appendChild(v);
      const go = (choice) => {
        if (v.inert) return;
        v.inert = true;
        v.style.opacity = '0';
        v.style.pointerEvents = 'none';
        setTimeout(() => v.remove(), 900);
        resolve(choice);
      };
      const b = v.querySelector('#contBtn') || v.querySelector('#startBtn');
      setTimeout(() => b.focus({ preventScroll: true }), 300);
      v.querySelector('#startBtn').addEventListener('click', () => go('new'));
      v.querySelector('#m2Btn').addEventListener('click', () => go('m2'));
      v.querySelector('#bridgeBtn').addEventListener('click', () => go('bridge'));
      v.querySelector('#coastBtn').addEventListener('click', () => go('coast'));
      v.querySelector('#winterBtn').addEventListener('click', () => go('winter'));
      v.querySelector('#shopBtn').addEventListener('click', () => YW.Monet.openShop());
      const c = v.querySelector('#contBtn');
      if (c) c.addEventListener('click', () => go('continue'));
    });
  };
})();
