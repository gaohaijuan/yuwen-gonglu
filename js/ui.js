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
        <div class="line">${I.wrench}<span>发动机</span><b class="ok">良好</b></div>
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
      <button class="pause-btn paper fx gone" id="pauseBtn" aria-label="暂停">${I.pause}</button>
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
        <div class="plant paper fx gone" id="plant">
          <span class="pico" id="plantIco">${I.sprout}</span>
          <div class="t"><span id="plantName">车顶小菜园</span><b id="plantPct">0%</b></div>
          <div class="bar"><i id="plantBar"></i></div>
          <button class="btn green" id="plantBtn">浇水</button>
          <div class="s" id="plantSub">优先用雨水，没有就用 1 份净水</div>
        </div>
        <div class="stopx paper fx gone" id="stopx"></div>
      </div>
      <div class="sheet paper" id="sheet">
        <div class="head">
          <svg class="h" viewBox="0 0 32 32">${I.hammer.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
          <h3>建造</h3>
          <span class="sub" id="sheetSub">建造会消耗材料与准备时间。床和灯是可选的，但它们会让这里像个家。</span>
          <button class="close" id="sheetClose" aria-label="关闭">${I.close}</button>
        </div>
        <div class="cards" id="cards"></div>
      </div>
      <div id="flyLayer"></div>
      <div id="modals"></div>
      <div class="rotate" id="rotate"><div>${I.rotate}<p>横过手机，体验会更好。</p><button class="btn ghost" id="rotateGo">继续竖屏</button></div></div>
    `;
    for (const id of ['timer', 'timeVal', 'timeDelta', 'radio', 'radioTag', 'radioText', 'goals', 'gEngine', 'gEngineS', 'gFuel', 'gFuelN', 'gFuelS', 'warm', 'warmN', 'warmBar', 'homes',
      'vstat', 'vFuel', 'vWarm', 'vWarmBar', 'chase', 'chaseState', 'chaseMark', 'chaseLbl', 'stopx', 'pauseBtn', 'toasts', 'anchors', 'caption', 'bottom', 'dock', 'inv', 'actions', 'buildBtn', 'goBtn', 'goSub',
      'plant', 'plantIco', 'plantName', 'plantPct', 'plantBar', 'plantBtn', 'plantSub', 'sheet', 'sheetSub', 'sheetClose', 'cards', 'flyLayer', 'modals', 'rotate', 'rotateGo']) {
      el[id] = document.getElementById(id);
    }
    UI.el = el;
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
    el.inv.innerHTML = keys.map((k) => `<div class="chip zero${k === 'rain' ? ' rain' : ''}" data-k="${k}"${k === 'rain' ? ' hidden' : ''}>${I[k]}<b>0</b><small>${D.MAT[k].name}</small></div>`).join('');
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
      if (b.textContent !== String(v)) {
        b.textContent = v;
        if (opts.spend && opts.spend[k]) { c.classList.remove('spend'); void c.offsetWidth; c.classList.add('spend'); }
      }
      c.classList.toggle('zero', v <= 0);
      c.classList.toggle('need', !!(opts.need && opts.need[k]));
    }
  };
  UI.bumpChip = function (k, value) {
    const c = UI.chips[k];
    if (!c) return;
    if (value !== undefined) { c.querySelector('b').textContent = value; c.classList.toggle('zero', value <= 0); }
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  };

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
  UI.fly = function (wx, wy, k, n, delay) {
    return new Promise((resolve) => {
      setTimeout(() => {
        const chip = UI.chips[k];
        const [x0, y0] = UI.worldToUI(wx, wy);
        const [x1, y1] = UI.center(chip);
        const f = h(`<div class="fly">${I[k]}<i>+${n}</i></div>`);
        el.flyLayer.appendChild(f);
        const mx = (x0 + x1) / 2 + (Math.random() - 0.5) * 80, my = Math.min(y0, y1) - 120 - Math.random() * 60;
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

  UI.caption = function (text, sub, dur) {
    clearTimeout(UI._capT);
    el.caption.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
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
        </div>
      </div>`);
    node.querySelector('[data-a="leave"]').onclick = handlers.leave;
    const sb = node.querySelector('[data-a="search"]');
    if (sb) sb.onclick = handlers.search;
    UI._loc = anchor(node, getPos, { clamp: true });
    UI._loc.id = L.id;
    setTimeout(() => sb && !sb.disabled && sb.focus({ preventScroll: true }), 60);
  };
  UI.closeLocCard = function () { unanchor(UI._loc); UI._loc = null; };
  UI.locCardOpen = () => !!UI._loc;

  /* ---------- build sheet ---------- */
  UI.renderSheet = function (st, handlers) {
    el.cards.innerHTML = D.RECIPES.map((R) => {
      const done = st.built[R.id];
      const mats = Object.entries(R.cost).map(([k, v]) => {
        const have = st.inv[k] || 0;
        return `<span class="${have >= v ? 'ok' : 'lack'}" title="${D.MAT[k].name}">${I[k]}<em>${D.MAT[k].name}</em><b>${have}/${v}</b></span>`;
      }).join('');
      const lack = Object.entries(R.cost).filter(([k, v]) => (st.inv[k] || 0) < v).map(([k]) => D.MAT[k].name);
      const timeShort = !done && st.remaining < R.t;
      const why = done ? '' : lack.length ? `缺少${lack.join('、')}` : timeShort ? '准备时间不够了' : '';
      const can = !done && !lack.length && !timeShort && !st.busy;
      return `
        <div class="rc ${done ? 'done' : ''}" data-id="${R.id}">
          <div class="top"><div class="art">${I[R.id]}</div><div class="name">${R.name}</div></div>
          ${done ? `<div class="eff">${R.eff}</div>` : `<div class="mats">${mats}</div>`}
          <div class="meta"><span>${I.timer}${R.t} 分钟</span>${R.required ? '<span class="req">出发必需</span>' : `<span class="w">${I.house}+${R.warmth}</span>`}</div>
          <div class="why">${why}</div>
          <button class="btn primary" data-id="${R.id}" ${can ? '' : 'disabled'}>${done ? '✓ 已完成' : '建造'}</button>
        </div>`;
    }).join('');
    el.cards.querySelectorAll('.rc').forEach((c) => {
      const id = c.dataset.id;
      const btn = c.querySelector('button');
      c.addEventListener('pointerenter', () => handlers.focus(id));
      c.addEventListener('pointerleave', () => handlers.focus(null));
      btn.addEventListener('focus', () => handlers.focus(id));
      btn.addEventListener('click', () => handlers.build(id));
      c.addEventListener('click', (e) => { if (e.target === btn) return; handlers.focus(id, true); });
    });
  };
  UI.focusCard = function (id) {
    el.cards.querySelectorAll('.rc').forEach((c) => c.classList.toggle('focus', c.dataset.id === id));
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
    el.vWarm.textContent = warmth;
    el.vWarmBar.style.transform = `scaleX(${warmth / 100})`;
  };
  UI.setPlant = function (o) {
    el.plantPct.textContent = Math.round(o.growth * 100) + '%';
    el.plantBar.style.transform = `scaleX(${o.growth})`;
    el.plantName.textContent = o.name;
    el.plantBtn.textContent = o.btn;
    el.plantBtn.disabled = !o.enabled;
    el.plantSub.textContent = o.sub;
    el.plantIco.innerHTML = o.growth >= 1 ? I.lettuce : I.sprout;
  };

  /* ---------- roadside stop panel (M1) ---------- */
  const lootIcons = (loot) => Object.entries(loot).map(([k, n]) => `<span title="${D.MAT[k].name}">${I[k]}${k === 'radio' ? '' : `<b>${n}</b>`}</span>`).join('');
  UI.lootText = (loot) => Object.entries(loot).map(([k, n]) => (k === 'radio' ? D.MAT[k].name : `${D.MAT[k].name} ${n}`)).join('、');
  UI.renderStop = function (v, handlers) {
    const spots = v.spots.map((p) => {
      const btn = p.done ? '<button class="btn sm" disabled>已搜完</button>'
        : p.active ? '<button class="btn ghost sm" data-a="abort">放弃</button>'
        : `<button class="btn primary sm" data-a="go" data-id="${p.id}" ${v.busy || v.leaving ? 'disabled' : ''}>搜刮</button>`;
      return `
        <div class="spot ${p.done ? 'done' : ''} ${p.active ? 'active' : ''}" data-id="${p.id}">
          <div class="l"><span class="k">${p.kind}</span><b>${p.name}</b><span class="loot">${lootIcons(p.loot)}</span></div>
          <div class="r"><span class="t">${I.timer}${p.dur} 秒</span>${btn}</div>
          <div class="prog"><i style="transform:scaleX(${p.progress || 0})"></i></div>
        </div>`;
    }).join('');
    const bag = Object.keys(v.bag).length ? lootIcons(v.bag) : '<em>空的</em>';
    el.stopx.innerHTML = `
      <div class="hd">${I.gas}<b>${v.site.name}</b><span class="tag">停车中</span></div>
      <div class="spots">${spots}</div>
      <div class="bag"><span class="lb">背包<small>还没带回车上</small></span><span class="items">${bag}</span></div>
      <button class="btn green" data-a="leave" ${v.leaving ? 'disabled' : ''}>${v.leaving ? '正在出发…' : v.heroOut ? `回车出发 · 约 ${v.walkBack} 秒` : '出发'}</button>`;
    el.stopx.querySelectorAll('[data-a="go"]').forEach((b) => (b.onclick = () => handlers.go(b.dataset.id)));
    const ab = el.stopx.querySelector('[data-a="abort"]');
    if (ab) ab.onclick = handlers.abort;
    el.stopx.querySelector('[data-a="leave"]').onclick = handlers.leave;
  };
  UI.setStopProgress = function (id, p) {
    const i = el.stopx.querySelector(`.spot[data-id="${id}"] .prog i`);
    if (i) i.style.transform = `scaleX(${clamp(p, 0, 1)})`;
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
      const v = UI.modal(`<div class="mh"><h2>${title}</h2></div><div class="mb">${body}<div class="row">${buttons.map((b, i) => `<button class="btn ${b.cls || 'ghost'}" data-i="${i}">${b.label}</button>`).join('')}</div></div>`, cls);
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
      const v = UI.modal(`<div class="mh"><h2>${road ? '已暂停' : '菜单'}</h2></div><div class="mb">
        <p>${road ? '追赶、天气和作物生长都停下来了。' : '准备时间只在搜刮和建造时消耗，打开菜单时不会流逝。进度会自动保存在这台设备上。'}</p>
        <div class="menu-list">
          <button class="btn primary" data-a="go">继续</button>
          <button class="btn ghost" data-a="sound">${label()}</button>
          <button class="btn ghost" data-a="music">${mlabel()}</button>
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
      const rs = v.querySelector('[data-a="restart"]');
      rs.onclick = () => {
        if (rs.dataset.armed) close('restart');
        else { rs.dataset.armed = '1'; rs.textContent = '再点一次，放弃当前进度'; rs.classList.add('warn'); }
      };
      setTimeout(() => v.querySelector('[data-a="go"]').focus({ preventScroll: true }), 80);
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
    return new Promise((resolve) => {
      const v = h(`
        <div class="title" id="titleScreen">
          <div class="eyebrow">序章 · 最后三小时</div>
          <h1><span>余</span><span>温</span><span>公</span><span>路</span></h1>
          <div class="tagline">外面的世界越来越<em>危险</em>，车里却越来越<em>温暖</em>。</div>
          <div class="start">
            ${save ? `<button class="btn primary" id="contBtn">继续准备</button><button class="btn ghost light" id="startBtn">重新开始</button>`
              : '<button class="btn primary" id="startBtn">开始准备</button>'}
            <div class="meta">${save ? `存档：距离封城 <b>${fmtTime(save.remaining)}</b> · 家的温度 <b>${save.warmth}</b>/100<br>继续会回到出发前的准备阶段` : '<b>序章试玩</b> · 约 4 分钟<br>点地点搜集物资 → 回车上修车、布置 → 出发'}</div>
          </div>
          <div class="keys">键盘：1–4 前往地点 · B 打开建造 · Enter 确认 · Esc 菜单 · M 静音</div>
        </div>`);
      el.modals.appendChild(v);
      const go = (choice) => {
        v.style.opacity = '0';
        v.style.pointerEvents = 'none';
        setTimeout(() => v.remove(), 900);
        resolve(choice);
      };
      const b = v.querySelector('#contBtn') || v.querySelector('#startBtn');
      setTimeout(() => b.focus({ preventScroll: true }), 300);
      v.querySelector('#startBtn').addEventListener('click', () => go('new'));
      const c = v.querySelector('#contBtn');
      if (c) c.addEventListener('click', () => go('continue'));
    });
  };
})();
