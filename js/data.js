/* 余温公路 demo — game data (doc §25 当前开局原型与数值) + SVG icon set. */
(function () {
  'use strict';
  const YW = window.YW;

  const MAT = {
    wood:  { name: '木板', use: '家具、种植箱' },
    scrap: { name: '废铁', use: '修发动机、车厢设备' },
    wire:  { name: '电线', use: '修发动机、暖灯、灶台' },
    cloth: { name: '布料', use: '制作棉衣、床品、衣柜、浴帘和滤料' },
    seed:  { name: '种子', use: '车顶小菜园' },
    water: { name: '净水', unit: '瓶', use: '饮用、做饭、淋浴和浇灌' },
    food:  { name: '罐头', use: '耐储存的口粮，也可以拿来做饭' },
    veg:   { name: '生菜', use: '车顶种植的作物，可用来做热餐' },
    meal:  { name: '热餐', use: '在餐桌享用，或留作过夜口粮' },
    medkit: { chip: '药品', name: '急救药品', use: '处理伤口：被僵尸弄伤扣的生命一次全部恢复' },
    fuel:  { name: '燃油', unit: '升', use: '出发至少要 12 升' },
    rain:  { name: '雨水', use: '可浇灌或交给净水器处理' },
    radio: { name: '旧收音机', use: '放进车里，路上有歌听' },
    hardware: { chip: '五金', name: '家具五金', use: '合页和螺丝，用来装餐桌、储物柜和衣柜' },
    cooler: { chip: '制冷件', name: '制冷组件', use: '旧冰柜的备件，用来装车载冰箱' },
    plumbing: { chip: '淋浴件', name: '淋浴配件', use: '软管和喷头，用来装淋浴隔间' },
    batteryCell: { chip: '电芯', name: '蓄电池芯', use: '可用的旧电芯，用来装生活蓄电池' },
    acCore: { chip: '空调机组', name: '空调机组', use: '旧空调的冷暖机组，用来装车载空调' },
    gunpart: { chip: '枪零件', name: '枪械零件', use: '凑齐两个，在营地工作台造一把手枪' },
    // 第六章 · 雪线下的家 (the valley keeps its own stock; these give the search rooms names and icons)
    stone: { name: '山石', use: '垒地基、鱼池和火塘' },
    brick: { name: '红砖', use: '砌砖房和铁栅栏的砖柱' },
    iron: { name: '旧铁', use: '保温盖、鱼池挡风棚和铁栅栏' },
    firewood: { name: '柴火', use: '添进火塘或炉子，让夜里暖和' },
    straw: { name: '稻草', use: '铺稻草床、编稻草被和枕头' },
    smgpart: { chip: '枪机', name: '冲锋枪枪机', use: '凑齐两个，在营地工作台造一把冲锋枪' },
    bowpart: { chip: '弩件', name: '弩的部件', use: '弩臂和绞盘，凑齐两个，在营地工作台造一把猎弩' },
  };
  const FURNISHING_PARTS = ['hardware', 'cooler', 'plumbing', 'batteryCell', 'acCore'];
  const MAT_ORDER = ['wood', 'scrap', 'wire', 'cloth', 'seed', 'water', 'food', 'fuel', 'veg', 'meal', 'medkit', ...FURNISHING_PARTS, 'gunpart', 'bowpart', 'smgpart'];
  const CABIN_STOCK = {
    cabinet: ['wood', 'scrap', 'wire', 'cloth', 'seed', 'food'],
    fridge: ['water', 'veg', 'meal'],
    wardrobe: ['cloth'],
    parts: FURNISHING_PARTS,
    util: ['fuel', 'rain', 'radio'],
  };

  /* 节奏：不买礼包时，第一天出发前只够修发动机再布置两样，第一晚到 4 样左右，第二晚到 7～8 样；
     想一次建齐要买 ¥0.1 新手大礼包（monet.js）。改这里的数量时用 tools/autoplay.js 跑一局核对。 */
  const LOCS = [
    { id: 'garage', name: '老周修理铺', short: '修理铺', desc: '工具柜里有合页和螺丝，旁边还有木板和修车零件。',
      rounds: [ { loot: { wood: 3, scrap: 5, wire: 3, hardware: 1 }, t: 20 }, { loot: { wood: 2, scrap: 1, wire: 1, hardware: 1 }, t: 25 } ] },
    { id: 'store', name: '街角超市', short: '超市', desc: '货架上还有罐头、瓶装水和布料，饮料冰柜里能找到制冷组件。',
      rounds: [ { loot: { food: 4, water: 4, cloth: 2, cooler: 1 }, t: 20 }, { loot: { food: 2, cloth: 1, wood: 1 }, t: 25 } ] },
    { id: 'gas', name: '远山加油站', short: '加油站', desc: '油桶里还有燃油，值班室留着软管和喷头。',
      rounds: [ { loot: { fuel: 24, scrap: 1, wire: 1 }, t: 25 }, { loot: { fuel: 10, food: 1, water: 2, plumbing: 1 }, t: 20 } ] },
    { id: 'nursery', name: '路边小花圃', short: '花圃', desc: '种子、育苗木箱，还有能接进车里做淋浴的浇灌备件。',
      rounds: [ { loot: { seed: 3, wood: 1, water: 2, plumbing: 1 }, t: 15 }, { loot: { wood: 1, seed: 2, cloth: 1 }, t: 20 } ] },
  ];

  /* 容器和货架决定物资藏在哪，数量取自上面 rounds 的 loot。
     art 指定独立容器贴图，场景自带的货架直接在画面上标记。 */
  const SCAV = {
    garage: { theme: 'garage', rounds: [
      [{ name: '五金工具柜', art: 'cabinet', keys: ['wire', 'hardware'], tint: '#c9463a' }, { name: '零件箱', art: 'crate', keys: ['scrap'] }, { name: '木料堆', art: 'lumber', keys: ['wood'] }],
      [{ name: '靠墙木料', art: 'lumber', keys: ['wood'] }, { name: '废料桶', art: 'drum', keys: ['scrap'], tint: '#5c7a8a' }, { name: '工作台抽屉', art: 'drawer', keys: ['wire', 'hardware'] }],
    ] },
    store: { theme: 'store', rounds: [
      [{ name: '日用品货架', keys: ['cloth'] }, { name: '罐头货架', keys: ['food'] }, { name: '瓶装水货架', keys: ['water'] }, { name: '饮料冰柜', keys: ['cooler'] }],
      [{ name: '木托盘', keys: ['wood'] }, { name: '后仓食品货架', keys: ['food'] }, { name: '后仓备件货架', keys: ['cloth', 'cooler'] }],
    ] },
    gas: { theme: 'gas', rounds: [
      [{ name: '油桶', art: 'drum', keys: ['fuel'], tint: '#c9463a' }, { name: '维修柜', art: 'cabinet', keys: ['scrap', 'wire'], tint: '#5c7a8a' }],
      [{ name: '备用油桶', art: 'drum', keys: ['fuel'], tint: '#3f6f9a' }, { name: '值班室工具抽屉', art: 'drawer', keys: ['food', 'water', 'plumbing'] }],
    ] },
    nursery: { theme: 'nursery', rounds: [
      [{ name: '种子柜', art: 'drawer', keys: ['seed'] }, { name: '育苗木箱', art: 'crate', keys: ['wood'] }, { name: '浇灌备件箱', art: 'box', keys: ['water', 'plumbing'] }],
      [{ name: '旧花架', art: 'lumber', keys: ['wood', 'hardware'] }, { name: '种子罐', art: 'cabinet', keys: ['seed'], tint: '#6e9a5c' }, { name: '遮阳布', art: 'crate', keys: ['cloth'] }],
    ] },
  };

  const BOW_MOUNTS = {
    rear: { id: 'crossbow', side: '车尾' },
    front: { id: 'frontBow', side: '车头' },
    left: { id: 'leftBow', side: '左侧' },
    right: { id: 'rightBow', side: '右侧' },
  };
  const BED_DRAWER = [
    { id: 'hairdryer', name: '吹风机', count: 1 },
    { id: 'flashlight', name: '手电筒', count: 1 },
    { id: 'book', name: '书籍', count: 2 },
  ];

  const RECIPES = [
    { id: 'engine', name: '修好发动机', cost: { scrap: 4, wire: 2 }, t: 20, warmth: 0, required: true,
      eff: '出发的必要条件。', line: '发动机响了。我们能走了。' },
    { id: 'bed', name: '一张柔软的床', cost: { wood: 4, cloth: 3 }, t: 10, warmth: 25,
      eff: '可以躺下休息，也能坐在床上阅读。床底抽屉收着书和常用物品。', line: '终于有个能躺下的地方了。' },
    { id: 'lamp', name: '一盏暖灯', cost: { wire: 3, scrap: 1 }, t: 10, warmth: 25,
      eff: '灯串点亮，车内更温暖。', line: '灯亮起来的那一刻，好像没那么怕了。' },
    { id: 'garden', name: '车顶小菜园', cost: { wood: 5 }, t: 12, warmth: 30,
      eff: '用种子播种，浇水后能反复收获生菜。', line: '箱子做好了。先撒一把种子。' },
    { id: 'barrel', name: '雨水收集桶', cost: { scrap: 3, cloth: 2 }, t: 10, warmth: 20,
      eff: '下雨时收集原水，留给菜园或净水器。', line: '下雨天，也不全是坏事。' },
    { id: 'table', name: '折叠餐桌', cost: { wood: 3, hardware: 2 }, t: 3, warmth: 8, category: 'cabin',
      eff: '在车里坐下来吃饭、读书。', line: '总算有个地方能安静读几页。' },
    { id: 'cabinet', name: '储物柜', cost: { wood: 3, hardware: 1 }, t: 3, warmth: 5, category: 'cabin',
      eff: '存放罐头、种子和建造材料。', line: '每件东西都有自己的位置了。' },
    { id: 'fridge', name: '车载冰箱', cost: { scrap: 3, wire: 2, cooler: 1 }, t: 4, warmth: 5, category: 'cabin',
      eff: '生菜和热餐自动放入冰箱，避免五天后变质。', line: '把新鲜的都放进冰箱，能多留一阵了。' },
    { id: 'wardrobe', name: '衣柜', cost: { wood: 3, cloth: 2, hardware: 2 }, t: 4, warmth: 5, category: 'cabin',
      eff: '打开柜门，可以换上干衣。换下来的衣服放进待洗篮。', line: '叠好的衣服终于有地方收了。' },
    { id: 'stove', name: '简易灶台', cost: { scrap: 2, wire: 2 }, t: 3, warmth: 8, category: 'cabin',
      eff: '停车后用存粮或生菜做热餐。', line: '等会儿应该能吃上热的了。' },
    { id: 'purifier', name: '简易净水器', cost: { wood: 2, wire: 1, cloth: 2 }, t: 7, warmth: 5, category: 'cabin',
      eff: '每批用 2 份雨水和 1 份布料处理出 2 份净水。', line: '下次下雨，咱们就能存点喝的水。' },
    { id: 'shower', name: '淋浴隔间', cost: { scrap: 2, cloth: 2, plumbing: 1 }, t: 4, warmth: 8, category: 'cabin',
      eff: '淋浴如厕一体的小卫生间：拉上帘子在里面脱衣洗澡，消耗 1 份净水；也能在洗衣盆洗衣。用过的水流入车底污水箱。', line: '拉上帘子，外面就安静了一点。' },
    { id: 'toilet', name: '车载马桶', cost: { scrap: 2, cloth: 1 }, t: 5, warmth: 4, category: 'cabin',
      eff: '装在淋浴间里，淋浴如厕一体，拉上帘子就能用。废水流入车底污水箱，停车后可以清理。', line: '夜里再也不用摸黑下车了。' },
    { id: 'dryrack', name: '车顶晾衣架', cost: { wood: 2, wire: 1 }, t: 4, warmth: 4, category: 'cabin',
      eff: '雨停时把湿衣挂上去。晾干后取回，就能换上。', line: '等雨停，就把洗好的衣服晾出去。' },
    { id: 'battery', name: '生活蓄电池', cost: { scrap: 2, wire: 1, batteryCell: 1 }, t: 5, warmth: 3, category: 'cabin',
      eff: '开车时自动充电，停车后可以给空调供电。', line: '跑一段路，今晚就有电用了。' },
    { id: 'ac', name: '车载冷暖空调', cost: { scrap: 2, wire: 2, acCore: 1 }, t: 6, warmth: 5, category: 'cabin',
      eff: '由生活蓄电池供电。寒夜开暖风防失温，闷热夜开冷风睡得更好。', line: '今晚能睡得舒坦些了。' },
    { id: 'screen', name: '卷轴投影幕', cost: { cloth: 3, hardware: 1, wire: 1 }, t: 5, warmth: 5, category: 'cabin',
      eff: '停车后可以放映公路短片。幕布从车顶降下，收起后卷回顶梁。', line: '找个晚上，看看沿路的风景。' },
    ...Object.values(BOW_MOUNTS).map(({ id, side }) => ({
      id, name: `${side}自动弩`, cost: { wood: 2, scrap: 2 }, t: 3, warmth: 0,
      eff: `自动射杀从${side}靠近的僵尸，消耗共用弩箭。`, line: `${side}有动静时，这具弩会自动开火。`,
    })),
  ];
  const POWER = {
    capacity: 6, installedCharge: 3, driveSecondsPerUnit: 24, nightCost: 2, coolRest: 4, projectionCost: 1,
    labels: { off: '关机', heat: '暖风', cool: '冷风' },
  };

  const PRODUCTION = {
    purify: { name: '净化雨水', needs: 'purifier', cost: { rain: 2, cloth: 1 }, out: { water: 2 }, duration: 3.1 },
    cook: { name: '罐头热餐', needs: 'stove', cost: { food: 1, water: 1, wood: 1 }, out: { meal: 1 }, duration: 2.9, parked: true },
    cookVeg: { name: '青菜热餐', needs: 'stove', cost: { veg: 1, water: 1, wood: 1 }, out: { meal: 1 }, duration: 2.9, parked: true },
  };
  const CLOTHES = {
    first: 'jacket',
    quilt: { name: '保暖棉衣', color: '#c4553f', shade: '#8a3528' },   // warm red, so it never reads as the blue work clothes underneath
    base: { name: '打底衣', color: '#cbb79b', shade: '#9d8b72' },
    items: {
      jacket: { name: '旅行夹克', color: '#b38255', shade: '#81573d' },
      work: { name: '蓝色工装', color: '#6695a5', shade: '#42667a' },
    },
    labels: { clean: '干衣', dirty: '待洗', wet: '洗好待晾', hanging: '晾晒中', dry: '已晾干' },
    drySeconds: 14,
    // 洗澡: hang the clean change on the hook, step in and draw the curtain, undress behind it (clothes over the rail),
    // water, dry and dress in the clean set, open the curtain; the worn clothes then go into the basin
    shower: { undress: 0.2, waterOn: 0.34, waterOff: 0.74, dressed: 0.86 },
  };
  const NIGHT = { food: 1, water: 1, warmMeal: 8, shortfall: 6 };
  const CAMP_SUPPLIES = [
    { id: 'campRepair', name: '营地检修棚', short: '检修棚', when: '第一晚至次日清晨',
      loot: { wire: 1, scrap: 1, wood: 2, cloth: 2 } },
    { id: 'campMaintenance', name: '公路养护棚', short: '养护棚', when: '第二晚', coatReserve: true,
      loot: { wood: 3, scrap: 2, wire: 1, cloth: 2, hardware: 1, plumbing: 1, batteryCell: 1 } },
    { id: 'campRanger', name: '山脚护林站', short: '护林站', when: '第三晚', coatReserve: true,
      loot: { wood: 3, cloth: 2, seed: 2, hardware: 1, gunpart: 1 } },
    { id: 'campPass', name: '山口观景台', short: '观景台', when: '第四晚', coatReserve: true,
      loot: { scrap: 2, wire: 1, cloth: 2, plumbing: 1, cooler: 1, acCore: 1 } },
    { id: 'campLake', name: '湖畔钓鱼小屋', short: '钓鱼屋', when: '第五晚', coatReserve: true,
      loot: { wood: 2, cloth: 2, water: 3, food: 2, bowpart: 1 } },
    { id: 'campTown', name: '小镇消防站', short: '消防站', when: '第六晚',
      loot: { scrap: 3, wire: 2, cloth: 1, hardware: 1, plumbing: 1, medkit: 1 } },
    { id: 'campBridgeHead', name: '桥头工棚', short: '桥头工棚', when: '第七晚',
      loot: { water: 2, wood: 2, scrap: 2, wire: 1, food: 1, smgpart: 1 } },
    { id: 'campFloodgate', name: '水闸值班房', short: '值班房', when: '第八晚',
      loot: { water: 2, food: 2, wood: 1, scrap: 2 } },
    { id: 'campBeacon', name: '海堤信号亭', short: '信号亭', when: '第九晚',
      loot: { scrap: 1, wire: 1, wood: 2, water: 2, acCore: 1 } },
    { id: 'campHarbor', name: '港湾接应站', short: '接应站', when: '第十晚',
      loot: { food: 2, water: 2, cloth: 1 } },
  ];

  const RULES = {
    budget: 180,         // 准备时间（分钟）
    fuelNeed: 12,        // 出发燃油
    growSeconds: 18,     // 浇水后成熟（试玩加速）
    harvestVeg: 2,
    rainGain: 4,
    lockdownClock: 20 * 60, // 20:00 封城
    fuelBurn: 0.11,      // 全速行驶每秒耗油（升）；停车不耗油
    dayTwoFuel: 5,      // 清晨的最低短途备油（升）
    nextDayFuel: 12,     // 结尾提示：明天上路需要的燃油
    tideWindowBonus: 8,  // 海堤信标接通后，港湾派人接应，多出的搜刮秒数
  };

  /* M1 第一次停车 (doc §9.6): one roadside station with a quick and a deep search.
     Time here is real seconds on the shared road clock; pausing stops everything. */
  const SITES = {
    roadGas: {
      id: 'roadGas', name: '国道服务站', short: '服务站',
      desc: '路边废弃的加油站。油泵里也许还剩一点油，值班室被木板封着。',
      safeSeconds: 30,   // 发现响声后，尸群靠近所需的秒数
      hordeSpeed: 58,    // 停车时尸群逼近的速度（世界单位/秒）
      catchGap: 300,     // 尸群到这个距离就算追上车
      warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'pump', name: '油泵', kind: '快速', dur: 6, loot: { fuel: 10 },
          desc: '就在车边，把油泵里剩下的油抽出来。' },
        { id: 'office', name: '值班室', kind: '深入', noisy: true, dur: 12, loot: { scrap: 2, wire: 1, food: 2, radio: 1, plumbing: 1 },
          desc: '工具柜里有电线、废铁和淋浴配件，值班桌上还有罐头和旧收音机。' },
      ],
      radioWarmth: 10,
    },
    roadMarket: {
      id: 'roadMarket', name: '半淹的路边超市', short: '路边超市',
      desc: '洪水漫过了卖场地面，入口货架和装卸区还能进去，后仓货架上还留着一些备品。',
      safeSeconds: 33, hordeSpeed: 64, catchGap: 300, warnSeconds: 17, dangerSeconds: 8,
      spots: [
        { id: 'shelves', name: '入口补给架', kind: '快速', dur: 5, loot: { water: 3, food: 2 },
          desc: '门边还剩瓶装水和罐头。' },
        { id: 'supply', name: '后仓备品架', kind: '深入', dur: 10, loot: { seed: 2, cloth: 2, wood: 2, cooler: 1, acCore: 1 },
          desc: '后仓有种子、木板、布料和冰柜备件。备品架下层放着一套空调机组。' },
        { id: 'loading', name: '装卸区油桶', kind: '绕行', noisy: true, dur: 8, loot: { fuel: 8, scrap: 1, wire: 1 },
          desc: '在装卸口抽油，再从工具箱带走一点电线和废铁。' },
      ],
    },
    // 第二章 · 翻过山口
    roadToll: {
      id: 'roadToll', name: '高速收费站', short: '收费站',
      desc: '收费亭的窗还开着，旁边停着一辆没人的警车，路肩上趴着一辆油罐车。',
      safeSeconds: 32, hordeSpeed: 66, catchGap: 300, warnSeconds: 17, dangerSeconds: 8,
      spots: [
        { id: 'booth', name: '收费亭', kind: '快速', dur: 5, loot: { water: 2, food: 2 },
          desc: '值班的人走得急，桌上还有水和干粮。' },
        { id: 'patrol', name: '警车后备箱', kind: '深入', noisy: true, dur: 11, loot: { gunpart: 1, scrap: 2, wire: 1 },
          desc: '后备箱里有一只上锁的铁箱，里面可能有枪械零件。' },
        { id: 'tanker', name: '油罐车', kind: '绕行', dur: 8, loot: { fuel: 12 },
          desc: '罐里还有不少油，接上软管慢慢抽。' },
      ],
    },
    roadLumber: {
      id: 'roadLumber', name: '山间林场', short: '林场',
      desc: '锯木棚里堆着木料，护林员的小屋亮着一扇窗，后面有一台柴油发电机。',
      safeSeconds: 30, hordeSpeed: 70, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'sawmill', name: '锯木棚', kind: '快速', dur: 6, loot: { wood: 4, hardware: 1 },
          desc: '刚锯好的木板和一盒合页螺丝。' },
        { id: 'cabin', name: '护林员小屋', kind: '深入', dur: 10, loot: { food: 2, water: 2, cloth: 2, gunpart: 1 },
          desc: '柜子里有口粮、毯子，枪架下面掉着一个零件。' },
        { id: 'generator', name: '柴油发电机', kind: '绕行', noisy: true, dur: 8, loot: { fuel: 10, wire: 2, batteryCell: 1 },
          desc: '抽出发电机里剩下的柴油，再拿走旁边的电线和备用电芯。' },
      ],
    },
    // 第三章 · 湖边小镇
    roadDock: {
      id: 'roadDock', name: '湖边码头', short: '码头',
      desc: '湖边一排木栈道：鱼摊、架在水上的船屋，栈桥尽头还有一台给小船加油的油泵。',
      safeSeconds: 31, hordeSpeed: 70, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'fishstall', name: '鱼摊冰柜', kind: '快速', dur: 5, loot: { food: 3, water: 1 },
          desc: '冰柜早就不冷了，但罐头和瓶装水还在。' },
        { id: 'boathouse', name: '船屋', kind: '深入', dur: 11, loot: { bowpart: 1, cloth: 2, wood: 2 },
          desc: '船屋里有人留下的猎弩部件。角落里好像有什么在动。' },
        { id: 'fuel', name: '栈桥油泵', kind: '绕行', dur: 8, loot: { fuel: 12 },
          desc: '给小船加油的油泵，里面还剩不少。' },
      ],
    },
    roadClinic: {
      id: 'roadClinic', name: '小镇诊所', short: '诊所',
      desc: '小镇路口的两层诊所，药房窗口开着，后面锅炉房里还有一罐柴油。',
      safeSeconds: 30, hordeSpeed: 74, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'pharmacy', name: '药房', kind: '快速', dur: 5, loot: { medkit: 2, water: 2, cloth: 1 },
          desc: '柜台后面还剩两盒急救药品，有纯净水和纱布。' },
        { id: 'ward', name: '病房', kind: '深入', dur: 10, loot: { medkit: 1, cloth: 2, plumbing: 1, bowpart: 1, food: 1 },
          desc: '护士站抽屉里有一盒急救药品，储物箱里有毯子、淋浴软管，箱底压着一个弩的部件。' },
        { id: 'boiler', name: '锅炉房', kind: '绕行', noisy: true, dur: 8, loot: { fuel: 10, wire: 2, scrap: 1 },
          desc: '锅炉旁的柴油罐还没空，架子上有电线和废铁。' },
      ],
    },
    roadCheckpoint: {
      id: 'roadCheckpoint', name: '桥头检查站', short: '检查站',
      desc: '横杆还拦着路。旁边有应急物资车、检修柜和一只备用油桶。',
      safeSeconds: 32, hordeSpeed: 73, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'bridgeRelief', name: '应急物资车', kind: '快速', dur: 5, loot: { water: 2, food: 2 } },
        { id: 'bridgeParts', name: '护栏检修柜', kind: '建材', dur: 10, loot: { wood: 2, scrap: 2, wire: 1, smgpart: 1 } },
        { id: 'bridgeReserve', name: '备用油桶', kind: '绕行', noisy: true, dur: 8, loot: { fuel: 10 } },
      ],
    },
    roadBridge: {
      id: 'roadBridge', name: '断桥引道', short: '断桥',
      desc: '桥面缺了一截。得从桥下的检修道绕过去，沿引道还能找到上一班巡检员留下的物资。',
      safeSeconds: 29, hordeSpeed: 76, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'bridgeCache', name: '巡检补给箱', kind: '快速', dur: 5, loot: { water: 2, food: 2 } },
        { id: 'bridgeLocker', name: '护堤工具柜', kind: '建材', dur: 10, loot: { wood: 2, scrap: 2, cloth: 1, smgpart: 1 } },
        { id: 'bridgeDiesel', name: '闸机储油桶', kind: '绕行', noisy: true, dur: 8, loot: { fuel: 9, wire: 1 } },
      ],
    },
    roadLighthouse: {
      id: 'roadLighthouse', name: '海崖灯塔', short: '海崖灯塔',
      desc: '海崖上的老灯塔熄了，巡灯人把补给和备件留在了门外。',
      safeSeconds: 31, hordeSpeed: 73, catchGap: 300, warnSeconds: 16, dangerSeconds: 8,
      spots: [
        { id: 'lightRations', name: '巡灯员补给箱', kind: '食水', dur: 5, loot: { food: 2, water: 2 } },
        { id: 'lightParts', name: '灯塔备件柜', kind: '建材', dur: 10, loot: { scrap: 2, wire: 2, batteryCell: 1 } },
        { id: 'lightDiesel', name: '电机旁的油桶', kind: '燃油', noisy: true, dur: 8, loot: { fuel: 9 } },
      ],
    },
    roadSeawall: {
      id: 'roadSeawall', name: '退潮装卸点', short: '退潮装卸点',
      desc: '退过潮的装卸区连着港湾。码头的人在外面留了食水和来年能播的种子。',
      safeSeconds: 27, hordeSpeed: 74, catchGap: 300, warnSeconds: 15, dangerSeconds: 8,
      spots: [
        { id: 'tideRations', name: '防潮补给箱', kind: '食水', dur: 5, loot: { food: 2, water: 3 } },
        { id: 'tideSeeds', name: '封好的种子箱', kind: '种子', dur: 9, loot: { seed: 2, cloth: 2 } },
        { id: 'tideDiesel', name: '码头储油桶', kind: '燃油', noisy: true, dur: 8, loot: { fuel: 8 } },
      ],
    },
  };

  /* 章节 (doc §32): a chapter is a run of days; each day drives past one roadside site and ends at one
     camp. Days are numbered across chapters (st.day), and everything on the bus carries over. */
  const CHAPTERS = [
    { id: 1, name: '第一章', title: '逃离小镇', days: [
      { site: 'roadGas', camp: 'campRepair', icon: 'gas', intro: '路边有一座加油站，看起来没人。' },
      { site: 'roadMarket', camp: 'campMaintenance', icon: 'store', intro: '有三处补给，先想想车上缺什么。', plan: true,
        go: '继续往西，沿途留意能补给的地方。', night: ['第二晚，停在公路尽头。', '公路养护棚里还有建材，可以补装家具和设备。'] },
    ] },
    { id: 2, name: '第二章', title: '翻过山口',
      teaser: '高速收费站和山间林场。路边也会有僵尸闯进来；凑齐枪械零件，在营地造一把手枪。',
      opening: '收费站的警车里也许有枪械零件。凑齐两个，就能在营地造一把手枪。',
      days: [
        { site: 'roadToll', camp: 'campRanger', icon: 'fuel', intro: '收费站边停着一辆警车和一辆油罐车。', freezing: true, ambush: 0.6, ambushDanger: 0.5, tough: 0.3,
          go: '沿山路前往护林站。途中的收费站可以停车。', night: ['第三晚，停在山脚的护林站。', '护林站里有木料和布，也许还有枪械零件。'] },
        { site: 'roadLumber', camp: 'campPass', icon: 'wood', intro: '林场里有锯木棚、护林员小屋和一台柴油发电机。', freezing: true, ambush: 0.75, ambushDanger: 0.7, tough: 0.5,
          go: '山路越来越窄，林场出口通向观景台。', night: ['第四晚，翻过了山口。', '山下就是湖边小镇。'] },
      ] },
    { id: 3, name: '第三章', title: '湖边小镇',
      teaser: '湖边码头和小镇诊所。船屋里有一只等人来救的小狗；凑齐弩的部件，造一把没有声音的猎弩。',
      opening: '码头的船屋里好像有动静。去看看，也许有谁在等人来救。',
      days: [
        { site: 'roadDock', camp: 'campLake', icon: 'water', intro: '湖边有鱼摊、船屋和栈桥油泵。船屋里传来几声狗叫。', freezing: true, ambush: 0.65, ambushDanger: 0.65, tough: 0.4,
          go: '顺着湖岸走，码头前面有间钓鱼小屋。', night: ['第五晚，停在湖边的钓鱼小屋旁。', '小屋里有渔具、毯子，还有一个弩的部件。'] },
        { site: 'roadClinic', camp: 'campTown', icon: 'store', intro: '诊所的药房、病房和锅炉房都还能进去。', hot: true, ambush: 0.8, ambushDanger: 0.8, tough: 0.55,
          go: '穿过小镇，消防站可以过夜。', night: ['第六晚，停在小镇消防站。', '远处的大桥上亮着军用探照灯。'] },
      ] },
    { id: 4, name: '第四章', title: '大桥封锁线',
      teaser: '检查站和断桥之间，有人用手电发出求救信号。可以留在桥头接应，也可以继续走。',
      opening: '桥口设了封锁线。先备好净水和弩箭，桥另一头还亮着一盏灯。',
      days: [
        { site: 'roadCheckpoint', camp: 'campBridgeHead', icon: 'wrench', nightEvent: 'rescue', ambush: 0.7, ambushDanger: 0.8, tough: 0.55,
          intro: '检查站旁停着一辆应急物资车。', go: '沿着桥头的路标往前，先找能停车的位置。',
          night: ['桥那头闪了三下。', '有人在工棚附近发求救信号。准备妥当后，可以接应他。'] },
        { site: 'roadBridge', camp: 'campFloodgate', icon: 'wheel', nightEvent: 'gate', ambush: 0.8, ambushDanger: 0.85, tough: 0.6,
          intro: '正桥断了，得绕水闸检修道。', go: '往引道走，今晚从水闸绕过断桥。',
          night: ['水闸就在前面。', '趁关闸前补好物资，守到闸门打开就能过去。'] },
      ],
    },
    { id: 5, name: '第五章', title: '海边安全区', coast: true,
      teaser: '过闸就是海。港湾只在退潮时放行，入夜后先想办法送出信号。',
      opening: '海堤的信标坏了。灯塔有备件，老孟也懂这套老线路。',
      days: [
        { site: 'roadLighthouse', camp: 'campBeacon', icon: 'lamp', nightEvent: 'signal', hot: true,
          intro: '灯塔门外留着干粮、备件和一桶油。', go: '沿海崖走，灯塔前面有座信号亭。',
          night: ['海对岸回了两下灯。', '港湾在听。清点手里的备件，再联系他们。'] },
        { site: 'roadSeawall', camp: 'campHarbor', icon: 'house', nightEvent: 'arrival',
          intro: '下了海堤就是港口，装卸点还有几箱物资。', go: '趁退潮开过海堤，沿路找接应的人。',
          night: ['海湾里亮着灯。', '港口有人在等余温号。准备好今晚的食水，就能进去。'] },
      ],
    },
  ];
  const DAYS = CHAPTERS.flatMap((c) => c.days.map((d, i) => Object.assign({ chapter: c, first: i === 0, last: i === c.days.length - 1 }, d)));
  const dayDef = (n) => DAYS[n - 1] || null;

  /* weapons made at the camp workbench (doc §32); the bat is carried from the start */
  const WEAPONS = {
    bat: { name: '棒球棒', desc: '点一下僵尸，冲过去一棒打飞。' },
    pistol: { name: '手枪', chapter: 2, cost: { gunpart: 2, scrap: 2, wire: 1 }, desc: '站在原地一枪打退僵尸，不用跑过去。',
      where: '枪械零件在收费站的警车、山脚护林站和林场小屋里能找到。' },
    crossbow: { name: '猎弩', chapter: 3, cost: { bowpart: 2, wood: 2, wire: 1 }, desc: '没有声音，一箭打退大块头；停靠点被僵尸闯进来的机会减半。',
      where: '弩的部件在码头船屋、湖畔钓鱼小屋和诊所病房里能找到。', quiet: 0.5 },
    smg: { name: '冲锋枪', chapter: 4, cost: { smgpart: 2, scrap: 3, wire: 2 }, desc: '夜里守车时，扑向车头的僵尸会被自动连射打退；路边一梭子就能扫退大块头。',
      where: '枪机在桥头检查站的检修柜、桥头工棚和断桥工具柜里能找到。' },
  };
  // the workbench offers the best weapon this chapter allows that the bus doesn't have yet
  const WEAPON_ORDER = ['bat', 'pistol', 'crossbow', 'smg'];
  const nextWeapon = (chapter, have) => {
    const ids = WEAPON_ORDER.filter((id) => WEAPONS[id].chapter && WEAPONS[id].chapter <= chapter);
    const best = ids[ids.length - 1];
    return best && WEAPON_ORDER.indexOf(best) > WEAPON_ORDER.indexOf(have) ? best : null;
  };

  const BROADCAST = [
    { min: 120, tag: '应急广播', alert: false,
      text: '局部地区出现感染病例。交通部门预计三小时后实施全面封锁，请居民携带必需品尽快撤离……' },
    { min: 60, tag: '应急广播', alert: false,
      text: '城区多处供电中断，请勿靠近人群聚集区域。撤离车辆请沿国道向西行驶……滋……' },
    { min: 0, tag: '紧急通知', alert: true,
      text: '封锁即将开始！所有车辆立即驶离城区——重复，立即驶离城区——' },
  ];

  /* ---------------- icons ---------------- */
  const O = 'stroke="#3d2c1f" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"';
  const svg = (inner, vb = '0 0 32 32') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${inner}</svg>`;

  const ICON = {
    medkit: svg(`<g ${O}><rect x="4" y="9" width="24" height="17" rx="3" fill="#f1ece0"/><path d="M12 9V6.5a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 20 6.5V9" fill="none"/></g><path d="M14 12.5h4v3.5h3.5v4H18v3.5h-4V20h-3.5v-4H14z" fill="#d2483a"/>`),
    wood: svg(`<g ${O}><rect x="3.5" y="8" width="25" height="7.5" rx="1.6" fill="#dcaa6c" transform="rotate(-9 16 11.75)"/><rect x="3.5" y="16.5" width="25" height="7.5" rx="1.6" fill="#c38a4c" transform="rotate(6 16 20.25)"/></g><g stroke="#8a5a2e" stroke-width="1" stroke-linecap="round" fill="none" opacity=".7"><path d="M8 11.6c3-.6 6-1.1 9-1.4"/><path d="M9 20.4c4 .3 7 .6 11 1.1"/><circle cx="22.5" cy="9.6" r="1"/></g>`),
    scrap: svg(`<g ${O}><path d="M5 21.5 9.5 9l14-2.5 3.5 11.5-12 7z" fill="#a7b2b8"/><path d="M9.5 9l3 9.5 14.5-.5" fill="none"/><path d="M12.5 18.5 15 25" fill="none"/></g><g fill="#3d2c1f"><circle cx="12" cy="12" r="1.1"/><circle cx="21.5" cy="10.5" r="1.1"/><circle cx="20" cy="21" r="1.1"/></g><path d="M18 13.5l3 1.5" stroke="#c46a3a" stroke-width="2" stroke-linecap="round" opacity=".8"/>`),
    wire: svg(`<g fill="none" stroke-linecap="round"><ellipse cx="14" cy="16" rx="9" ry="10" stroke="#3d2c1f" stroke-width="5.5"/><ellipse cx="14" cy="16" rx="9" ry="10" stroke="#e0603c" stroke-width="3"/><ellipse cx="14" cy="16" rx="5" ry="6" stroke="#3d2c1f" stroke-width="4.5"/><ellipse cx="14" cy="16" rx="5" ry="6" stroke="#f08150" stroke-width="2.2"/><path d="M22.5 19.5c2.5 1 4 3 4.5 6" stroke="#3d2c1f" stroke-width="4"/><path d="M22.5 19.5c2.5 1 4 3 4.5 6" stroke="#e0603c" stroke-width="2"/></g><circle cx="27" cy="26" r="1.6" fill="#e7b04a" stroke="#3d2c1f" stroke-width="1.2"/>`),
    cloth: svg(`<g ${O}><path d="M4.5 20.5h21a2.5 2.5 0 0 1 0 5h-21z" fill="#e59a80"/><path d="M5.5 14.5h20a2.5 2.5 0 0 1 0 5h-20z" fill="#f3e3c4"/><path d="M6.5 8.5h18a2.5 2.5 0 0 1 0 5h-18z" fill="#7fa9c0"/></g><g stroke="#3d2c1f" stroke-width="1" stroke-dasharray="1.6 1.6" opacity=".55"><path d="M8 11h14"/><path d="M8 23h15"/></g>`),
    seed: svg(`<g ${O}><path d="M7 5.5h18l-1 21H8z" fill="#f2e2bd"/><path d="M7 5.5h18v4H7z" fill="#d9b071"/></g><path d="M16 23v-7" stroke="#3d7a3e" stroke-width="1.8" stroke-linecap="round"/><path d="M16 17.5c-3.5 0-5-2-5-4.5 3 0 5 1.5 5 4.5zM16 16c0-3 2-4.8 5-4.8 0 2.8-2 4.8-5 4.8z" fill="#7cc06a" stroke="#3d2c1f" stroke-width="1.2" stroke-linejoin="round"/>`),
    water: svg(`<g ${O}><rect x="12" y="3.5" width="8" height="4" rx="1" fill="#3f7fb0"/><path d="M11 7.5h10l2 4v15a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 9 26.5v-15z" fill="#bfe3f4"/><path d="M9.5 16h13v7h-13z" fill="#63b0dc"/></g><path d="M12.5 12v12" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`),
    meal: svg(`<g ${O}><path d="M4 15h24c0 7-5 11-12 11S4 22 4 15z" fill="#b96c48"/><ellipse cx="16" cy="15" rx="12" ry="3.5" fill="#f2c379"/><path d="M11 11c-2-2 2-3 0-5m5 4c-2-2 2-3 0-5m5 6c-2-2 2-3 0-5" fill="none" stroke="#c59764"/></g>`),
    purifier: svg(`<g ${O}><rect x="5" y="7" width="22" height="20" rx="3" fill="#759285"/><rect x="8" y="14" width="6" height="10" rx="2" fill="#c69a63"/><rect x="18" y="14" width="6" height="10" rx="2" fill="#9ed4e6"/><path d="M11 10h10m-5 0v5" fill="none" stroke="#e9d8ae"/></g>`),
    food: svg(`<g ${O}><path d="M7 9.5v14c0 2 4 3.5 9 3.5s9-1.5 9-3.5v-14" fill="#b9c3c8"/><ellipse cx="16" cy="9.5" rx="9" ry="3.5" fill="#dde4e7"/><path d="M7 13.5c0 2 4 3.5 9 3.5s9-1.5 9-3.5v6c0 2-4 3.5-9 3.5s-9-1.5-9-3.5z" fill="#e2683f"/></g><path d="M12.5 19.5c1.2-1.7 3.5-1.9 5-.2" stroke="#fff3d6" stroke-width="1.5" fill="none" stroke-linecap="round"/>`),
    fuel: svg(`<g ${O}><path d="M8 9.5 13 5h10.5A2.5 2.5 0 0 1 26 7.5v18a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 8 25.5z" fill="#e0533d"/><path d="M13 5h5v4h-5z" fill="#3d2c1f"/><path d="M12 14.5l10 8M22 14.5l-10 8" fill="none" stroke="#a5321f" stroke-width="2"/></g><path d="M5 9.5l3-3" stroke="#3d2c1f" stroke-width="2.4" stroke-linecap="round"/>`),
    rain: svg(`<path d="M16 4c4.5 6 8 10 8 14.5a8 8 0 0 1-16 0C8 14 11.5 10 16 4z" fill="#8fcbed" stroke="#3d2c1f" stroke-width="1.5" stroke-linejoin="round"/><path d="M12.5 19c0 2.2 1.4 3.7 3.4 4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>`),
    hardware: svg(`<g ${O}><rect x="4" y="8" width="24" height="16" rx="2" fill="#cda66d"/><path d="M16 8v16" stroke-width="3"/><circle cx="10" cy="13" r="1.4" fill="#f1dbaf"/><circle cx="10" cy="19" r="1.4" fill="#f1dbaf"/><circle cx="22" cy="13" r="1.4" fill="#f1dbaf"/><circle cx="22" cy="19" r="1.4" fill="#f1dbaf"/></g>`),
    cooler: svg(`<g ${O}><path d="M9 9V6h9m5 4V6h4" fill="none" stroke-width="2.4"/><rect x="5" y="8" width="22" height="18" rx="4" fill="#729eaa"/></g><path d="M16 12v10m-4.3-7.5 8.6 5m0-5-8.6 5" stroke="#e2f4ef" stroke-width="1.6" stroke-linecap="round"/>`),
    plumbing: svg(`<g ${O}><path d="M23 10v10c0 7-14 7-14 0v-5" fill="none" stroke-width="5"/><path d="M23 10v10c0 7-14 7-14 0v-5" fill="none" stroke="#8da382" stroke-width="2.7"/><path d="M6 11h6v5H6zM19 7h8v5h-8z" fill="#bcc4b5"/><path d="M5 7h8v4H5z" fill="#cbad72"/></g>`),

    engine: svg(`<g ${O}><rect x="5" y="11" width="18" height="13" rx="2" fill="#8d9aa1"/><rect x="8" y="7" width="5" height="4" fill="#6b777d"/><rect x="15" y="7" width="5" height="4" fill="#6b777d"/><path d="M23 14h3v7h-3" fill="#6b777d"/></g><circle cx="14" cy="17.5" r="3.2" fill="#5a656b" stroke="#3d2c1f" stroke-width="1.3"/><path d="M19 27.5l7-7m-1.5-2.5a3 3 0 1 0 4 4" stroke="#e8893a" stroke-width="2.4" fill="none" stroke-linecap="round"/>`),
    bed: svg(`<g ${O}><path d="M3.5 12v14M28.5 17v9" fill="none" stroke-width="2.4"/><rect x="4" y="17" width="24" height="6" rx="1.2" fill="#c38a4c"/><rect x="5" y="13" width="22" height="5" rx="2.5" fill="#f5e6cc"/><path d="M11 12.5h16a2 2 0 0 1 2 2v3H11z" fill="#e4a33f"/><rect x="5.5" y="10" width="7" height="4.5" rx="2.2" fill="#fffaf0"/></g>`),
    lamp: svg(`<path d="M2 7c5 6 9 8 14 8s9-2 14-8" fill="none" stroke="#3d2c1f" stroke-width="1.6"/><g ${O}><path d="M7 11.5c-1.5 2.5-1.5 5 .5 6.5 2-1.5 2-4 .5-6.5z" fill="#ffd36e"/><path d="M16 15c-1.6 2.6-1.6 5.3.5 7 2.1-1.7 2.1-4.4.5-7z" fill="#ffc451"/><path d="M25 11.5c-1.5 2.5-1.5 5 .5 6.5 2-1.5 2-4 .5-6.5z" fill="#ffd36e"/></g><circle cx="16.4" cy="19.5" r="7" fill="#ffc451" opacity=".25"/>`),
    garden: svg(`<path d="M16 15v-6" stroke="#3d7a3e" stroke-width="1.8" stroke-linecap="round"/><path d="M16 11c-3.6 0-5.2-2-5.2-4.6 3.1 0 5.2 1.6 5.2 4.6zM16 9.5c0-3.1 2.1-4.9 5.2-4.9 0 2.9-2.1 4.9-5.2 4.9z" fill="#7cc06a" stroke="#3d2c1f" stroke-width="1.2" stroke-linejoin="round"/><g ${O}><path d="M4 15h24l-2 11H6z" fill="#c38a4c"/><path d="M5 15h22v3H5z" fill="#6b4a2f"/></g><path d="M8 21h16" stroke="#8a5a2e" stroke-width="1" opacity=".6"/>`),
    barrel: svg(`<g ${O}><path d="M3 8h26l-6 5H9z" fill="#e8dcc2"/><path d="M9 13h14l-1 14H10z" fill="#5c93b6"/></g><path d="M9.5 17h13M9.8 23h12.4" stroke="#33495a" stroke-width="1.8"/><path d="M16 15.5c1.5 2 2.3 3.3 2.3 4.4a2.3 2.3 0 0 1-4.6 0c0-1.1.8-2.4 2.3-4.4z" fill="#bfe3f4"/>`),
    table: svg(`<g ${O}><path d="M7 15 24 28m1-13L8 28" fill="none" stroke-width="2.6"/><rect x="3" y="12" width="26" height="5" rx="1.6" fill="#c28650"/><path d="M7 12V8l9-1v5z" fill="#6e9a91"/><path d="M21 7h5v5h-5zm5 .5h1a1.2 1.2 0 0 1 0 2.4h-1" fill="#ead6ad"/></g><path d="M6 13.5h20" stroke="#f0c68d" stroke-width="1.1" stroke-linecap="round"/>`),
    cabinet: svg(`<g ${O}><rect x="6" y="4" width="20" height="24" rx="2.2" fill="#bf8858"/><rect x="8.5" y="7" width="15" height="7" rx="1" fill="#88a99a"/><rect x="8.5" y="16" width="15" height="9" rx="1" fill="#74958a"/></g><path d="M14 11h4m-4 10h4" stroke="#f8deb0" stroke-width="1.7" stroke-linecap="round"/>`),
    quilt: svg(`<g ${O}><path d="m12 5-5 2-5 10 5 3 3-6-1 14h14l-1-14 3 6 5-3-5-10-5-2-4 3z" fill="#c4553f"/><path d="m12 5 4 3 4-3M16 8v19m-6-14h12m-12 5h12m-12 5h12" fill="none" stroke="#7c2f24" stroke-width="1.25"/></g>`),
    wardrobe: svg(`<g ${O}><rect x="5" y="4" width="22" height="24" rx="2" fill="#b68154"/><rect x="8" y="7" width="16" height="16.5" rx="0.8" fill="#e0b783"/><path d="M16 7v16.5M11 11h2m6 0h2m-10 3h2m6 0h2"/></g><path d="M13 18v2m6-2v2" stroke="#fff1cb" stroke-width="1.6" stroke-linecap="round"/>`),
    fridge: svg(`<g ${O}><rect x="7" y="3" width="18" height="25" rx="3" fill="#c9dfd4"/><rect x="10" y="6" width="12" height="17" rx="1.5" fill="#779a9e"/><path d="M12 19v-6l1.5-2v-2h3v2l1.5 2v6z" fill="#bce6ec"/></g><path d="M12 16h6m3-6v4" stroke="#edf7ec" stroke-width="1.2" stroke-linecap="round"/><path d="M14 25h4" stroke="#729082" stroke-width="1.5" stroke-linecap="round"/>`),
    stove: svg(`<g ${O}><rect x="5" y="18" width="22" height="9" rx="2" fill="#6f8a96"/><path d="M8 17c0-3 2-5 6-5s7 2 7 5zm4-5V9h4v3m5 4 5-3v3l-5 2" fill="#b95b4a"/><path d="M10 8c0-4 8-4 8 0" fill="none"/><circle cx="22.7" cy="22.5" r="1.8" fill="#efbb63"/></g>`),
    shower: svg(`<g ${O}><path d="M7 24V7h10l4 4" fill="none" stroke-width="2.2"/><path d="M17 14c-1-3 2-5 4-4l4 3-2 3z" fill="#b4c3bc"/><path d="M4.5 25h22l-2 3h-18z" fill="#8facaa"/></g><path d="M19 17.5 17 20m5-1.5-1.5 3m4.5-2.5-1 3" stroke="#71adc1" stroke-width="1.5" stroke-linecap="round"/>`),
    crossbow: svg(`<g ${O}><path d="M5 9Q16 17 27 9L23 14 16 18 9 14z" fill="#87a5a7"/><path d="M14 12h4v14h-4z" fill="#ce9863"/><path d="M5 9l11 10L27 9" fill="none" stroke-width="1.2"/></g><path d="M16 13V7" stroke="#eed9a9" stroke-width="1.7" stroke-linecap="round"/>`),
    toilet: svg(`<g ${O}><rect x="5" y="5" width="8" height="16" rx="2" fill="#719290"/><path d="M7 18h21c0 4-4 6-8 7l1 3H10l3-5c-3-1-5-3-6-5Z" fill="#c7d8ce"/><path d="M13 17h15v3H13z" fill="#eef0d9"/></g>`),
    dryrack: svg(`<g ${O}><path d="M5 26V8h22v18" fill="none" stroke-width="2.4"/><path d="M9 9h8l2 6-3 1-1-2v9h-5v-9l-1 2-3-1z" fill="#8eb6bf"/><path d="M20 10h5v12h-5z" fill="#e8c5a0"/></g>`),
    battery: svg(`<g ${O}><path d="M8 9V6h4v3m8 0V6h4v3" fill="#c3c4a4"/><rect x="4" y="9" width="24" height="17" rx="3" fill="#627d76"/><rect x="8" y="13" width="16" height="9" rx="2" fill="#d4ddbc"/></g><path d="M11 17.5h4m-2-2v4m5-2h3" stroke="#45615b" stroke-width="1.5" stroke-linecap="round"/>`),
    ac: svg(`<g ${O}><rect x="2.5" y="7" width="27" height="16" rx="3.5" fill="#dae2d8"/><path d="M5 17h22v3H5z" fill="#627c7f"/></g><path d="M10 25v3m6-3v3m6-3v3" stroke="#79aebd" stroke-width="1.6" stroke-linecap="round"/><circle cx="24" cy="12" r="1.4" fill="#76a58c"/>`),
    screen: svg(`<g ${O}><rect x="5" y="7" width="22" height="17" rx="2" fill="#f2e7c8"/><rect x="3" y="4" width="26" height="4" rx="2" fill="#8b9b8a"/><path d="M8 20l6-6 4 3 4-4 3 7z" fill="#7a9b92"/><path d="M5 25h22m-11 0v3" fill="none"/></g>`),
    hairdryer: svg(`<g ${O}><path d="M7 7h15a5 5 0 0 1 0 10h-5l-2 9h-5l1-9H7z" fill="#c47969"/><path d="M6 8H2v8h4m17-6v4m-9 13c0 3 4 2 6 2" fill="none"/></g>`),
    flashlight: svg(`<g ${O}><path d="M13 10h8v16a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3z" fill="#6f8d81"/><path d="M11 4h12v6l-2 3h-8l-2-3z" fill="#bbb895"/><path d="M16 17h2m-4-11h6" fill="none"/></g>`),
    book: svg(`<g ${O}><path d="M5 7l19 1v19L5 26z" fill="#81988b"/><path d="M9 5l18 1v18l-18 1z" fill="#e9d4af"/><path d="M12 10h11m-11 4h11m-11 4h8" fill="none" stroke="#8e795e"/></g>`),

    garage: svg(`<g ${O}><path d="M3 13 16 5l13 8v14H3z" fill="#8fa0a6"/><rect x="8" y="15" width="16" height="12" fill="#5d6c72"/></g><g stroke="#3d2c1f" stroke-width="1" opacity=".6"><path d="M8 18.5h16M8 22h16"/></g><path d="M19 9.5l4 4m-1-5.5a2.3 2.3 0 1 0 3 3" stroke="#f2973a" stroke-width="2" fill="none" stroke-linecap="round"/>`),
    store: svg(`<g ${O}><rect x="4" y="12" width="24" height="15" fill="#e9dcc0"/><path d="M3 7h26l-1.5 6H4.5z" fill="#3f9b8a"/><rect x="8" y="17" width="9" height="10" fill="#9fd0dd"/><rect x="19" y="17" width="6" height="6" fill="#9fd0dd"/></g><path d="M8.5 7l-1 6m6-6-.5 6m5.5-6 .5 6m5.5-6 1 6" stroke="#f6f0e2" stroke-width="1.6"/>`),
    gas: svg(`<g ${O}><rect x="7" y="7" width="13" height="20" rx="2" fill="#e0533d"/><rect x="9.5" y="10" width="8" height="6" rx="1" fill="#fff2dc"/><path d="M20 12h3a2 2 0 0 1 2 2v8a2 2 0 0 0 4 0v-9l-3-3" fill="none"/></g><path d="M11 13h5" stroke="#3d2c1f" stroke-width="1.2"/><rect x="5" y="26" width="17" height="2.5" rx="1" fill="#3d2c1f"/>`),
    nursery: svg(`<g ${O}><path d="M4 26V15a12 9 0 0 1 24 0v11z" fill="#cfe9e4" fill-opacity=".9"/><path d="M16 6v20M4 17h24" fill="none" opacity=".7"/></g><path d="M9 26c0-4 1.5-6 4-7m10 7c0-4-1.5-6-4-7" stroke="#4f9a57" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="10" cy="20" r="2.2" fill="#f28fa0" stroke="#3d2c1f" stroke-width="1"/><circle cx="22" cy="20" r="2.2" fill="#ffd36e" stroke="#3d2c1f" stroke-width="1"/>`),

    hammer: svg(`<path d="M17.5 12.5 6 24a2.1 2.1 0 0 0 3 3L20.5 15.5" fill="#c38a4c" stroke="#3d2c1f" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 9.5l6-5 4 1.5 5 5-2 2-3-2-3.5 3.5L15 10.5z" fill="#8d9aa1" stroke="#3d2c1f" stroke-width="1.6" stroke-linejoin="round"/>`),
    wheel: svg(`<circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="3.2"/><circle cx="16" cy="16" r="3.4" fill="currentColor"/><path d="M16 4.5v8M16 19.5v8M5 16h7.5M19.5 16H27" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`),
    pause: svg(`<rect x="8" y="6" width="5" height="20" rx="1.5" fill="currentColor"/><rect x="19" y="6" width="5" height="20" rx="1.5" fill="currentColor"/>`),
    close: svg(`<path d="M8 8l16 16M24 8 8 24" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`),
    check: svg(`<path d="M6 16.5l6.5 6.5L26 9" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`),
    clock: svg(`<path d="M16 6.5V16l6 3.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="2.8"/>`),
    heart: svg(`<path d="M16 27S4 19.6 4 11.8A6.3 6.3 0 0 1 16 9a6.3 6.3 0 0 1 12 2.8C28 19.6 16 27 16 27z" fill="currentColor"/>`),
    speaker: svg(`<path d="M4 12h5l7-6v20l-7-6H4z" fill="currentColor"/><path class="w1" d="M20 11.5a6 6 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path class="w2" d="M23.5 8a11 11 0 0 1 0 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>`),
    zombie: svg(`<circle cx="16" cy="16" r="13" fill="#2a1e22" stroke="#e9604b" stroke-width="2"/><path d="M10 13.5l4 1.5M22 13.5 18 15" stroke="#d8f07a" stroke-width="2.4" stroke-linecap="round"/><path d="M11 21.5c2-1.5 8-1.5 10 0" stroke="#d8f07a" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".7"/>`),
    bus: svg(`<rect x="2.5" y="8" width="27" height="14" rx="4" fill="#4f8f95" stroke="#fff4e0" stroke-width="1.6"/><rect x="5" y="10.5" width="16" height="5" rx="1" fill="#ffd58c"/><rect x="23" y="10.5" width="4.5" height="6" rx="1" fill="#cfe9f2"/><circle cx="9" cy="23" r="3" fill="#1d2329" stroke="#fff4e0" stroke-width="1.4"/><circle cx="23" cy="23" r="3" fill="#1d2329" stroke="#fff4e0" stroke-width="1.4"/>`),
    sprout: svg(`<path d="M16 28V16" stroke="#3d7a3e" stroke-width="2.2" stroke-linecap="round"/><path d="M16 18c-5 0-7.5-3-7.5-6.8 4.4 0 7.5 2.4 7.5 6.8zM16 16c0-4.4 3-7 7.5-7 0 4.1-3 7-7.5 7z" fill="#7cc06a" stroke="#3d2c1f" stroke-width="1.3" stroke-linejoin="round"/>`),
    rotate: svg(`<rect x="9" y="3" width="14" height="26" rx="3" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="16" cy="25" r="1.4" fill="currentColor"/>`),
    pin: svg(`<path d="M16 39C16 39 3 24 3 14.5a13 13 0 0 1 26 0C29 24 16 39 16 39z" fill="#ea7c2f" stroke="#2f4b49" stroke-width="2"/><circle cx="16" cy="14.5" r="5.5" fill="#fff4e0"/>`, '0 0 32 40'),
    radio: svg(`<g ${O}><rect x="3" y="9" width="34" height="21" rx="4" fill="#d9a466"/><rect x="6.5" y="12.5" width="15" height="14" rx="2" fill="#7a5a3a"/><circle cx="29" cy="16" r="3.2" fill="#f3e3c4"/><circle cx="29" cy="24.5" r="2.2" fill="#f3e3c4"/></g><path d="M9 9 14 3.5" stroke="#3d2c1f" stroke-width="1.6" stroke-linecap="round"/><g stroke="#5b3f25" stroke-width="1.2" opacity=".8"><path d="M8.5 16h11M8.5 19.5h11M8.5 23h11"/></g>`, '0 0 40 32'),
    mega: svg(`<path d="M4 13h5l13-7v20L9 19H4z" fill="currentColor"/><path d="M8 19.5l2 6.5h4l-1.5-6" fill="currentColor"/><path d="M25.5 12a5 5 0 0 1 0 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`),
    house: svg(`<path d="M4 15 16 5l12 10v12H4z" fill="#e0603c" stroke="#3d2c1f" stroke-width="1.6" stroke-linejoin="round"/><rect x="13" y="18" width="6" height="9" fill="#fff3dc" stroke="#3d2c1f" stroke-width="1.3"/>`),
    wrench: svg(`<path d="M6 26 18.5 13.5" stroke="#36605c" stroke-width="4.2" stroke-linecap="round"/><path d="M17 15a6.5 6.5 0 0 1 8.2-9.4l-4.2 4.2 1.4 3.6 3.6 1.4 4.2-4.2A6.5 6.5 0 0 1 21 19" fill="#36605c"/>`),
    timer: svg(`<circle cx="16" cy="17" r="11" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 11v6.5l4 2.5M13 3.5h6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`),
    stack: svg(`<path d="M16 5 4 11l12 6 12-6zM4 16l12 6 12-6M4 21l12 6 12-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>`),
    lettuce: svg(`<path d="M16 27c-7 0-11-4-11-9 0-3 2-5 4-6-1-4 3-7 7-6 4-1 8 2 7 6 2 1 4 3 4 6 0 5-4 9-11 9z" fill="#8fcf6a" stroke="#3d2c1f" stroke-width="1.5" stroke-linejoin="round"/><path d="M16 26V14m0 4-4-3m4 6 4-3" stroke="#4f8c45" stroke-width="1.5" fill="none" stroke-linecap="round"/>`),
  };
  ICON.veg = ICON.lettuce;
  ICON.batteryCell = ICON.battery;
  ICON.acCore = ICON.ac;
  for (const { id } of Object.values(BOW_MOUNTS)) ICON[id] = ICON.crossbow;
  /* shop / monetisation glyphs — stand-ins until the Codex shop sheet (art/prompts/shop_items) is cut */
  ICON.m_spark = svg(`<g ${O}><rect x="8" y="14" width="16" height="13" rx="3" fill="#b9864f"/><path d="M8 17.5h16" fill="none"/></g><path d="M16 4.5c3.8 3.6 5.2 6.4 5.2 8.8a5.2 5.2 0 0 1-10.4 0c0-1.8.9-3.3 2.3-4.6.2 1.6 1 2.6 2.1 3 .2-2.6.4-4.6.8-7.2z" fill="#f7a23a" stroke="#3d2c1f" stroke-width="1.4" stroke-linejoin="round"/><path d="M16 9.5c1.6 1.8 2.3 3.3 2.3 4.4a2.3 2.3 0 0 1-4.6 0c0-1.3.9-2.6 2.3-4.4z" fill="#ffe08a"/>`);
  ICON.m_sparks_s = svg(`<g ${O}><path d="M7 15c0-3 4-4.5 9-4.5s9 1.5 9 4.5l-1.5 10.5a3 3 0 0 1-3 2.5h-9a3 3 0 0 1-3-2.5z" fill="#c9a06a"/><path d="M11 11c1.5-2 8.5-2 10 0" fill="none"/></g><circle cx="13" cy="9" r="2.4" fill="#f7a23a" stroke="#3d2c1f" stroke-width="1.2"/><circle cx="19" cy="8" r="2" fill="#ffd36a" stroke="#3d2c1f" stroke-width="1.2"/>`);
  ICON.m_sparks_m = svg(`<g ${O}><rect x="5" y="13" width="22" height="14" rx="2" fill="#c38a4c"/><path d="M5 20h22M12 13v14M20 13v14" fill="none"/></g><g stroke="#3d2c1f" stroke-width="1.2"><circle cx="10" cy="11" r="2.6" fill="#f7a23a"/><circle cx="16" cy="9.5" r="3" fill="#ffd36a"/><circle cx="22" cy="11" r="2.6" fill="#f7a23a"/></g>`);
  ICON.m_sparks_l = svg(`<g ${O}><path d="M4 14h24v11a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#8a5a34"/><path d="M4 14c0-4 5.5-6 12-6s12 2 12 6" fill="#a76d3e"/><rect x="13.5" y="16" width="5" height="5" rx="1" fill="#e9b53f"/></g><g stroke="#3d2c1f" stroke-width="1.1"><circle cx="9" cy="8" r="2.4" fill="#ffd36a"/><circle cx="15" cy="5.5" r="2.8" fill="#f7a23a"/><circle cx="21" cy="6.5" r="2.4" fill="#ffd36a"/><circle cx="25" cy="10" r="2" fill="#f7a23a"/></g>`);
  ICON.m_starter = svg(`<g ${O}><rect x="3.5" y="15" width="14" height="12" rx="2" fill="#d8513f"/><path d="M6 15v-3h6v3" fill="#a8392c"/><rect x="17" y="18" width="12" height="9" rx="1.5" fill="#dcaa6c"/><path d="M17 22.5h12" fill="none"/></g><path d="M3 21h27" stroke="#8a5a2e" stroke-width="2" stroke-linecap="round"/>`);
  ICON.m_noads = svg(`<g ${O}><rect x="4.5" y="8" width="23" height="17" rx="3" fill="#7a8a8a"/><rect x="7.5" y="11" width="17" height="11" rx="1.5" fill="#cfe2dc"/></g><path d="M4 26 28 6" stroke="#8a5a34" stroke-width="3.6" stroke-linecap="round"/><path d="M4 26 28 6" stroke="#c38a4c" stroke-width="1.6" stroke-linecap="round"/>`);
  ICON.m_pass = svg(`<g ${O}><path d="M4 8l8-2.5 8 2.5 8-2.5v19l-8 2.5-8-2.5-8 2.5z" fill="#f3e3c4"/><path d="M12 5.5v19M20 8v19" fill="none"/></g><circle cx="24" cy="11" r="2.6" fill="#e9b53f" stroke="#3d2c1f" stroke-width="1"/><path d="M6 21c4-3 6 2 10-1s5-5 9-3" fill="none" stroke="#d0621f" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2 2"/>`);
  ICON.m_video = svg(`<g ${O}><rect x="3.5" y="8" width="21" height="16" rx="3" fill="#4f7f79"/><rect x="6.5" y="11" width="15" height="10" rx="1.5" fill="#1e2b2a"/></g><path d="M12 13.2v5.6l4.8-2.8z" fill="#ffd36a"/><g ${O}><rect x="22" y="18" width="7.5" height="7.5" rx="1" fill="#d8513f"/><path d="M25.75 18v7.5M22 21.75h7.5" fill="none"/></g>`);

  ICON.gunpart = svg(`<g ${O}><path d="M5 11h19l2 3H14l-1 4H9l1-4H5z" fill="#6f7a80"/><path d="M10 18l-1.5 7h4.5l1-7" fill="#8a5a34"/></g><path d="M7 13.5h14" stroke="#c9d1d4" stroke-width="1.2" stroke-linecap="round"/><circle cx="25" cy="22" r="3.4" fill="#e3b35a" stroke="#3d2c1f" stroke-width="1.2"/>`);

  ICON.bowpart = svg(`<g ${O}><path d="M6 6c9 3 15 9 19 20" fill="none" stroke="#8a5a34" stroke-width="3.2"/><path d="M6 6 25 26" fill="none" stroke="#e8dcc0" stroke-width="1.1"/><rect x="12" y="12.5" width="9" height="5" rx="1.2" transform="rotate(45 16.5 15)" fill="#6f7a80"/></g>`);
  ICON.smgpart = svg(`<g ${O}><rect x="5" y="10" width="21" height="8" rx="2" fill="#6d7a4a"/><path d="M12 18l-1 8h4.5l1.5-8z" fill="#8a8f93"/><rect x="24" y="12" width="4" height="4" rx="1" fill="#c9d1d4"/></g><path d="M9 14h9" stroke="#c9d1d4" stroke-width="1.6" stroke-linecap="round"/>`);
  ICON.stone = svg(`<g ${O}><path d="M5 22c0-5 4-9 9-10 5-1 11 1 13 6 1 4-2 8-7 8H9c-3 0-4-2-4-4z" fill="#9aa3a6"/><path d="M11 15c2-2 5-3 8-2" fill="none" stroke="#c9d1d4" stroke-width="1.4"/></g>`);
  ICON.brick = svg(`<g ${O}><rect x="4" y="9" width="24" height="15" rx="1.5" fill="#b8604a"/><path d="M4 16.5h24M12 9v7.5M20 16.5V24" fill="none"/></g>`);
  ICON.iron = svg(`<g ${O}><rect x="5" y="12" width="22" height="5" rx="1.5" fill="#7d878c"/><rect x="7" y="19" width="18" height="5" rx="1.5" fill="#6a7377"/></g><path d="M9 14h12" stroke="#c9d1d4" stroke-width="1.2" stroke-linecap="round"/>`);
  ICON.straw = svg(`<g ${O}><path d="M6 24c3-8 6-14 10-18 4 4 7 10 10 18z" fill="#e3c172"/><path d="M8 24h16" fill="none"/></g><path d="M12 22 15 10m2 12 1-13m3 13-3-11" stroke="#a9853f" stroke-width="1.1" stroke-linecap="round"/><path d="M7 18h18" stroke="#b5532f" stroke-width="2"/>`);
  ICON.firewood = svg(`<g ${O}><rect x="4" y="15" width="24" height="6" rx="3" fill="#a8743e" transform="rotate(-12 16 18)"/><rect x="4" y="15" width="24" height="6" rx="3" fill="#8a5a34" transform="rotate(14 16 18)"/></g><circle cx="7" cy="20" r="1.6" fill="#e3c08a"/>`);
  ICON.dog = svg(`<g ${O}><path d="M7 16c0-5 4-8 9-8s9 3 9 8-4 9-9 9-9-4-9-9z" fill="#d9a35c"/><path d="M7.5 10c-3 2-3.5 7-1.5 9 2-1 3-4 3.5-7zM24.5 10c3 2 3.5 7 1.5 9-2-1-3-4-3.5-7z" fill="#9a6232"/><path d="M12 21.5c2 2.2 6 2.2 8 0" fill="#f3e3c4"/></g><circle cx="13" cy="15" r="1.4" fill="#3d2c1f"/><circle cx="19" cy="15" r="1.4" fill="#3d2c1f"/><ellipse cx="16" cy="19" rx="2" ry="1.4" fill="#3d2c1f"/><path d="M10 25.5h12" stroke="#c8473a" stroke-width="2.4" stroke-linecap="round"/>`);

  /* playable survivors (art: assets/hero*, tools/build_hero.py). Cosmetic in the prologue. */
  const HEROES = [
    { id: 'woman', name: '林岚', age: 32, tag: '社区医院护士', bio: '值完最后一个夜班，<br>手很稳，话不多。', line: '先把能用的都带上。' },
    { id: 'man', name: '周野', age: 38, tag: '汽修厂师傅', bio: '街口的老周修理铺是他的，<br>这辆大巴的毛病他最清楚。', line: '车能响，人就能走。' },
    { id: 'kid', name: '小满', age: 12, tag: '跟着收音机长大的孩子', bio: '一个人守着车库，<br>等广播里说回家的路。', line: '我、我可以的。' },
  ];

  YW.DATA = { MAT, MAT_ORDER, FURNISHING_PARTS, CABIN_STOCK, BED_DRAWER, BOW_MOUNTS, LOCS, RECIPES, POWER, PRODUCTION, CLOTHES, NIGHT, CAMP_SUPPLIES, RULES, BROADCAST, ICON, SITES, SCAV, HEROES, CHAPTERS, DAYS, dayDef, WEAPONS, WEAPON_ORDER, nextWeapon };
})();
