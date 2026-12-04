/* 余温公路 · autoplay bot for whole-run smoke tests.
   Inject into the running game (index.html), then: YW.Auto.start({ ads: 0.3, seed: 1 }).
   It plays like an impatient player: searches what the clock allows, builds what it can, departs,
   stops at roadside sites, ends the night, drives day two, and records anything odd in YW.Auto.log. */
(function () {
  'use strict';
  const YW = window.YW, D = YW.DATA, G = YW.Game;
  const A = (YW.Auto = { log: [], issues: [], running: false, done: false });
  const now = () => +(performance.now() / 1000).toFixed(1);
  const vis = (el) => !!el && el.offsetParent !== null && !el.disabled && getComputedStyle(el).visibility !== 'hidden';
  const q = (sel, root = document) => [...root.querySelectorAll(sel)].filter(vis);
  const note = (msg) => { A.log.push(`${now()} [${G.state()?.phase}] ${msg}`); };
  const issue = (msg) => { if (!A.issues.includes(msg)) { A.issues.push(msg); note('!! ' + msg); } };
  let rnd = Math.random;

  window.addEventListener('error', (e) => issue('JS error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => issue('unhandled rejection: ' + (e.reason?.stack || e.reason)));

  // tapping skill: taps per second during QTEs / intrusions, with some jitter per tick
  const taps = () => Math.floor(A.opts.tapRate * A.opts.every + rnd());

  // closing modals stay on screen for a moment: never press the same button twice
  let pressed = new WeakSet();
  function click(el, why) { if (pressed.has(el)) return true; pressed.add(el); note('click ' + why); el.click(); return true; }
  // first sighting of an event element, for the tally
  let seen = new WeakSet();
  function sight(el, what) { if (el && !seen.has(el)) { seen.add(el); A.tally[what] = (A.tally[what] || 0) + 1; note('event ' + what); } }

  // modal / overlay layer: always handled first, whatever the phase
  function overlays() {
    const offer = q('.offer')[0];
    if (offer) {
      const title = offer.querySelector('h2')?.textContent;
      sight(offer, 'offer:' + title);
      const ad = q('.offer-ad, [data-pay="ad"], .offer-row button', offer)[0];
      if (ad && rnd() < A.opts.ads) return click(ad, `offer「${title}」→ 看广告`);
      const no = q('.offer-no', offer)[0];
      if (no) return click(no, `offer「${title}」→ 算了`);
    }
    const ad = q('.admodal')[0];
    sight(ad, 'ad');
    if (ad) { const claim = q('button.primary', ad)[0]; if (claim) click(claim, 'ad → ' + claim.textContent.trim()); return true; }   // mock ad: wait, then claim
    const qte = q('.qte')[0];
    sight(qte, 'qte');
    if (qte) {
      for (let i = taps(); i > 0; i--) window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
      return true;
    }
    const intruder = q('.sc-intruder')[0];
    sight(intruder, 'intruder');
    if (intruder) { for (let i = taps(); i > 0; i--) intruder.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }
    // title and hero picker: go through them like a player (removing them leaks their key listeners)
    const start = q('#titleScreen #startBtn')[0];
    if (start) return click(start, 'title → 开始');
    const pick = q('#modals .pick')[0];
    if (pick) {
      const cards = q('.pc', pick);
      if (A.opts.hero != null && cards[A.opts.hero] && !cards[A.opts.hero].classList.contains('on')) return click(cards[A.opts.hero], 'pick hero ' + A.opts.hero);
      const go = q('#pickGo', pick)[0];
      if (go) return click(go, 'pick → ' + go.textContent.trim());
      return true;
    }
    const veil = q('#modals .veil')[0];
    if (veil) {
      const next = veil.querySelector('#nextChapterBtn');
      if (next && A.opts.chapters) { A.tally.chapters = (A.tally.chapters || 0) + 1; return click(next, 'end → 继续旅程 (' + veil.querySelector('h2')?.textContent + ')'); }
      const end = veil.querySelector('#againBtn');
      if (end || veil.querySelector('h2')?.textContent.includes('生命 0')) {
        if (!A.done) { A.done = true; note('== END: ' + veil.querySelector('h2')?.textContent); summary(); }
        return true;
      }
      const h2 = veil.querySelector('h2')?.textContent || '';
      // camping is optional: drive on through the night some of the time (opts.nightDrive = chance)
      const onward = q('.btn', veil).find((b) => b.textContent.trim() === '连夜赶路');
      if (onward && rnd() < (A.opts.nightDrive || 0)) { A.tally.nightDrive = (A.tally.nightDrive || 0) + 1; return click(onward, `modal「${h2}」→ 连夜赶路`); }
      // never buy anything with money: on a priced dialog take the other button
      const priced = q('.btn.primary', veil)[0]?.textContent.includes('¥');
      const primary = ((A.opts.stopVisits === 0 && /^前方/.test(h2)) || priced ? q('.btn.ghost', veil)[0] : null) || q('.btn.primary', veil)[0] || q('.btn', veil)[0];
      if (primary) return click(primary, `modal「${veil.querySelector('h2')?.textContent || ''}」→ ${primary.textContent.trim().slice(0, 12)}`);
    }
    return false;
  }

  function prep(st) {
    if (st.busy) return;
    // build required things as soon as materials allow, then optional ones while time is plentiful
    for (const R of D.RECIPES) {
      if (st.built[R.id] || st.remaining < R.t) continue;
      if (!Object.entries(R.cost).every(([k, n]) => (st.inv[k] || 0) >= n)) continue;
      if (!R.required && st.remaining < 40) continue;
      note(`build ${R.id} (${st.remaining} min left)`);
      G.build(R.id); return;
    }
    const open = D.LOCS.filter((L) => st.locs[L.id].used < 2 && st.remaining >= L.rounds[st.locs[L.id].used].t);
    if (open.length) {
      const L = open[Math.floor(rnd() * open.length)];
      note(`search ${L.id} r${st.locs[L.id].used} (${st.remaining} min left)`);
      G.search(L.id); return;
    }
    const missing = D.RECIPES.filter((R) => R.required && !st.built[R.id]).map((R) => R.id);
    if (missing.length) { issue(`prep dead end: required ${missing.join(',')} unbuildable, ${st.remaining} min left, inv ${JSON.stringify(st.inv)}`); return; }
    note('depart'); G.depart();
  }

  // at camp: pick up the camp supply once, then install whatever the stock allows
  function campBuild(st) {
    const key = st.phase + st.day;
    if (!st.campSupplied?.[key] && YW.Game.searchCampSupply) {
      st.campSupplied = st.campSupplied || {}; st.campSupplied[key] = true;
      note('camp supply'); YW.Game.searchCampSupply(); return true;
    }
    if (G.lifeInfo().canCoat) { note('craft warm coat'); G.lifeAction('coat'); return true; }
    const wid = D.nextWeapon?.(D.dayDef(st.day)?.chapter.id || 1, st.weapon), P = D.WEAPONS?.[wid];
    if (P && Object.entries(P.cost).every(([k, n]) => (st.inv[k] || 0) >= n)) {
      note(`craft ${wid}`); YW.Game.craftWeapon(wid); return true;
    }
    const R = D.RECIPES.find((r) => !r.required && !st.built[r.id] && Object.entries(r.cost).every(([k, n]) => (st.inv[k] || 0) >= n));
    if (!R) return false;
    note(`camp build ${R.id}`); YW.Game.build(R.id); return true;
  }

  function scavRoom() {
    if (q('.scav.sc-busy')[0]) return true;            // connected room: hands are full, wait
    const left = q('.sc-cont:not(.done, .sc-stash):not(:disabled)');
    if (left.length) { const b = left[Math.floor(rnd() * left.length)]; return click(b, 'container ' + b.textContent.trim()); }
    const stash = q('.sc-stash')[0];
    if (stash && !pressed.has(stash)) return click(stash, 'bonus stash');
    const leave = q('.sc-leave')[0];
    if (leave) return click(leave, 'leave search room');
    // connected roadside rooms: wait out a search, then try the next room or head back to the bus
    if (q('.sc-road')[0]) {
      if (q('.sc-cont.busy, .sc-extra:disabled:not(.done), .sc-intruder').length) return true;
      if (A.waitRoom === undefined) A.waitRoom = now();
      if (now() - A.waitRoom < 1.2) return true;      // let the loot land
      A.waitRoom = undefined;
      const doors = q('.sc-door');
      if (doors.length && (A.roomHops || 0) < A.opts.stopVisits) {
        A.roomHops = (A.roomHops || 0) + 1;
        const d = doors[Math.floor(rnd() * doors.length)];
        return click(d, 'door ' + d.textContent.trim());
      }
      const board = q('.sc-board').find((b) => b.style.display !== 'none') || q('.sc-return')[0];
      if (board) return click(board, 'leave rooms → ' + board.textContent.trim());
    }
    return true;
  }

  function road(st) {
    const stop = st.road.stop;
    if (!YW.Scav.open) A.roomHops = 0;
    if (stop?.phase !== 'parked' || stop.leaving || stop.active) return;
    const go = stop.place === 'site' ? q('#stopx [data-a="go"]') : [];
    if (go.length && (stop.visits || 0) < A.opts.stopVisits) {
      stop.visits = (stop.visits || 0) + 1;
      return click(go[0], 'stop spot ' + go[0].dataset.id);
    }
    const leave = q('#stopx [data-a="leave"], #routeAction')[0];
    if (leave) {
      note(stop.place === 'camp' ? 'set up camp' : 'continue driving');
      leave.click();
    }
  }

  let last = { sig: '', t: now() };
  function tick() {
    if (!A.running) return;
    const st = G.state();
    try {
      // watchdog: nothing changed for a long while (phase, clock, bus, inventory, open overlays)
      const sig = JSON.stringify([st.phase, st.remaining, st.busy, Math.round(YW.Scene.bus.x / 50), st.inv, A.log.length,
        document.querySelectorAll('#modals .veil, .sc-room, .offer, .qte').length]);
      if (sig !== last.sig) last = { sig, t: now() };
      else if (now() - last.t > A.opts.stall && !A.done) { issue(`stall ${A.opts.stall}s in phase ${st.phase} busy=${st.busy} paused=${YW.Clock.paused}`); last.t = now(); }
      if (st.inv && Object.entries(st.inv).some(([k, n]) => n < 0 || !Number.isFinite(n))) issue('bad inventory ' + JSON.stringify(st.inv));
      if (st.warmth < 0 || st.warmth > 100) issue('warmth out of range ' + st.warmth);

      if (A.done) return;
      if (overlays()) return;
      if (YW.Scav.open) { scavRoom(); return; }
      if (YW.District?.active()) { if (YW.District.autoStep()) { A.tally.district = (A.tally.district || 0) + 1; } return; }
      if (YW.Bridge.active()) { YW.Bridge.attackClosest(); return; }
      const threat = YW.VehicleDefense.hint();
      if (threat && !threat.text.startsWith('已锁定')) { YW.VehicleDefense.attack(); note('counter zombie'); return; }
      if (st.phase === 'intro' && !document.querySelector('#modals .pick, #titleScreen')) { G.debug.skipIntro(); note('skip intro'); }
      else if (st.phase === 'prep') prep(st);
      else if (st.phase === 'road') road(st);
      else if ((st.phase === 'camp' || st.phase === 'dawn') && !st.busy && campBuild(st)) { /* building */ }
      else if (st.phase === 'camp' && !st.busy) {
        if (!st.survival.daily.relieved) { G.lifeAction('toilet'); return; }
        if (st.survival.waste) { G.lifeAction('clean'); return; }
        if (st.inv.water < 1 && !G.cabinActivityBlocked('purify')) { G.completeCabinActivity('purify'); return; }
        if (!st.campTried && YW.Game.canEnterCabin?.()) { st.campTried = true; }
        note(`end night (food ${st.inv.food} veg ${st.inv.veg} meal ${st.inv.meal} water ${st.inv.water} warmth ${st.warmth})`); G.endNight();
      } else if (st.phase === 'dawn' && !st.busy) { note(`depart day two (fuel ${st.inv.fuel})`); G.departDayTwo(); }
    } catch (e) { issue('bot error: ' + e.message); }
  }

  function summary() {
    const st = G.state();
    A.result = { phase: st.phase, day: st.day, warmth: st.warmth, inv: { ...st.inv }, built: { ...st.built }, sparks: YW.Monet.sparks, tally: A.tally,
      secs: +(now() - A.t0).toFixed(0), issues: A.issues.slice() };
    note('summary ' + JSON.stringify(A.result));
  }

  A.start = function (opts = {}) {
    A.opts = Object.assign({ ads: 0.3, tapRate: 2.6, stopVisits: 2, stall: 25, every: 0.35, seed: null }, opts);
    if (A.opts.seed != null) { let s = A.opts.seed >>> 0 || 1; rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
    A.log = []; A.issues = []; A.tally = {}; pressed = new WeakSet(); seen = new WeakSet(); A.done = false; A.running = true; A.t0 = now();
    clearInterval(A._iv); A._iv = setInterval(tick, A.opts.every * 1000);
    note('start ' + JSON.stringify(A.opts));
  };
  A.stop = function () { A.running = false; clearInterval(A._iv); };
})();
