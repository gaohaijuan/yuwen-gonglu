/* 第六章「松溪谷」自动试玩：在页面里加载后运行
     YW.Clock.speed = 4; YW.WinterAuto.start({ days: 12 }).then(r => console.log(r))
   它像玩家一样点界面上的按钮（地点、动手、过夜、近景搜刮里的物件、僵尸），按一个简单的优先级过每一天，
   每晚记下库存、体感、生命和夜里的报告，最后检查有没有卡住。前提：已经在第六章（标题页 #winterBtn）。 */
(function () {
  'use strict';
  const YW = window.YW;
  const $ = (s) => document.querySelector(s);
  const wait = (s) => new Promise(r => setTimeout(r, s * 1000));
  const visible = (el) => el && !el.hidden && el.offsetParent !== null;

  async function until(test, timeout = 60) {
    const t0 = performance.now();
    while (performance.now() - t0 < timeout * 1000) { if (test()) return true; await wait(0.08); }
    return false;
  }
  // answer a dialog: the first button whose text contains one of the wanted labels
  async function answer(labels) {
    if (!await until(() => $('#modals .veil button'), 5)) return null;
    await wait(0.2);
    const buttons = [...document.querySelectorAll('#modals .veil button')];
    const pick = labels.map(l => buttons.find(b => b.textContent.includes(l))).find(Boolean) || buttons[buttons.length - 1];
    const text = $('#modals .veil').innerText;
    pick.click();
    await until(() => !$('#modals .veil'), 5);
    return text;
  }
  // a close-up search room: start on the main prop, beat every intruder, wait to be back in camp
  async function room(log) {
    if (!await until(() => $('.scav .sc-lbl'), 10)) { log.push('  ! 近景没有打开'); return; }
    await wait(0.5);
    $('.scav .sc-lbl').closest('button')?.click() ?? $('.scav .sc-lbl').click();
    const ok = await until(() => {
      const alarm = $('.sc-alarm:not(.won)');
      if (alarm) alarm.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      if ($('#modals .veil')) $('#modals .veil button:last-child')?.click();
      return !$('.scav');
    }, 90);
    if (!ok) log.push('  ! 近景搜刮卡住了');
  }

  async function doSpot(id, log) {
    const spot = $(`[data-spot="${id}"]`);
    if (!spot || spot.hidden || spot.disabled) return false;
    const before = JSON.stringify(YW.Winter.state());
    spot.click();   // one tap: the hero goes and does it when it can be done
    await wait(0.15);
    const title = $('.winter-task h2')?.textContent || id, go = $('.winter-go'), verb = go?.textContent || '';
    const started = YW.Winter.busy() || $('#modals .veil') || $('.scav');
    if (!started) {
      if (!visible(go) || go.disabled) return false;
      go.click();
    }
    // walking and working, then maybe a dialog (the survey) or a search room
    await until(() => $('#modals .veil') || $('.scav') || !YW.Winter.busy(), 20);
    if ($('#modals .veil')) { await answer(['进洞查看']); await until(() => $('.scav') || !YW.Winter.busy(), 20); }
    if ($('.scav')) await room(log);
    await until(() => !YW.Winter.busy() && !$('.scav'), 20);
    await wait(1.1);   // the village milestone opens a moment after the last build
    if ($('#modals .veil')) log.push('  ' + (await answer(['继续建设'])).split('\n')[0] + '（弹窗）');
    const changed = JSON.stringify(YW.Winter.state()) !== before;
    log.push(`  ${title} → ${verb}${changed ? '' : '（没有变化）'}`);
    return changed;
  }

  // the player's priorities for a day; every entry is tried until nothing more changes
  const PLAN = ['guest', 'wall', 'cave', 'river', 'forest', 'scree', 'kiln', 'garden', 'pond', 'cabin'];
  async function day(opts, log) {
    const H = YW.Winter;
    for (let pass = 0; pass < 12; pass++) {
      let any = false;
      for (const id of PLAN) {
        const st = H.state();
        if (id === 'kiln' && st.stock.iron >= 6) continue;
        if (id === 'cave' && st.blocked && !st.sealed && st.wall === 0 && opts.wallFirst) continue;
        if (await doSpot(id, log)) any = true;
      }
      if (!any) break;
    }
    // fire until the cave is comfortable, keeping a bundle back
    for (let i = 0; i < 3; i++) {
      const st = H.state();
      if (Number($('[data-w="heat"]').textContent.replace('°C', '')) >= opts.warm || st.stock.fuel < 1) break;
      if (!await doSpot('fire', log)) break;
    }
  }

  YW.WinterAuto = {
    async start(opts = {}) {
      opts = { days: 12, warm: 8, wallFirst: true, ...opts };
      const H = YW.Winter, log = [], nights = [], issues = [];
      if (!H.active()) return { issues: ['不在第六章'] };
      const errors = [];
      const onError = (e) => errors.push(String(e.message || e.reason || e));
      addEventListener('error', onError); addEventListener('unhandledrejection', onError);
      try {
        for (let n = 0; n < opts.days + 1 && H.state().day <= opts.days; n++) {
          const st = H.state();
          log.push(`第 ${st.day} 天（${st.phase}）`);
          if (st.phase === 'night') { $('.winter-rest').click(); await wait(0.6); continue; }
          if (st.phase === 'survey') { await doSpot('cave', log); if (H.state().phase === 'survey') { issues.push('进洞清理没有完成'); break; } }
          await day(opts, log);
          const heat = $('[data-w="heat"]').textContent;
          $('.winter-rest').click();
          const text = await answer(['就这样过夜']);
          if (!text) { issues.push(`第 ${st.day} 天过不了夜`); break; }
          await until(() => H.state().phase === 'night', 5);
          const s = H.state();
          nights.push({ day: s.day, heat, hp: s.hp, wall: s.wall, broken: s.broken, people: s.people.join(','), stock: { ...s.stock }, report: s.report.join(' ') });
          $('.winter-rest').click();
          await until(() => H.state().phase === 'day', 5);
          await wait(0.4);
        }
      } finally { removeEventListener('error', onError); removeEventListener('unhandledrejection', onError); }
      const s = H.state();
      if (errors.length) issues.push(...errors.map(e => '页面报错：' + e));
      if (s.day <= opts.days) issues.push(`只走到第 ${s.day} 天`);
      return { issues, nights, log, final: s };
    },
  };
})();
