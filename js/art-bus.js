/* 余温公路 demo — the bus "余温号": cutaway body, interior, furniture, roof, wheels.
   Local coords: x from rear (-270) to front (+272), y = 0 at the cabin floor, roof top at -172,
   wheel centres at y = +30 (radius 32) so the ground is +62. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P;
  const { clamp, lerp, css, mix, TAU, Ease } = U;
  const { CLOTHES, POWER, BOW_MOUNTS } = YW.DATA;

  const BUS = (Art.BUS = {
    rear: -270, front: 272, roof: -172, floor: 0, bottom: 34, ground: 62,
    wheelR: 32, wheelY: 30, wheels: [-150, 170],
    cabin: { x: -222, y: -148, w: 350, h: 150 },
    cab: { x: 146, y: -148, w: 102, h: 118 },
    door: 104,               // where the hero climbs in (local x)
    hatch: { x: -270, y: -104, w: 40, h: 72 },
    slots: {
      bed: -160, lamp: -50, garden: -80, barrel: 82, engine: -246,
      crossbow: -194, shower: -78, table: -29, cabinet: 13, fridge: 40, wardrobe: -121, stove: 78, purifier: 12, toilet: -92, waste: -24,
      ac: 92, battery: 79, screen: -28, frontBow: 224, leftBow: -74, rightBow: 183,
      idle: -36, driver: 177, hatchRoof: 36, dryrack: 151,   // roof hatch: between the planters and the rain barrel
    },
    windows: [[-198, -124, 84, 58], [-88, -124, 88, 58], [24, -124, 84, 58]],
    cabWindow: [158, -126, 62, 49],
    driverSeat: { y: -60, booster: 7 },   // booster: cushion for the procedural fallback kid (rigged heroes compute theirs from eye height)
    // the toilet sits inside the shower stall (a wet room): tank against the stall's left wall, the user faces the curtain
    toiletSeat: { x: -96, y: -19, footY: -2 },
    bed: { pillowX: -192, pillowY: -46, mattressY: -42, footX: -106 },
    planters: [[-178, 92], [-76, 92]],
    barrel: { x: 58, w: 48 },
  });
  Art.rackBounds = [BUS.slots.dryrack - 36, BUS.roof - 61, 72, 50];
  Art.rearBowBounds = [-338, -105, 72, 47];
  const screenRail = [-62, -140, 66];
  Art.screenBounds = [-62, -147, 58, 20];
  Art.bedDrawerBounds = [-208, -25, 94, 23];
  const bowMounts = (Art.bowMounts = {
    rear: { muzzle: [-330, -82], workAt: [-288, -75] },
    front: { muzzle: [253, -182], workAt: [219, -168] },
    left: { muzzle: [-22, -160], workAt: [-8, -177] },   // on the roof edge above the middle windows, aimed down at the near lane
    right: { muzzle: [208, -181], workAt: [183, -166] },
  });
  // Side-on camera. The far-side lane approaches behind the bus, the near lane from the foreground.
  Art.sideApproach = function (direction, t) {
    const { BASE, GROUND } = Art.W;
    if (direction === 'left') return [lerp(-8, -74, t), lerp(GROUND + 77, GROUND + 13, t)];
    return [lerp(427, 184, t), lerp(BASE - 12, BASE + 9, t)];
  };
  const POWER_BOUNDS = (Art.powerBounds = {
    ac: [68, -141, 49, 17],
    battery: [55, 6, 48, 26],
  });

  const OUT = 'rgba(46,52,52,0.85)';
  function stroke(g, w, c) { g.lineWidth = w || 2; g.strokeStyle = c || OUT; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }

  const STORAGE_BOUNDS = (Art.storageBounds = {
    cabinet: [0, -64, 27, 64],
    fridge: [27, -65, 26, 65],
    wardrobe: [-136, -132, 30, 75],
  });
  const CABIN_FIXTURES = {
    shower: { bounds: [-104, -102, 53, 102], anchorY: 0, draw: drawShower },
    table: { bounds: [-56, -57, 54, 57], anchorY: 0, draw: drawTable },
    cabinet: { bounds: STORAGE_BOUNDS.cabinet, anchorY: 0, draw: drawCabinet },
    fridge: { bounds: STORAGE_BOUNDS.fridge, anchorY: 0, draw: drawFridge },
    wardrobe: { bounds: STORAGE_BOUNDS.wardrobe, anchorY: -94, draw: drawWardrobe },
    stove: { bounds: [53, -75, 52, 75], anchorY: 0, draw: drawStove },
    purifier: { bounds: [0, -125, 24, 46], anchorY: -104, draw: drawPurifier },
    ac: { bounds: POWER_BOUNDS.ac, anchorY: -132, draw: drawAirConditioner },
    toilet: { bounds: [-104, -49, 34, 49], anchorY: 0, draw: drawToilet },
  };
  const CABIN_FIXTURE_ENTRIES = Object.entries(CABIN_FIXTURES);

  function bodyPath(g) { Art.rr(g, BUS.rear, BUS.roof, BUS.front - BUS.rear, BUS.bottom - BUS.roof, [64, 86, 12, 12]); }
  function cabinPath(g) { const c = BUS.cabin; Art.rr(g, c.x, c.y, c.w, c.h, [18, 14, 6, 6]); }
  function cabPath(g) { const c = BUS.cab; Art.rr(g, c.x, c.y, c.w, c.h, [14, 34, 10, 10]); }
  Art.busOpenings = function (g) { cabinPath(g); cabPath(g); };

  /* ---------------- static sprites ---------------- */
  let S = null;
  /* sprite whose content is drawn in bus coords; (ax, ay) becomes its pivot */
  function spr(x0, y0, x1, y1, ax, ay, fn) {
    const pad = 4;
    return Art.sprite(x1 - x0 + pad * 2, y1 - y0 + pad * 2, ax - x0 + pad, ay - y0 + pad, (g) => { g.translate(-ax, -ay); fn(g); });
  }
  Art.busSprites = function () {
    if (S && S.res === Art.res) return S;
    S = { res: Art.res };
    S.body = spr(-284, -194, 288, 42, 0, 0, drawBody);
    S.wall = spr(-228, -156, 256, 4, 0, 0, drawWall);
    S.panel = spr(-224, -152, -96, 2, 0, 0, drawPaneling);
    S.bedBase = spr(-222, -66, -100, 1, -160, 0, drawBedBase);
    S.mattress = spr(-210, -44, -102, -26, -156, -28, drawMattress);
    S.blanket = spr(-186, -54, -96, -16, -140, -20, drawBlanket);
    S.pillow = spr(-209, -56, -175, -36, -192, -46, drawPillow);
    S.curtainL = spr(-6, -130, 18, -60, 0, -126, (g) => drawCurtain(g, 0, false));
    S.curtainR = spr(-18, -130, 6, -60, 0, -126, (g) => drawCurtain(g, 0, true));
    S.seat = spr(-18, -72, 40, 2, 0, 0, drawBrokenSeat);
    S.planter = spr(-47, -32, 47, 2, 0, 0, drawPlanter);
    S.barrel = spr(-28, -50, 28, 2, 0, 0, drawBarrel);
    S.funnel = spr(-44, -70, 44, 2, 0, 0, drawFunnel);
    S.hatch = spr(0, 0, 36, 90, 0, 0, drawHatch);
    S.engine = spr(0, 0, 38, 90, 0, 0, drawEngine);
    S.driverSeat = spr(150, -90, 198, 2, 0, 0, drawDriverSeat);
    S.pothos = spr(-16, -8, 18, 64, 0, 0, drawPothos);
    S.lantern = spr(-9, -1, 9, 30, 0, 0, drawLantern);
    S.stock = Object.fromEntries(Object.entries(STOCK_ITEMS).map(([id, draw]) =>
      [id, spr(-9, -16, 9, 2, 0, 0, draw)]));
    S.fixtures = {};
    for (const [id, f] of CABIN_FIXTURE_ENTRIES) {
      const [x, y, w, h] = f.bounds;
      S.fixtures[id] = spr(x, y, x + w, y + h, BUS.slots[id], f.anchorY, f.draw);
    }
    return S;
  };

  function drawBody(g) {
    const rnd = U.rng(808);
    g.save();
    g.beginPath(); bodyPath(g); cabinPath(g); cabPath(g);
    g.clip('evenodd');
    // cream upper
    g.fillStyle = Art.vgrad(g, BUS.roof, -10, P.creamHi, P.cream);
    g.fillRect(BUS.rear - 4, BUS.roof - 4, 560, 170);
    // teal skirt
    g.fillStyle = Art.vgrad(g, -12, BUS.bottom, P.tealHi, P.tealLo);
    g.fillRect(BUS.rear - 4, -12, 560, 50);
    // grime + rust
    Art.grime(g, BUS.rear, BUS.roof, 546, 210, rnd, { n: 900, size: 1.1, alpha: 0.2 });
    for (let i = 0; i < 26; i++) {
      const x = lerp(BUS.rear + 10, BUS.front - 14, rnd());
      const y = rnd() < 0.55 ? lerp(-8, 28, rnd()) : lerp(BUS.roof + 8, -16, rnd());
      Art.rustSpot(g, x, y, 2.5 + rnd() * 4.5, rnd);
    }
    for (let i = 0; i < 12; i++) Art.streak(g, lerp(BUS.rear + 20, BUS.front - 20, rnd()), lerp(-6, 6, rnd()), 14 + rnd() * 18, 4, 'rgba(120,64,36,0.35)');
    // belt line
    g.fillStyle = P.tealDeep; g.fillRect(BUS.rear - 4, -14, 560, 4);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(BUS.rear - 4, -10, 560, 1.2);
    // roof sheen
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.ellipse(0, BUS.roof + 10, 230, 5, 0, 0, TAU); g.fill();
    // panel seams on skirt
    g.strokeStyle = 'rgba(30,50,50,0.3)'; g.lineWidth = 1;
    for (const x of [-210, -90, 40, 130, 236]) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x, BUS.bottom); g.stroke(); }
    // wheel wells
    for (const wx of BUS.wheels) {
      g.fillStyle = '#1f2426';
      g.beginPath(); g.arc(wx, BUS.wheelY, BUS.wheelR + 7, Math.PI, 0); g.lineTo(wx + BUS.wheelR + 7, BUS.bottom + 8); g.lineTo(wx - BUS.wheelR - 7, BUS.bottom + 8); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
      g.beginPath(); g.arc(wx, BUS.wheelY, BUS.wheelR + 9, Math.PI + 0.2, -0.2); g.stroke();
    }
    g.restore();

    // opening rims (thickness)
    for (const fn of [cabinPath, cabPath]) {
      g.save(); g.beginPath(); fn(g); g.clip();
      g.beginPath(); fn(g); g.lineWidth = 12; g.strokeStyle = 'rgba(40,40,36,0.32)'; g.stroke();
      g.beginPath(); fn(g); g.lineWidth = 5; g.strokeStyle = 'rgba(232,220,195,0.9)'; g.stroke();
      g.restore();
      g.beginPath(); fn(g); stroke(g, 2.2);
    }
    // body outline
    g.beginPath(); bodyPath(g); stroke(g, 2.6);

    // rear: grille, taillight, bumper
    g.fillStyle = '#e9e0cb'; g.beginPath(); Art.rr(g, -268, -110, 30, 84, 6); g.fill(); stroke(g, 1.6);
    g.fillStyle = '#d65a3c'; g.beginPath(); Art.rr(g, -274, -4, 9, 18, 3); g.fill(); stroke(g, 1.4);
    g.fillStyle = '#d8d0bd'; g.beginPath(); Art.rr(g, -280, 18, 46, 16, 5); g.fill(); stroke(g, 1.8);
    g.fillStyle = '#2b2d30'; g.fillRect(-276, 34, 18, 5);
    // front: windshield strip, headlight ring, bumper, signal
    g.save(); g.beginPath(); bodyPath(g); g.clip();
    g.fillStyle = Art.vgrad(g, -140, -40, '#c6dde2', '#8fb2bb');
    g.beginPath(); Art.rr(g, 252, -138, 18, 96, [10, 4, 4, 6]); g.fill(); stroke(g, 1.6);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(256, -126, 3, 60);
    g.restore();
    g.fillStyle = '#d8d0bd'; g.beginPath(); Art.rr(g, 232, 18, 52, 16, 5); g.fill(); stroke(g, 1.8);
    g.fillStyle = '#f1a23a'; g.beginPath(); Art.rr(g, 266, -12, 8, 10, 2); g.fill(); stroke(g, 1.2);
    g.fillStyle = '#c9c3b2'; g.beginPath(); g.arc(256, 4, 15, 0, TAU); g.fill(); stroke(g, 1.8);
    // roof rack
    g.fillStyle = '#34393b';
    for (let x = -196; x <= 172; x += 46) g.fillRect(x - 2, BUS.roof - 13, 4, 14);
    g.beginPath(); Art.rr(g, -206, BUS.roof - 16, 392, 5, 2.5); g.fill();
    // name plate area (hand-painted name appears later, drawn live)
  }

  function drawWall(g) {
    const rnd = U.rng(909);
    const x0 = BUS.cabin.x - 4, x1 = BUS.cab.x + BUS.cab.w + 6;
    g.save();
    g.beginPath();
    g.rect(x0, BUS.roof + 18, x1 - x0, 156);
    for (const [x, y, w, h] of BUS.windows) Art.rr(g, x, y, w, h, 9);
    { const [x, y, w, h] = BUS.cabWindow; Art.rr(g, x, y, w, h, [8, 16, 8, 8]); }
    g.clip('evenodd');
    g.fillStyle = Art.vgrad(g, -150, 0, P.metalWallHi, P.metalWall);
    g.fillRect(x0, BUS.roof + 18, x1 - x0, 156);
    // panels + rivets
    g.strokeStyle = 'rgba(50,60,58,0.35)'; g.lineWidth = 1.2;
    for (let x = -222; x < 250; x += 58) { g.beginPath(); g.moveTo(x, -150); g.lineTo(x, 0); g.stroke(); }
    g.beginPath(); g.moveTo(x0, -58); g.lineTo(x1, -58); g.stroke();
    g.fillStyle = 'rgba(40,46,44,0.45)';
    for (let x = -218; x < 250; x += 9) { g.beginPath(); g.arc(x, -55, 0.9, 0, TAU); g.arc(x, -136, 0.9, 0, TAU); g.fill(); }
    Art.grime(g, x0, -150, x1 - x0, 150, rnd, { n: 700, size: 1.2, alpha: 0.2 });
    for (let i = 0; i < 14; i++) Art.streak(g, lerp(x0, x1, rnd()), -58 + rnd() * 30, 20 + rnd() * 30, 5, 'rgba(130,70,40,0.25)');
    for (let i = 0; i < 9; i++) Art.rustSpot(g, lerp(x0, x1, rnd()), lerp(-140, -10, rnd()), 3 + rnd() * 4, rnd);
    // ceiling band
    g.fillStyle = Art.vgrad(g, -152, -136, '#5f6865', '#77807c'); g.fillRect(x0, -152, x1 - x0, 15);
    // floor strip (perspective)
    g.fillStyle = Art.vgrad(g, -10, 2, '#7b7a72', '#5d5c56'); g.fillRect(x0, -10, x1 - x0, 12);
    g.strokeStyle = 'rgba(30,30,28,0.35)'; g.lineWidth = 1;
    for (let x = -220; x < 250; x += 22) { g.beginPath(); g.moveTo(x, -10); g.lineTo(x - 5, 2); g.stroke(); }
    g.restore();
    // window frames + glass
    for (const [x, y, w, h] of BUS.windows) frameGlass(g, x, y, w, h, 9);
    { const [x, y, w, h] = BUS.cabWindow; frameGlass(g, x, y, w, h, 8); }
    // handrail
    g.strokeStyle = '#9aa29e'; g.lineWidth = 3; g.beginPath(); g.moveTo(-214, -132); g.lineTo(122, -132); g.stroke();
    g.strokeStyle = 'rgba(40,46,44,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-214, -130.5); g.lineTo(122, -130.5); g.stroke();
  }
  function frameGlass(g, x, y, w, h, r) {
    g.beginPath(); Art.rr(g, x, y, w, h, r);
    g.fillStyle = 'rgba(170,200,212,0.16)'; g.fill();
    g.save(); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath(); g.moveTo(x + w * 0.15, y); g.lineTo(x + w * 0.38, y); g.lineTo(x + w * 0.1, y + h); g.lineTo(x - w * 0.12, y + h); g.closePath(); g.fill();
    g.restore();
    g.beginPath(); Art.rr(g, x, y, w, h, r); g.lineWidth = 3.2; g.strokeStyle = '#4a5452'; g.stroke();
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); Art.rr(g, x + 2.5, y + 2.5, w - 5, h - 5, r - 2); g.stroke();
  }

  function drawPaneling(g) {
    g.save();
    g.beginPath(); g.rect(-222, -150, 124, 150); g.clip();
    for (let i = 0; i < 9; i++) {
      const x = -222 + i * 14;
      g.fillStyle = i % 2 ? '#c38b57' : '#b98150';
      g.fillRect(x, -150, 14, 150);
      g.fillStyle = 'rgba(90,55,30,0.35)'; g.fillRect(x + 13, -150, 1, 150);
    }
    g.fillStyle = 'rgba(90,55,30,0.2)';
    const rnd = U.rng(31);
    for (let i = 0; i < 30; i++) { g.beginPath(); g.ellipse(-220 + rnd() * 120, -146 + rnd() * 140, 2 + rnd() * 3, 0.8, 0, 0, TAU); g.fill(); }
    g.restore();
    // window 1 re-cut through the panelling
    const [x, y, w, h] = BUS.windows[0];
    g.save(); g.globalCompositeOperation = 'destination-out';
    g.beginPath(); Art.rr(g, x, y, w, h, 9); g.fill();
    g.restore();
    frameGlass(g, x, y, w, h, 9);
    g.fillStyle = '#8a5a34'; g.fillRect(-222, -60, 124, 4);
  }

  const BED_STYLE = (Art.BED_STYLE = {
    linen: '#fbf4e6', linenShade: '#e9dcc4',
    quilt: '#f3e3c3', quiltShade: '#dcc39b',
    rose: 'rgba(201,141,107,0.55)', blue: 'rgba(120,150,170,0.35)',
    pillow: '#bccb9b', pillowShade: '#93a777', knob: '#e9d6a8',
  });

  function drawBedBase(g) {
    // headboard
    g.beginPath(); Art.rr(g, -220, -64, 12, 64, [5, 5, 0, 0]); g.fillStyle = P.wood; g.fill(); stroke(g, 1.6);
    g.beginPath(); Art.rr(g, -110, -40, 8, 40, [4, 4, 0, 0]); g.fillStyle = P.woodLo; g.fill(); stroke(g, 1.4);
    // base with drawers
    g.beginPath(); Art.rr(g, -212, -30, 106, 30, 3); g.fillStyle = Art.vgrad(g, -30, 0, P.woodHi, P.wood); g.fill(); stroke(g, 1.6);
    for (const dx of [-206, -158]) {
      g.beginPath(); Art.rr(g, dx, -24, 44, 18, 3); g.fillStyle = P.woodLo; g.fill(); stroke(g, 1.2, 'rgba(60,40,25,0.6)');
      g.fillStyle = BED_STYLE.knob; g.beginPath(); g.arc(dx + 22, -15, 2.2, 0, TAU); g.fill();
    }
  }
  function drawBedDrawer(g, open) {
    if (open <= 0) return;
    const depth = 11 * open;
    g.save();
    g.globalAlpha *= Math.min(1, open * 3);
    for (const x of [-206, -158]) {
      fixturePanel(g, x, -25, 44, 21, 3, '#624a36', '#48362d');
      g.beginPath();
      g.moveTo(x + 2, -24); g.lineTo(x + 42, -24);
      g.lineTo(x + 44, -15 + depth * 0.65); g.lineTo(x, -15 + depth * 0.65);
      g.closePath(); g.fillStyle = Art.vgrad(g, -24, -8, '#a87952', '#7c583b'); g.fill(); stroke(g, 1);
    }
    g.save();
    g.globalAlpha *= open;
    const shift = depth * 0.27;
    // Blow dryer and flashlight are kept in the left drawer, books in the right.
    g.save(); g.translate(-194, -19 + shift); g.rotate(-0.17);
    fixturePanel(g, -8, -3.8, 15, 6.5, 2, '#c77c6f', '#92554b');
    Art.fillRR(g, -10, -2.4, 4, 4, 1, '#76726c');
    Art.fillRR(g, 1, 1, 3.5, 6, 1, '#a0665a');
    g.restore();
    g.save(); g.translate(-171, -17.8 + shift); g.rotate(0.18);
    fixturePanel(g, -8, -2.5, 15, 5.5, 2, '#8d9b80', '#566e61');
    fixturePanel(g, 3.5, -3.7, 5.5, 7.2, 1.7, '#c2ba94', '#737960');
    g.restore();
    for (const [x, angle, color] of [[-146, 0.09, '#859a89'], [-128, -0.18, '#b48668']]) {
      g.save(); g.translate(x, -18 + shift); g.rotate(angle);
      fixturePanel(g, -7, -4.2, 14, 8.4, 1, '#dac4a1', '#ad9672');
      Art.fillRR(g, -7.5, -5.2, 14.5, 7.7, 0.9, color);
      Art.fillRR(g, -5, -3.4, 2.8, 2, 0.6, '#dec9a0');
      g.restore();
    }
    g.restore();
    for (const x of [-206, -158]) {
      fixturePanel(g, x, -26 + depth * 1.32, 44, 12, 2, '#aa815e', '#745138');
      Art.fillRR(g, x + 19.8, -21 + depth * 1.32, 4.4, 3.1, 1.5, BED_STYLE.knob);
    }
    g.restore();
  }
  function drawMattress(g) {
    g.beginPath(); Art.rr(g, -208, -42, 104, 14, 7); g.fillStyle = Art.vgrad(g, -42, -28, BED_STYLE.linen, BED_STYLE.linenShade); g.fill(); stroke(g, 1.4);
    g.strokeStyle = 'rgba(160,140,110,0.4)'; g.lineWidth = 1; g.setLineDash([2, 3]);
    g.beginPath(); g.moveTo(-202, -35); g.lineTo(-108, -35); g.stroke(); g.setLineDash([]);
  }
  function drawBlanket(g) {
    g.beginPath();
    g.moveTo(-176, -46); g.quadraticCurveTo(-140, -50, -104, -44); g.lineTo(-100, -20);
    g.quadraticCurveTo(-112, -24, -120, -20); g.quadraticCurveTo(-130, -26, -142, -22); g.lineTo(-170, -26); g.quadraticCurveTo(-182, -36, -176, -46);
    g.closePath();
    g.fillStyle = Art.vgrad(g, -50, -20, BED_STYLE.quilt, BED_STYLE.quiltShade); g.fill();
    g.save(); g.clip();
    g.fillStyle = BED_STYLE.rose;
    for (let x = -176; x < -96; x += 16) g.fillRect(x, -52, 4, 34);
    g.fillStyle = BED_STYLE.blue;
    for (let y = -46; y < -18; y += 10) g.fillRect(-180, y, 84, 2.5);
    g.restore();
    g.beginPath();
    g.moveTo(-176, -46); g.quadraticCurveTo(-140, -50, -104, -44); g.lineTo(-100, -20);
    g.quadraticCurveTo(-112, -24, -120, -20); g.quadraticCurveTo(-130, -26, -142, -22); g.lineTo(-170, -26); g.quadraticCurveTo(-182, -36, -176, -46);
    stroke(g, 1.4);
  }
  function drawPillow(g) {
    g.beginPath(); g.ellipse(-192, -46, 15, 8, -0.08, 0, TAU); g.fillStyle = Art.vgrad(g, -54, -38, BED_STYLE.pillow, BED_STYLE.pillowShade); g.fill(); stroke(g, 1.4);
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-200, -49); g.quadraticCurveTo(-192, -52, -184, -49); g.stroke();
  }
  function drawCurtain(g, x, right) {
    const dir = right ? -1 : 1;
    g.save(); g.translate(x, 0);
    g.beginPath();
    g.moveTo(0, -126); g.lineTo(14 * dir, -126);
    g.quadraticCurveTo(6 * dir, -100, 12 * dir, -64); g.lineTo(-2 * dir, -64);
    g.quadraticCurveTo(-4 * dir, -96, 0, -126); g.closePath();
    g.fillStyle = Art.vgrad(g, -126, -64, '#f6eedc', '#e3d2b2'); g.fill(); stroke(g, 1.2);
    g.strokeStyle = 'rgba(180,150,110,0.5)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(5 * dir, -124); g.quadraticCurveTo(2 * dir, -96, 4 * dir, -66); g.stroke();
    g.fillStyle = '#c98d6b'; g.fillRect(right ? -14 : -2, -98, 16, 3);
    g.restore();
  }
  function drawBrokenSeat(g) {
    g.save(); g.rotate(-0.12);
    g.fillStyle = '#4a4d4f'; g.fillRect(-4, -22, 4, 22); g.fillRect(26, -20, 4, 20);
    g.beginPath(); Art.rr(g, -10, -30, 44, 12, 4); g.fillStyle = '#7b4a35'; g.fill(); stroke(g, 1.4);
    g.beginPath(); Art.rr(g, -12, -66, 14, 40, 5); g.fillStyle = '#86523a'; g.fill(); stroke(g, 1.4);
    g.fillStyle = '#e8dcc0'; g.beginPath(); g.moveTo(-4, -60); g.lineTo(2, -52); g.lineTo(-6, -46); g.closePath(); g.fill();
    g.strokeStyle = '#9aa0a2'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(6, -28); for (let i = 0; i < 4; i++) g.lineTo(10 + i * 4, i % 2 ? -36 : -32); g.stroke();
    g.restore();
  }
  function drawPlanter(g) {
    g.beginPath(); Art.rr(g, -45, -26, 90, 26, 3); g.fillStyle = Art.vgrad(g, -26, 0, P.woodHi, P.wood); g.fill(); stroke(g, 1.6);
    g.strokeStyle = 'rgba(90,55,30,0.5)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-45, -13); g.lineTo(45, -13); g.stroke();
    for (const x of [-15, 15]) { g.beginPath(); g.moveTo(x, -26); g.lineTo(x, 0); g.stroke(); }
    g.fillStyle = P.woodDk; g.fillRect(-45, -26, 5, 26); g.fillRect(40, -26, 5, 26);
    g.save();
    g.beginPath(); g.ellipse(0, -26, 42, 4.4, 0, 0, TAU);
    g.fillStyle = Art.vgrad(g, -30, -22, '#806146', P.soil);
    g.fill(); g.clip();
    const rnd = U.rng(892);
    for (let i = 0; i < 44; i++) {
      g.beginPath();
      g.ellipse(-41 + rnd() * 82, -30 + rnd() * 8, 0.6 + rnd() * 1.8, 0.35 + rnd() * 0.6, 0, 0, TAU);
      g.fillStyle = i % 3 ? 'rgba(48,34,26,0.48)' : 'rgba(227,167,108,0.34)';
      g.fill();
    }
    g.restore();
  }
  function drawBarrel(g) {
    g.beginPath(); g.moveTo(-22, -44); g.quadraticCurveTo(-27, -22, -22, 0); g.lineTo(22, 0); g.quadraticCurveTo(27, -22, 22, -44); g.closePath();
    g.fillStyle = Art.vgrad(g, -44, 0, P.barrelHi, P.barrel); g.fill();
    g.save(); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-14, -44, 6, 44);
    g.fillStyle = P.barrelBand; g.fillRect(-30, -34, 60, 4); g.fillRect(-30, -12, 60, 4);
    g.restore();
    g.beginPath(); g.moveTo(-22, -44); g.quadraticCurveTo(-27, -22, -22, 0); g.lineTo(22, 0); g.quadraticCurveTo(27, -22, 22, -44); g.closePath(); stroke(g, 1.6);
    g.beginPath(); g.ellipse(0, -44, 22, 4.5, 0, 0, TAU); g.fillStyle = '#2f5576'; g.fill(); stroke(g, 1.4);
    // drop icon
    g.beginPath(); g.moveTo(0, -30); g.quadraticCurveTo(6, -21, 5, -18); g.arc(0, -18, 5, 0, Math.PI); g.quadraticCurveTo(-6, -21, 0, -30); g.fillStyle = '#e8f3f8'; g.fill();
  }
  function drawFunnel(g) {
    g.strokeStyle = '#5a5248'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(-40, 0); g.lineTo(-34, -66); g.moveTo(40, 0); g.lineTo(34, -66); g.stroke();
    g.beginPath(); g.moveTo(-42, -66); g.lineTo(42, -66); g.lineTo(6, -38); g.lineTo(-6, -38); g.closePath();
    g.fillStyle = Art.vgrad(g, -66, -38, '#f4ecd9', '#d9caa9'); g.fill(); stroke(g, 1.4);
    g.strokeStyle = 'rgba(150,120,80,0.45)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-30, -64); g.lineTo(-2, -40); g.moveTo(30, -64); g.lineTo(2, -40); g.stroke();
    g.fillStyle = '#7c7266'; g.fillRect(-4, -40, 8, 10);
  }
  function drawHatch(g) {
    g.beginPath(); Art.rr(g, 2, 0, 30, 84, 6); g.fillStyle = '#e9e0cb'; g.fill(); stroke(g, 1.6);
    g.strokeStyle = '#4c5a59'; g.lineWidth = 3;
    for (let y = 13; y < 76; y += 8.5) { g.beginPath(); g.moveTo(7, y); g.lineTo(27, y); g.stroke(); }
  }
  function drawEngine(g) {
    g.fillStyle = '#20201e'; g.beginPath(); Art.rr(g, 0, 4, 36, 82, 6); g.fill();
    g.fillStyle = '#6b767b'; g.beginPath(); Art.rr(g, 5, 16, 26, 52, 4); g.fill();
    g.fillStyle = '#4f5a5f'; for (let y = 22; y < 62; y += 10) g.fillRect(8, y, 20, 5);
    g.fillStyle = '#b8432f'; g.fillRect(10, 68, 16, 6);
    g.strokeStyle = '#2b2b2b'; g.lineWidth = 2; g.beginPath(); g.arc(18, 76, 6, 0, TAU); g.stroke();
  }
  function drawDriverSeat(g) {
    const { y } = BUS.driverSeat;
    g.fillStyle = '#4a4d4f'; g.fillRect(172, y + 12, 6, -y - 12);
    g.beginPath(); Art.rr(g, 156, y, 34, 12, 5); g.fillStyle = '#8a4f34'; g.fill(); stroke(g, 1.4);
    g.beginPath(); Art.rr(g, 152, y - 34, 14, 42, 6); g.fillStyle = '#9a5a3c'; g.fill(); stroke(g, 1.4);
  }
  function drawPothos(g) {
    g.strokeStyle = '#6b5a4a'; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, 0); g.lineTo(0, -6); g.lineTo(8, 0); g.stroke();
    g.beginPath(); g.moveTo(-9, 0); g.lineTo(9, 0); g.lineTo(6, 12); g.lineTo(-6, 12); g.closePath(); g.fillStyle = '#c06a45'; g.fill(); stroke(g, 1.2);
    const rnd = U.rng(12);
    g.strokeStyle = '#4f8c45'; g.lineWidth = 1.2;
    for (const [sx, len] of [[-6, 46], [2, 58], [7, 36]]) {
      g.beginPath(); g.moveTo(sx, 4);
      for (let y = 8; y < len; y += 8) g.lineTo(sx + Math.sin(y * 0.2 + sx) * 4, y);
      g.stroke();
      for (let y = 10; y < len; y += 8) {
        g.fillStyle = rnd() < 0.5 ? P.leaf : P.leafDk;
        g.beginPath(); g.ellipse(sx + Math.sin(y * 0.2 + sx) * 4 + (y % 16 ? 4 : -4), y, 4.5, 3, 0.6, 0, TAU); g.fill();
      }
    }
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? P.leaf : P.leafHi; g.beginPath(); g.ellipse(-8 + i * 3.4, -1 + (i % 2) * 2, 5, 3, i, 0, TAU); g.fill(); }
  }
  function drawLantern(g) {
    g.strokeStyle = '#3a3a36'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 6); g.stroke();
    g.beginPath(); Art.rr(g, -7, 6, 14, 20, 3); g.fillStyle = '#caa576'; g.fill(); stroke(g, 1.6, '#3a3a36');
    g.fillStyle = '#3a3a36'; g.fillRect(-8, 5, 16, 3); g.fillRect(-8, 25, 16, 3);
  }

  /* old radio from the roadside station: a little shelf in the cab header, right above the driver's seat
     (the destination board moved over to make room); drawn at a little over half its old size */
  const RADIO_SCALE = 0.55;
  Art.radioPosition = () => [166, -130];

  function drawRadio(g, bus, t) {
    const k = Ease.outBack(clamp(bus.decor.radio, 0, 1));
    if (k <= 0) return;
    g.save();
    g.translate(...Art.radioPosition(bus));
    g.scale(k * RADIO_SCALE, k * RADIO_SCALE);
    // shelf + brackets
    g.beginPath(); g.rect(-34, 0, 68, 5); g.fillStyle = P.woodHi; g.fill(); stroke(g, 1.2);
    g.fillStyle = P.woodDk; g.fillRect(-28, 5, 3, 8); g.fillRect(25, 5, 3, 8);
    // radio body
    g.beginPath(); Art.rr(g, -22, -20, 36, 20, 4); g.fillStyle = '#c98d55'; g.fill(); stroke(g, 1.3);
    g.beginPath(); Art.rr(g, -18, -16, 16, 12, 2); g.fillStyle = '#6e5038'; g.fill();
    g.strokeStyle = 'rgba(40,28,18,0.6)'; g.lineWidth = 0.8;
    for (let y = -13; y <= -7; y += 3) { g.beginPath(); g.moveTo(-17, y); g.lineTo(-3, y); g.stroke(); }
    g.fillStyle = '#f3e3c4'; g.beginPath(); g.arc(6, -13, 3, 0, TAU); g.fill(); g.beginPath(); g.arc(6, -5, 2, 0, TAU); g.fill();
    // dial glow
    const radio = YW.Game.state()?.survival.radio;
    const on = bus.decor.radio > 0.95 && radio?.on;
    g.fillStyle = on ? 'rgba(255,214,120,0.95)' : '#8a7a62'; g.fillRect(-2, -18, 14, 2);
    // antenna
    g.strokeStyle = '#3a3a36'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(10, -20); g.lineTo(30, -27); g.stroke();   // folded down under the roof
    g.fillStyle = '#3a3a36'; g.beginPath(); g.arc(30, -27, 2, 0, TAU); g.fill();
    // a little framed photo leaning beside it
    g.save(); g.translate(24, 0); g.rotate(0.12);
    g.beginPath(); g.rect(-6, -16, 12, 16); g.fillStyle = '#f6efe0'; g.fill(); stroke(g, 1);
    g.fillStyle = '#7fa9c0'; g.fillRect(-4, -14, 8, 7); g.fillStyle = '#7cc06a'; g.fillRect(-4, -8, 8, 3);
    g.restore();
    // music notes
    if (on && radio.station !== 'signal') {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.35 + i / 3) % 1;
        const a = Math.sin(p * Math.PI);
        g.fillStyle = `rgba(255,226,160,${(0.85 * a).toFixed(3)})`;
        const nx = -14 - p * 46 + Math.sin(p * 6 + i) * 5, ny = -14 + Math.sin(p * Math.PI) * -10;   // drift back into the cabin
        g.beginPath(); g.ellipse(nx, ny, 2.6, 2, -0.4, 0, TAU); g.fill();
        g.fillRect(nx + 1.6, ny - 9, 1.2, 9);
      }
    }
    g.restore();
  }

  /* ---------------- live drawing ---------------- */
  function catenary(x0, x1, y, sag, t) {
    const x = lerp(x0, x1, t);
    return [x, y + 4 * sag * t * (1 - t)];
  }
  const HOOKS = [-214, -110, -6, 98, 122];
  function lightsPath(p) {
    // returns list of points along the wire up to progress p (0..1), plus bulb positions
    const segs = [];
    for (let i = 0; i < HOOKS.length - 2; i++) segs.push([HOOKS[i], HOOKS[i + 1]]);
    const pts = [], bulbs = [];
    const total = segs.length;
    for (let s = 0; s < total; s++) {
      const [a, b] = segs[s];
      for (let k = 0; k <= 12; k++) {
        const tt = k / 12;
        const gp = (s + tt) / total;
        if (gp > p) break;
        pts.push(catenary(a, b, -136, 12, tt));
      }
      for (let k = 1; k <= 4; k++) {
        const tt = k / 5;
        bulbs.push({ pos: catenary(a, b, -136, 12, tt), at: (s + tt) / total });
      }
    }
    return { pts, bulbs };
  }
  Art.bulbPositions = function () { return lightsPath(1).bulbs.map((b) => b.pos); };

  function drawPlant(g, x, growth, seed, t, wet, sway) {
    const r = U.rng(seed);
    const gph = clamp(growth, 0, 1);
    if (gph <= 0.001) return;
    const h = 4 + gph * 26;
    const wob = Math.sin(t * 2.2 + seed) * 1.5 * sway;
    g.strokeStyle = P.leafDk; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + wob * 0.5, -h * 0.5, x + wob, -h); g.stroke();
    const leaves = 2 + Math.floor(gph * 5);
    for (let i = 0; i < leaves; i++) {
      const k = (i + 1) / (leaves + 1);
      const side = i % 2 ? 1 : -1;
      const ly = -h * (0.25 + k * 0.7);
      const size = (4 + gph * 7) * (1 - k * 0.35);
      g.fillStyle = i % 3 === 0 ? P.leafHi : i % 3 === 1 ? P.leaf : P.leafDk;
      g.beginPath(); g.ellipse(x + wob * k + side * size * 0.8, ly, size, size * 0.5, side * (0.5 + r() * 0.3), 0, TAU); g.fill();
    }
    if (gph > 0.75) {
      const m = (gph - 0.75) / 0.25;
      g.fillStyle = mix('#9fd07a', '#bde39a', 0.3);
      g.beginPath(); g.arc(x + wob, -h * 0.55, 6 + m * 7, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.beginPath(); g.arc(x + wob - 2, -h * 0.55 - 3, 3 + m * 3, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(60,110,50,0.5)'; g.lineWidth = 1;
      g.beginPath(); g.arc(x + wob, -h * 0.55, 6 + m * 7, 0.4, 2.4); g.stroke();
    }
    if (wet > 0.05) {
      g.fillStyle = `rgba(220,240,255,${0.7 * wet})`;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + (r() - 0.5) * 14, -h * r(), 1.2, 0, TAU); g.fill(); }
    }
  }

  function fixturePanel(g, x, y, w, h, r, light, dark) {
    g.beginPath(); Art.rr(g, x, y, w, h, r);
    g.fillStyle = Art.vgrad(g, y, y + h, light, dark);
    g.fill(); stroke(g, 1.25);
    g.beginPath(); g.moveTo(x + r + 1, y + 1.6); g.lineTo(x + w - r - 1, y + 1.6);
    stroke(g, 0.85, 'rgba(255,232,189,0.44)');
  }

  function fixtureShadow(g, x, w) {
    g.save(); g.translate(x, -1); g.scale(w, 4);
    const shadow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, 'rgba(28,23,23,0.5)');
    shadow.addColorStop(1, 'rgba(28,23,23,0)');
    g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fillStyle = shadow; g.fill();
    g.restore();
  }

  function drawAirConditioner(g) {
    const [x, y, w, h] = POWER_BOUNDS.ac;
    Art.fillRR(g, x + 1.2, y + 2.5, w, h, 4, 'rgba(31,40,37,.28)');
    fixturePanel(g, x, y, w, h, 4, '#e5ddc8', '#a6b4a8');
    Art.fillRR(g, x + 4, y + 10.5, w - 8, 4.4, 1.4, '#526769');
    Art.fillRR(g, x + 5, y + 11.8, w - 10, 1.2, 0.6, '#849892');
    Art.fillRR(g, x + w - 15, y + 4, 10, 4, 1.4, '#687770');
    g.fillStyle = '#a3967c'; g.fillRect(x + 7, y + 5, 9, 1);
  }

  function drawProjection(g, bus, t) {
    const built = bus.built.screen || 0;
    if (!built) return;
    const [x, y, w] = screenRail, screen = bus.projection;
    const drop = (screen?.drop || 0) * 49;
    const down = y + 8;
    g.save();
    // The transverse ceiling rail presents the screen toward the head of the bed.
    g.translate(x, y);
    g.transform(0.87, -0.105, 0, 1, 0, 0);
    g.translate(-x, -y);
    g.globalAlpha *= clamp(built * 1.5, 0, 1);
    if (drop > 1) {
      fixturePanel(g, x + 3, down, w - 6, drop, 1.4, '#e2ddc7', '#c2bb9f');
      if (screen.playing && drop > 2) {
        const room = w - 12, h = 42, left = x + 6, top = down + 3;
        const phase = t - screen.started;
        g.save();
        g.beginPath(); g.rect(left, top, room, Math.min(drop - 1, h)); g.clip();
        g.globalAlpha *= clamp((drop - 10) / 35, 0, 1);
        g.fillStyle = Art.vgrad(g, top, top + h, '#8396ab', '#e4be93');
        g.fillRect(left, top, room, h);
        g.fillStyle = '#f6d6a0'; g.beginPath(); g.arc(left + 45 - Math.sin(phase * 0.47) * 6, top + 11, 4.6, 0, TAU); g.fill();
        for (const [i, color] of ['#859c99', '#5c807a', '#526963'].entries()) {
          g.beginPath(); g.moveTo(left, top + h);
          for (let j = 0; j <= 10; j++) {
            const xx = left + room * j / 10;
            g.lineTo(xx, top + 19 + i * 6 + Math.sin(j * 1.6 + i + phase * (0.33 + i * 0.23)) * (5 + i));
          }
          g.lineTo(left + room, top + h); g.closePath(); g.fillStyle = color; g.fill();
        }
        g.beginPath(); g.moveTo(left + 23, top + h); g.lineTo(left + 34, top + 31); g.lineTo(left + 38, top + 31); g.lineTo(left + 49, top + h);
        g.closePath(); g.fillStyle = '#9c8c76'; g.fill();
        const movieBus = left + 26 + (phase * 5 % 25);
        Art.fillRR(g, movieBus, top + 33, 11, 5.5, 1.4, '#ddd2ae');
        Art.fillRR(g, movieBus + 2, top + 34, 6, 2.1, 0.5, '#627e7d');
        g.fillStyle = '#414745'; g.fillRect(movieBus + 2, top + 38.2, 2, 1.5); g.fillRect(movieBus + 8, top + 38.2, 2, 1.5);
        g.restore();
      }
      fixturePanel(g, x + 1, down + drop - 1, w - 2, 3.6, 1.5, '#9d9c8b', '#586762');
    }
    fixturePanel(g, x, y, w, 8.8, 3, '#c4b497', '#666f61');
    Art.fillRR(g, x + 5, y + 5.8, w - 10, 1.7, 0.8, '#4f5d55');
    fixturePanel(g, x + w - 17, y + 0.8, 11, 5.8, 1.5, '#75857b', '#505c58');
    if (screen?.playing) Art.fillRR(g, x + w - 13, y + 2.7, 3.2, 1.5, 0.7, '#c3d591');
    g.restore();
  }

  function drawClimateAir(g, bus, t) {
    const mode = bus.power?.mode;
    if (!mode || mode === 'off' || bus.speed > 5 || bus.built.ac < 0.95 ||
        bus.built.battery < 0.95 || bus.power.charge < POWER.nightCost) return;
    const [x, y, w, h] = POWER_BOUNDS.ac;
    const color = mode === 'heat' ? '#eac481' : '#9bd0d2';
    g.save();
    Art.fillRR(g, x + w - 12.5, y + 5, 5.6, 1.9, 0.9, color);
    g.strokeStyle = color; g.lineCap = 'round'; g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.85 + i / 3) % 1;
      const top = y + h + 12 * phase;
      const left = x + 11 + 11 * i - 3 * phase;
      g.save();
      g.globalAlpha *= Math.sin(Math.PI * phase) * 0.55;
      g.beginPath();
      g.moveTo(left, top);
      g.quadraticCurveTo(left - 5, top + 3, left - 5, top + 9);
      g.stroke();
      g.restore();
    }
    g.restore();
  }

  function drawBattery(g, bus) {
    if (!bus.built.battery) return;
    const [x, y, w, h] = POWER_BOUNDS.battery;
    g.save();
    g.globalAlpha *= bus.built.battery;
    fixturePanel(g, x, y, w, h, 3.5, '#486b67', '#354946');
    fixturePanel(g, x + 4, y + 4, w - 8, h - 8, 2.5, '#8e9f8c', '#586d61');
    Art.fillRR(g, x + 8, y + 8, w - 16, 10, 1.5, '#2c433e');
    const count = Math.floor(bus.power?.charge || 0);
    for (let i = 0; i < POWER.capacity; i++) {
      Art.fillRR(g, x + 10 + i * 4.8, y + 10, 3.3, 6, 0.6, i < count ? '#c4cd86' : '#597060');
    }
    g.restore();
  }

  function drawTable(g) {
    fixtureShadow(g, -29, 25);
    // Folding stool on the table's right-hand side (the laundry basin keeps the floor on the left);
    // whoever eats or sews sits here facing the bowl
    g.beginPath();
    g.moveTo(-6, -14); g.lineTo(-4, -1);
    g.moveTo(-13, -14); g.lineTo(-16, -1);
    stroke(g, 2.6, '#4d4942');
    fixturePanel(g, -18, -18, 15, 5, 2, '#b78368', '#775043');
    g.beginPath();
    g.moveTo(-39, -33); g.lineTo(-10, -3); g.lineTo(-6, -3);
    g.moveTo(-8, -33); g.lineTo(-38, -3); g.lineTo(-42, -3);
    stroke(g, 4, '#443b35');
    g.beginPath(); g.moveTo(-39, -33); g.lineTo(-10, -3);
    stroke(g, 1, '#b68864');
    g.beginPath(); g.arc(-24, -17, 2.1, 0, TAU); g.fillStyle = '#ddbe8f'; g.fill();
    fixturePanel(g, -41, -36, 38, 7, 2, '#deb077', '#a36c43');
    fixturePanel(g, -17, -41, 13, 4, 1.4, '#92b6a1', '#557d70');
    g.beginPath(); g.moveTo(-5, -48); g.quadraticCurveTo(1, -48, -2, -43); g.lineTo(-5, -43);
    stroke(g, 1.5, '#dcc995');
    fixturePanel(g, -13, -50, 9, 10, 2.3, '#f2e3b9', '#bdaa84');
  }

  function drawCabinet(g) {
    fixtureShadow(g, 13, 13);
    fixturePanel(g, 0, -62, 27, 62, 2.5, '#ba8d62', '#76523c');
    fixturePanel(g, 0, -64, 27, 6, 2, '#dac095', '#a87750');
    fixturePanel(g, 3, -55, 21, 51, 1.5, '#43584b', '#2d3c37');
  }

  function drawFridge(g) {
    fixtureShadow(g, 40, 13);
    fixturePanel(g, 27.5, -64.5, 25, 64.5, 3, '#cfddd0', '#729091');
    fixturePanel(g, 30.2, -60.5, 19.5, 52.5, 2, '#719a9c', '#46676c');
    Art.fillRR(g, 34, -5.5, 12, 2.5, 1, '#69827a');
    Art.fillRR(g, 46, -5.5, 3, 2, 0.8, '#adce93');
  }

  function drawWardrobe(g) {
    fixturePanel(g, -135, -131, 28, 73, 3, '#b88a5f', '#815a45');
    fixturePanel(g, -132, -127, 22, 65.5, 1.6, '#77594a', '#4c443c');
    Art.fillRR(g, -131.5, -118, 21, 1.6, 0.6, '#cfac88');
    Art.fillRR(g, -131.5, -78.5, 21, 2, 0.6, '#aa7d53');
  }

  function drawGarment(g, x, y, id, size, sway = 0, wet = false) {
    const item = id === 'quilt' ? CLOTHES.quilt : CLOTHES.items[id];
    if (!item) return;
    g.save(); g.translate(x, y); g.scale(size, size); g.transform(1, 0, sway / 28, 1, 0, 0);
    g.beginPath();
    g.moveTo(-5, 0); g.lineTo(-10, 2); g.lineTo(-15, 10); g.lineTo(-10, 13);
    g.lineTo(-7, 9); g.lineTo(-8, 27);
    g.quadraticCurveTo(0, 29, 8, 27);
    g.lineTo(7, 9); g.lineTo(10, 13); g.lineTo(15, 10);
    g.lineTo(10, 2); g.lineTo(5, 0); g.quadraticCurveTo(0, 6, -5, 0); g.closePath();
    g.fillStyle = Art.vgrad(g, 0, 28, wet ? item.shade : item.color, item.shade);
    g.fill(); stroke(g, 1.45, '#4a5150');
    g.beginPath(); g.moveTo(0, 4); g.lineTo(0, 27); g.moveTo(2, 11); g.lineTo(6, 11);
    stroke(g, 1.2, 'rgba(250,233,197,0.46)');
    if (id === 'quilt') {
      for (const y of [8, 14, 20, 25]) {
        g.beginPath(); g.moveTo(-7, y); g.quadraticCurveTo(0, y + 2, 7, y);
        stroke(g, 1.1, '#355a59');
      }
      Art.fillRR(g, -5, -1, 10, 3.6, 1.5, '#d6c8a0');
    }
    g.restore();
  }
  Art.drawGarment = drawGarment;
  // garments are drawn at the hero's own size: the jacket body matches the torso of whoever is playing
  const garmentScale = () => { const t = Art.heroPart?.('torso'); return t ? t.meta.h * t.upp / 30 : 0.8; };
  Art.garmentScale = garmentScale;
  // a folded garment (carried, or soaking in the basin), sized from the same torso
  function drawFolded(g, x, y, id, size = 1, wet = false) {
    const item = CLOTHES.items[id];
    if (!item) return;
    const k = garmentScale() * size;
    g.save(); g.translate(x, y); g.scale(k, k);
    g.beginPath(); Art.rr(g, -12, -9, 24, 10, 3);
    g.fillStyle = Art.vgrad(g, -9, 1, wet ? item.shade : item.color, item.shade);
    g.fill(); stroke(g, 1.4, '#4a5150');
    g.beginPath(); g.moveTo(-12, -4.5); g.lineTo(12, -4.5); g.moveTo(-3, -9); g.lineTo(0, -6); g.lineTo(3, -9);
    stroke(g, 1.1, 'rgba(250,233,197,0.5)');
    g.restore();
  }
  Art.drawFolded = drawFolded;

  function drawWardrobeContents(g, bus, sprites) {
    const { cargo, lifeActivity, cabinStockOpen } = bus;
    const open = lifeActivity?.id === 'wardrobe'
      ? Ease.inOutSine(clamp((lifeActivity.progress - 0.22) / 0.62, 0, 1))
      : Number(cabinStockOpen === 'wardrobe');
    if (open > 0.03 && bus.clothing) {
      g.save(); g.beginPath(); g.rect(-132, -124, 23, 50); g.clip();
      if (bus.storedQuilt) drawGarment(g, -117, -114, 'quilt', garmentScale());
      Object.entries(bus.clothing.pieces).forEach(([id, piece], i) => {
        const taken = lifeActivity?.id === 'wardrobe' && lifeActivity.take === id && lifeActivity.progress > 0.6;
        if (id !== bus.clothing.worn && piece.state === 'clean' && !taken) {
          const x = -124 + i * 6;
          g.beginPath(); g.moveTo(x + 1, -120); g.quadraticCurveTo(x - 3, -121, x, -116); g.lineTo(x, -113);
          stroke(g, 0.85, '#d8ccaf');
          drawGarment(g, x, -113, id, garmentScale());
        }
      });
      g.restore();
      if (cargo.cloth > 0) Art.blit(g, sprites.stock.cloth, -121, -63, 0.95, 0.95);
    }
    const face = lerp(23, 3.5, open);
    g.save();
    g.translate(-132, 0); g.scale(face / 23, 1);
    fixturePanel(g, 0, -127, 23, 65, 1.5, '#d2aa7a', '#a47650');
    fixturePanel(g, 2, -123, 19, 46, 1.2, '#bc976e', '#987353');
    for (const y of [-116, -110, -104, -98, -92, -86]) {
      Art.fillRR(g, 4, y, 15, 1.15, 0.55, '#80654f');
    }
    Art.fillRR(g, 17, -65, 3.4, 8.8, 1.4, '#775844');
    Art.fillRR(g, 17.5, -65.5, 2.4, 2.5, 0.7, '#efca8f');
    g.restore();
  }

  function drawStove(g) {
    fixtureShadow(g, 78, 26);
    fixturePanel(g, 56, -44, 44, 44, 2.6, '#7e9c9d', '#47646c');
    fixturePanel(g, 54, -50, 48, 10, 2.4, '#b4c1b7', '#758985');
    fixturePanel(g, 61, -30, 34, 24, 2, '#536c71', '#354d56');
    g.beginPath(); g.moveTo(66, -26); g.lineTo(90, -26);
    stroke(g, 1.5, '#8aa4a4');
    for (const x of [64, 71, 89, 96]) {
      g.beginPath(); g.arc(x, -36, 1.9, 0, TAU); g.fillStyle = '#d7c5a1'; g.fill();
    }
    g.beginPath(); g.ellipse(74, -49, 13, 2.8, 0, 0, TAU);
    g.fillStyle = '#354348'; g.fill();
    g.beginPath(); g.moveTo(67, -59); g.bezierCurveTo(66, -76, 82, -76, 83, -61);
    stroke(g, 2.1, '#4f3c37');
    g.beginPath(); g.moveTo(83, -58); g.lineTo(93, -63); g.lineTo(93, -58); g.lineTo(85, -54);
    g.fillStyle = '#ae6354'; g.fill(); stroke(g, 1.1);
    fixturePanel(g, 64, -62, 23, 12, 5, '#cb7f65', '#984b42');
    Art.fillRR(g, 70, -65, 11, 3, 1.5, '#573b36');
  }

  /* a compact wall-mounted filter on the narrow wall between the second and third windows (x 0..24):
     sand-and-charcoal canister on the left, clear-water tank on the right, a tap at the bottom */
  const PURIFIER = { x: 0, w: 24, top: -125, tap: [12, -79] };
  function drawPurifier(g) {
    Art.fillRR(g, 1.5, -122, 21, 38, 3, 'rgba(35,43,37,0.22)');
    fixturePanel(g, 0, -125, 24, 4, 1.5, '#c7ad84', '#8a654a');
    fixturePanel(g, 2, -120, 20, 29, 3, '#a5aea0', '#637973');
    fixturePanel(g, 4, -117, 7, 21, 2, '#b6a083', '#77634c');
    g.strokeStyle = 'rgba(70,52,36,0.55)'; g.lineWidth = 0.7;
    for (const y of [-111, -105, -100]) { g.beginPath(); g.moveTo(5, y); g.lineTo(10, y); g.stroke(); }
    fixturePanel(g, 13, -116, 7, 19, 2, '#a9c8bb', '#68948d');
    Art.fillRR(g, 13.8, -106, 5.4, 8, 1, '#76b7be');
    Art.fillRR(g, 14, -106, 5, 1, 0.5, '#c4dfd9');
    g.beginPath(); g.moveTo(7.5, -117); g.lineTo(7.5, -121); g.quadraticCurveTo(8, -123, 11, -123);
    g.lineTo(16.5, -123); g.lineTo(16.5, -116);
    stroke(g, 1.7, '#49554d');
    g.beginPath(); g.arc(20, -118.5, 1.2, 0, TAU); g.fillStyle = '#c3db9c'; g.fill();
    fixturePanel(g, 1, -91, 22, 4, 1.5, '#bcaa8b', '#776754');
    g.beginPath(); g.moveTo(16.5, -87); g.lineTo(16.5, -84); g.quadraticCurveTo(16.5, -81, 13, -81);
    stroke(g, 1.9, '#4e675f');
    fixturePanel(g, 10, -82.5, 4.5, 3, 1, '#afbb9d', '#6b8074');
  }

  function drawShower(g) {
    fixtureShadow(g, -78, 26);
    fixturePanel(g, -102, -97, 48, 96, 5, '#a8b6b0', '#547775');
    fixturePanel(g, -99, -92, 41, 83, 2.2, '#8cadad', '#557d80');
    for (let y = -77; y < -9; y += 16) {
      g.beginPath(); g.moveTo(-98, y); g.lineTo(-59, y);
      stroke(g, 0.85, 'rgba(54,96,98,0.52)');
    }
    g.beginPath(); g.moveTo(-61, -43); g.lineTo(-61, -79); g.quadraticCurveTo(-61, -86, -66, -83);
    stroke(g, 2.6, '#d7d4c1');
    g.beginPath(); g.moveTo(-65, -83); g.lineTo(-72, -80);
    stroke(g, 3.2, '#d7d4c1');
    g.beginPath(); g.moveTo(-98, -93); g.lineTo(-57, -93); stroke(g, 2.3, '#cfc9aa');
    g.beginPath();
    g.moveTo(-73, -90); g.quadraticCurveTo(-63, -87, -58, -90);
    g.lineTo(-58, -6); g.quadraticCurveTo(-69, -10, -79, -6);
    g.quadraticCurveTo(-71, -34, -78, -55); g.closePath();
    g.fillStyle = Art.vgrad(g, -90, -6, '#cb907f', '#8e575d');
    g.fill(); stroke(g, 1.05);
    g.beginPath(); g.moveTo(-64, -88); g.quadraticCurveTo(-68, -48, -63, -8);
    stroke(g, 2, 'rgba(255,219,189,0.26)');
    fixturePanel(g, -103, -10, 51, 10, 3, '#b4c3ba', '#7d9491');
  }

  function drawToilet(g) {
    // drawn as the old door-side toilet, mirrored into the wet room: tank on the left wall, bowl facing right
    g.save(); g.translate(BUS.slots.toilet, 0); g.scale(-1, 1); g.translate(-114, 0);
    fixturePanel(g, 94, -6, 14, 5, 1.6, '#a98e66', '#705d46');
    g.save(); g.translate(103, -49);
    fixturePanel(g, 8, 5, 14, 22, 3, '#b6c9bd', '#708e86');
    fixturePanel(g, 1, 25, 21, 5, 2, '#f1efdb', '#b8c8b6');
    g.beginPath(); g.moveTo(2, 30); g.quadraticCurveTo(4, 39, 10, 39);
    g.lineTo(8, 46); g.lineTo(20, 46); g.lineTo(18, 37); g.lineTo(22, 30); g.closePath();
    g.fillStyle = '#a8bdb1'; g.fill(); stroke(g, 1.4); g.stroke();
    g.fillStyle = '#e9c88c'; g.fillRect(16, 9, 3, 4);
    g.restore();
    g.restore();
  }

  Art.drawWasteBox = function (g, bus) {
    const p = Math.max(bus.built.toilet || 0, bus.built.shower || 0);
    if (!p) return;
    const prog = bus.lifeActivity?.id === 'cleanWaste' ? bus.lifeActivity.progress : 0;
    const out = Ease.inOutSine(clamp((prog - 0.16) / 0.22, 0, 1)) * (1 - Ease.inOutSine(clamp((prog - 0.78) / 0.20, 0, 1)));
    const pour = Math.sin(Math.PI * clamp((prog - 0.41) / 0.40, 0, 1));
    g.save();
    g.translate(BUS.slots.waste, 40);
    g.globalAlpha *= clamp(p, 0, 1);
    if (out > 0) {
      fixturePanel(g, -32, -10, 63, 9, 2, '#475853', '#283a37');
      Art.fillRR(g, -66, 24, 39, 7, 2, '#798078');
    }
    g.translate(-35 * out, 16 * out);
    g.rotate(-pour * 0.35);
    fixturePanel(g, -30, -9, 60, 20, 4, '#647971', '#354740');
    fixturePanel(g, -24, -5, 25, 12, 2, '#354540', '#24302b');
    const fill = Math.min(3, bus.wasteLevel || 0);
    if (fill) {
      g.fillStyle = fill > 1 ? '#d9935d' : '#a9ab69';
      g.fillRect(-22, 4 - fill * 2, 21, fill * 2);
    }
    fixturePanel(g, -25, -6, 13, 5, 2, '#b3b5a7', '#7b8175');
    g.restore();
  };

  function drawCrossbow(g) {
    fixturePanel(g, -212, -71, 41, 10, 2.4, '#aebbb5', '#5b6c6b');
    fixturePanel(g, -201, -78, 9, 14, 1.8, '#879995', '#4a575b');
    g.beginPath();
    g.moveTo(-217, -82); g.lineTo(-184, -82); g.lineTo(-164, -75);
    g.lineTo(-165, -71); g.lineTo(-182, -74); g.lineTo(-189, -77); g.lineTo(-217, -77);
    g.closePath();
    g.fillStyle = Art.vgrad(g, -82, -71, '#ce9b6a', '#78523a');
    g.fill(); stroke(g, 1.2);
    g.beginPath(); g.moveTo(-204, -91); g.quadraticCurveTo(-224, -84, -210, -74);
    stroke(g, 3.2, '#687f7c');
    g.beginPath(); g.moveTo(-204, -91); g.lineTo(-203, -81); g.lineTo(-210, -74);
    stroke(g, 0.9, '#e3dac3');
    g.beginPath(); g.moveTo(-212, -84); g.lineTo(-192, -84);
    stroke(g, 1.55, '#ded8c8');
    g.beginPath(); g.moveTo(-195, -62); g.lineTo(-191, -55);
    stroke(g, 2.2, '#657570');
    fixturePanel(g, -195, -59, 7, 4, 1.8, '#c1936a', '#805e47');
  }

  function drawEndBow(g, recoil) {
    fixturePanel(g, -277, -105, 13, 48, 3, '#9ba29b', '#596e6c');
    fixturePanel(g, -299, -74, 31, 8, 2, '#aeb3a9', '#566b69');
    g.beginPath();
    g.moveTo(-295, -66); g.lineTo(-274, -56);
    stroke(g, 3.5, '#677d79');
    for (const y of [-98, -62]) Art.fillRR(g, -272, y, 3, 3, 1, '#ded8b6');
    g.translate(-495 + 3 * recoil, 0);
    g.scale(-1, 1);
    drawCrossbow(g);
  }

  function drawSideBow(g, mount, recoil) {
    const [x, y] = mount.workAt, [tipX, tipY] = mount.muzzle;
    fixturePanel(g, x - 10, y - 5, 20, 10, 3, '#a3afa5', '#5d6c67');
    g.translate(tipX, tipY);
    g.rotate(Math.atan2(tipY - y, tipX - x));
    g.translate(-3 * recoil, 0);
    fixturePanel(g, -26, -4, 24, 7, 2, '#ad8764', '#735644');
    g.beginPath(); g.moveTo(-13, -12); g.quadraticCurveTo(0, 0, -13, 12);
    stroke(g, 3.2, '#77908b');
    g.beginPath(); g.moveTo(-13, -12); g.lineTo(-19, 0); g.lineTo(-13, 12);
    stroke(g, 0.9, '#e3dac3');
    g.beginPath(); g.moveTo(-19, 0); g.lineTo(1, 0); stroke(g, 1.8, '#d2c4aa');
  }

  Art.drawVehicleBows = function (g, bus, t) {
    for (const [direction, { id }] of Object.entries(BOW_MOUNTS)) {
      const p = clamp(bus.built[id] || 0, 0, 1);
      if (!p && bus.ghost !== id) continue;
      const shot = bus.bowShots?.[direction];
      const recoil = shot ? clamp(1 - (t - shot.at) * 12, 0, 1) : 0;
      g.save();
      g.globalAlpha *= p || (0.46 + 0.14 * Math.sin(t * 6));
      if (direction === 'front') {
        const mount = bowMounts.front;
        const [x, y] = mount.workAt;
        fixturePanel(g, x - 15, y - 3, 30, 5, 2, '#96a39c', '#546663');
        // Two short feet on the solid crown above the curved windshield.
        for (const dx of [-10, 8]) fixturePanel(g, x + dx, y + 1, 4, dx < 0 ? 2 : 9, 1, '#94a199', '#536662');
        drawSideBow(g, mount, recoil);
      } else if (direction === 'rear') {
        drawEndBow(g, recoil);
      } else drawSideBow(g, bowMounts[direction], recoil);
      g.restore();
    }
  };

  /* cargo pile shows what the inventory holds */
  // A handful of physical items represent each stack. Exact quantities are shown in the cabin HUD.
  const STOCK_ITEMS = {
    water(g) {
      g.beginPath(); g.moveTo(-1.5, -12.5); g.lineTo(1.5, -12.5);
      g.quadraticCurveTo(1.6, -10, 3.2, -9); g.lineTo(3.2, -1.5);
      g.quadraticCurveTo(3, 0, 1.6, 0); g.lineTo(-1.6, 0);
      g.quadraticCurveTo(-3.2, 0, -3.2, -1.5); g.lineTo(-3.2, -9);
      g.quadraticCurveTo(-1.6, -10, -1.5, -12.5);
      g.closePath();
      g.fillStyle = Art.vgrad(g, -12, 0, '#d7f1f0', '#80b9ca'); g.fill();
      stroke(g, 0.7, '#496c79');
      Art.fillRR(g, -2, -14, 4, 2.3, 0.6, '#3c769d');
      g.fillStyle = '#e2eee6'; g.fillRect(-2.8, -7.3, 5.7, 3.4);
      g.fillStyle = '#6ba7bb'; g.fillRect(-2.8, -5.5, 5.7, 1);
      g.fillStyle = 'rgba(251,255,246,.64)'; g.fillRect(-2, -10, 0.7, 6);
    },
    food(g) {
      fixturePanel(g, -3.9, -9, 7.8, 9, 1, '#bc775a', '#905042');
      Art.fillRR(g, -3.9, -9.7, 7.8, 1.7, 0.6, '#c7c9bc');
      g.fillStyle = '#e3c998'; g.fillRect(-3.3, -5.9, 6.6, 2.4);
    },
    wood(g) {
      fixturePanel(g, -8, -3.9, 16, 3.9, 0.6, '#d6a775', '#936b49');
      fixturePanel(g, -6, -7.5, 13, 3.4, 0.55, '#bd8e5b', '#885f3d');
    },
    scrap(g) {
      g.beginPath(); g.moveTo(-5, 0); g.lineTo(-6, -5); g.lineTo(-1, -6.5);
      g.lineTo(1, -4); g.lineTo(5, -6); g.lineTo(5.5, 0); g.closePath();
      g.fillStyle = '#82939a'; g.fill(); stroke(g, 0.8, '#495e67');
      g.fillStyle = '#c0c6bb'; g.fillRect(-4, -3.5, 2.3, 1.2);
    },
    wire(g) {
      g.beginPath(); g.ellipse(0, -3.25, 4.6, 3, 0, 0, TAU);
      stroke(g, 2.3, '#7b4c3b'); stroke(g, 1, '#c48255');
      g.beginPath(); g.moveTo(4.2, -3.4); g.quadraticCurveTo(5.5, -2.2, 6, -0.6); stroke(g, 0.8, '#dba37b');
    },
    cloth(g) {
      fixturePanel(g, -5.2, -4, 10.4, 4, 1.2, '#cda68e', '#a37967');
      fixturePanel(g, -4.4, -7, 9, 3, 1.1, '#e7d5b2', '#a9967d');
    },
    seed(g) {
      fixturePanel(g, -3.5, -9.5, 7, 9.5, 0.8, '#e5cca0', '#c5a270');
      Art.fillRR(g, -2.1, -6.8, 4.2, 3.3, 0.9, '#7b9b66');
    },
    veg(g) {
      for (const [x, y, c] of [[-3, -3, '#77964c'], [2.6, -3.6, '#729456'], [0, -5.4, '#9eb973']]) {
        g.beginPath(); g.ellipse(x, y, 3.6, 3.3, -0.5, 0, TAU);
        g.fillStyle = c; g.fill(); stroke(g, 0.65, '#52754c');
      }
    },
    meal(g) {
      fixturePanel(g, -6, -5.8, 12, 5.8, 1.3, '#ba9869', '#8e704f');
      Art.fillRR(g, -6.5, -7.2, 13, 2.8, 0.8, '#e3cda4');
      g.fillStyle = '#8fa29a'; g.fillRect(-6, -4, 12, 1);
    },
    hardware(g) {
      fixturePanel(g, -4.1, -6.7, 8.2, 6.7, 1, '#d7ae79', '#967247');
      Art.fillRR(g, -0.9, -5.8, 1.8, 5.3, 0.6, '#f0d1a0');
      g.fillStyle = '#786149'; g.fillRect(-3.3, -4.5, 1.2, 1.1); g.fillRect(2.1, -4.5, 1.2, 1.1);
    },
    cooler(g) {
      g.beginPath(); g.moveTo(-2.5, -5); g.lineTo(-2.5, -8); g.lineTo(3.5, -8);
      stroke(g, 1.2, '#bbc1b3');
      fixturePanel(g, -4.1, -6, 8.2, 6, 1.5, '#7fa8ac', '#466d7b');
    },
    plumbing(g) {
      g.beginPath(); g.ellipse(-0.4, -3.3, 3.1, 2.5, 0, 0, TAU); stroke(g, 2, '#4e6657');
      stroke(g, 0.85, '#a2b88e');
      Art.fillRR(g, 1.3, -5.8, 3, 1.8, 0.6, '#d1b38b');
    },
    batteryCell(g) {
      Art.fillRR(g, -2.9, -8.1, 1.5, 2.3, 0.5, '#b6bca0');
      Art.fillRR(g, 1.4, -8.1, 1.5, 2.3, 0.5, '#b6bca0');
      fixturePanel(g, -4, -6.6, 8, 6.6, 1, '#819882', '#53685a');
      Art.fillRR(g, -2, -4.2, 4, 1.1, 0.5, '#d1cc98');
    },
    acCore(g) {
      fixturePanel(g, -4.8, -6.2, 9.6, 6.2, 1.1, '#b8beb0', '#738887');
      Art.fillRR(g, -3.5, -3.3, 7, 1.6, 0.7, '#536869');
    },
  };

  const cabinetRows = [
    ['wood', 13, -42, 1, 0, 1], ['scrap', 8.5, -25, 1, 0, 0.87], ['wire', 19, -25, 1, 0, 0.87],
    ['cloth', 7.5, -7, 1, 0, 0.7], ['seed', 15, -7, 1, 0, 0.75], ['food', 21, -7, 1, 0, 0.8],
  ];
  const fridgeRows = [
    ['water', 34, -40, 3, 6, 0.86], ['veg', 35, -22, 2, 8, 0.67], ['meal', 35, -9, 2, 8, 0.63],
  ];
  const crateRows = [
    ['wood', 12, -17, 1, 0, 0.84], ['scrap', 20, -14, 1, 0, 0.65], ['wire', 17, -22, 1, 0, 0.65],
    ['cloth', 8, -3, 1, 0, 0.65], ['seed', 14, -3, 1, 0, 0.65], ['food', 20, -3, 1, 0, 0.7],
  ];
  const pantryRows = [
    ['water', 32, -4, 3, 5, 0.72], ['veg', 48, -2.8, 1, 0, 0.62], ['meal', 46, -13, 1, 0, 0.78],
  ];
  const wardrobeRows = [['cloth', -121, -63, 1, 0, 0.95]];
  const partRows = YW.DATA.FURNISHING_PARTS.map((key, index) => [key, 4 + index * 4.6, -64, 1, 0, 0.58]);
  const cratePartRows = partRows.map(([key, x, , cap, spacing, scale]) => [key, x, -23, cap, spacing, scale]);

  const supplyCanX = () => BUS.door;   // the toilet now lives in the shower stall, the door side is free
  Art.cargoSpot = function (bus, key) {
    if (key === 'fuel') return [supplyCanX(bus) + 18, -11];
    if (key === 'rain') return bus.built.barrel
      ? [BUS.slots.barrel, BUS.roof - 52] : [supplyCanX(bus) + 6, -11];
    const stock = YW.DATA.CABIN_STOCK;
    let rows = bus.built.cabinet ? cabinetRows : crateRows;
    if (stock.fridge.includes(key)) rows = bus.built.fridge ? fridgeRows : pantryRows;
    else if (stock.wardrobe.includes(key) && bus.built.wardrobe) rows = wardrobeRows;
    else if (stock.parts.includes(key)) rows = bus.built.cabinet ? partRows : cratePartRows;
    const entry = rows.find(([id]) => id === key);
    return entry ? [entry[1], entry[2] - 5] : null;
  };

  function renderStock(g, inv, sprites, rows, skip = '') {
    for (const [key, x, y, cap, spacing, scale] of rows) {
      if (key === skip) continue;
      for (let n = 0, count = Math.min(inv[key] || 0, cap); n < count; n++) {
        Art.blit(g, sprites.stock[key], x + n * spacing, y, scale, scale);
      }
    }
  }

  function drawStorage(g, bus, sprites) {
    const { built, cargo } = bus;
    const groupOpen = bus.cabinStockOpen;
    const clothInWardrobe = built.wardrobe > 0.95 ? 'cloth' : '';
    const hasParts = YW.DATA.FURNISHING_PARTS.some((key) => cargo[key] > 0);
    if (clothInWardrobe) drawWardrobeContents(g, bus, sprites);
    if (built.cabinet > 0.95) {
      for (const y of [-42, -25, -7]) Art.fillRR(g, 3.5, y, 20, 2, 0.6, '#99704c');
      renderStock(g, cargo, sprites, cabinetRows, clothInWardrobe);
      if (hasParts) renderStock(g, cargo, sprites, partRows);
      if (groupOpen !== 'cabinet') {
        fixturePanel(g, 3, -55, 21, 16, 1.4, '#9bb0a0', '#67857b');
        Art.fillRR(g, 10, -49, 7, 1.4, 0.6, '#e4c99d');
        // Wired lower panels keep stored items visible in the cutaway.
        g.fillStyle = 'rgba(92,125,109,0.27)'; g.fillRect(4, -38, 19, 32);
        for (const x of [5, 13.5, 22.4]) Art.fillRR(g, x, -38, 1.4, 32, 0.5, '#9bb2a3');
      } else {
        fixturePanel(g, 0, -54, 4.1, 49, 1, '#a6bbab', '#627f73');
      }
    } else if (!built.cabinet && (hasParts || YW.DATA.CABIN_STOCK.cabinet.some((key) => key !== clothInWardrobe && cargo[key] > 0))) {
      fixturePanel(g, 0, -16, 26, 16, 2, '#ba8e61', '#846145');
      renderStock(g, cargo, sprites, crateRows, clothInWardrobe);
      Art.fillRR(g, 0, -2, 26, 2, 0.5, '#75513b');
      if (hasParts) {
        fixturePanel(g, 1.5, -23, 24, 5.5, 1.4, '#a19678', '#716650');
        renderStock(g, cargo, sprites, cratePartRows);
      }
    }

    if (built.fridge > 0.95) {
      for (const y of [-40, -22]) Art.fillRR(g, 31, y, 17.5, 1.65, 0.5, '#9ab6ad');
      renderStock(g, cargo, sprites, fridgeRows);
      if (groupOpen === 'fridge') {
        fixturePanel(g, 49, -61, 3.3, 54, 0.9, '#e2e8d9', '#8eaba8');
      } else {
        g.beginPath(); Art.rr(g, 30, -61, 20, 54, 2);
        g.fillStyle = 'rgba(182,217,211,0.13)'; g.fill(); stroke(g, 1, '#8aa9a7');
        g.beginPath(); g.moveTo(32, -58); g.lineTo(36.5, -58); g.lineTo(32, -43); g.closePath();
        g.fillStyle = 'rgba(228,242,226,0.35)'; g.fill();
        Art.fillRR(g, 47, -39, 1.6, 10, 0.7, '#dce5d9');
      }
    } else if (!built.fridge && YW.DATA.CABIN_STOCK.fridge.some(key => cargo[key] > 0)) {
      fixturePanel(g, 27.5, -8, 25, 8, 1.7, '#a6b4ac', '#6f8780');
      renderStock(g, cargo, sprites, pantryRows);
    }
  }

  function drawFuelCan(g, x, water = false) {
    fixturePanel(g, x, -18, 11.7, 18, 1.5, water ? '#79a9bc' : '#ca644f', water ? '#466f85' : '#8d483f');
    g.fillStyle = '#333b3b'; g.fillRect(x + 2, -20.4, 4.4, 2.5);
    g.beginPath(); g.moveTo(x + 3.2, -13); g.lineTo(x + 9, -7); g.moveTo(x + 9, -13); g.lineTo(x + 3.2, -7);
    stroke(g, 0.8, 'rgba(46,52,52,0.47)');
  }

  function drawSteam(g, x, y, t, alpha = 0.75) {
    for (let i = 0; i < 3; i++) {
      const age = (t * 0.95 + i / 3) % 1;
      const px = x + (i - 1) * 4 + Math.sin(age * 9 + i) * 2, py = y - age * 18;
      g.beginPath();
      g.moveTo(px - 1, py + 3);
      g.quadraticCurveTo(px + 3, py, px, py - 4);
      stroke(g, 1.0 + age, `rgba(238,234,204,${alpha * Math.sin(age * Math.PI)})`);
    }
  }

  function drawSewingMachine(g, bus, t) {
    const x = BUS.slots.table - 11, y = -37;
    g.save(); g.translate(x, y); g.scale(-1, 1);   // faces the stool on the right
    if (!bus.built.table) {
      fixturePanel(g, -18, 1, 38, 4, 1.6, '#c99f73', '#987250');
      g.beginPath(); g.moveTo(-15, 5); g.lineTo(13, 36); g.moveTo(16, 5); g.lineTo(-12, 36); stroke(g, 2.4, '#7d6d55');
    }
    fixturePanel(g, -16, -3, 33, 4, 1.4, '#748780', '#334d4d');
    fixturePanel(g, 4, -17, 9, 15, 2, '#74978b', '#45655e');
    fixturePanel(g, -12, -19, 24, 6, 2.6, '#94ad98', '#536f62');
    fixturePanel(g, -12, -16, 4, 7, 1.1, '#89a194', '#506a60');
    Art.fillRR(g, -2, -24, 4, 5, 1, '#c39578');
    const feed = Math.sin(t * 10);
    g.beginPath(); g.moveTo(-24 + feed, -4); g.lineTo(-4, -4.8); g.lineTo(-3, -2);
    g.quadraticCurveTo(-15, -2, -19, 3); g.lineTo(-24, 9 + feed);
    g.lineTo(-29, 6 + feed); g.closePath(); g.fillStyle = CLOTHES.quilt.color; g.fill(); stroke(g, 0.8, CLOTHES.quilt.shade);
    g.beginPath(); g.moveTo(-10, -10); g.lineTo(-10, -6 + feed * 1.3); stroke(g, 0.9, '#e4d6ad');
    g.beginPath(); g.arc(14, -13, 5, 0, TAU); g.fillStyle = '#526663'; g.fill(); stroke(g, 1.2);
    g.beginPath(); g.moveTo(14, -13); g.lineTo(14 + 4 * Math.cos(t * 10), -13 + 4 * feed);
    stroke(g, 1.1, '#cdbb93');
    g.restore();
  }

  function drawMeal(g, t, progress) {
    const x = BUS.slots.table, y = -42;
    if (progress < 0.9) drawSteam(g, x, y - 3, t, 0.4);
    g.beginPath(); g.ellipse(x, -35.7, 9, 2.1, 0, 0, TAU);
    g.fillStyle = 'rgba(52,40,28,0.35)'; g.fill();
    g.beginPath(); g.moveTo(x - 8, y); g.quadraticCurveTo(x - 7, -35.9, x, -35.6);
    g.quadraticCurveTo(x + 7, -35.9, x + 8, y);
    g.fillStyle = Art.vgrad(g, y, -35.6, '#9dbeae', '#568675'); g.fill(); stroke(g, 0.85);
    g.beginPath(); g.ellipse(x, y, 8, 2.7, 0, 0, TAU);
    g.fillStyle = progress < 0.86 ? '#d7a86a' : '#adc4b4'; g.fill(); stroke(g, 0.85);
    if (progress < 0.86) {
      g.fillStyle = '#778e52'; g.fillRect(x - 2, y - 1, 2, 1.5);
      g.fillStyle = '#e4cd92'; g.fillRect(x + 2, y, 2, 1);
    }
  }

  /* The wet room in use. Shower: the hero steps in behind the curtain still dressed, undresses there (the clothes go
     over the curtain rail), washes, dries and dresses in the clean set before the curtain opens again. Through the
     thin curtain only a soft, blurred figure shows. Toilet: the same curtain is simply drawn while seated. */
  const SHOWER_X = -68;                    // where the bather stands: the right half of the stall, clear of the toilet
  function drawShowerInUse(g, t, pose) {
    const { progress, running, garment } = pose;
    const shower = pose.id === 'shower';
    const closed = Ease.inOutSine(clamp(Math.min(progress / 0.18, (1 - progress) / 0.18), 0, 1));
    if (closed <= 0) return;
    const x0 = -58 - 43 * closed, x1 = -57, top = -91, bottom = -9;
    const T = CLOTHES.shower;
    if (shower && running && closed > 0.75) {
      for (let i = 0; i < 12; i++) {
        const fall = (t * 2.75 + i * 0.129) % 1;
        const x = SHOWER_X - 2.6 + (i % 5 - 2) * (0.55 + fall * 2.6);
        const y = -77 + fall * 66;
        g.beginPath(); g.moveTo(x, y);
        g.lineTo(x + (i % 5 - 2) * 0.46, y + 3.7 + (i % 3));
        stroke(g, 1.15, `rgba(194,232,229,${Math.sin(fall * Math.PI) * 0.78})`);
      }
    }
    // feet under the hem: boots while dressed, bare feet in between
    if (shower && closed > 0.6) {
      const bare = progress >= T.undress + 0.06 && progress < T.dressed - 0.04;
      for (const dx of [-3.5, 3.5]) {
        g.beginPath(); Art.rr(g, SHOWER_X + dx - 3, -6, 7, 5, 2);
        g.fillStyle = bare ? (YW.HERO_META?.[Art.heroId()]?._skin || '#dca98d') : '#5b4637'; g.fill();
      }
    }
    g.save();
    // the curtain: thin cloth, lit from the stall's lamp side
    g.beginPath();
    g.moveTo(x0, top); g.lineTo(x1, top);
    g.lineTo(x1 + 1, bottom);
    g.quadraticCurveTo(x1 - 10, bottom - 3, x1 - 16, bottom);
    g.quadraticCurveTo(x0 + 5, bottom - 2, x0 - 1, bottom + 1);
    g.quadraticCurveTo(x0 + 1, -54, x0, top); g.closePath();
    g.fillStyle = Art.vgrad(g, top, bottom, 'rgba(232,196,180,0.92)', 'rgba(184,140,140,0.95)');
    g.fill(); stroke(g, 1.15, 'rgba(84,62,59,0.9)');
    g.clip();
    if (shower && closed > 0.6 && progress < CLOTHES.shower.dressed) drawBather(g, t, pose);
    for (let i = 0; i < 5; i++) {
      const x = lerp(x0 + 4, x1 - 4, i / 4);
      const wave = Math.sin(t * 4.5 + i) * closed;
      g.beginPath();
      g.moveTo(x, top + 2); g.bezierCurveTo(x - 1, -69, x + 2 + wave, -28, x + 1, bottom);
      stroke(g, 1.5, i % 2 ? 'rgba(105,58,72,0.22)' : 'rgba(255,222,196,0.3)');
    }
    g.restore();
    if (!shower) return;
    // the clothes taken off behind the curtain hang over its rail until the curtain opens again
    if (garment && closed > 0.6) {
      if (progress >= T.undress + 0.04) drawFolded(g, -88, top - 1, garment, 0.95);
    }
    if (pose.fresh && progress < T.dressed - 0.07) {
      g.beginPath(); g.moveTo(-106, -67); g.lineTo(-106, -61); stroke(g, 1.5, '#806b5b');
      drawGarment(g, -106, -60, pose.fresh, garmentScale(), 1.1 * Math.sin(t * 5));
    }
    if (!running || closed < 0.82) return;
    for (let i = 0; i < 5; i++) {
      const age = (t * 3.6 + i / 5) % 1;
      const x = -80 + ((i * 11) % 24), y = -6 - Math.sin(age * Math.PI) * 5;
      g.fillStyle = `rgba(180,219,218,${Math.sin(Math.PI * age) * 0.64})`;
      g.fillRect(x + age * 3, y, 1.3, 2);
    }
    drawSteam(g, SHOWER_X, -92, t, 0.39);
  }

  /* the soft figure seen through the curtain. Adults read as a warm, skin-toned blur once undressed; the child hero
     stays a plain neutral shadow throughout. No detail survives the blur and the cloth either way. */
  function drawBather(g, t, pose) {
    const T = CLOTHES.shower, p = pose.progress, kid = Art.heroId() === 'kid';
    const undressing = p >= T.undress && p < T.waterOn - 0.02, dressing = p >= T.dressed - 0.08 && p < T.dressed;
    const nude = p >= T.undress + 0.06 && p < T.dressed - 0.04;
    const scrub = pose.running ? Math.sin(t * 4.5) : 0;
    // arms: up over the head while pulling a top off or on, otherwise washing / at the sides
    const lift = undressing ? Math.max(0, Math.sin((p - T.undress) / (T.waterOn - T.undress) * Math.PI * 2)) : dressing ? Math.sin((p - T.dressed + 0.08) / 0.08 * Math.PI) : 0;
    const bend = undressing && p > T.undress + 0.07 ? Math.sin((p - T.undress - 0.07) / 0.05 * Math.PI) * 0.35 : 0;
    const height = clamp(Art.heroHeight(), 55, 82);
    g.save();
    g.translate(SHOWER_X + scrub * 0.6, 0);
    g.scale(height / 74, height / 74);
    g.translate(0, -2);
    g.rotate(bend * 0.4);
    g.filter = 'blur(3px)';
    const body = new Path2D();
    const coat = !nude;
    const sh = coat ? 9.5 : 7.5, waist = coat ? 9 : 5.6, hip = coat ? 9.5 : 7.4;
    body.ellipse(0, -63, 6.4, 7.8, 0, 0, TAU);                                  // head
    body.rect(-2.2, -57, 4.4, 4);                                                 // neck
    body.moveTo(-sh, -53); body.quadraticCurveTo(0, -56, sh, -53);               // shoulders
    body.quadraticCurveTo(waist + 1, -45, waist, -38); body.quadraticCurveTo(hip + 0.6, -31, hip, -27);
    body.lineTo(6.2, -2); body.lineTo(1.3, -2); body.lineTo(0.4, -24); body.lineTo(-0.4, -24); body.lineTo(-1.3, -2);
    body.lineTo(-6.2, -2); body.lineTo(-hip, -27); body.quadraticCurveTo(-hip - 0.6, -31, -waist, -38);
    body.quadraticCurveTo(-waist - 1, -45, -sh, -53); body.closePath();
    const arm = (side, up) => {   // shoulder → elbow → hand, as a thick soft stroke
      const sx = side * (sh - 1.2), sy = -51;
      const hx = up ? side * 4 : side * (sh + 1.5) + (side > 0 ? scrub * 2.5 : 0);
      const hy = up ? -76 : side > 0 && pose.running ? -60 + scrub * 3 : -30;
      const ex = lerp(sx, hx, 0.5) + side * (up ? 4 : 2.5), ey = lerp(sy, hy, 0.5);
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(ex, ey, hx, hy);
      g.lineWidth = coat ? 5.2 : 4; g.lineCap = 'round'; g.stroke();
    };
    const skin = YW.HERO_META?.[Art.heroId()]?._skin || '#f2b48a';
    const fill = kid ? 'rgba(98,78,82,0.4)' : nude ? css(mix(skin, '#f2c4aa', 0.45), 0.8) : 'rgba(84,96,102,0.55)';
    g.fillStyle = g.strokeStyle = fill;
    g.fill(body);
    arm(-1, lift > 0.5); arm(1, lift > 0.5 || (nude && pose.running && scrub > 0.6));
    if (!kid) {
      // hair: darker over the crown, wet and flatter while the water runs
      g.fillStyle = nude ? 'rgba(76,56,46,0.6)' : 'rgba(70,58,52,0.55)';
      const wet = pose.running ? 0.8 : 0;
      g.beginPath(); g.ellipse(0.8, -66 + wet, 6.8, 5.2, 0, Math.PI * 0.95, Math.PI * 2.05); g.fill();
      if (Art.heroId() === 'woman') {
        // 林岚: hair down past the ears to the nape, and the bun at the back of the head
        g.beginPath(); g.ellipse(-2.5, -60 + wet, 5.2, 7.5, 0.15, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(-7.2, -63 + wet * 1.5, 3.6, 3.4, 0, 0, TAU); g.fill();
      }
      if (nude) {   // a little warmth where the lamp catches the shoulder: a glow, not an outline
        g.fillStyle = 'rgba(246,202,176,0.35)';
        g.beginPath(); g.ellipse(-2, -46, 4, 8, 0, 0, TAU); g.fill();
      }
    }
    g.filter = 'none';
    g.restore();
  }

  function drawLaundryBasin(g, bus, t) {
    const washing = bus.lifeActivity?.id === 'wash';
    const x = -53, y = -10;
    fixturePanel(g, x - 12, y - 1, 24, 11, 3, '#92b3b1', '#4b716f');
    g.fillStyle = washing ? '#89bbc6' : '#496b6d';
    g.beginPath(); g.ellipse(x, y, 10.5, 3, 0, 0, TAU); g.fill();
    const pieces = bus.clothing?.pieces;
    const onRail = bus.lifeActivity?.id === 'shower' && bus.lifeActivity.progress < 0.92 ? bus.lifeActivity.garment : null;
    const loose = washing ? bus.lifeActivity.garment
      : Object.keys(pieces || {}).find((id) => id !== onRail && ['dirty', 'wet'].includes(pieces[id].state));
    if (!loose) return;
    drawFolded(g, x + (washing ? Math.sin(t * 17) * 1.2 : 0), y + 1, loose, 0.8, washing || pieces[loose].state === 'wet');
    if (washing) for (let i = 0; i < 5; i++) {
      const age = (t * 2.7 + i * 0.17) % 1;
      g.fillStyle = css('#bce8e8', Math.sin(age * Math.PI) * 0.9);
      g.fillRect(x - 11 + i * 5, y - 3 - Math.sin(age * Math.PI) * 7, 1.2, 2.7);
    }
  }

  /* ---------- main entry points (bus-local coordinates) ---------- */
  Art.drawBusInterior = function (g, bus, t, env, inside, bedOccupied = 0) {
    const s = Art.busSprites();
    g.save();
    g.beginPath(); Art.busOpenings(g); g.clip();
    // back wall
    Art.blit(g, s.wall, 0, 0);
    // rain on far windows
    if (env.rain > 0.02) drawWindowRain(g, t, env.rain);
    const b = bus.built;
    // panelling behind bed
    if (b.bed > 0) {
      const k = Ease.outCubic(clamp(b.bed / 0.35, 0, 1));
      g.save(); g.beginPath(); g.rect(-224, -150 * k, 128, 152 * k + 2); g.clip(); Art.blit(g, s.panel, 0, 0); g.restore();
    }
    // curtains
    if (b.bed > 0.7) {
      const k = Ease.outBack(clamp((b.bed - 0.7) / 0.3, 0, 1));
      for (const [wx, , ww] of [BUS.windows[0], BUS.windows[1]]) {
        Art.blit(g, s.curtainL, wx + 2, -126, 1, k);
        Art.blit(g, s.curtainR, wx + ww - 2, -126, 1, k);
      }
    }
    // electric box
    drawEBox(g, b.lamp > 0, t, b.battery > 0.5 ? bus : null);
    // dangling wires (before lamp)
    if (b.lamp <= 0) {
      g.strokeStyle = '#2d2d2d'; g.lineWidth = 1.6;
      for (const [x, len] of [[-20, 30], [58, 22]]) {
        const sw = Math.sin(t * 1.6 + x) * 3 * (1 + bus.speed * 0.01);
        g.beginPath(); g.moveTo(x, -138); g.quadraticCurveTo(x + sw, -138 + len * 0.6, x + sw * 1.5, -138 + len); g.stroke();
        g.fillStyle = '#c2793a'; g.beginPath(); g.arc(x + sw * 1.5, -138 + len, 1.6, 0, TAU); g.fill();
      }
    }
    // lantern (lamp bonus)
    if (b.lamp > 0.85) {
      const k = Ease.outBack(clamp((b.lamp - 0.85) / 0.15, 0, 1));
      Art.blit(g, s.lantern, -208, -112, k, k, Math.sin(t * 1.1) * 0.06);
    }
    // broken seat (removed by bed)
    if (b.bed < 0.12) Art.blit(g, s.seat, -150, 0, 1, 1, 0, 1 - b.bed / 0.12);
    // debris
    if (b.bed < 0.12) { g.fillStyle = 'rgba(240,232,214,0.9)'; g.save(); g.translate(-80, -2); g.rotate(0.2); g.fillRect(-8, -3, 16, 3); g.restore(); }
    g.fillStyle = 'rgba(240,232,214,0.85)'; g.save(); g.translate(14, -2); g.rotate(-0.25); g.fillRect(-6, -2, 12, 2.5); g.restore();
    // bed
    if (b.bed > 0.15) {
      drawBed(g, s, b.bed, bedOccupied, bus.lifeActivity?.id === 'watch' ? bus.lifeActivity.progress : 0);
      if (b.bed > 0.95) drawBedDrawer(g, bus.drawerOpen || 0);
    }
    for (const [id, f] of CABIN_FIXTURE_ENTRIES) {
      if (!(b[id] > 0)) continue;
      const p = clamp(Number(b[id]), 0, 1);
      const a = Math.min(p * 3, 1);
      const y = f.anchorY - 18 * (1 - Ease.outCubic(p));
      Art.blit(g, s.fixtures[id], BUS.slots[id], y, 1, 1, 0, a);
    }
    const activity = bus.lifeActivity;
    drawStorage(g, bus, s);
    if (activity?.id === 'sew') drawSewingMachine(g, bus, t);
    if (b.table > 0.95 && activity?.id === 'eat' && !activity.portable) drawMeal(g, t, activity.progress);
    if (b.stove > 0.95 && (activity?.id === 'cook' || activity?.id === 'cookVeg')) drawSteam(g, 76, -66, t);
    if (b.purifier > 0.95 && activity?.id === 'purify') {
      const a = (t * 4.8) % 1;
      g.fillStyle = `rgba(146,211,202,${(1 - a) * 0.9})`;
      g.fillRect(PURIFIER.tap[0] - 0.7, PURIFIER.tap[1] + a * 9, 1.4, 2.2);
    }
    const cans = supplyCanX(bus);
    if (!b.barrel && bus.cargo.rain > 0) drawFuelCan(g, cans, true);
    if (bus.cargo.fuel > 0) drawFuelCan(g, cans + 12);
    if (bus.decor && bus.decor.radio > 0) drawRadio(g, bus, t);
    // driver seat + controls
    Art.blit(g, s.driverSeat, 0, 0);
    const lift = Art.heroRigReady() && Art.driverBooster ? Art.driverBooster() : BUS.driverSeat.booster;
    if (lift > 1.5) {
      // a folded-blanket cushion raises shorter drivers to windscreen height
      const { y } = BUS.driverSeat;
      g.beginPath(); Art.rr(g, 163, y - lift, 26, lift + 1, 3);
      g.fillStyle = P.woodHi; g.fill(); stroke(g, 1.4);
    }
    if (Art.heroId() === 'kid' || !Art.heroRigReady()) {
      g.beginPath(); Art.rr(g, 187, -44, 23, 5, 2);           // pedal extenders
      g.fillStyle = '#5b605c'; g.fill(); stroke(g, 1.2);
      g.fillRect(194, -39, 4, 39);
    }
    drawDash(g, bus, t);
    drawLadder(g, bus);
    if (inside) inside(g);
    if (b.shower > 0.95) {
      drawLaundryBasin(g, bus, t);
      if (activity?.id === 'shower' || activity?.id === 'toilet') drawShowerInUse(g, t, activity);
    }
    // string lights
    if (b.lamp > 0) drawLights(g, bus, t);
    drawClimateAir(g, bus, t);
    drawProjection(g, bus, t);
    // ghost preview
    if (bus.ghost && bus.ghost !== 'battery') drawGhost(g, bus.ghost, t);
    g.restore();
  };

  function drawBed(g, s, p, occupied, watching) {
    const k1 = Ease.outBounce(clamp((p - 0.15) / 0.25, 0, 1));
    const k2 = clamp((p - 0.38) / 0.2, 0, 1);
    const k3 = clamp((p - 0.55) / 0.25, 0, 1);
    const k4 = clamp((p - 0.72) / 0.2, 0, 1);
    Art.blit(g, s.bedBase, -160, -60 * (1 - k1), 1, 1, 0, Math.min(1, k1 * 3));
    if (k2 > 0) {
      const sq = 1 + Math.sin(k2 * Math.PI) * 0.18;
      Art.blit(g, s.mattress, -156, -28 - 30 * (1 - Ease.outCubic(k2)), sq, 2 - sq);
    }
    if (k3 > 0 && occupied < 1) {
      g.save(); g.beginPath(); g.rect(-180, -60, 84 * Ease.outCubic(k3), 50); g.clip();
      Art.blit(g, s.blanket, -140, -20, 1, 1, 0, 1 - occupied); g.restore();
    }
    if (k4 > 0) Art.blit(g, s.pillow, BUS.bed.pillowX - 10 * watching, BUS.bed.pillowY - 8 * watching, Ease.outBack(k4), Ease.outBack(k4), 1.04 * watching);
  }

  // the wall power box (x 111..125, right of the third window). The ⚡ panel belongs to the 生活蓄电池: it only
  // appears once the battery is installed and shows its charge. Before that there is just the lamp's junction box,
  // hanging open until the lamp is wired.
  function drawEBox(g, fixed, t, battery) {
    const cx = 118, cy = -103;
    if (battery) {
      g.beginPath(); Art.rr(g, cx - 7, cy - 9, 14, 18, 2); g.fillStyle = '#b9bfbc'; g.fill(); stroke(g, 1.2);
      g.fillStyle = '#e7b23a'; g.beginPath();
      for (const [i, [dx, dy]] of [[0.6, -6.8], [-2.4, -1.4], [0, -1.4], [-1.2, 2.8], [2.4, -2.6], [0, -2.6]].entries()) i ? g.lineTo(cx + dx, cy + dy) : g.moveTo(cx + dx, cy + dy);
      g.closePath(); g.fill();
      const charge = Math.floor(battery.power?.charge || 0);
      for (let i = 0; i < POWER.capacity; i++) {
        g.fillStyle = i < charge ? '#8fd06a' : '#6f7b76';
        g.fillRect(cx - 5.5 + i * 1.9, cy + 4.5, 1.4, 2.4);
      }
      g.strokeStyle = '#3a3a36'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx, cy - 19); g.lineTo(cx + 5, cy - 24); g.stroke();
      return;
    }
    if (fixed) return;
    // unwired lamp: a small grey junction box with its cover hanging open and wires showing
    g.beginPath(); Art.rr(g, cx - 5, cy - 6, 10, 12, 1.5); g.fillStyle = '#b9bfbc'; g.fill(); stroke(g, 1.1);
    g.beginPath(); g.moveTo(cx - 5, cy - 6); g.lineTo(cx - 9, cy - 4); g.lineTo(cx - 9, cy + 6); g.lineTo(cx - 5, cy + 6); g.closePath();
    g.fillStyle = '#a3aaa7'; g.fill(); stroke(g, 1);
    g.strokeStyle = '#a5553f'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 1, cy + 6); g.quadraticCurveTo(cx - 2, cy + 12, cx + 1, cy + 14); g.stroke();
  }

  function drawDash(g, bus, t) {
    // steering wheel + column
    g.strokeStyle = '#3a3c3e'; g.lineWidth = 3; g.beginPath(); g.moveTo(205, -65); g.lineTo(234, -36); g.stroke();
    g.save(); g.translate(203, -69); g.rotate(-0.5 + (bus.steer || 0));
    g.beginPath(); g.ellipse(0, 0, 5, 15, 0, 0, TAU); g.lineWidth = 3.4; g.strokeStyle = '#2f3133'; g.stroke();
    g.restore();
    // dash
    g.beginPath(); Art.rr(g, 222, -50, 34, 14, 4); g.fillStyle = '#4c5250'; g.fill(); stroke(g, 1.2);
    const okC = bus.engine >= 1 ? `rgba(120,235,140,${0.75 + 0.25 * Math.sin(t * 4)})` : `rgba(255,90,70,${0.5 + 0.5 * (Math.sin(t * 6) > 0 ? 1 : 0)})`;
    g.fillStyle = okC; g.beginPath(); g.arc(229, -43, 2.4, 0, TAU); g.fill();
    // fuel gauge
    g.fillStyle = '#f1ead8'; g.beginPath(); g.arc(243, -43, 5.2, Math.PI, 0); g.fill();
    const fuel = clamp(bus.fuelGauge || 0, 0, 1);
    const a = Math.PI + fuel * Math.PI;
    g.strokeStyle = '#c9463a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(243, -43); g.lineTo(243 + Math.cos(a) * 4.6, -43 + Math.sin(a) * 4.6); g.stroke();
    // destination board
    g.beginPath(); Art.rr(g, 189, -146, 45, 14, 3); g.fillStyle = '#1d2022'; g.fill();
    if (bus.board > 0.01) {
      g.globalAlpha = bus.board;
      Art.text(g, '余温号·西行', 211.5, -139, 6.6, '#ffb14d', { weight: 900 });
      g.globalAlpha = 1;
    } else {
      g.fillStyle = '#3a3e40'; for (let x = 193; x < 229; x += 5) g.fillRect(x, -140, 3, 2);
    }
  }

  function drawLights(g, bus, t) {
    const p = clamp(bus.built.lamp / 0.6, 0, 1);
    const { pts, bulbs } = lightsPath(p);
    if (pts.length > 1) {
      g.strokeStyle = '#2f2f2c'; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
    }
    const on = bus.lampOn;
    bulbs.forEach((bb, i) => {
      if (bb.at > p) return;
      const pop = Ease.outBack(clamp((p - bb.at) * 8, 0, 1));
      const sw = Math.sin(t * 2 + i) * 0.8 * (0.3 + bus.speed * 0.004);
      const [x, y] = bb.pos;
      const lit = on * (0.68 - i * 0.012) * (bus.flicker ? bus.flicker(i) : 1);
      g.save(); g.translate(x + sw, y + 2); g.scale(pop, pop);
      g.fillStyle = '#3a3a36'; g.fillRect(-1.6, 0, 3.2, 3);
      g.beginPath(); g.ellipse(0, 7, 3.6, 4.8, 0, 0, TAU);
      g.fillStyle = css(mix('#b8a78b', '#efbd78', clamp(lit, 0, 1)));
      g.fill();
      g.lineWidth = 0.8; g.strokeStyle = 'rgba(80,60,30,0.6)'; g.stroke();
      g.restore();
    });
  }

  function drawGhost(g, id, t) {
    const a = 0.55 + 0.25 * Math.sin(t * 5);
    g.save();
    g.setLineDash([5, 4]); g.lineDashOffset = -t * 20;
    g.strokeStyle = `rgba(255,214,140,${a})`; g.lineWidth = 2;
    g.fillStyle = `rgba(255,214,140,${a * 0.2})`;
    g.beginPath();
    if (id === 'bed') { Art.rr(g, -214, -64, 112, 64, 6); }
    else if (id === 'lamp') { g.moveTo(-214, -136); g.quadraticCurveTo(-162, -112, -110, -136); g.quadraticCurveTo(-58, -112, -6, -136); g.quadraticCurveTo(46, -112, 98, -136); }
    else if (id === 'engine') { Art.rr(g, -268, -108, 36, 80, 6); }
    else if (id === 'battery') { Art.rr(g, ...POWER_BOUNDS.battery, 4); }
    else if (id === 'screen') { Art.rr(g, ...Art.screenBounds, 3); }
    else if (CABIN_FIXTURES[id]) { Art.rr(g, ...CABIN_FIXTURES[id].bounds, 5); }
    if (id === 'lamp') g.stroke(); else { g.fill(); g.stroke(); }
    g.restore();
  }

  function drawWindowRain(g, t, rain) {
    g.save();
    g.beginPath();
    for (const [x, y, w, h] of BUS.windows) Art.rr(g, x, y, w, h, 9);
    { const [x, y, w, h] = BUS.cabWindow; Art.rr(g, x, y, w, h, 8); }
    g.clip();
    g.fillStyle = `rgba(40,55,70,${0.25 * rain})`;
    g.fillRect(-230, -130, 480, 80);
    const r = U.rng(4242);
    for (let i = 0; i < 70; i++) {
      const x = -200 + r() * 430;
      const speed = 8 + r() * 26;
      const y = -126 + ((r() * 60 + t * speed) % 62);
      g.fillStyle = `rgba(220,235,245,${0.55 * rain})`;
      g.beginPath(); g.ellipse(x, y, 1.1, 1.7, 0, 0, TAU); g.fill();
      if (i % 4 === 0) { g.fillStyle = `rgba(220,235,245,${0.18 * rain})`; g.fillRect(x - 0.5, y - 9, 1, 9); }
    }
    g.restore();
  }

  /* the roll-up ladder under the roof hatch: rolled up against the ceiling when nobody uses it, unrolled to the
     floor for climbing (bus.ladder 0..1, animated by Game.toRoof / toBus) */
  function drawLadder(g, bus) {
    const L = clamp(bus.ladder || 0, 0, 1), x = BUS.slots.hatchRoof, top = -137, len = 136 * L;
    fixturePanel(g, x - 11, -151, 22, 7, 1.6, '#9aa29e', '#5f6863');   // the hatch frame in the ceiling
    g.fillStyle = 'rgba(30,36,36,0.5)'; g.fillRect(x - 8, -146, 16, 2);
    if (len > 1) {
      g.strokeStyle = '#3f4744'; g.lineWidth = 2.6;
      for (const dx of [-6, 6]) { g.beginPath(); g.moveTo(x + dx, top); g.lineTo(x + dx, top + len); g.stroke(); }
      g.strokeStyle = '#c4cbc6'; g.lineWidth = 1.4;
      for (const dx of [-6, 6]) { g.beginPath(); g.moveTo(x + dx - 0.4, top); g.lineTo(x + dx - 0.4, top + len); g.stroke(); }
      for (let y = top + 10; y < top + len - 2; y += 13) {
        g.strokeStyle = '#3f4744'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.stroke();
        g.strokeStyle = '#d9ded9'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 5, y - 0.5); g.lineTo(x + 5, y - 0.5); g.stroke();
      }
    }
    // whatever is still rolled up hangs at the lower end; fully rolled it sits under the hatch with a strap round it
    const r = 3 + 4.5 * (1 - L);
    if (L < 0.98) {
      const y = top + len + r * 0.6;
      g.beginPath(); g.ellipse(x, y, 8.5, r, 0, 0, TAU);
      g.fillStyle = Art.vgrad(g, y - r, y + r, '#c9cfcb', '#7d8782'); g.fill(); stroke(g, 1.2);
      g.strokeStyle = 'rgba(60,66,64,0.6)'; g.lineWidth = 0.8;
      for (let i = 1; i < 3; i++) { g.beginPath(); g.ellipse(x, y, 8.5 * i / 3, r * i / 3, 0, 0, TAU); g.stroke(); }
      if (L < 0.05) { g.fillStyle = '#a0583c'; g.fillRect(x - 1.5, y - r - 0.5, 3, r * 2 + 1); }
    }
  }

  /* 车况 on the outside: windscreen cracks (seen edge-on at the front, spreading into the cab side window) and
     dents with scraped paint on the body, one more for each level (Game.damageBus) */
  function drawWreck(g) {
    const w = YW.Game?.state?.()?.survival?.wreck;
    if (!w || (!w.glass && !w.body)) return;
    g.save();
    g.lineCap = 'round';
    if (w.glass) {
      const star = (x, y, n, len) => {
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + 0.4, r = len * (0.6 + 0.4 * ((i * 37) % 5) / 4);
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5 + 1);
          g.lineTo(x + Math.cos(a + 0.12) * r, y + Math.sin(a + 0.12) * r); g.stroke();
        }
      };
      g.strokeStyle = 'rgba(246,252,255,0.9)'; g.lineWidth = 0.8;
      star(262, -96, 4 + w.glass * 2, 6 + w.glass * 4);                  // the hit on the windscreen
      if (w.glass >= 2) star(258, -118, 5, 8);
      // the cracks run back into the cab's side window
      g.lineWidth = 0.7;
      const [cx, cy, cw] = BUS.cabWindow;
      for (let i = 0; i < w.glass; i++) {
        g.beginPath(); g.moveTo(cx + cw, cy + 18 + i * 9); g.lineTo(cx + cw - 9 - i * 4, cy + 21 + i * 10); g.lineTo(cx + cw - 15 - i * 5, cy + 17 + i * 12); g.stroke();
      }
      if (w.glass >= 3) {   // shattered: a hole with the night showing through
        g.fillStyle = 'rgba(20,26,30,0.75)'; g.beginPath(); g.ellipse(262, -96, 3.2, 5.5, 0.2, 0, TAU); g.fill();
      }
    }
    for (let i = 0; i < w.body; i++) {
      const [x, y] = [[-196, 12], [-12, 16], [132, 10]][i];
      g.fillStyle = 'rgba(30,40,40,0.5)'; g.beginPath(); g.ellipse(x, y, 14, 7.5, -0.15, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.3; g.beginPath(); g.ellipse(x - 1, y - 1, 11, 5.5, -0.15, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
      g.strokeStyle = 'rgba(214,190,160,0.95)'; g.lineWidth = 1.3;   // claw scrapes through the paint, bare metal underneath
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x - 20 + k * 5, y - 11 + k * 2.5); g.lineTo(x + 8 + k * 6, y - 5 + k * 3.5); g.stroke(); }
      if (w.body >= 3 && i === 2) { g.fillStyle = 'rgba(20,24,26,0.8)'; g.beginPath(); g.ellipse(x, y, 4, 2.6, 0, 0, TAU); g.fill(); }
    }
    g.restore();
  }

  Art.drawBusBody = function (g, bus, t, env) {
    const s = Art.busSprites();
    Art.blit(g, s.body, 0, 0);
    if (bus === YW.Scene?.bus) drawWreck(g);
    // engine hatch (rear)
    const h = bus.hatch;
    if (h > 0.01) Art.blit(g, s.engine, -268, -112);
    g.save();
    g.translate(-270, -110 - h * 26);
    g.rotate(-h * 0.5);
    Art.blit(g, s.hatch, 0, 0);
    g.restore();
    // headlight
    const on = bus.head;
    g.fillStyle = css(mix('#e8e2cf', '#fff6d0', on)); g.beginPath(); g.arc(256, 4, 10, 0, TAU); g.fill();
    g.fillStyle = `rgba(255,255,255,${0.5 + on * 0.5})`; g.beginPath(); g.arc(253, 1, 3.5, 0, TAU); g.fill();
    // taillight glow
    if (bus.running) { g.fillStyle = 'rgba(255,120,80,0.8)'; g.beginPath(); Art.rr(g, -273, -3, 7, 16, 3); g.fill(); }
    // wheels
    for (const wx of BUS.wheels) drawWheel(g, wx, BUS.wheelY, bus.wheelRot, bus.speed);
    // hand-painted name
    if (bus.nameP > 0) {
      g.save();
      g.beginPath(); g.rect(-120, -6, 230 * bus.nameP, 40); g.clip();
      Art.text(g, '余 温 号', -10, 14, 20, 'rgba(250,244,228,0.92)', { family: '"ZCOOL XiaoWei","Noto Serif SC",serif', weight: 400, shadow: 'rgba(30,50,50,0.5)' });
      g.restore();
    }
    drawBattery(g, bus);
    if (bus.ghost === 'battery') drawGhost(g, bus.ghost, t);
  };

  function drawWheel(g, x, y, rot, speed) {
    const R = BUS.wheelR;
    g.beginPath(); g.arc(x, y, R, 0, TAU); g.fillStyle = P.tire; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R - 4, 0, TAU); g.stroke();
    g.beginPath(); g.arc(x, y, 17, 0, TAU); g.fillStyle = Art.vgrad(g, y - 17, y + 17, '#c4c8c5', '#8d9491'); g.fill();
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(40,40,40,0.6)'; g.stroke();
    g.save(); g.translate(x, y); g.rotate(rot);
    const blur = clamp(speed / 260, 0, 1);
    g.fillStyle = `rgba(60,64,62,${1 - blur * 0.7})`;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.beginPath(); g.arc(Math.cos(a) * 11, Math.sin(a) * 11, 2.3, 0, TAU); g.fill(); }
    if (blur > 0.05) { g.strokeStyle = `rgba(80,84,82,${blur * 0.5})`; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.stroke(); }
    g.restore();
    g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fillStyle = '#5f6764'; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x - 2, y - 2, 2.5, 0, TAU); g.fill();
  }

  Art.drawBusRoof = function (g, bus, t, env) {
    const s = Art.busSprites();
    const b = bus.built;
    const roofY = BUS.roof - 14;
    if (b.garden > 0) {
      const k = clamp(b.garden / 0.45, 0, 1);
      BUS.planters.forEach(([x, w], i) => {
        const kk = clamp(k * 1.4 - i * 0.4, 0, 1);
        if (kk <= 0) return;
        const drop = (1 - Ease.outBounce(kk)) * -70;
        Art.blit(g, s.planter, x + w / 2, roofY + drop, 1, 1, 0, Math.min(1, kk * 4));
      });
      if (b.garden > 0.5 && (bus.plants.planted ?? bus.plants.growth > 0)) {
        const { growth, thirsty, wet } = bus.plants;
        BUS.planters.forEach(([x], i) => {
          g.save(); g.translate(0, roofY - 26);
          for (let j = 0; j < 3; j++) {
            const px = x + 18 + j * 28;
            const index = i * 3 + j;
            const plantGrowth = growth * (0.85 + (index % 3) * 0.08);
            if (plantGrowth < 0.075) {
              g.beginPath(); g.ellipse(px, -1, 3.1, 1.5, -0.32 + j * 0.2, 0, TAU);
              g.fillStyle = '#c69b69'; g.fill();
              g.beginPath(); g.ellipse(px - 0.45, -1.5, 1.35, 0.38, -0.32, 0, TAU);
              g.fillStyle = '#e0bb83'; g.fill();
            } else {
              drawPlant(g, px, plantGrowth, 20 + index, t, wet, 0.5 + bus.speed * 0.006);
            }
          }
          g.restore();
        });
        if (thirsty && growth >= 0.075 && growth < 1) {
          g.fillStyle = 'rgba(160,120,80,0.6)';
          g.beginPath(); g.ellipse(-130, roofY - 26, 30, 2.5, 0, 0, TAU); g.ellipse(-30, roofY - 26, 30, 2.5, 0, 0, TAU); g.fill();
        }
      }
    }
    if (b.barrel > 0) {
      const k = Ease.outBounce(clamp(b.barrel / 0.5, 0, 1));
      const bx = BUS.barrel.x + BUS.barrel.w / 2;
      const drop = (1 - k) * -80;
      const sq = b.barrel < 0.55 && b.barrel > 0.45 ? 0.9 : 1;
      Art.blit(g, s.barrel, bx, roofY + drop, 2 - sq, sq);
      // water level window
      if (b.barrel > 0.5) {
        const lvl = clamp(bus.barrelLevel, 0, 1);
        g.fillStyle = 'rgba(20,40,60,0.5)'; g.beginPath(); Art.rr(g, bx + 12, roofY - 38, 5, 30, 2); g.fill();
        g.fillStyle = '#8fd0f0'; g.beginPath(); Art.rr(g, bx + 12, roofY - 8 - 30 * lvl, 5, 30 * lvl, 2); g.fill();
      }
      if (b.barrel > 0.55) {
        const kf = Ease.outBack(clamp((b.barrel - 0.55) / 0.45, 0, 1));
        Art.blit(g, s.funnel, bx, roofY, kf, 1);
      }
    }
    if (b.dryrack > 0) {
      const x = BUS.slots.dryrack;
      g.save(); g.translate(x, roofY + 8); g.scale(1, Math.max(0.05, b.dryrack));
      for (const pole of [-33, 33]) {
        fixturePanel(g, pole - 5, -3, 10, 5, 1.5, '#ad8f69', '#685a47');
        fixturePanel(g, pole - 2, -46, 4, 45, 1.4, '#a49077', '#685c51');
        Art.fillRR(g, pole - 2.8, -46.5, 5.6, 3, 1, '#e0d4ad');
      }
      g.beginPath(); g.moveTo(-33, -42); g.quadraticCurveTo(0, -38, 33, -42); stroke(g, 1.8, '#d1b790');
      Object.entries(bus.clothing?.pieces || {}).forEach(([id, piece], i) => {
        if (piece.state !== 'hanging' && piece.state !== 'dry') return;
        const offset = -15 + i * 30;
        drawGarment(g, offset, -39, id, garmentScale(), Math.sin(t * 4 + i * 1.9) * (2.6 + bus.speed / 80), piece.state === 'hanging');
        Art.fillRR(g, offset - 6, -43, 3, 6, 0.8, '#d7a45b');
        Art.fillRR(g, offset + 3, -43, 3, 6, 0.8, '#d7a45b');
      });
      g.restore();
    }
    if (bus.ghost === 'garden') ghostRoof(g, t, [[-178, roofY - 26, 194, 26]]);
    if (bus.ghost === 'barrel') ghostRoof(g, t, [[BUS.barrel.x - 8, roofY - 110, 64, 110]]);
    if (bus.ghost === 'dryrack') ghostRoof(g, t, [Art.rackBounds]);
  };
  function ghostRoof(g, t, rects) {
    const a = 0.55 + 0.25 * Math.sin(t * 5);
    g.save(); g.setLineDash([5, 4]); g.lineDashOffset = -t * 20;
    g.strokeStyle = `rgba(255,214,140,${a})`; g.fillStyle = `rgba(255,214,140,${a * 0.2})`; g.lineWidth = 2;
    for (const [x, y, w, h] of rects) { g.beginPath(); Art.rr(g, x, y, w, h, 5); g.fill(); g.stroke(); }
    g.restore();
  }

  /* light sources in bus-local coords for the lighting pass */
  Art.busLights = function (bus) {
    const L = [];
    const on = bus.lampOn;
    if (on > 0.01) {
      L.push({ x: -50, y: -70, r: 185, c: '#f2bd82', i: 0.52 * on, interior: true });
      L.push({ x: -170, y: -72, r: 96, c: '#efbd82', i: 0.24 * on, interior: true });
      for (const [x, y] of Art.bulbPositions()) L.push({ x, y: y + 9, r: 12, c: '#efc58c', i: 0.37 * on, bulb: true });
      if (bus.built.lamp > 0.85) L.push({ x: -208, y: -96, r: 27, c: '#edbe83', i: 0.36 * on, bulb: true });
    }
    if (bus.head > 0.01) L.push({ x: 262, y: 4, r: 26, c: '#fff4d0', i: bus.head, cone: true });
    if (bus.running) L.push({ x: -270, y: 5, r: 18, c: '#ff6a4a', i: 0.6 });
    L.push({ x: 229, y: -43, r: 10, c: bus.engine >= 1 ? '#8ff0a0' : '#ff6a50', i: 0.7, bulb: true });
    if (bus.board > 0.01) L.push({ x: 197, y: -139, r: 30, c: '#ffb14d', i: 0.6 * bus.board });
    return L;
  };
})();
