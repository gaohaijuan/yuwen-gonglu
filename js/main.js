/* 余温公路 demo — boot, main loop, resize, input wiring. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, S = YW.Scene, UI = YW.UI, G = YW.Game, Art = YW.Art;

  const canvas = document.getElementById('scene');

  /* ---------- resize ---------- */
  function resize() {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const dpr = U.clamp(window.devicePixelRatio || 1, 1, 2);
    S.resize(vw, vh, dpr);
    UI.layout();
    // sprite resolution follows on-screen pixel density so buildings & bus stay crisp
    const z = Math.min(vw / 1060, vh / 395);
    const res = U.clamp(Math.ceil(dpr * z * 1.25 * 2) / 2, 1, 3);
    if (res !== Art.res) { Art.res = res; Art.clearCaches(); }
    G.onResize && G.onResize();
  }
  let resizeT = 0;
  function queueResize() { cancelAnimationFrame(resizeT); resizeT = requestAnimationFrame(resize); }

  /* ---------- main loop ---------- */
  let last = performance.now();
  function frame(now) {
    const realDt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const dt = Math.min(0.05, realDt) * (YW.Clock.speed || 1);   // speed: fast-forward (build-all montage, automated runs)
    YW.Clock.update(dt, realDt);
    if (YW.Winter.active()) YW.Winter.frame(YW.Clock.paused ? 0 : dt);
    else {
      if (!YW.Clock.paused) S.update(dt);
      YW.Cabin.frame(YW.Clock.paused ? 0 : dt);
      YW.SurvivalUI.frame();
      G.uiFrame?.();
      YW.Roadside.frame();
      YW.Bridge.frame();
      S.render();
    }
    UI.frame(dt);
    YW.Audio && YW.Audio.frame(dt);
    requestAnimationFrame(frame);
  }

  /* ---------- input ---------- */
  function wireInput() {
    let down = null;
    canvas.addEventListener('pointerdown', (e) => {
      YW.Audio && YW.Audio.unlock();
      down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || down.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const held = performance.now() - down.t;
      down = null;
      if (moved < 14 && held < 600) G.tap(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointercancel', () => (down = null));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      YW.Audio && YW.Audio.unlock();
      if (e.repeat && !(G.state()?.fieldTrip && ['ArrowLeft', 'ArrowRight'].includes(e.key))) return;
      G.key(e);
    });

    const el = UI.el;
    el.dock.addEventListener('click', (e) => {
      const b = e.target.closest('.loc-btn');
      if (b) G.goLocation(b.dataset.loc);
    });
    el.buildBtn.addEventListener('click', () => G.openBuild());
    el.vCarBtn.addEventListener('click', () => G.repairBus());
    el.cabinToggle.addEventListener('click', () => G.enterCabin());
    el.cabinSheetLink.addEventListener('click', () => G.enterCabin());
    el.goBtn.addEventListener('click', () => G.depart());
    el.sheetClose.addEventListener('click', () => G.closeBuild());
    el.pauseBtn.addEventListener('click', () => G.pause());
    // 火种 wallet: always visible, opens the shop (the game pauses while it is open)
    const wallet = () => { el.walletN.textContent = YW.Monet.sparks; };
    wallet(); YW.Monet.onChange(wallet);
    el.walletBtn.addEventListener('click', async () => {
      if (document.querySelector('#modals .shop')) return;
      YW.Clock.hold();
      try { await YW.Monet.openShop(); } finally { YW.Clock.release(); }
    });
    UI.chips.seed.addEventListener('click', () => G.seedAction());
    // every UI click unlocks audio (mobile browsers need a gesture) and plays a soft tick
    document.getElementById('ui').addEventListener('click', (e) => {
      YW.Audio && YW.Audio.unlock();
      if (e.target.closest('button:not(:disabled)')) YW.Audio && YW.Audio.sfx('tap');
    }, true);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { G.onHide && G.onHide(); YW.Audio && YW.Audio.suspend(); }
      else { last = performance.now(); YW.Audio && YW.Audio.resume(); }
    });
    window.addEventListener('pagehide', () => G.onHide && G.onHide());
    window.addEventListener('resize', queueResize);
    window.addEventListener('orientationchange', queueResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', queueResize);
  }

  /* ---------- boot ---------- */
  function boot() {
    UI.init();
    S.init(canvas);
    YW.Cabin.init();
    YW.SurvivalUI.init();
    YW.Roadside.init();
    YW.Bridge.init();
    resize();
    wireInput();
    G.boot();
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  }

  if (document.fonts && document.fonts.ready) {
    // don't block on slow font loads; start after at most 600 ms
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 600))]).then(boot);
  } else boot();
})();
