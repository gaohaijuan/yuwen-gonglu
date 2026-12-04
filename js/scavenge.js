/* 余温公路 · walk into illustrated rooms, search fixtures, and collect what turns up. */
(function () {
  'use strict';
  const YW = window.YW;
  const D = YW.DATA, I = D.ICON, UI = YW.UI, Art = YW.Art;
  const { clamp, Ease, lerp } = YW.U;
  const Scav = (YW.Scav = { open: false, next: null });
  const assetDir = 'assets/scavenge/';
  const HOME = { x: 7, y: 74 }; // doorway spot the hero enters from, returns to and leaves by
  const REACH_TIME = 0.22, PRY_PULL = 0.44;
  const sfx = (name, rate) => YW.Audio && YW.Audio.sfx(name, rate);

  // Sprites use percentages of the stage: floor x/y and height.
  // Built-in fixtures use percentages of the illustration for the hit region, hand contact, and floor.
  const layouts = {
    garage: [
      [[30, 75, 31], [54, 77, 14], [77, 76, 12]],
      [[34, 77, 12], [58, 75, 20], [78, 76, 22]],
    ],
    store: [
      [
        { area: [19.5, 32.6, 13.7, 6.3], grip: [22.1, 36.6], floor: 64, dir: -1, reach: 0.225 },
        { area: [38.8, 38, 8, 16], grip: [42.7, 51.8], floor: 66.7, labelSide: 'right' },
        { area: [59.9, 54.7, 8.1, 8.2], grip: [63.6, 57.2], floor: 67.6 },
        { area: [90.1, 28.7, 9.2, 34.5], grip: [92.8, 59.3], floor: 67.5 },
      ],
      [
        { area: [20.7, 50.4, 15.2, 16.2], grip: [29.2, 56.2], floor: 69.2 },
        { area: [33.3, 37.8, 6.1, 8.7], grip: [36.2, 43.3], floor: 69.2 },
        { area: [43.5, 34.8, 17.8, 11.8], grip: [49.4, 41.3], floor: 69.2 },
      ],
    ],
    gas: [
      [[38, 77, 20], [68, 75, 31]],
      [[35, 76, 20], [66, 76, 22]],
    ],
    nursery: [
      [[29, 76, 19], [52, 77, 14], [75, 76, 12]],
      [[32, 77, 12], [55, 74, 20], [79, 76, 14]],
    ],
  };

  // Only the first gas station visit and the market stockroom have a bonus tin.
  const stashPlaces = {
    gas: { 0: [86, 74, 14] },
    store: { 1: [79, 73, 14] },
  };

  const roadScenes = {
    pump: { bg: 'gas', title: '国道服务站 · 油泵区', action: '抽取燃油', doing: '抽取燃油中', prop: 'drum', place: [60, 77, 21], duration: 6, key: '1', interaction: 'pump' },
    office: { bg: 'duty', title: '国道服务站 · 值班室', action: '翻找工作台', doing: '翻找工作台中', prop: 'drawer', place: [62, 76, 23], duration: 12, key: '2' },
    shelves: { bg: 'market-shelves', title: '临河超市 · 入口', action: '入口补给架', doing: '从货架取食水', key: '1',
      place: { area: [38.5, 32.3, 12.9, 12.1], grip: [47.5, 38.1], floor: 60.6 } },
    supply: { bg: 'market-supply', title: '临河超市 · 后仓', action: '后仓备品架', doing: '从货架取备品', key: '2',
      place: { area: [48, 31.2, 13.3, 16.2], grip: [51.6, 44.9], floor: 68.6 } },
    loading: { bg: 'market-loading', title: '临河超市 · 装卸区', action: '搜集燃油和零件', doing: '抽取燃油中', prop: 'drum', place: [65, 75, 22], key: '3', interaction: 'pump' },
    // 第二章 · 翻过山口
    booth: { bg: 'toll-booth', title: '高速收费站 · 收费亭', action: '翻找值班台', doing: '翻找值班台中', prop: 'drawer', place: [63, 76, 23], key: '1' },
    patrol: { bg: 'toll-patrol', title: '高速收费站 · 警车', action: '撬开后备箱铁箱', doing: '撬铁箱中', prop: 'box', place: [63, 77, 17], key: '2' },
    tanker: { bg: 'toll-tanker', title: '高速收费站 · 油罐车', action: '抽取燃油', doing: '抽取燃油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    sawmill: { bg: 'lumber-sawmill', title: '山间林场 · 锯木棚', action: '搬木料', doing: '挑拣木料中', prop: 'lumber', place: [63, 77, 16], key: '1' },
    cabin: { bg: 'lumber-cabin', title: '山间林场 · 护林员小屋', action: '翻找柜子', doing: '翻找柜子中', prop: 'cabinet', place: [63, 76, 30], key: '2' },
    generator: { bg: 'lumber-generator', title: '山间林场 · 发电机棚', action: '抽柴油、拆电线', doing: '抽取柴油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    // 第三章 · 湖边小镇
    fishstall: { bg: 'dock-fishstall', title: '湖边码头 · 鱼摊', action: '翻冰柜', doing: '翻找冰柜中', prop: 'fridge', place: [63, 76, 22], key: '1' },
    boathouse: { bg: 'dock-boathouse', title: '湖边码头 · 船屋', action: '撬开木箱', doing: '撬木箱中', prop: 'crate', place: [63, 77, 21], key: '2' },
    fuel: { bg: 'dock-fuel', title: '湖边码头 · 栈桥油泵', action: '抽取燃油', doing: '抽取燃油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    pharmacy: { bg: 'clinic-pharmacy', title: '小镇诊所 · 药房', action: '翻找药柜', doing: '翻找药柜中', prop: 'cabinet', place: [63, 76, 30], key: '1' },
    ward: { bg: 'clinic-ward', title: '小镇诊所 · 病房', action: '翻储物箱', doing: '翻找储物箱中', prop: 'box', place: [63, 77, 17], key: '2' },
    boiler: { bg: 'clinic-boiler', title: '小镇诊所 · 锅炉房', action: '抽柴油、拆电线', doing: '抽取柴油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    // 路边临时停车: two connected places, picked by the day
    rsWreck: { bg: 'rs-wreck', title: '路肩 · 抛锚的车', action: '翻后备箱', doing: '翻找后备箱中', prop: 'box', place: [63, 78, 15], key: '1' },
    rsShack: { bg: 'rs-shack', title: '路边小店', action: '撬开柜台下的木箱', doing: '撬木箱中', prop: 'crate', place: [63, 78, 19], key: '2' },
    rsField: { bg: 'rs-field', title: '田边农具棚', action: '翻农具棚的木箱', doing: '翻找木箱中', prop: 'crate', place: [60, 79, 19], key: '1' },
    rsKitchen: { bg: 'rs-kitchen', title: '农舍厨房', action: '翻橱柜', doing: '翻找橱柜中', prop: 'cabinet', place: [63, 78, 28], key: '2' },
    // 第六章 · 雪线下的家 (gathering in the valley)
    wForest: { bg: 'w-forest', title: '松溪谷 · 林边倒木', action: '用斧头劈倒木', doing: '抡斧劈柴中', prop: 'deadwood', place: [64, 79, 30], key: '1', interaction: 'chop' },
    wCreek: { bg: 'w-creek', title: '松溪谷 · 溪边石滩', action: '翻找石滩', doing: '搬石头中', prop: 'box', place: [63, 77, 17], key: '2' },
    wCave: { bg: 'w-cave', title: '松溪谷 · 溪边岩洞', action: '翻看前人留下的纸箱', doing: '翻找前人留下的东西', prop: 'box', place: [36, 78, 17], key: '1' },
    wKiln: { bg: 'w-kiln', title: '松溪谷 · 旧砖窑', action: '挑砖和旧铁', doing: '挑拣砖块中', prop: 'crate', place: [63, 77, 21], key: '3' },
    // 第四章 · 大桥封锁线
    bridgeRelief: { bg: 'ck-relief', title: '桥头检查站 · 应急物资车', action: '搬物资箱', doing: '翻找物资箱中', prop: 'crate', place: [63, 77, 21], key: '1' },
    bridgeParts: { bg: 'ck-parts', title: '桥头检查站 · 护栏检修柜', action: '翻找检修柜', doing: '翻找检修柜中', prop: 'cabinet', place: [63, 76, 30], key: '2' },
    bridgeReserve: { bg: 'ck-fuel', title: '桥头检查站 · 备用油桶', action: '抽取燃油', doing: '抽取燃油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    bridgeCache: { bg: 'br-cache', title: '断桥引道 · 巡检补给箱', action: '撬开补给箱', doing: '翻找补给箱中', prop: 'crate', place: [63, 77, 21], key: '1' },
    bridgeLocker: { bg: 'br-locker', title: '断桥引道 · 护堤工具柜', action: '翻找工具柜', doing: '翻找工具柜中', prop: 'cabinet', place: [63, 76, 30], key: '2' },
    bridgeDiesel: { bg: 'br-diesel', title: '断桥引道 · 闸机储油桶', action: '抽柴油、拆电线', doing: '抽取柴油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    // 第五章 · 海边安全区
    lightRations: { bg: 'lh-rations', title: '海崖灯塔 · 巡灯员补给箱', action: '打开补给箱', doing: '翻找补给中', prop: 'box', place: [63, 77, 17], key: '1' },
    lightParts: { bg: 'lh-parts', title: '海崖灯塔 · 灯塔备件柜', action: '翻找备件柜', doing: '翻找备件中', prop: 'drawer', place: [63, 76, 23], key: '2' },
    lightDiesel: { bg: 'lh-diesel', title: '海崖灯塔 · 电机房', action: '抽取柴油', doing: '抽取柴油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
    tideRations: { bg: 'tide-rations', title: '退潮装卸点 · 防潮补给箱', action: '撬开防潮箱', doing: '翻找补给中', prop: 'crate', place: [63, 77, 21], key: '1' },
    tideSeeds: { bg: 'tide-seeds', title: '退潮装卸点 · 种子箱', action: '打开种子柜', doing: '挑拣种子中', prop: 'seedcabinet', place: [63, 76, 20], key: '2' },
    tideDiesel: { bg: 'tide-diesel', title: '退潮装卸点 · 码头储油桶', action: '抽取燃油', doing: '抽取燃油中', prop: 'drum', place: [65, 76, 22], key: '3', interaction: 'pump' },
  };

  // Latch and opening coordinates on the sprite sheet, followed by its aspect ratio.
  const grips = {
    cabinet: [[0.47, 0.48], [0.42, 0.54], 339 / 400],
    fridge: [[0.69, 0.49], [0.41, 0.50], 361 / 400],
    crate: [[0.40, 0.17], [0.40, 0.25], 424 / 300],
    box: [[0.49, 0.27], [0.43, 0.35], 398 / 288],
    tin: [[0.50, 0.66], [0.42, 0.57], 512 / 339],
    drawer: [[0.50, 0.43], [0.44, 0.38], 384 / 301],
    drum: [[0.37, 0.11], [0.38, 0.16], 446 / 338],
    lumber: [[0.31, 0.48], [0.32, 0.40], 374 / 235],
    deadwood: [[0.40, 0.55], [0.64, 0.62], 479 / 229],   // hand on the trunk; the sawn rounds and split wood
    seedcabinet: [[0.22, 0.42], [0.24, 0.67], 356 / 288],
  };

  function propPoint(button, opened) {
    const { prop, gripX, gripY, floor, dir } = button.dataset;
    if (!prop) {
      const stage = button.parentElement;
      return {
        x: stage.clientWidth * Number(gripX) / 100,
        y: stage.clientHeight * Number(gripY) / 100,
        floor: stage.clientHeight * Number(floor) / 100,
        dir: Number(dir),
      };
    }
    const image = button.querySelector(opened ? '.sc-open' : '.sc-closed');
    const ratio = image.naturalHeight ? image.naturalWidth / image.naturalHeight : grips[prop][2];
    const width = Math.min(button.clientWidth, button.clientHeight * ratio);
    const height = width / ratio;
    const [u, v] = grips[prop][Number(opened)];
    return {
      x: button.offsetLeft + width * (u - 0.5),
      y: button.offsetTop - height * (1 - v),
      floor: button.offsetTop - height * 0.015,
      dir: 1,
    };
  }

  function updateReach(g, actor, stage, scale, t) {
    const interaction = actor.interaction;
    if (!interaction) return;
    const elapsed = Math.max(0, t - interaction.start);
    if (interaction.phase === 'release') {
      const amount = interaction.amount * (1 - Ease.outCubic(clamp(elapsed / 0.21, 0, 1)));
      if (amount > 0) actor.reach.amount = amount;
      else actor.interaction = actor.reach = null;
      return;
    }
    const prying = interaction.phase === 'pry';
    const opened = interaction.phase !== 'open' && !prying;
    const target = propPoint(interaction.button, opened);
    const x = (target.x - actor.x * stage.clientWidth / 100) / scale * actor.dir;
    const y = (target.y - actor.y * stage.clientHeight / 100) / scale;
    const blend = Ease.outCubic(clamp(elapsed / REACH_TIME, 0, 1));
    if (prying) {
      const pull = Ease.inOutSine(clamp((elapsed - REACH_TIME) / PRY_PULL, 0, 1));
      const angle = lerp(0.28, 1.08, pull);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const handX = x - 18 * dx, handY = y - 18 * dy;
      actor.reach = { x: handX, y: handY, amount: blend };

      // The pry bar pivots at the latch and stays in the same hand as the arm bends.
      g.save();
      g.globalAlpha *= clamp((elapsed - 0.13) / 0.09, 0, 1);
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo((handX - 2 * dx) * actor.dir, handY - 2 * dy);
      g.lineTo(x * actor.dir, y);
      g.lineTo((x + 1.5) * actor.dir, y + 1);
      g.lineWidth = 2.7; g.strokeStyle = '#463a30'; g.stroke();
      g.lineWidth = 1.35; g.strokeStyle = '#b2b4a7'; g.stroke();
      g.restore();
      return;
    }
    if (interaction.phase === 'take') {
      const withdraw = Ease.inOutSine(clamp((elapsed - 0.32) / 0.34, 0, 1));
      actor.reach = { x: x - 3 * withdraw, y: y + 5 * withdraw, amount: blend * (1 - withdraw) };
      return;
    }
    if (interaction.phase === 'chop') {
      // an axe from the pack: raised over the shoulder, brought down on the trunk, again and again
      const c = Math.max(0, elapsed - REACH_TIME) * 1.45 % 1;
      const up = c < 0.6 ? Ease.inOutSine(c / 0.6) : 1 - Ease.outCubic(clamp((c - 0.6) / 0.14, 0, 1));
      // in the actor's own units (forward = +x, feet at 0): over the head when raised, in front of the hips on the hit
      const hx = lerp(22, 5, up), hy = lerp(-36, -66, up);
      actor.reach = { x: hx, y: hy, amount: blend };
      if (blend < 0.3) return;
      const ang = lerp(0.55, -2.2, up), len = 17;   // handle direction: forward-down on the hit, back-up when raised
      const ex = hx + Math.cos(ang) * len, ey = hy + Math.sin(ang) * len;
      g.save(); g.lineCap = 'round';
      g.lineWidth = 2.4; g.strokeStyle = '#5a3d27';
      g.beginPath(); g.moveTo((hx - Math.cos(ang) * 2) * actor.dir, hy - Math.sin(ang) * 2); g.lineTo(ex * actor.dir, ey); g.stroke();
      g.lineWidth = 1; g.strokeStyle = '#a77b4f';
      g.beginPath(); g.moveTo((hx) * actor.dir, hy - 0.5); g.lineTo((ex - 0.5) * actor.dir, ey - 0.5); g.stroke();
      // the head: a steel wedge across the end of the handle, blade facing the swing
      g.translate(ex * actor.dir, ey); g.scale(actor.dir, 1); g.rotate(ang);
      g.fillStyle = '#8d979c'; g.strokeStyle = '#3d3a35'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(-2.5, -2); g.lineTo(2.5, -2); g.lineTo(4, 6); g.lineTo(-3.5, 5); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#d9e0e2'; g.fillRect(-3.2, 4, 7, 1.2);
      g.restore();
      if (up < 0.05 && !interaction.struck) { interaction.struck = true; YW.Audio?.sfx('thunk'); }
      if (up > 0.5) interaction.struck = false;
      return;
    }
    const pump = interaction.phase === 'pump';
    const cycle = pump ? (1 - Math.cos(elapsed * 6.4)) * 0.5 : 0;
    const motion = interaction.phase === 'rummage' ? Math.sin(elapsed * 4.7) * blend : 0;
    const [fromX, fromY] = interaction.from || [x, y];
    const handX = lerp(fromX, x + motion * 2.8, blend);
    const handY = lerp(fromY, y + motion * 1.1 - (pump ? 8 - 4 * cycle : 0), blend);
    actor.reach = { x: handX, y: handY, amount: interaction.from ? 1 : blend };
    if (pump) {
      // The grip and lever share the same point in the actor canvas.
      g.lineCap = 'round';
      g.lineWidth = 2.8; g.strokeStyle = '#514339';
      g.beginPath(); g.moveTo(x, y + 1.2); g.lineTo(x, handY); g.stroke();
      g.lineWidth = 1.5; g.strokeStyle = '#bdb29b';
      g.beginPath(); g.moveTo(x - 0.45, y - 0.3); g.lineTo(x - 0.45, handY); g.stroke();
      g.lineWidth = 2.5; g.strokeStyle = '#4a3829';
      g.beginPath(); g.moveTo(handX - 4.2, handY); g.lineTo(handX + 4.2, handY); g.stroke();
    }
  }

  function html(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup.trim();
    return template.content.firstElementChild;
  }

  function makeActor(stage) {
    const canvas = stage.querySelector('canvas');
    const g = canvas.getContext('2d');
    const actor = { x: HOME.x, y: HOME.y, dir: 1, state: 'idle', phase: 0, pack: true, weapon: YW.Game.state()?.weapon || 'bat' };
    // Match the background's cover scale so the character keeps its size relative
    // to the illustrated doorway and furniture when the viewport gets wider.
    const fitted = stage.classList.contains('sc-art-stage');
    const actorScale = () => (fitted ? stage.clientHeight : Math.max(stage.clientHeight, stage.clientWidth * 810 / 1439)) / 175;
    const density = 5, width = canvas.width / density, height = canvas.height / density;
    const heel = 8;
    let frameId, sequence = 0, lastTime = YW.Clock.t, lastScale = 0, lastWidth = 0, lastHeight = 0;
    const stance = (button, scale) => {
      const target = propPoint(button, false);
      const reach = Number(button.dataset.reach ?? 0.23);
      return [(target.x - target.dir * reach * Art.heroHeight() * scale) / stage.clientWidth * 100,
        target.floor / stage.clientHeight * 100, target.dir];
    };
    const paint = () => {
      const t = YW.Clock.t;
      const scale = actorScale();
      // the stride follows the distance walked across the room (in rig units), so feet stay planted
      const moved = Math.abs(actor.x - (actor._px ?? actor.x)) * stage.clientWidth / 100 / scale;
      actor._px = actor.x;
      if (actor.state === 'walk' || actor.state === 'run') actor.phase += moved > 0.01 ? moved * Math.PI / Art.heroStride(actor.state) : (t - lastTime) * 9;
      lastTime = t;
      const w = stage.clientWidth, h = stage.clientHeight;
      const active = actor.interaction;
      if (active?.button && (lastWidth !== w || lastHeight !== h)) {
        [actor.x, actor.y, actor.dir] = stance(active.button, scale);
        active.from = null;
      }
      lastWidth = w; lastHeight = h;
      canvas.style.left = actor.x + '%';
      canvas.style.setProperty('--sc-floor', actor.y + '%');
      if (scale !== lastScale) {
        canvas.style.width = width * scale + 'px';
        canvas.style.height = height * scale + 'px';
        canvas.style.setProperty('--sc-heel', heel * scale + 'px');
        lastScale = scale;
      }
      g.setTransform(density, 0, 0, density, canvas.width / 2, canvas.height - heel * density);
      g.clearRect(-width / 2, heel - height, width, height);
      updateReach(g, actor, stage, scale, t);
      Art.drawHero(g, actor, t);
      frameId = requestAnimationFrame(paint);
    };
    paint();

    return {
      pose(state, bag = actor.bag) {
        actor.state = state; actor.bag = bag;
        const amount = actor.reach?.amount || 0;
        actor.interaction = amount > 0 ? { phase: 'release', start: YW.Clock.t, amount } : null;
        if (!actor.interaction) actor.reach = null;
      },
      async approach(button) {
        const [x, y, dir] = stance(button, actorScale());
        await this.walk(x, y);
        actor.dir = dir;
      },
      interact(button, phase) {
        actor.state = 'interact';
        const from = actor.reach ? [actor.reach.x, actor.reach.y] : null;
        actor.interaction = { button, phase, start: YW.Clock.t, from };
      },
      x: () => actor.x,
      place(x, y) { ++sequence; actor.x = x; actor.y = y; actor._px = x; },
      weapon: () => actor.weapon,
      // the muzzle / bat tip as last drawn, in effects-layer coordinates
      tip() {
        if (!actor._tip) return null;
        const r = canvas.getBoundingClientRect();
        return [(r.left + actor._tip[0] * r.width / canvas.width - UI.rect.left) / UI.s,
          (r.top + actor._tip[1] * r.height / canvas.height - UI.rect.top) / UI.s];
      },
      /* run up to a walker at stage x and swing the bat: dash, grab it off the back, wind up, strike
         (onImpact fires at contact, after a short hit-stop), follow through, guard, then sling it back */
      async strike(tx, onImpact, reachH = 0.72) {
        const side = tx < actor.x ? -1 : 1;
        if (Art.weaponRanged(actor.weapon)) {
          // no running: turn, raise, fire, kick, lower
          const id = ++sequence;
          actor.dir = side; actor.state = 'idle'; actor.interaction = actor.reach = null;
          await YW.animate(0.26, (e) => { actor.attack = e * 0.42; }, Ease.outCubic);
          onImpact && onImpact(this.tip());
          await YW.wait(0.05);
          await YW.animate(0.5, (e) => { actor.attack = 0.42 + e * 0.58; }, Ease.inOutSine);
          actor.attack = null; actor._tip = null;
          if (id === sequence) actor.state = 'idle';
          return;
        }
        const reach = reachH * Art.heroHeight() * actorScale() / stage.clientWidth * 100;   // a bat's length from the walker
        const standX = clamp(tx - side * reach, 4, 94);
        if (Math.abs(standX - actor.x) > 1.5) await this.walk(standX, actor.y, 2.4);
        const id = ++sequence;
        actor.dir = side; actor.state = 'idle'; actor.interaction = actor.reach = null;
        actor.sheath = null;
        sfx('whoosh', 0.9);
        await YW.animate(0.3, (e) => { actor.attack = e * 0.55; }, Ease.linear);
        onImpact && onImpact();
        await YW.wait(0.07);                                 // hit-stop: the blow lands and holds a beat
        await YW.animate(0.28, (e) => { actor.attack = 0.55 + e * 0.45; }, Ease.outCubic);
        await YW.wait(0.35);
        actor.attack = null; actor.sheath = 0;
        await YW.animate(0.38, (e) => { actor.sheath = e; }, Ease.inOutSine);
        actor.sheath = null;
        if (id === sequence) actor.state = 'idle';
      },
      async walk(x, y, speed = 1) {
        const id = ++sequence;
        const x0 = actor.x, y0 = actor.y;
        const distance = Math.hypot((x - x0) * stage.clientWidth, (y - y0) * stage.clientHeight) / 100;
        if (distance < 3) return;
        actor.dir = x >= x0 ? 1 : -1;
        actor.state = 'walk';
        actor.interaction = actor.reach = null;
        sfx('step');
        if (speed > 1) actor.state = 'run';
        await YW.animate(clamp(distance / (115 * speed * actorScale()), 0.22 / speed, 1.18), (e) => {
          if (id !== sequence) return;
          actor.x = lerp(x0, x, e);
          actor.y = lerp(y0, y, e);
        }, Ease.inOutSine);
        if (id === sequence) actor.state = 'idle';
      },
      // after emptying a spot: take a short step towards the nearest spot still to search (never back
      // towards the doorway) and face it, so the emptied fixture and its label stay visible
      stepBack(targets = []) {
        const scale = actorScale();
        let best = null;
        for (const b of targets) {
          const [tx, ty] = stance(b, scale), d = Math.abs(tx - actor.x);
          if (!best || d < best.d) best = { tx, ty, d };
        }
        if (!best) return Promise.resolve();
        const dir = best.tx >= actor.x ? 1 : -1;
        const step = Math.min(8, best.d * 0.4);
        if (step < 2) { actor.dir = dir; return Promise.resolve(); }
        const x = clamp(actor.x + dir * step, HOME.x + 6, 94), y = lerp(actor.y, best.ty, 0.4);
        const done = this.walk(x, y), id = sequence;
        return done.then(() => { if (id === sequence) actor.dir = dir; });
      },
      stop() { ++sequence; cancelAnimationFrame(frameId); },
    };
  }

  /* a walker that shuffles in through the doorway when the search gets too loud */
  function makeIntruder(stage, kind) {
    const canvas = document.createElement('canvas');
    canvas.width = 560; canvas.height = 650;
    canvas.className = 'sc-intruder';
    stage.appendChild(canvas);
    const g = canvas.getContext('2d');
    const fitted = stage.classList.contains('sc-art-stage');
    const scaleOf = () => (fitted ? stage.clientHeight : Math.max(stage.clientHeight, stage.clientWidth * 810 / 1439)) / 175;
    const kinds = Art.zombieKinds ? Art.zombieKinds() : [];
    const z = { x: 3, y: 74, kind: kind || kinds[Math.floor(Math.random() * kinds.length)], scale: 1, speed: 5.5, phase: Math.random() * 6, shade: 0, eye: 1, lean: 0.05, reach: -0.1, tilt: 0, hit: 0, alpha: 1, dir: 1 };
    const density = 5, heel = 8, W = canvas.width / density, H = canvas.height / density;
    let frame;
    const paint = () => {
      const sc = scaleOf();
      canvas.style.left = z.x + '%';
      canvas.style.setProperty('--sc-floor', z.y + '%');
      canvas.style.width = W * sc + 'px'; canvas.style.height = H * sc + 'px';
      canvas.style.setProperty('--sc-heel', heel * sc + 'px');
      canvas.style.opacity = z.alpha;
      g.setTransform(density, 0, 0, density, canvas.width / 2, canvas.height - heel * density);
      g.clearRect(-W / 2, heel - H, W, H);
      g.save();
      if (z.hit > 0) { g.translate(-z.hit * 6, 0); g.rotate(-z.hit * 0.25); }
      if (z.dir < 0) g.scale(-1, 1);
      Art.drawZombie(g, z, YW.Clock.t, 0.6);
      g.restore();
      z.hit = Math.max(0, z.hit - 0.08);
      frame = requestAnimationFrame(paint);
    };
    paint();
    return { z, canvas, remove() { cancelAnimationFrame(frame); canvas.remove(); } };
  }

  /* 豆包 in a search room: its own little canvas, walked about in stage % like the walker */
  function makeDog(stage, faceX = null) {
    const canvas = document.createElement('canvas');
    canvas.width = 400; canvas.height = 260;
    canvas.className = 'sc-dog';
    stage.appendChild(canvas);
    const g = canvas.getContext('2d');
    const fitted = stage.classList.contains('sc-art-stage');
    const scaleOf = () => (fitted ? stage.clientHeight : Math.max(stage.clientHeight, stage.clientWidth * 810 / 1439)) / 175;
    const d = { x: HOME.x + 5, y: HOME.y + 1, dir: 1, state: 'sit', phase: 0, alpha: 1, carry: null };
    const density = 5, heel = 6, Wd = canvas.width / density, Hd = canvas.height / density;
    let frame, last = YW.Clock.t;
    const paint = () => {
      const sc = scaleOf(), t = YW.Clock.t;
      if (d.state === 'walk' || d.state === 'run') d.phase += (t - last) * (d.state === 'run' ? 15 : 9);
      // sitting or lying, it keeps its face (and its wagging tail's attention) on its person
      else if (faceX && d.state !== 'cower') { const fx = faceX(); if (Number.isFinite(fx) && Math.abs(fx - d.x) > 1) d.dir = fx > d.x ? 1 : -1; }
      last = t;
      canvas.style.left = d.x + '%';
      canvas.style.setProperty('--sc-floor', d.y + '%');
      canvas.style.width = Wd * sc + 'px'; canvas.style.height = Hd * sc + 'px';
      canvas.style.setProperty('--sc-heel', heel * sc + 'px');
      canvas.style.opacity = d.alpha;
      g.setTransform(density, 0, 0, density, canvas.width / 2, canvas.height - heel * density);
      g.clearRect(-Wd / 2, heel - Hd, Wd, Hd);
      Art.drawDog?.(g, d, t);
      frame = requestAnimationFrame(paint);
    };
    paint();
    // trot to stage x (in %), then settle into a pose
    const go = async (x, pose = 'sit', speed = 22) => {
      const x0 = d.x, dist = Math.abs(x - x0);
      if (dist > 0.5) {
        d.dir = x > x0 ? 1 : -1; d.state = speed > 30 ? 'run' : 'walk';
        await YW.animate(dist / speed, (e) => { d.x = x0 + (x - x0) * e; }, Ease.linear);
      }
      d.state = pose;
    };
    // its head, in effects-layer coordinates (for items it carries back)
    const head = () => {
      const r = canvas.getBoundingClientRect();
      return [(r.left + r.width * (0.5 + 0.2 * d.dir) - UI.rect.left) / UI.s, (r.top + r.height * 0.35 - UI.rect.top) / UI.s];
    };
    return { d, canvas, go, head, remove() { cancelAnimationFrame(frame); canvas.remove(); } };
  }

  // backgrounds still waiting on Codex art: borrow a close match until the painted one lands
  const STAND_IN = { 'w-cave': 'w-kiln', 'w-forest': 'lumber-sawmill', 'w-creek': 'dock-fuel', 'w-kiln': 'clinic-boiler' };
  function mountRoom(bg, title, status, mode, spots, footer, fitted = false) {
    const root = html(`
      <div class="scav sc-${mode}${fitted ? ' sc-built-in' : ''}" aria-label="${title}">
        <div class="sc-stage${fitted ? ' sc-art-stage' : ''}">
          <img class="sc-background" src="${assetDir}${bg}.webp" alt="" draggable="false"${STAND_IN[bg] ? ` onerror="this.onerror=null;this.src='${assetDir}${STAND_IN[bg]}.webp'"` : ''}>
          <div class="sc-shade"></div>
          ${spots}
          <canvas width="560" height="650" aria-hidden="true"></canvas>
        </div>
        <div class="sc-hd"><h2>${title}</h2><span class="sc-status" role="status">${status}</span>${mode === 'prep' ? '<div class="sc-noise" title="动静越大，越容易引来僵尸"><span>动静</span><i><b></b></i></div>' : ''}</div>
        ${footer}
      </div>`);
    const effects = html('<div class="sc-effects" aria-hidden="true"></div>');
    UI.el.flyLayer.appendChild(effects);
    UI.el.ui.insertBefore(root, UI.el.flyLayer);
    UI.el.ui.classList.add('scav-active', 'scav-' + mode);
    const actor = makeActor(root.querySelector('.sc-stage'));
    actor.walk(16, 76);

    return {
      root, actor, effects, status: root.querySelector('.sc-status'),
      close() {
        this.dog?.remove();
        actor.stop();
        effects.remove();
        root.remove();
        UI.el.ui.classList.remove('scav-active', 'scav-' + mode);
      },
    };
  }

  function spotButton(name, prop, place, detail = '') {
    const label = `<span class="sc-lbl"><b>${name}</b>${detail}</span>`;
    if (!prop) {
      const { area: [x, y, w, h], grip: [handX, handY], floor, dir = 1, reach = 0.16, labelSide = '' } = place;
      const labelPosition = x + w > 97 ? 'edge' : labelSide;
      return `<button class="sc-cont sc-fixture" type="button" data-grip-x="${handX}" data-grip-y="${handY}"
        data-floor="${floor}" data-dir="${dir}" data-reach="${reach}" data-label-position="${labelPosition}"
        style="--sc-x:${x}%;--sc-y:${y}%;--sc-width:${w}%;--sc-height:${h}%">${label}</button>`;
    }
    const [x, y, height] = place;
    return `
      <button class="sc-cont" data-prop="${prop}" style="--sc-x:${x}%;--sc-y:${y}%;--sc-height:${height}%">
        <span class="sc-art">
          <img class="sc-closed" src="${assetDir}${prop}-closed.webp" alt="" draggable="false">
          <img class="sc-open" src="${assetDir}${prop}-open.webp" alt="" draggable="false">
        </span>
        ${label}
      </button>`;
  }

  let combo = 0, lastPop = 0;
  function comboRate() {
    const now = performance.now();
    combo = now - lastPop < 1300 ? combo + 1 : 0;
    lastPop = now;
    return Math.min(1.8, Math.pow(1.0595, combo));
  }

  const at = (x, y, scale = 1) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${scale})`;

  function effect(room, markup, frames, duration) {
    if (!room.root.isConnected) return;
    const node = html(markup);
    room.effects.appendChild(node);
    return node.animate(frames, { duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
      .finished.then(() => node.remove(), () => node.remove());
  }

  function puff(room, x, y) {
    for (let i = 0; i < 6; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const reach = 19 + Math.random() * 29;
      effect(room, '<i class="sc-puff"></i>', [
        { transform: at(x, y, 0.4), opacity: 0.75 },
        { transform: at(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, 1.7), opacity: 0 },
      ], 500 + Math.random() * 230);
    }
  }

  // pistol: a muzzle flash at the gun and a short tracer streak to the target
  function muzzle(room, [x0, y0], [x1, y1]) {
    effect(room, '<i class="sc-hit sc-muzzle"></i>', [
      { transform: at(x0, y0, 0.5), opacity: 1 },
      { transform: at(x0, y0, 1.1), opacity: 0 },
    ], 120);
    const a = Math.atan2(y1 - y0, x1 - x0), d = Math.hypot(x1 - x0, y1 - y0);
    effect(room, `<i class="sc-tracer" style="width:${Math.round(d)}px"></i>`, [
      { transform: `translate(${x0}px,${y0}px) rotate(${a}rad) scaleX(0.2)`, opacity: 1 },
      { transform: `translate(${x0}px,${y0}px) rotate(${a}rad) scaleX(1)`, opacity: 0 },
    ], 110);
  }

  // crossbow: a bolt flies straight from the bow to the target (quick, but you can see it travel)
  function bolt(room, [x0, y0], [x1, y1]) {
    const a = Math.atan2(y1 - y0, x1 - x0), d = Math.hypot(x1 - x0, y1 - y0);
    return effect(room, '<i class="sc-bolt"></i>', [
      { transform: `translate(${x0}px,${y0}px) rotate(${a}rad)`, opacity: 1 },
      { transform: `translate(${x0 + Math.cos(a) * d}px,${y0 + Math.sin(a) * d}px) rotate(${a}rad)`, opacity: 1 },
    ], Math.max(90, d * 0.45));
  }

  // a blow landing: a white flash disc and three short streaks flying off it
  function hitSpark(room, x, y) {
    x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 36;
    effect(room, '<i class="sc-hit"></i>', [
      { transform: at(x, y, 0.4), opacity: 1 },
      { transform: at(x, y, 1.35), opacity: 0 },
    ], 240);
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7, d = 34 + Math.random() * 22;
      effect(room, `<i class="sc-streak" style="--a:${a}rad"></i>`, [
        { transform: at(x, y) + ` rotate(${a}rad) scaleX(0.3)`, opacity: 1 },
        { transform: at(x + Math.cos(a) * d, y + Math.sin(a) * d) + ` rotate(${a}rad) scaleX(1)`, opacity: 0 },
      ], 230);
    }
  }

  function sparkle(room, x, y) {
    effect(room, '<i class="sc-ring"></i>', [
      { transform: at(x, y, 0.3), opacity: 0.95 },
      { transform: at(x, y, 1.6), opacity: 0 },
    ], 390);
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2 + 0.4;
      const dx = Math.cos(angle) * 26, dy = Math.sin(angle) * 26;
      effect(room, '<i class="sc-star"></i>', [
        { transform: at(x, y, 0.2), opacity: 1 },
        { transform: at(x + dx * 0.7, y + dy * 0.7), opacity: 1 },
        { transform: at(x + dx, y + dy, 0), opacity: 0 },
      ], 390);
    }
  }

  function contact(button) {
    const stage = button.closest('.sc-stage');
    const p = propPoint(button, true);
    const r = stage.getBoundingClientRect();
    return [(r.left - UI.rect.left) / UI.s + p.x, (r.top - UI.rect.top) / UI.s + p.y];
  }

  // screen jolt for the search room: decaying random offsets on the stage (uses `translate`, so it
  // composes with the stage's own transform on narrow screens); power 0..1, felt as power² (trauma)
  function jolt(room, power) {
    const stage = room.root.querySelector('.sc-stage');
    if (!stage || !stage.animate) return;
    const amp = 12 * power * power, frames = [];
    for (let i = 0; i <= 6; i++) {
      const k = amp * (1 - i / 6), a = Math.random() * Math.PI * 2;
      frames.push({ translate: `${(Math.cos(a) * k).toFixed(1)}px ${(Math.sin(a) * k * 0.7).toFixed(1)}px` });
    }
    frames[frames.length - 1] = { translate: '0 0' };
    stage.animate(frames, { duration: 140 + 160 * power, easing: 'linear' });
  }

  // a lid or door giving way: the prop squashes down from its base, then springs back
  function squashProp(button, power = 1) {
    const art = button.querySelector('.sc-art');
    if (!art || !art.animate) return;
    const s = 0.09 * power;
    art.animate([
      { transform: 'scale(1,1)' },
      { transform: `scale(${1 + s},${1 - s * 1.3})`, offset: 0.22 },
      { transform: `scale(${1 - s * 0.45},${1 + s * 0.6})`, offset: 0.55 },
      { transform: `scale(${1 + s * 0.15},${1 - s * 0.2})`, offset: 0.8 },
      { transform: 'scale(1,1)' },
    ], { duration: 420, easing: 'ease-out' });
  }

  function openProp(room, button) {
    const { prop } = button.dataset;
    squashProp(button, prop === 'drum' ? 0.7 : 1);
    jolt(room, 0.4);
    button.classList.add('open');
    sfx(prop === 'drum' ? 'pop' : 'open', prop === 'drum' ? 0.8 : 1);
    puff(room, ...contact(button));
  }

  function splitLoot(loot) {
    return Object.entries(loot).flatMap(([k, n]) => {
      const count = Math.min(4, n <= 3 ? n : Math.ceil(n / 2));
      const base = Math.floor(n / count), extra = n % count;
      return Array.from({ length: count }, (_, i) => [k, base + (i < extra ? 1 : 0)]);
    });
  }

  async function collect(room, button, items, destination, onLand, fast = false, lead = 0, from = null) {
    const [mx, my] = from || contact(button);
    await Promise.all(items.map(async ([key, quantity], j) => {
      await YW.wait(lead + j * (fast ? 0.04 : 0.07));
      if (!room.root.isConnected) return;
      const tx = clamp(mx + (j - (items.length - 1) / 2) * 46, 28, UI.w - 30);
      const ty = Math.max(78, my - 50 - (j % 2) * 17);
      const quantityLabel = key === 'radio' ? '' : `<i>+${quantity}</i>`;
      const node = html(`<div class="sc-item">${I[key]}${quantityLabel}</div>`);
      room.effects.appendChild(node);
      const pop = node.animate([
        { transform: at(mx, my, 0.22), opacity: 0 },
        { transform: at((mx + tx) / 2, ty - 15, 1.2), opacity: 1, offset: 0.65 },
        { transform: at(tx, ty), opacity: 1 },
      ], { duration: fast ? 175 : 360, easing: 'cubic-bezier(.34,1.5,.64,1)', fill: 'forwards' });
      sfx('pop', comboRate());
      await pop.finished.catch(() => {});
      await YW.wait(fast ? 0.035 : 0.13);
      if (!room.root.isConnected) return;
      const [x1, y1] = UI.center(destination(key));
      const cx = (tx + x1) / 2, cy = Math.min(ty, y1) - 65;
      const frames = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        const x = (1 - t) ** 2 * tx + 2 * (1 - t) * t * cx + t ** 2 * x1;
        const y = (1 - t) ** 2 * ty + 2 * (1 - t) * t * cy + t ** 2 * y1;
        return { transform: at(x, y, 1 - t * 0.35) };
      });
      const flight = node.animate(frames, { duration: fast ? 190 : 430, easing: 'ease-in-out', fill: 'forwards' });
      await flight.finished.catch(() => {});
      node.remove();
      if (!room.root.isConnected) return;
      onLand(key, quantity);
      sfx('tick', comboRate());
      sparkle(room, x1, y1);
    }));
  }

  Scav.run = function (location, round, loot, onGain, opts = {}) {
    return new Promise((resolve) => {
      const chosen = D.SCAV[location.id].rounds[round];
      const places = layouts[location.id][round];
      const containers = chosen.map((c, i) => ({
        name: c.name,
        prop: location.id === 'nursery' && c.keys[0] === 'seed' ? 'seedcabinet' : c.art,
        place: places[i],
        items: Object.fromEntries(c.keys.filter((key) => loot[key]).map((key) => [key, loot[key]])),
        searched: false,
      }));
      const bg = round === 1 ? ({ gas: 'duty', store: 'store-stockroom' }[location.id] || location.id) : location.id;
      const title = location.id === 'store' ? `${location.name} · ${round === 0 ? '卖场' : '后仓'}` : location.name;
      const fitted = location.id === 'store';
      const room = mountRoom(bg, title, fitted ? '点选货架或冰柜拿取物资' : '点击现场物件翻找', 'prep',
        containers.map(({ name, prop, place }) => spotButton(name, prop, place)).join(''),
        '<div class="sc-banner" role="status"></div>', fitted);
      const buttons = [...room.root.querySelectorAll('.sc-cont')];
      const stashPlace = opts.bonus && stashPlaces[location.id]?.[round];
      const stash = stashPlace ? html(spotButton('上锁的铁盒', 'tin', stashPlace)) : null;
      if (stash) {
        stash.classList.add('sc-stash');
        stash.dataset.reach = 0.49;
        stash.disabled = true;
        room.root.querySelector('.sc-stage').appendChild(stash);
      }
      let remaining = buttons.length, searching = false;
      Scav.open = true;
      combo = 0;
      // 动静: every search makes noise; past a point a walker may wander in (none on the first visits)
      const danger = opts.danger || 0;
      let noise = 0, intruded = false;
      const noiseBar = room.root.querySelector('.sc-noise');
      const setNoise = (v) => {
        noise = clamp(v, 0, 100);
        if (!noiseBar) return;
        noiseBar.querySelector('b').style.width = noise + '%';
        noiseBar.classList.toggle('hot', noise >= 60);
      };
      setNoise(0);
      if (noiseBar && danger <= 0) noiseBar.classList.add('calm');

      async function search(i) {
        if (i < 0 || searching || containers[i].searched) return;
        searching = true;
        for (const b of buttons) b.disabled = true;
        const c = containers[i], button = buttons[i];
        button.classList.add('busy');
        room.status.textContent = '前往' + c.name;
        sfx('thunk');
        await room.actor.approach(button);
        room.status.textContent = c.prop ? '翻找' + c.name + '中' : '正在从' + c.name + '取物资';
        if (c.prop) {
          room.actor.interact(button, 'open');
          await YW.wait(REACH_TIME);
          openProp(room, button);
          room.actor.interact(button, 'rummage');
        } else {
          room.actor.interact(button, 'take');
          await YW.wait(0.21);
        }
        await collect(room, button, splitLoot(c.items), UI.lootChip, onGain);
        room.actor.pose('idle', Math.min(1, (buttons.length - remaining + 1) / buttons.length));
        button.querySelector('.sc-lbl b').textContent = '✓ ' + c.name;
        button.classList.remove('busy');
        button.classList.add('done');
        c.searched = true;
        remaining--;
        if (danger > 0) setNoise(noise + 30 + danger * 36 + Math.random() * 12);
        if (remaining > 0 && danger > 0 && !intruded && noise >= 50 && Math.random() < (noise - 38) / 40) {
          intruded = true;
          const outcome = await fightIntruder(room, danger);
          if (outcome === 'fled') {
            room.status.textContent = '逃出去了';
            await room.actor.walk(HOME.x, HOME.y);
            room.root.classList.add('out');
            await YW.wait(0.27);
            room.close();
            Scav.open = false; Scav.next = null;
            resolve({ fled: true, left: remaining });
            return;
          }
          setNoise(25);
        }
        if (remaining > 0) {
          room.status.textContent = `还有 ${remaining} 处可搜刮`;
          searching = false;
          buttons.forEach((b, index) => { b.disabled = containers[index].searched; });
          // a short step towards the next unsearched spot (never towards the door); not awaited, so
          // picking the next spot mid-step simply re-routes the hero
          room.actor.stepBack(buttons.filter((b, index) => !containers[index].searched));
          return;
        }

        const banner = room.root.querySelector('.sc-banner');
        banner.textContent = '搜刮完成';
        banner.classList.add('show');
        sfx('harvest');
        Scav.next = null;
        if (stash) {
          YW.wait(1).then(() => banner.classList.remove('show'));
          await bonusStash();
        }
        room.status.textContent = '正在离开';
        await room.actor.walk(HOME.x, HOME.y);
        room.root.classList.add('out');
        await YW.wait(0.27);
        room.close();
        Scav.open = false;
        Scav.next = null;
        resolve({ fled: false });
      }

      // Wait for the player to inspect the tin or leave the room.
      async function bonusStash() {
        const loot = opts.bonus();
        if (!loot) return;
        const leave = html('<button class="btn ghost sc-leave" type="button">离开</button>');
        const ready = () => {
          stash.classList.remove('busy');
          stash.disabled = leave.disabled = false;
          room.status.textContent = '点击铁盒查看，或直接离开';
        };
        room.root.appendChild(leave);
        stash.classList.add('ready');
        ready();
        await new Promise((finish) => {
          leave.addEventListener('click', finish, { once: true });
          stash.onclick = async () => {
            stash.disabled = leave.disabled = true;
            stash.classList.add('busy');
            room.status.textContent = '走向铁盒';
            sfx('thunk');
            await room.actor.approach(stash);
            const pick = await YW.Monet.offer('doubleLoot', {
              title: '撬开铁盒', icon: 'starter', desc: `铁盒里有 <b>${UI.lootText(loot)}</b>。`, decline: '先不撬',
            });
            await YW.wait(0.46); // Let the offer fade before showing the action.
            if (!pick) {
              ready();
              stash.focus({ preventScroll: true });
              return;
            }

            room.status.textContent = '正在撬铁盒';
            room.actor.interact(stash, 'pry');
            await YW.wait(REACH_TIME);
            sfx('thunk');
            squashProp(stash, 0.4);
            await YW.wait(PRY_PULL);
            openProp(room, stash);
            room.actor.interact(stash, 'rummage');
            await collect(room, stash, splitLoot(loot), UI.lootChip, onGain, false, 0.16);
            room.actor.pose('idle', 1);
            stash.querySelector('.sc-lbl b').textContent = '✓ 铁盒';
            stash.classList.remove('busy');
            stash.classList.add('done');
            finish();
          };
        });
        stash.onclick = null;
        stash.disabled = true;
        leave.remove();
      }

      buttons.forEach((button, i) => button.addEventListener('click', () => search(i)));
      Scav.next = () => search(containers.findIndex((c) => !c.searched));
    });
  };

  /* the walker: one tap (or Space) and the hero runs up and bats it out of the room; if it reaches
     the hero first, pay or run */
  let escapeAskedOn = null;   // the in-game day the "被缠住了" offer last came up
  const adDay = () => YW.Winter?.active?.() ? 'winter' + YW.Winter.state().day : 'road' + (YW.Game.state?.()?.day ?? 0);
  async function fightIntruder(room, danger = 0, opts = {}) {
    // the brute (chapter 2): big and slow, takes two swings of the bat but only one shot
    const tough = !!opts.tough && Art.hasZombie?.('brute');
    const Z = makeIntruder(room.root.querySelector('.sc-stage'), tough ? 'brute' : null);
    const z = Z.z;
    const hero = room.actor;
    const W = hero.weapon(), ranged = Art.weaponRanged(W), bow = W === 'crossbow', smg = W === 'smg';
    let hp = tough && !ranged ? 2 : 1;
    const standoff = tough ? 1.1 : 0.72;                 // hero heights between the hero and the walker's middle
    const prompt = html(`<div class="sc-alarm${tough ? ' tough' : ''}" role="alert"><b>${opts.rescue ? '僵尸冲着小狗去了！' : tough ? '闯进来一只大块头！' : '有僵尸闯进来了！'}</b><span>${smg ? '点它，一梭子扫退' : bow ? '点它，一箭射退' : ranged ? '点它，开枪打退' : tough ? '点它，要打两棒' : '点它，抡棒球棒打跑'}</span></div>`);
    room.root.appendChild(prompt);
    let result = null;
    sfx('alert');
    // 豆包 barks and ducks behind the hero, out of the walker's way
    if (room.dog && !opts.rescue) {
      setTimeout(() => sfx('bark'), 250);
      room.dog.go(clamp(hero.x() + 10, 4, 92), 'sit', 42).then(() => { if (room.dog) room.dog.d.dir = -1; });
    }
    jolt(room, 0.55);                                   // the door bangs open
    UI.el.ui.classList.add('sc-danger');
    // the walker's chest, in effects-layer coordinates
    const zPoint = () => {
      const r = Z.canvas.getBoundingClientRect();
      return [(r.left + r.width * (0.5 + 0.09 * z.dir) - UI.rect.left) / UI.s, (r.top + r.height * 0.6 - UI.rect.top) / UI.s];
    };
    const tap = () => { if (!result) result = 'hit'; };
    Z.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
    prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
    const prevNext = Scav.next;
    Scav.next = tap;
    const approach = async () => {
      result = null;
      let last = YW.Clock.t;
      while (!result) {
        await YW.wait(0.03);
        const now = YW.Clock.t, dt = now - last; last = now;
        z.x += dt * (4.2 + danger * 2.6) * (tough ? 0.75 : 1);   // % of the stage per second
        if (!room.root.isConnected || opts.cancelled?.()) result = 'gone';   // the player left (or the horde ended the stop)
        else if (z.x >= hero.x() - 8) result = 'reached';
      }
    };
    await approach();
    // first swing at the brute: it staggers back a few steps and keeps coming
    while (result === 'hit' && hp > 1) {
      hp--;
      prompt.querySelector('b').textContent = '看棒！';
      prompt.querySelector('span').textContent = '';
      await hero.strike(z.x, () => {
        const [px, py] = zPoint(), away = z.x < hero.x() ? -1 : 1;
        sfx('batHit'); jolt(room, 0.55);
        hitSpark(room, px, py); puff(room, px, py + 40);
        z.hit = 1.5;
        const x0 = z.x;
        YW.animate(0.35, (e) => { z.x = x0 + away * e * 7; }, Ease.outCubic);
        prompt.querySelector('b').textContent = '它还没倒！';
        prompt.querySelector('span').textContent = '再点一下';
      }, standoff);
      await approach();
    }
    // the blow: hit-stop is inside strike(); here the crack, the jolt and the walker flying off
    const knockOut = async (tip) => {
      const [px, py] = zPoint(), away = z.x < hero.x() ? -1 : 1;
      if (bow) {
        sfx('crossbow');
        if (tip) await bolt(room, tip, [px, py]);
        sfx('boltHit');
      } else if (smg) {
        // a three-round burst: flash, tracer and a little hit each time
        sfx('burst3');
        for (let i = 0; i < 3; i++) {
          if (tip) muzzle(room, tip, [px + (Math.random() - 0.5) * 18, py + (Math.random() - 0.5) * 22]);
          if (i < 2) { hitSpark(room, px, py); await YW.wait(0.07); }
        }
      } else if (ranged) {
        sfx('gunshot');
        if (tip) muzzle(room, tip, [px, py]);
      } else sfx('batHit');
      jolt(room, 0.75);
      hitSpark(room, px, py); hitSpark(room, px, py);
      puff(room, px, py + 40); sparkle(room, px, py);
      z.dir = -away; z.hit = 1.8;
      const x0 = z.x, y0 = z.y;
      // knocked off its feet: flies back on a low arc, tipping over, and fades as it lands
      await YW.animate(0.7, (e) => {
        z.x = x0 + away * e * 12;
        z.y = y0 - Math.sin(Math.PI * Math.min(1, e * 1.25)) * 7;
        z.alpha = 1 - Math.max(0, e - 0.55) / 0.45; z.tilt = -0.6 * e;
      }, Ease.outQuad);
    };
    if (result === 'gone') {
      result = 'fled';
    } else if (result === 'hit') {
      prompt.querySelector('b').textContent = smg ? '哒哒哒！' : bow ? '嗖！' : ranged ? '砰！' : '看棒！';
      prompt.querySelector('span').textContent = '';
      let flying;
      await hero.strike(z.x, (tip) => {
        prompt.querySelector('b').textContent = '打跑了！';
        prompt.classList.add('won');
        flying = knockOut(tip);
      }, standoff);
      await flying;
    } else if (escapeAskedOn === adDay()) {
      // the "缠住了" offer comes once a day; after that the hero wrestles free on their own and takes a scratch
      prompt.remove();
      let flying;
      await hero.strike(z.x, (tip) => { flying = knockOut(tip); }, standoff);
      await flying;
      if (!YW.Winter?.active?.()) YW.Game.loseHealth?.(4, '被僵尸缠了一下，挣开时挂了点彩，生命 −4。');
      else UI.toast('被僵尸缠了一下，好不容易挣开了', 'zombie', 2.2);
      result = 'hit';
    } else {
      prompt.remove();
      hero.pose('idle');
      escapeAskedOn = adDay();
      const pick = await YW.Monet.offer('escapeRoom', {
        title: '被缠住了！', icon: 'video', timer: 6,
        desc: '它挡住了去路。甩开它就能接着搜；不然只能扔下没翻完的地方跑出去。',
        decline: '扔下，跑',
      });
      if (pick) {
        let flying;
        await hero.strike(z.x, (tip) => { UI.toast(smg ? '一梭子把它扫退了' : bow ? '一箭把它射退了' : ranged ? '一枪把它打退了' : '一棒把它打出门去', 'zombie', 2.2); flying = knockOut(tip); }, standoff);
        await flying;
        result = 'hit';
      } else result = 'fled';
    }
    prompt.remove();
    Z.remove();
    UI.el.ui.classList.remove('sc-danger');
    Scav.next = prevNext;
    if (result === 'hit') opts.onWon?.();
    return result === 'hit' ? 'ok' : 'fled';
  }

  let roadRoom = null;

  function showBagItem(room, key, amount) {
    let badge = room.bagItems.querySelector(`[data-item="${key}"]`);
    if (badge) amount += Number(badge.dataset.amount);
    else {
      badge = html(`<span data-item="${key}">${I[key]}${key === 'radio' ? '' : '<b></b>'}</span>`);
      room.bagItems.appendChild(badge);
    }
    badge.dataset.amount = amount;
    badge.setAttribute('aria-label', `${D.MAT[key].name} ${amount}`);
    if (key !== 'radio') badge.querySelector('b').textContent = amount;
  }

  Scav.openRoad = function ({ id, duration, bag: carried = {}, onSearch, onAbort, onBoard, extras = [], doors = [], enterFrom = null, place: placeAt = null, flip = false,
    mainDone = false, onExtra = null, onDoor = null, backLabel = null }) {
    Scav.closeRoad();
    const config = roadScenes[id];
    const extraMarkup = extras.map((x) => spotButton(x.name, x.prop, x.place, x.done ? '' : `<span class="sc-duration">${x.seconds} 秒</span>`)
      .replace('class="sc-cont"', `class="sc-cont sc-extra${x.done ? ' open done' : ''}" data-extra="${x.key}"`)).join('');
    const doorMarkup = doors.map((d) => `<button class="sc-door sc-door-${d.side}" type="button" data-side="${d.side}">
      <span>${d.side === 'left' ? '‹ ' : ''}${d.label}${d.side === 'right' ? ' ›' : ''}</span></button>`).join('');
    const room = mountRoom(config.bg, config.title, mainDone ? '这里的大件已经搜过了' : config.prop ? '点选现场开始搜刮' : '点击货架拿取物资', 'road',
      spotButton(config.action, config.prop, placeAt || config.place, mainDone ? '' : `<span class="sc-duration">${duration || config.duration} 秒</span>`) + extraMarkup + doorMarkup,
      `<div class="sc-road-controls">
        <div class="sc-bag paper">${I.stack}<span>背包</span><small>带回车上才算到手</small><div class="sc-bag-items"></div></div>
        <div class="sc-road-buttons">
          <button class="btn ghost sc-return" type="button">${backLabel || '返回站外'}</button>
          <button class="btn green sc-board" type="button">回车</button>
        </div>
      </div>`, !config.prop);
    const button = room.root.querySelector('.sc-cont:not(.sc-extra)');
    if (flip) button.querySelector('.sc-art')?.style.setProperty('transform', 'scaleX(-1)');   // a different tree each day
    const back = room.root.querySelector('.sc-return');
    if (enterFrom) {
      // walked in through the door on that side
      room.actor.place(enterFrom === 'left' ? 2 : 98, 76);
      room.actor.walk(enterFrom === 'left' ? 14 : 86, 76);
      room.root.classList.add('sc-from-' + enterFrom);
    }
    if (mainDone) {
      button.classList.add('done', 'open');
      button.disabled = true;
      button.querySelector('.sc-lbl b').textContent = '已搜刮';
    }
    const board = room.root.querySelector('.sc-board');
    const progress = html('<progress class="sc-progress" max="1" value="0" aria-label="搜刮进度"></progress>');
    const bag = room.root.querySelector('.sc-bag');
    const bagItems = room.root.querySelector('.sc-bag-items');

    Object.assign(room, {
      button, progress, bag, bagItems, back, board, key: config.key, prop: config.prop, working: false, complete: mainDone,
      backLabel: backLabel || '返回站外',
      // dims the other finds while hands are full, so a click there is never silently eaten
      sync() { room.root.classList.toggle('sc-busy', !!(room.working || room.busy || room.fighting || room.leaving)); },
      async search() {
        if (room.working || room.complete || room.busy || room.leaving || !room.root.isConnected) return;
        room.working = true;
        room.sync();
        button.disabled = true;
        button.classList.add('busy');
        back.textContent = '放弃搜刮';
        room.status.textContent = '正在靠近';
        sfx('thunk');
        await room.actor.approach(button);
        if (roadRoom !== room) return;
        room.actor.interact(button, config.prop ? 'open' : 'take');
        await YW.wait(0.22);
        if (roadRoom !== room) return;
        if (config.prop) {
          openProp(room, button);
          room.actor.interact(button, config.interaction || 'rummage');
        }
        button.querySelector('.sc-lbl b').textContent = config.doing;
        button.querySelector('.sc-duration').replaceWith(progress);
        room.status.textContent = '正在搜刮';
        onSearch();
      },
    });
    button.addEventListener('click', () => room.search());
    back.addEventListener('click', onAbort);
    // small finds: walk over, open it, whatever is inside flies into the backpack (or it is empty)
    room.root.querySelectorAll('.sc-extra').forEach((b) => b.addEventListener('click', async () => {
      const x = extras.find((e) => e.key === b.dataset.extra);
      if (!x || x.done || room.working || room.fighting || room.busy || room.leaving) return;
      room.busy = true;
      room.sync();
      b.disabled = true;
      await room.actor.approach(b);
      if (roadRoom !== room) return;
      room.actor.interact(b, 'open');
      await YW.wait(0.2);
      if (roadRoom !== room) return;
      openProp(room, b);
      room.actor.interact(b, 'rummage');
      b.querySelector('.sc-duration')?.remove();
      await YW.wait(x.seconds);
      if (roadRoom !== room) return;
      x.done = true;
      b.classList.add('done');
      room.actor.pose('idle', 0.9);
      const loot = onExtra?.(x) || {};
      if (Object.keys(loot).length) {
        sfx('loot');
        collect(room, b, splitLoot(loot), () => room.bag, (key, amount) => showBagItem(room, key, amount), true);
      } else {
        b.querySelector('.sc-lbl b').textContent = '空的';
        sfx('thunk');
      }
      room.busy = false;
      room.sync();
    }));
    // doors to the next room: walk to that edge and go through
    room.root.querySelectorAll('.sc-door').forEach((b) => b.addEventListener('click', async () => {
      if (room.working || room.fighting || room.busy || room.leaving) return;
      room.leaving = true;
      room.sync();
      const side = b.dataset.side;
      sfx('step');
      await room.actor.walk(side === 'left' ? 1 : 99, 76, 1.4);
      if (roadRoom !== room) return;
      sfx('door');
      onDoor?.(doors.find((d) => d.side === side));
    }));
    board.addEventListener('click', onBoard);
    for (const [key, amount] of Object.entries(carried)) showBagItem(room, key, amount);
    if (YW.Game.state()?.companion === 'dog') room.dog = makeDog(room.root.querySelector('.sc-stage'), () => room.actor.x());
    roadRoom = room;
    Scav.open = true;
    combo = 0;
  };

  /* a walker wanders into the roadside room mid-search (chapter 2 on); resolves 'ok' or 'fled' */
  Scav.roadIntrude = async function (danger = 0.5, opts = {}) {
    const room = roadRoom;
    if (!room || !room.root.isConnected || room.fighting) return 'ok';
    room.fighting = true;
    room.sync?.();
    try {
      const result = await fightIntruder(room, danger, opts);
      // back to work on the same spot
      if (result === 'ok' && room.working && room.root.isConnected) {
        await room.actor.approach(room.button);
        if (room.prop) room.actor.interact(room.button, 'rummage');
      }
      return result;
    } finally { room.fighting = false; room.sync?.(); }
  };

  /* the dog's moments in a road room: 'cower' (the boathouse rescue), 'join' (after it), 'fetch' */
  Scav.roadDog = async function (what, loot) {
    const room = roadRoom;
    if (!room || !room.root.isConnected) return;
    const stage = room.root.querySelector('.sc-stage');
    if (what === 'cower') {
      room.dog = room.dog || makeDog(stage, () => room.actor.x());
      Object.assign(room.dog.d, { x: 83, y: 73, dir: -1, state: 'cower' });
      return;
    }
    const dog = room.dog;
    if (!dog) return;
    if (what === 'join') {
      sfx('bark');
      await dog.go(room.actor.x() - 9, 'sit', 34);
      if (!room.root.isConnected) return;
      const [x, y] = dog.head();
      for (let i = 0; i < 3; i++) effect(room, '<i class="sc-heart"></i>', [
        { transform: at(x + (i - 1) * 14, y, 0.4), opacity: 0 },
        { transform: at(x + (i - 1) * 22, y - 40 - i * 8, 1.1), opacity: 1, offset: 0.4 },
        { transform: at(x + (i - 1) * 26, y - 70 - i * 10, 0.9), opacity: 0 },
      ], 1100 + i * 120);
      return;
    }
    if (what === 'fetch' && loot) {
      // sniffs past the prop, digs out one more thing and trots back with it
      const near = clamp(room.actor.x() + 12, 10, 90);
      await dog.go(near, 'sniff', 30);
      await YW.wait(0.45);
      if (!room.root.isConnected) return;
      sfx('bark');
      await dog.go(clamp(room.actor.x() - 9, 4, 90), 'sit', 34);
      if (!room.root.isConnected) return;
      const items = Object.entries(loot);
      UI.toast(`豆包叼回来 ${UI.lootText(loot)}`, 'dog', 2.2);
      collect(room, room.button, items, () => room.bag, (key, amount) => showBagItem(room, key, amount), true, 0, dog.head());
    }
  };

  Scav.roadProgress = function (p) {
    if (roadRoom) roadRoom.progress.value = clamp(p, 0, 1);
  };

  Scav.roadLoot = function (loot) {
    const room = roadRoom;
    if (!room || room.complete) return;
    room.complete = true;
    room.working = false;   // hands free again: the extras and doors in this room open up
    room.sync();
    if (room.prop) {
      room.actor.pose('idle', 0.9);
      if (!room.button.classList.contains('open')) openProp(room, room.button);
    } else {
      room.actor.interact(room.button, 'take');
    }
    room.button.classList.remove('busy');
    room.button.classList.add('done');
    room.button.querySelector('.sc-lbl b').textContent = '已搜刮';
    room.status.textContent = '物资已放进背包';
    room.progress.remove();
    room.back.textContent = room.backLabel;
    collect(room, room.button, Object.entries(loot), () => room.bag, (key, amount) => {
      showBagItem(room, key, amount);
    }, true, room.prop ? 0 : 0.16);
  };

  Scav.closeRoad = function () {
    if (!roadRoom) return;
    roadRoom.close();
    roadRoom = null;
    Scav.open = false;
  };

  Scav.handleRoadKey = function (e) {
    const room = roadRoom;
    if (!room) return false;
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('button:not(:disabled)')) return true;
    const key = e.key.toLowerCase();
    if (key === 'e' || key === 'enter') room.board.click();
    else if (key === room.key && room.working && !room.complete) room.back.click();
    else if (key === ' ' || key === room.key) room.search();
    else return ['1', '2', '3'].includes(key);
    e.preventDefault();
    return true;
  };
})();
