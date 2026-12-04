/* 余温公路 — monetisation: rewarded video, interstitials, in-app purchases and the 火种 currency.

   Design (docs/玩法设计文档.md §27):
   - Rewarded video is always opt-in and always paired with a 火种 price, so players who never watch ads
     and players who pay both have a way through: Monet.offer() shows "看广告 / 花火种 / 算了".
   - Interstitials only between days / after a run, never in the first 4 minutes of play, at most every
     3 minutes, and never for 去广告 or 月卡 owners.
   - 去广告 also turns every rewarded offer into an instant "免费领取" (no video).
   - Everything goes through a provider. The web build uses a mock provider (a fake ad screen and a mock
     checkout). WeChat / Douyin mini-game ads are wired through their global APIs when present; real
     payments need the platform's server-side order flow, so the IAP adapters are stubs that say so.
*/
(function () {
  'use strict';
  const YW = window.YW;
  const KEY = 'yuwen.monet.v1';

  /* ---------------- catalogue ---------------- */
  const PRODUCTS = [
    { sku: 'bigpack', name: '新手大礼包', desc: '补齐车里所有设备的材料，本局建造不花准备时间，一口气全部建好', price: 0.1, icon: 'bigpack', grant: { bigpack: 1 }, once: true, tag: '仅需 1 毛', featured: true },
    { sku: 'spark_60', name: '一小袋火种', desc: '60 火种', price: 6, icon: 'sparks_s', grant: { sparks: 60 } },
    { sku: 'spark_330', name: '一箱火种', desc: '300 + 赠 30 火种', price: 30, icon: 'sparks_m', grant: { sparks: 330 }, tag: '多送 10%' },
    { sku: 'spark_800', name: '一大箱火种', desc: '680 + 赠 120 火种', price: 68, icon: 'sparks_l', grant: { sparks: 800 }, tag: '最划算' },
    { sku: 'starter', name: '新手补给箱', desc: '60 火种，下一局开局多带燃油 6、木板 10、废铁 8、电线 5', price: 6, icon: 'starter', grant: { sparks: 60, starter: 1 }, once: true, tag: '限购一次' },
    { sku: 'ch2pack', name: '山口补给箱', desc: '进入第二章后装车：枪械零件 2（马上能造手枪）、燃油 10、食物 3、净水 3', price: 6, icon: 'ch2pack', grant: { ch2pack: 1 }, once: true, tag: '第二章' },
    { sku: 'ch3pack', name: '湖边补给箱', desc: '进入第三章后装车：弩的部件 2（马上能造猎弩）、燃油 10、食物 3、净水 3', price: 6, icon: 'ch3pack', grant: { ch3pack: 1 }, once: true, tag: '第三章' },
    { sku: 'ch4pack', name: '桥头军需箱', desc: '进入第四章后装车：冲锋枪枪机 2（马上能造冲锋枪）、燃油 10、食物 3、净水 3', price: 6, icon: 'ch4pack', grant: { ch4pack: 1 }, once: true, tag: '第四章' },
    { sku: 'dogbed', name: '豆包的小窝', desc: '给豆包一个软软的窝，停车时放在车边。每晚家的温度再 +6，豆包每次多叼回 1 样东西', price: 3, icon: 'dogbed', grant: { dogbed: 1 }, once: true, tag: '同伴' },
    { sku: 'roadRecord', name: '余温号公路唱片', desc: '为车载收音机解锁原创曲目《门廊的灯》和《湖上清晨》', price: 3, icon: 'radio', grant: { roadRecord: 1 }, once: true },
    { sku: 'winterLanterns', name: '松溪灯火装饰', desc: '给冬季家园挂上门廊灯串、红窗帘和花环。随时可以更换。', price: 6, icon: 'house', grant: { winterLanterns: 1 }, once: true, tag: '家园外观' },
    { sku: 'noads', name: '去广告', desc: '不再出现插屏广告，所有「看广告」奖励直接领取', price: 18, icon: 'noads', grant: { noAds: true }, once: true },
    { sku: 'pass30', name: '公路月卡', desc: '30 天内每天领 30 火种，期间无插屏广告', price: 30, icon: 'pass', grant: { passDays: 30 }, tag: '每天 30 火种' },
  ];
  /* rewarded placements: cap per day per placement; sparks = the 火种 alternative */
  const PLACEMENTS = {
    freeSparks: { cap: 5, title: '看视频领火种', reward: '5 火种' },
    rescueBag: { cap: 8, sparks: 20 },
    holdHorde: { cap: 10, sparks: 10 },
    quickSearch: { cap: 10, sparks: 8 },
    escapeRoom: { cap: 10, sparks: 12 },
    doubleLoot: { cap: 6, sparks: 15 },
    moreTime: { cap: 4, sparks: 25 },
    pistolNow: { cap: 1, sparks: 40 },
    crossbowNow: { cap: 1, sparks: 50 },
    smgNow: { cap: 1, sparks: 60 },
  };
  const RULES = { interstitialGap: 900, interstitialGrace: 600, dailySparks: 10, passSparks: 30, mockAdSeconds: 5 };

  /* ---------------- persistent wallet ---------------- */
  const today = () => new Date().toISOString().slice(0, 10);
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  const s = Object.assign({
    v: 1, sparks: 30, noAds: false, starterOwned: false, starterPending: false, bigpackOwned: false, bigpackPending: false, ch2packOwned: false, ch2packPending: false, ch3packOwned: false, ch3packPending: false, ch4packOwned: false, ch4packPending: false, dogbedOwned: false, passUntil: 0,
    day: '', views: {}, lastDaily: '', purchases: [],
  }, load() || {});
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
  function rollDay() { if (s.day !== today()) { s.day = today(); s.views = {}; save(); } }
  const sessionStart = performance.now();
  let lastInterstitial = -1e9;

  const M = (YW.Monet = {
    PRODUCTS, PLACEMENTS, RULES,
    get sparks() { return s.sparks; },
    get noAds() { return s.noAds; },
    get passActive() { return s.passUntil > Date.now(); },
    get adFree() { return s.noAds || this.passActive; },
    passDaysLeft() { return Math.max(0, Math.ceil((s.passUntil - Date.now()) / 86400000)); },
    owned(sku) {
      const p = PRODUCTS.find((x) => x.sku === sku);
      return !!(p && p.once && ({ noads: s.noAds, starter: s.starterOwned, bigpack: s.bigpackOwned, ch2pack: s.ch2packOwned, ch3pack: s.ch3packOwned, ch4pack: s.ch4packOwned, dogbed: s.dogbedOwned, roadRecord: s.roadRecordOwned, winterLanterns: s.winterLanternsOwned })[sku]);
    },
    listeners: [],
    onChange(fn) { this.listeners.push(fn); },
  });
  function changed() { save(); for (const fn of M.listeners) try { fn(M); } catch (e) { /* ui */ } }

  M.addSparks = function (n, why) { s.sparks += n; changed(); if (why && YW.UI) YW.UI.toast(`火种 +${n}<small>${why}</small>`, iconImg('spark'), 2.2); };
  M.spend = function (n) { if (s.sparks < n) return false; s.sparks -= n; changed(); return true; };
  /* 新手大礼包: the game takes it as soon as the player is somewhere they can build (prep or camp) */
  M.bigpackPending = () => s.bigpackPending;
  M.takeBigpack = function () { if (!s.bigpackPending) return false; s.bigpackPending = false; changed(); return true; };
  M.takeCh2pack = function () { if (!s.ch2packPending) return null; s.ch2packPending = false; changed(); return { gunpart: 2, fuel: 10, food: 3, water: 3 }; };
  M.takeCh3pack = function () { if (!s.ch3packPending) return null; s.ch3packPending = false; changed(); return { bowpart: 2, fuel: 10, food: 3, water: 3 }; };
  M.takeCh4pack = function () { if (!s.ch4packPending) return null; s.ch4packPending = false; changed(); return { smgpart: 2, fuel: 10, food: 3, water: 3 }; };
  M.takeStarter = function () { if (!s.starterPending) return null; s.starterPending = false; changed(); return { fuel: 6, wood: 10, scrap: 8, wire: 5 }; };
  M.viewsLeft = function (placement) { rollDay(); const p = PLACEMENTS[placement]; return p ? Math.max(0, p.cap - (s.views[placement] || 0)) : 0; };

  /* daily login gift (and the month pass) */
  M.claimDaily = function () {
    if (s.lastDaily === today()) return 0;
    s.lastDaily = today();
    const n = RULES.dailySparks + (M.passActive ? RULES.passSparks : 0);
    s.sparks += n; changed();
    return n;
  };

  /* ---------------- providers ---------------- */
  const UNITS = (window.YW_AD_UNITS || {});          // platform ad unit ids, set by the host page
  function wxLike(api, name) {
    let rewarded = null;
    return {
      name,
      rewarded() {
        return new Promise((resolve) => {
          if (!UNITS.rewarded) return resolve(false);
          rewarded = rewarded || api.createRewardedVideoAd({ adUnitId: UNITS.rewarded });
          const done = (res) => { rewarded.offClose(done); resolve(!!(res && res.isEnded) || res === undefined); };
          rewarded.onClose(done);
          rewarded.show().catch(() => rewarded.load().then(() => rewarded.show()).catch(() => { rewarded.offClose(done); resolve(false); }));
        });
      },
      interstitial() {
        if (!UNITS.interstitial || !api.createInterstitialAd) return Promise.resolve();
        const ad = api.createInterstitialAd({ adUnitId: UNITS.interstitial });
        return ad.show().catch(() => {});
      },
      purchase() { return Promise.reject(new Error(`${name}支付需要服务端下单，尚未接入`)); },
    };
  }
  const mock = {
    name: 'mock',
    rewarded(placement, label) { return mockAd(true, label); },
    interstitial() { return mockAd(false); },
    purchase(p) { return mockCheckout(p); },
  };
  M.provider = window.wx && window.wx.createRewardedVideoAd ? wxLike(window.wx, '微信')
    : window.tt && window.tt.createRewardedVideoAd ? wxLike(window.tt, '抖音')
    : mock;

  /* pause the game and duck the sound while a full-screen ad runs */
  async function fullscreen(fn) {
    const C = YW.Clock;
    C.hold();
    YW.Audio && YW.Audio.duck && YW.Audio.duck(true);
    try { return await fn(); } finally {
      YW.Audio && YW.Audio.duck && YW.Audio.duck(false);
      C.release();
    }
  }

  /* ---------------- rewarded / interstitial ---------------- */
  M.rewarded = async function (placement, label) {
    rollDay();
    if (M.viewsLeft(placement) <= 0) { YW.UI && YW.UI.toast('今天的视频次数用完了<small>明天再来，或者用火种。</small>', 'clock', 2.4); return false; }
    let ok;
    if (s.noAds) ok = true;                                // 去广告: instant reward
    else ok = await fullscreen(() => M.provider.rewarded(placement, label));
    if (ok) { s.views[placement] = (s.views[placement] || 0) + 1; changed(); }
    return ok;
  };
  M.interstitial = async function (where) {
    if (M.adFree) return false;
    const now = performance.now() / 1000;
    if (now - sessionStart / 1000 < RULES.interstitialGrace) return false;
    if (now - lastInterstitial < RULES.interstitialGap) return false;
    lastInterstitial = now;
    await fullscreen(() => M.provider.interstitial(where));
    return true;
  };

  /* "看广告 / 花火种 / 算了" — resolves 'ad' | 'sparks' | null */
  M.offer = function (placement, o) {
    const p = PLACEMENTS[placement];
    const cost = o.sparks != null ? o.sparks : p.sparks;
    const left = M.viewsLeft(placement);
    return new Promise((resolve) => {
      const UI = YW.UI;
      const adLabel = s.noAds ? '免费领取' : '看广告';
      const v = UI.modal(`
        <div class="mh offer-hd"><span class="offer-ic">${iconImg(o.icon || 'video')}</span><h2>${o.title}</h2>${o.timer ? '<i class="offer-timer"></i>' : ''}</div>
        <div class="mb">
          <p>${o.desc}</p>
          <div class="offer-row">
            <button class="btn primary offer-ad" ${left <= 0 ? 'disabled' : ''}>${iconImg('video')}${adLabel}${s.noAds ? '' : `<small>今天还可 ${left} 次</small>`}</button>
            <button class="btn ghost offer-spark" ${s.sparks < cost ? 'disabled' : ''}>${iconImg('spark')}${cost} 火种<small>现有 ${s.sparks}</small></button>
          </div>
          <div class="offer-ft"><button class="btn ghost sm offer-no">${o.decline || '算了'}</button>${s.sparks < cost ? '<button class="btn ghost sm offer-shop">补充火种</button>' : ''}</div>
        </div>`, 'offer');
      let done = false, timer = null;
      const finish = (r) => { if (done) return; done = true; clearTimeout(timer); UI.closeModal(v); resolve(r); };
      // once the player has chosen to watch or to shop, the decision fuse stops: it must never
      // run out (and cancel the reward) while the ad or the shop is on screen
      const defuse = () => {
        clearTimeout(timer); timer = null;
        const bar = v.querySelector('.offer-timer');
        if (bar) bar.style.visibility = 'hidden';
      };
      v.querySelector('.offer-ad').onclick = async () => {
        if (done) return;
        defuse();
        v.style.visibility = 'hidden';
        const ok = await M.rewarded(placement, o.title);
        v.style.visibility = '';
        if (ok) finish('ad');
      };
      v.querySelector('.offer-spark').onclick = () => { if (!done && M.spend(cost)) finish('sparks'); };
      v.querySelector('.offer-no').onclick = () => finish(null);
      const shop = v.querySelector('.offer-shop');
      if (shop) shop.onclick = async () => { defuse(); v.style.visibility = 'hidden'; await M.openShop(); v.style.visibility = ''; finish(await M.offer(placement, Object.assign({}, o, { timer: 0 }))); };
      if (o.timer) {
        // offers that interrupt danger run on a short fuse so the decision itself is tense
        const bar = v.querySelector('.offer-timer');
        bar.style.animationDuration = o.timer + 's';
        timer = setTimeout(() => finish(null), o.timer * 1000);
      }
      setTimeout(() => { const b = v.querySelector('.offer-ad:not([disabled])') || v.querySelector('.offer-spark:not([disabled])') || v.querySelector('.offer-no'); b && b.focus({ preventScroll: true }); }, 60);
    });
  };

  /* ---------------- purchases ---------------- */
  M.buy = async function (sku) {
    const p = PRODUCTS.find((x) => x.sku === sku);
    if (!p || M.owned(sku)) return false;
    let ok = false;
    try { ok = await M.provider.purchase(p); } catch (e) { YW.UI.toast(`暂时无法购买<small>${e.message}</small>`, 'clock', 3); return false; }
    if (!ok) return false;
    const g = p.grant;
    if (g.sparks) s.sparks += g.sparks;
    if (g.starter) { s.starterOwned = true; s.starterPending = true; }
    if (g.bigpack) { s.bigpackOwned = true; s.bigpackPending = true; }
    if (g.ch2pack) { s.ch2packOwned = true; s.ch2packPending = true; }
    if (g.ch3pack) { s.ch3packOwned = true; s.ch3packPending = true; }
    if (g.ch4pack) { s.ch4packOwned = true; s.ch4packPending = true; }
    if (g.dogbed) s.dogbedOwned = true;
    if (g.roadRecord) s.roadRecordOwned = true;
    if (g.winterLanterns) s.winterLanternsOwned = true;
    if (g.noAds) s.noAds = true;
    if (g.passDays) { s.passUntil = Math.max(Date.now(), s.passUntil) + g.passDays * 86400000; s.lastDaily = ''; }
    s.purchases.push({ sku, at: Date.now() });
    changed();
    YW.Audio && YW.Audio.sfx('finish');
    YW.UI.toast(`已到账：${p.name}<small>${p.desc}</small>`, iconImg(p.icon), 3);
    if (g.passDays) { const n = M.claimDaily(); if (n) YW.UI.toast(`今日补给 +${n} 火种`, iconImg('spark'), 2.4); }
    return true;
  };

  /* ---------------- art ---------------- */
  const ICONS = ['spark', 'sparks_s', 'sparks_m', 'sparks_l', 'starter', 'bigpack', 'ch2pack', 'ch3pack', 'ch4pack', 'dogbed', 'noads', 'pass', 'video'];
  // Codex shop art when it is in assets/shop, otherwise the matching glyph from DATA.ICON
  M.useArt = true;    // Codex-drawn shop icons in assets/shop (SVG glyphs in data.js stay as the fallback)
  function iconImg(n) {
    if (n === 'radio' || n === 'house') return YW.DATA.ICON[n].replace('<svg', '<svg class="mi"');
    if (!ICONS.includes(n)) return '';
    if (M.useArt) return `<img class="mi" src="assets/shop/${n}.webp" alt="" draggable="false">`;
    const svg = YW.DATA.ICON['m_' + n] || '';
    return svg.replace('<svg', '<svg class="mi"');
  }
  M.icon = iconImg;

  /* mock full-screen ad (web build). Rewarded: watch to the end to get the reward. */
  function mockAd(rewarded, label) {
    return new Promise((resolve) => {
      const UI = YW.UI;
      const secs = rewarded ? RULES.mockAdSeconds : 3;
      const v = UI.modal(`
        <div class="ad-mock">
          <div class="ad-tag">广告 · 网页试玩版模拟</div>
          <div class="ad-art">${iconImg('video')}</div>
          <div class="ad-copy">${rewarded ? `看完领取：<b>${label || '奖励'}</b>` : '这里会播放一段广告'}</div>
          <div class="ad-bar"><i style="animation-duration:${secs}s"></i></div>
          <div class="ad-row"><span class="ad-count">${secs}</span><button class="btn ghost sm ad-close">${rewarded ? '放弃奖励' : '跳过'}</button></div>
        </div>`, 'admodal');
      const count = v.querySelector('.ad-count'), close = v.querySelector('.ad-close');
      let left = secs, finished = false;
      const tick = setInterval(() => {
        left--;
        count.textContent = Math.max(0, left);
        if (left <= 0) {
          clearInterval(tick); finished = true;
          close.textContent = rewarded ? '领取奖励' : '关闭';
          close.classList.add('primary'); close.classList.remove('ghost');
          if (!rewarded) { UI.closeModal(v); resolve(true); }
        }
      }, 1000);
      if (!rewarded) { close.disabled = true; setTimeout(() => (close.disabled = false), 1500); }
      close.onclick = () => { clearInterval(tick); UI.closeModal(v); resolve(finished || !rewarded); };
    });
  }
  function mockCheckout(p) {
    return YW.UI.ask(`购买 ${p.name}`,
      `<div class="buy-mock">${iconImg(p.icon)}<div><b>¥${p.price}</b><p>${p.desc}</p><small>网页试玩版：这是模拟支付，不会产生真实扣费。正式版接入应用商店或小游戏平台支付。</small></div></div>`,
      [{ label: '取消', value: false }, { label: `模拟支付 ¥${p.price}`, value: true, cls: 'primary' }], 'buymodal');
  }

  /* ---------------- shop ---------------- */
  M.openShop = function () {
    return new Promise((resolve) => {
      const UI = YW.UI;
      const card = (p) => {
        const owned = M.owned(p.sku);
        const extra = p.sku === 'pass30' && M.passActive ? `<em>剩 ${M.passDaysLeft()} 天</em>` : '';
        return `<button class="shop-card${owned ? ' owned' : ''}" data-sku="${p.sku}" ${owned ? 'disabled' : ''}>
          ${p.tag ? `<span class="shop-tag">${p.tag}</span>` : ''}
          <span class="shop-ic">${iconImg(p.icon)}</span>
          <b>${p.name}</b><small>${p.desc}</small>${extra}
          <span class="shop-price">${owned ? '已拥有' : '¥' + p.price}</span></button>`;
      };
      const big = PRODUCTS.find((p) => p.featured);
      const render = () => `
        <div class="mh shop-hd"><h2>补给站</h2><span class="wallet">${iconImg('spark')}<b>${s.sparks}</b></span><button class="btn ghost sm shop-x" aria-label="关闭">✕</button></div>
        <div class="mb">
          <div class="shop-free">
            <span class="shop-ic">${iconImg('video')}</span>
            <div><b>看视频领 5 火种</b><small>今天还可 ${M.viewsLeft('freeSparks')} 次${s.noAds ? '（已去广告，直接领取）' : ''}</small></div>
            <button class="btn primary sm shop-watch" ${M.viewsLeft('freeSparks') ? '' : 'disabled'}>${s.noAds ? '领取' : '看视频'}</button>
          </div>
          ${big && !M.owned(big.sku) ? `<button class="shop-big" data-sku="${big.sku}">
            <span class="shop-ic">${iconImg(big.icon)}</span>
            <div><b>${big.name}<i>${big.tag}</i></b><small>${big.desc}</small></div>
            <span class="shop-price">¥${big.price}</span></button>` : ''}
          <div class="shop-grid">${PRODUCTS.filter((p) => !p.featured).map(card).join('')}</div>
          <p class="shop-note">火种可以用来：被追上时抢回背包、停车时拖住尸群、免时搜刮、悄悄溜出被僵尸闯入的房间、加倍收获。不想花钱也可以看视频换。<br>${M.provider === mock ? '网页试玩版的广告和支付都是模拟的。' : ''}</p>
        </div>`;
      const v = UI.modal(render(), 'shop');
      const wire = () => {
        v.querySelector('.shop-x').onclick = () => { UI.closeModal(v); resolve(); };
        v.querySelector('.shop-watch').onclick = async () => {
          v.style.visibility = 'hidden';
          if (await M.rewarded('freeSparks', '5 火种')) M.addSparks(5, '看完视频');
          v.style.visibility = ''; refresh();
        };
        v.querySelectorAll('.shop-card, .shop-big').forEach((b) => (b.onclick = async () => {
          v.style.visibility = 'hidden';
          await M.buy(b.dataset.sku);
          v.style.visibility = ''; refresh();
        }));
      };
      const refresh = () => { v.querySelector('.modal').innerHTML = render(); wire(); };
      wire();
    });
  };

  rollDay();
})();
