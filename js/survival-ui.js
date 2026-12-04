/* Compact survival controls and buttons attached to objects in the cutaway scene. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Game: G, Scene: S, UI, Art, DATA: D, Survival, VehicleDefense } = YW;
  const { BUS } = Art;
  const { ICON: I } = D;
  const R = Survival.RULES;
  const el = {};
  let view = '';
  let panelHTML = '';
  const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const setHidden = (node, value) => { if (node.hidden !== value) node.hidden = value; };

  function init() {
    const root = document.createElement('div');
    root.className = 'life-layer';
    root.innerHTML = `
      <div class="life-toolbar" hidden>
        <button class="paper life-toggle" data-life="body" type="button" aria-expanded="false" aria-controls="lifePanel">
          ${I.heart}<span><b class="life-hp">生命 100</b><small class="life-status"></small></span>
        </button>
        <button class="paper life-toggle" data-life="radio" type="button" hidden aria-expanded="false" aria-controls="lifePanel">
          ${I.radio}<b>收音机</b>
        </button>
        <section id="lifePanel" class="life-panel paper" hidden aria-label="车上生活">
          <header><h2></h2><button data-life="close" type="button" aria-label="关闭">${I.close}</button></header>
          <div class="life-content"></div>
        </section>
      </div>
      ${['garden', 'barrel', 'dryrack', 'waste', 'glass', 'body', 'target'].map((id) =>
        `<button type="button" class="life-hotspot" data-world="${id}" hidden><span class="life-tag"></span></button>`).join('')}`;
    UI.el.ui.insertBefore(root, UI.el.modals);
    for (const id of ['toolbar', 'panel', 'hp', 'status', 'content']) el[id] = root.querySelector(`.life-${id}`);
    el.body = root.querySelector('[data-life="body"]');
    el.radio = root.querySelector('[data-life="radio"]');
    el.close = root.querySelector('[data-life="close"]');
    el.title = el.panel.querySelector('h2');
    for (const node of root.querySelectorAll('[data-world]')) el[node.dataset.world] = node;
    root.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const { life, world, station, answer } = button.dataset;
      if (life === 'body' || life === 'radio') open(life);
      else if (life === 'close') close(true);
      else if (life === 'shop') { close(); UI.el.walletBtn.click(); }
      else if (life) G.lifeAction(life);
      else if (world) useWorld(world);
      else if (station) G.setRadio(station);
      else if (answer) G.answerRadio(answer);
    });
  }

  function open(which) {
    if (view === which) { close(true); return; }
    view = which;
    el[which].setAttribute('aria-expanded', 'true');
    el[which === 'body' ? 'radio' : 'body'].setAttribute('aria-expanded', 'false');
    setText(el.title, which === 'body' ? '身体状况' : '车载收音机');
    setHidden(el.panel, false);
    frame();
    el.close.focus({ preventScroll: true });
  }

  function close(restoreFocus = false) {
    if (!view) return false;
    const toggle = el[view];
    toggle.setAttribute('aria-expanded', 'false');
    setHidden(el.panel, true);
    view = '';
    panelHTML = '';
    if (restoreFocus) toggle.focus({ preventScroll: true });
    return true;
  }

  const btn = (id, label, disabled = false) =>
    `<button type="button" data-life="${id}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const row = (icon, title, detail, actions = '', warn = false) =>
    `<div class="life-row${warn ? ' warn' : ''}">${I[icon]}<div><b>${title}</b><small>${detail}</small></div><div class="life-actions">${actions}</div></div>`;

  function bodyPanel(st, p, enabled) {
    const h = st.survival, d = h.daily, { inv, built } = st;
    const eatText = d.ration ? '今天已吃 1 顿' : h.hunger ? `已饿 ${h.hunger} 天 · ${R.hunger} 天会死亡` : '每天至少吃 1 顿';
    const drinkText = d.drank ? '今天已喝 1 瓶' : h.thirst ? `已缺水 ${h.thirst} 天 · ${R.thirst} 天会死亡` : `每天喝 1 瓶 · 库存 ${inv.water}`;
    const wcText = d.relieved ? '今天已如厕' : h.toilet ? `已憋 ${h.toilet} 天 · ${R.toilet} 天会死亡` : built.toilet ? '车内可用' : '车外可能遇到僵尸';
    const forecast = Survival.fatalCold(st) ? '今晚会失温' : p.freezing ? '今晚降温' : p.nextCold ? '明晚要降温' : '气温平稳';
    const heating = Survival.climateMode(st) === 'heat';
    const tempText = heating ? '暖风已开启' : h.coat ? '保暖棉衣 ×1 · 已穿上' : h.quiltOwned ? '保暖棉衣 ×1 · 已收好' : `${forecast} · 布料 ${inv.cloth}/${R.coatCloth}`;
    const age = Survival.freshRemaining(st);
    const freshText = built.fridge ? '生菜和热餐已自动冷藏' : age !== null ? `最早一批还有 ${age} 晚会变质` : '生菜和热餐常温放 5 晚会变质';
    const cleanText = h.waste
      ? `已收集 ${h.waste} 份${h.wasteDays ? ` · 如厕废水积了 ${h.wasteDays} 晚，${R.waste} 晚会致命` : ' · 停车后可清空'}`
      : '已清空 · 接收洗澡、洗衣和如厕废水';
    const mayPark = enabled && p.parked;
    const toiletActions = btn('toilet', d.relieved ? '已完成' : built.toilet ? '用马桶' : '去车外', !mayPark || d.relieved) +
      (built.toilet ? '' : btn('build-toilet', '装马桶', !mayPark));
    // 生命账: each lost point with its cause and what gives it back
    const marked = h.marks.reduce((sum, m) => sum + m.amount, 0), loose = Math.max(0, 100 - h.hp - marked);
    const lossRows = h.marks.map((m) => {
      const M = Survival.MARKS[m.id];
      const fix = m.id === 'injury'
        ? btn('medkit', `用药 · 急救药品 1`, !enabled || !(st.inv.medkit > 0)) +
          btn('bandage', `包扎 +${Math.min(Survival.BANDAGE_HEAL, m.amount)} · 布料 ${Survival.BANDAGE.cloth}`, !enabled || st.inv.cloth < Survival.BANDAGE.cloth)
        : '';
      return `<div class="life-mark"><div><b>${M.label} <em>−${m.amount}</em></b><small>${M.fix}</small></div>${fix}</div>`;
    }).join('') + (loose ? `<div class="life-mark"><div><b>体力未复原 <em>−${loose}</em></b><small>每晚睡觉慢慢恢复</small></div></div>` : '');
    const [, restGain, restWord] = Survival.restTier(st);
    const sleep = `<p class="life-sleep">家的温度 ${st.warmth}：${restWord}，睡一晚恢复 <b>+${restGain}</b>（70 以上 +10，40 以上 +6，更低只有 +2）</p>`;
    const ledger = lossRows ? `<div class="life-marks"><p>扣掉的生命 · 处理好就加回来</p>${lossRows}${sleep}</div>` : sleep;
    return `
      <div class="life-meter"><b>第${UI.dayName(st.day)}天 · 生命 ${h.hp}/100</b><progress aria-label="生命值" max="100" value="${h.hp}"></progress></div>
      ${ledger}
      ${row('cloth', '防寒', tempText, (h.coat ? '' : btn('coat', h.quiltOwned ? '穿上棉衣' : '制作棉衣', !mayPark)) +
        (built.ac ? btn('climate', '空调', !mayPark) : ''), (p.freezing || p.nextCold) && !h.coat && !heating)}
      ${row('food', '吃饭', eatText, btn('eat', d.ration ? '已完成' : p.hasFood ? '吃一顿' : '缺口粮', !enabled || !!d.ration || !p.hasFood), !!h.hunger && !d.ration)}
      ${row('water', '喝水', drinkText, btn('drink', d.drank ? '已完成' : inv.water ? '喝一瓶' : '缺净水', !enabled || d.drank || !inv.water), !!h.thirst && !d.drank)}
      ${row('toilet', '如厕', wcText, toiletActions, !!h.toilet && !d.relieved)}
      ${Survival.hasWasteTank(built) ? row('wrench', '车底污水箱', cleanText,
        btn('clean', '下车清理', !mayPark || !h.waste), h.wasteHasSewage) : ''}
      ${row('fridge', '食物保鲜', freshText, built.fridge ? '' : btn('build-fridge', '装冰箱', !mayPark), !built.fridge && age === 1)}
      ${p.bows.length ? row('crossbow', '车外自动弩',
        `已装${p.bows.map(({ side }) => side).join('、')} · 共用弩箭 ${st.road.bolts}/${p.boltCapacity}`,
        btn('bolts', '补 4 支 · 木板 1 废铁 1', !mayPark || !p.canBolts), !st.road.bolts) : ''}`;
  }

  function radioPanel(st, enabled) {
    const { radio, crew } = st.survival;
    const riders = [crew && `领航员${crew}`, st.life.bridge.rescue === 'saved' && '守桥人老孟'].filter(Boolean);
    const album = YW.Monet.owned('roadRecord');
    const stations = Survival.TRACKS.filter((track) => !track.album || album);
    const current = stations.find((track) => track.id === radio.station) || stations[0];
    const picks = stations.map(({ id, name }) =>
      `<button type="button" data-station="${id}" aria-pressed="${radio.on && id === current.id}" ${enabled ? '' : 'disabled'}>${name}</button>`).join('');
    const signal = radio.on && current.id === 'signal';
    const parked = st.phase === 'camp' || st.phase === 'dawn';
    const messages = signal ? Survival.SIGNALS.filter((entry) => entry.day <= st.day).map((entry) => {
      const received = radio.answered[entry.id];
      const missing = Object.entries(entry.cost || {}).some(([key, count]) => st.inv[key] < count);
      return `<article class="life-signal"><b>${entry.label} · ${entry.name}</b><p>${received ? entry.reply : entry.text}</p>
        <button type="button" data-answer="${entry.id}" ${enabled && parked && !received && !missing ? '' : 'disabled'}>${received ? '已回应' : !parked ? '到营地后可以回应' : missing ? '缺净水' : entry.action}</button>
      </article>`;
    }).join('') : '';
    return `
      <div class="life-tuning"><b>${radio.on ? (current.song || current.name) : '收音机已关闭'}</b><button type="button" data-station="power" ${enabled ? '' : 'disabled'}>${radio.on ? '关机' : '开机'}</button></div>
      <div class="life-stations" role="group" aria-label="频段">${picks}</div>
      ${messages}
      ${riders.length ? `<p class="life-crew">当前车队 · ${riders.join('、')}</p>` : ''}
      ${album ? '' : `<div class="life-record"><span>公路唱片含两首额外曲目</span>${btn('shop', '查看唱片')}</div>`}`;
  }

  function updatePanel(html) {
    if (html === panelHTML) return;
    panelHTML = html;
    const active = document.activeElement;
    const focused = el.content.contains(active) && Object.entries(active.dataset)[0];
    el.content.innerHTML = html;
    if (!focused) return;
    const [key, value] = focused;
    const match = [...el.content.querySelectorAll('button:not(:disabled)')].find((button) => button.dataset[key] === value);
    (match || el.close).focus({ preventScroll: true });
  }

  function place(id, pos, message, mode = '') {
    const button = el[id];
    if (!pos) { setHidden(button, true); return; }
    const [x, y] = UI.worldToUI(...pos);
    if (x < 22 || x > UI.w - 22 || y < 21 || y > UI.h - 20) { setHidden(button, true); return; }
    setHidden(button, false);
    button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    if (button.dataset.mode !== mode) button.dataset.mode = mode;
    setText(button.firstElementChild, message);
  }

  function worldButtons(st, p, enabled, playing) {
    const c = st.life.crop, h = st.survival;
    const roof = BUS.roof;
    const ripe = c.growth >= 1;
    const cropLabel = !c.planted ? (st.inv.seed ? '播种' : '空菜箱') : ripe ? '收获生菜'
      : c.wateredBy ? `生长 ${Math.floor(c.growth * 100)}%` : p.waterSource ? '浇水' : '等雨水';
    place('garden', enabled && st.built.garden && S.bus.built.garden > 0.6 ? S.busToWorld(BUS.slots.garden, roof - 39) : null,
      cropLabel, ripe ? 'ripe' : '');
    place('barrel', enabled && st.built.barrel && S.bus.built.barrel > 0.6 ? S.busToWorld(BUS.slots.barrel, roof - 62) : null,
      `雨水桶 · ${st.inv.rain}`);
    place('dryrack', enabled && p.parked && st.built.dryrack ? S.busToWorld(BUS.slots.dryrack, roof - 49) : null, G.rackStatus());
    const tank = enabled && p.parked && Survival.hasWasteTank(st.built) ? S.busToWorld(BUS.slots.waste, 40) : null;
    const tankOverControls = tank && YW.Cabin.active() && UI.worldToUI(...tank)[1] - 10 >= YW.Cabin.controlsTop();
    place('waste', tankOverControls ? null : tank,
      h.waste ? `污水箱 · ${h.waste} 份` : '污水箱', h.waste ? 'dirty' : '');
    // damage on the bus shows where it is, with what fixing it takes; tap it to go and patch it
    const wreck = h.wreck || {};
    for (const part of ['glass', 'body']) {
      const W = G.WRECK?.[part], lvl = wreck[part] || 0;
      const at = enabled && lvl && W ? S.busToWorld(...Art.WRECK_AT[part]) : null;
      const cost = W && lvl ? Object.entries(W.cost).map(([k, n]) => `${D.MAT[k].name} ${n * lvl}`).join(' ') : '';
      place(part, at, p.parked ? `修${W?.name} · ${cost}` : `${W?.name}${W?.states[lvl] || ''}`, 'dirty');
    }
    const target = playing && !YW.Clock.paused && VehicleDefense.hint();
    place('target', target ? [target.x, target.y] : null, target?.text, 'danger');
  }

  function frame() {
    const st = G.state();
    if (!st) return;
    const playing = ['prep', 'road', 'camp', 'dawn'].includes(st.phase) && !st.sheet && !YW.Scav.open &&
      !document.querySelector('#modals .veil, #modals .pick');
    const inCabin = YW.Cabin.active();
    const p = G.lifeInfo(), enabled = G.canUseLife();
    setHidden(el.toolbar, !playing);
    worldButtons(st, p, enabled && playing, playing);
    if (!playing) { close(); return; }
    el.toolbar.dataset.phase = st.phase;
    if (inCabin) el.toolbar.style.setProperty('--life-cabin-top', Math.max(102, YW.Cabin.stockBottom() + 7) + 'px');
    setHidden(el.radio, !p.hasRadio);
    const h = st.survival, d = h.daily;
    const freezing = Survival.fatalCold(st);
    const severe = freezing || (!d.drank && !st.inv.water && h.thirst >= R.thirst - 1) ||
      (!d.ration && !p.hasFood && h.hunger >= R.hunger - 1) ||
      (!d.relieved && h.toilet >= R.toilet - 1) || (h.wasteHasSewage && h.wasteDays >= R.waste - 1);
    const need = freezing ? '失温危险 · 注意保暖' : severe ? '今晚有生命危险' : (p.freezing || p.nextCold) &&
      !h.coat && Survival.climateMode(st) !== 'heat' ? '降温 · 注意保暖'
      : !d.drank && !st.inv.water ? '缺净水' : !d.ration && !p.hasFood ? '缺口粮'
        : !d.relieved ? '今日待如厕' : h.wasteHasSewage ? '污水箱待清' : '身体状况';
    el.body.dataset.health = severe ? 'danger' : h.hp < 70 ? 'warn' : 'good';
    setText(el.hp, `生命 ${h.hp}`);
    setText(el.status, need);
    el.radio.dataset.unread = String(Survival.SIGNALS.some((entry) => entry.day <= st.day && !h.radio.answered[entry.id]));
    if (view === 'body') updatePanel(bodyPanel(st, p, enabled));
    else if (view === 'radio') {
      if (p.hasRadio) updatePanel(radioPanel(st, enabled));
      else close();
    }
  }

  function useWorld(id) {
    if (id === 'target') VehicleDefense.attack();
    else if (id === 'garden') G.plantAction();
    else if (id === 'dryrack') G.openLaundry(true);
    else if (id === 'glass' || id === 'body') G.repairPart(id);
    else G.lifeAction(id === 'waste' ? 'clean' : id);
  }

  function tap(wx, wy) {
    if (!G.canUseLife()) return false;
    const [bx, by] = S.busToWorld(0, 0);
    const x = wx - bx, y = wy - by;
    const built = G.state().built;
    const [rx, ry] = Art.radioPosition(S.bus);
    if (built.garden && x > -184 && x < 23 && y < BUS.roof + 2 && y > BUS.roof - 61) {
      useWorld('garden');
    } else if (built.dryrack && G.lifeInfo().parked && x > BUS.slots.dryrack - 36 && x < BUS.slots.dryrack + 36 &&
        y > BUS.roof - 66 && y < BUS.roof - 5) {
      useWorld('dryrack');
    } else if (built.barrel && x > 32 && x < 132 && y < BUS.roof - 11 && y > BUS.roof - 110) {
      useWorld('barrel');
    } else if (Survival.hasWasteTank(built) && G.lifeInfo().parked && Math.abs(x - BUS.slots.waste) < 38 && y > 30 && y < 59) {
      useWorld('waste');
    } else if (G.lifeInfo().hasRadio && x > rx - 16 && x < rx + 20 && y > ry - 16 && y < ry + 3) {
      open('radio');
    } else return false;
    return true;
  }

  YW.SurvivalUI = { init, frame, close, tap };
})();
