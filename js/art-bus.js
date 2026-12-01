/* 余温公路 demo — the bus "余温号": cutaway body, interior, furniture, roof, wheels.
   Local coords: x from rear (-270) to front (+272), y = 0 at the cabin floor, roof top at -172,
   wheel centres at y = +30 (radius 32) so the ground is +62. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P;
  const { clamp, lerp, css, mix, TAU, Ease } = U;

  const BUS = (Art.BUS = {
    rear: -270, front: 272, roof: -172, floor: 0, bottom: 34, ground: 62,
    wheelR: 32, wheelY: 30, wheels: [-150, 170],
    cabin: { x: -222, y: -148, w: 350, h: 150 },
    cab: { x: 146, y: -148, w: 102, h: 118 },
    door: 104,               // where the hero climbs in (local x)
    hatch: { x: -270, y: -104, w: 40, h: 72 },
    slots: { bed: -160, lamp: -50, garden: -80, barrel: 82, engine: -246, cargo: 66, idle: -36, driver: 180, hatchRoof: -30 },
    windows: [[-198, -124, 84, 58], [-88, -124, 88, 58], [24, -124, 84, 58]],
    cabWindow: [158, -126, 62, 40],
    planters: [[-178, 92], [-76, 92]],
    barrel: { x: 58, w: 48 },
  });

  const OUT = 'rgba(46,52,52,0.85)';
  function stroke(g, w, c) { g.lineWidth = w || 2; g.strokeStyle = c || OUT; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }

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
    S.driverSeat = spr(150, -68, 198, 2, 0, 0, drawDriverSeat);
    S.pothos = spr(-16, -8, 18, 64, 0, 0, drawPothos);
    S.lantern = spr(-9, -1, 9, 30, 0, 0, drawLantern);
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

  function drawBedBase(g) {
    // headboard
    g.beginPath(); Art.rr(g, -220, -64, 12, 64, [5, 5, 0, 0]); g.fillStyle = P.wood; g.fill(); stroke(g, 1.6);
    g.beginPath(); Art.rr(g, -110, -40, 8, 40, [4, 4, 0, 0]); g.fillStyle = P.woodLo; g.fill(); stroke(g, 1.4);
    // base with drawers
    g.beginPath(); Art.rr(g, -212, -30, 106, 30, 3); g.fillStyle = Art.vgrad(g, -30, 0, P.woodHi, P.wood); g.fill(); stroke(g, 1.6);
    for (const dx of [-206, -158]) {
      g.beginPath(); Art.rr(g, dx, -24, 44, 18, 3); g.fillStyle = P.woodLo; g.fill(); stroke(g, 1.2, 'rgba(60,40,25,0.6)');
      g.fillStyle = '#e9d6a8'; g.beginPath(); g.arc(dx + 22, -15, 2.2, 0, TAU); g.fill();
    }
  }
  function drawMattress(g) {
    g.beginPath(); Art.rr(g, -208, -42, 104, 14, 7); g.fillStyle = Art.vgrad(g, -42, -28, '#fbf4e6', '#e9dcc4'); g.fill(); stroke(g, 1.4);
    g.strokeStyle = 'rgba(160,140,110,0.4)'; g.lineWidth = 1; g.setLineDash([2, 3]);
    g.beginPath(); g.moveTo(-202, -35); g.lineTo(-108, -35); g.stroke(); g.setLineDash([]);
  }
  function drawBlanket(g) {
    g.beginPath();
    g.moveTo(-176, -46); g.quadraticCurveTo(-140, -50, -104, -44); g.lineTo(-100, -20);
    g.quadraticCurveTo(-112, -24, -120, -20); g.quadraticCurveTo(-130, -26, -142, -22); g.lineTo(-170, -26); g.quadraticCurveTo(-182, -36, -176, -46);
    g.closePath();
    g.fillStyle = Art.vgrad(g, -50, -20, '#f3e3c3', '#dcc39b'); g.fill();
    g.save(); g.clip();
    g.fillStyle = 'rgba(201,141,107,0.55)';
    for (let x = -176; x < -96; x += 16) g.fillRect(x, -52, 4, 34);
    g.fillStyle = 'rgba(120,150,170,0.35)';
    for (let y = -46; y < -18; y += 10) g.fillRect(-180, y, 84, 2.5);
    g.restore();
    g.beginPath();
    g.moveTo(-176, -46); g.quadraticCurveTo(-140, -50, -104, -44); g.lineTo(-100, -20);
    g.quadraticCurveTo(-112, -24, -120, -20); g.quadraticCurveTo(-130, -26, -142, -22); g.lineTo(-170, -26); g.quadraticCurveTo(-182, -36, -176, -46);
    stroke(g, 1.4);
  }
  function drawPillow(g) {
    g.beginPath(); g.ellipse(-192, -46, 15, 8, -0.08, 0, TAU); g.fillStyle = Art.vgrad(g, -54, -38, '#bccb9b', '#93a777'); g.fill(); stroke(g, 1.4);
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
    g.beginPath(); g.ellipse(0, -26, 42, 4, 0, 0, TAU); g.fillStyle = P.soil; g.fill();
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
    g.beginPath(); Art.rr(g, 156, -30, 40, 12, 5); g.fillStyle = '#8a4f34'; g.fill(); stroke(g, 1.4);
    g.beginPath(); Art.rr(g, 152, -66, 14, 44, 6); g.fillStyle = '#9a5a3c'; g.fill(); stroke(g, 1.4);
    g.fillStyle = '#4a4d4f'; g.fillRect(172, -18, 6, 18);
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
    g.beginPath(); Art.rr(g, -7, 6, 14, 20, 3); g.fillStyle = 'rgba(255,230,170,0.9)'; g.fill(); stroke(g, 1.6, '#3a3a36');
    g.fillStyle = '#3a3a36'; g.fillRect(-8, 5, 16, 3); g.fillRect(-8, 25, 16, 3);
  }

  /* old radio from the roadside station: a small shelf under the third window, notes drift up while it plays */
  function drawRadio(g, bus, t) {
    const k = Ease.outBack(clamp(bus.decor.radio, 0, 1));
    if (k <= 0) return;
    g.save();
    g.translate(62, -58);
    g.scale(k, k);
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
    const on = bus.decor.radio > 0.95;
    g.fillStyle = on ? 'rgba(255,214,120,0.95)' : '#8a7a62'; g.fillRect(-2, -18, 14, 2);
    // antenna
    g.strokeStyle = '#3a3a36'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(10, -20); g.lineTo(22, -40); g.stroke();
    g.fillStyle = '#3a3a36'; g.beginPath(); g.arc(22, -40, 1.6, 0, TAU); g.fill();
    // a little framed photo leaning beside it
    g.save(); g.translate(24, 0); g.rotate(0.12);
    g.beginPath(); g.rect(-6, -16, 12, 16); g.fillStyle = '#f6efe0'; g.fill(); stroke(g, 1);
    g.fillStyle = '#7fa9c0'; g.fillRect(-4, -14, 8, 7); g.fillStyle = '#7cc06a'; g.fillRect(-4, -8, 8, 3);
    g.restore();
    // music notes
    if (on) {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.35 + i / 3) % 1;
        const a = Math.sin(p * Math.PI);
        g.fillStyle = `rgba(255,226,160,${(0.85 * a).toFixed(3)})`;
        const nx = -6 + Math.sin(p * 6 + i) * 6 - p * 10, ny = -26 - p * 46;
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

  /* cargo pile shows what the inventory holds */
  function drawCargo(g, inv) {
    const any = inv.wood + inv.scrap + inv.wire + inv.cloth + inv.food + inv.water + inv.seed > 0;
    if (!any && inv.fuel <= 0) return;
    const base = BUS.slots.cargo;
    // crate
    if (any) {
      g.beginPath(); Art.rr(g, base - 2, -30, 38, 30, 2); g.fillStyle = P.wood; g.fill(); stroke(g, 1.4);
      g.strokeStyle = 'rgba(90,55,30,0.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(base, -28); g.lineTo(base + 34, -2); g.moveTo(base + 34, -28); g.lineTo(base, -2); g.stroke();
    }
    // planks leaning
    for (let i = 0; i < Math.min(inv.wood, 5); i++) {
      g.save(); g.translate(base - 10 - i * 4, 0); g.rotate(-0.16);
      g.beginPath(); g.rect(-3, -58 + i * 2, 6, 58 - i * 2); g.fillStyle = i % 2 ? P.woodHi : P.wood; g.fill(); stroke(g, 1, 'rgba(70,45,25,0.7)');
      g.restore();
    }
    // scrap
    if (inv.scrap > 0) {
      g.fillStyle = '#8f9a9f';
      for (let i = 0; i < Math.min(inv.scrap, 5); i++) { g.beginPath(); g.moveTo(base + 40 + i * 5, 0); g.lineTo(base + 46 + i * 5, -6 - (i % 2) * 3); g.lineTo(base + 52 + i * 5, 0); g.closePath(); g.fill(); }
    }
    // food cans on crate
    for (let i = 0; i < Math.min(inv.food, 6); i++) {
      const cx = base + 2 + (i % 3) * 11, cy = -30 - Math.floor(i / 3) * 10;
      g.beginPath(); Art.rr(g, cx, cy - 10, 9, 10, 2); g.fillStyle = '#d9553f'; g.fill(); stroke(g, 1, 'rgba(60,30,20,0.6)');
      g.fillStyle = '#c4c9cc'; g.fillRect(cx, cy - 10, 9, 2);
    }
    // water bottles
    for (let i = 0; i < Math.min(inv.water, 5); i++) {
      const bx = base + 40 + i * 7;
      g.beginPath(); Art.rr(g, bx, -24 - (i % 2) * 2, 6, 16, 2); g.fillStyle = 'rgba(150,205,235,0.95)'; g.fill(); stroke(g, 0.8, 'rgba(40,80,110,0.7)');
      g.fillStyle = '#3f7fb0'; g.fillRect(bx + 1.5, -27 - (i % 2) * 2, 3, 3);
    }
    // wire coil
    if (inv.wire > 0) { g.strokeStyle = '#d0573a'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(base + 18, -34 - (inv.food > 0 ? 18 : 0), 8, 5, 0, 0, TAU); g.stroke(); }
    // cloth
    if (inv.cloth > 0) { g.beginPath(); Art.rr(g, base + 38, -36, 22, 8, 3); g.fillStyle = '#e59a80'; g.fill(); g.beginPath(); Art.rr(g, base + 40, -42, 18, 6, 3); g.fillStyle = '#f3e3c4'; g.fill(); }
    // seeds
    if (inv.seed > 0) { g.beginPath(); g.rect(base + 26, -40, 8, 10); g.fillStyle = '#f2e2bd'; g.fill(); stroke(g, 0.8); }
    // jerrycan by the door
    if (inv.fuel > 0) {
      g.beginPath(); Art.rr(g, BUS.door + 6, -22, 16, 22, 2); g.fillStyle = '#d9533f'; g.fill(); stroke(g, 1.2);
      g.fillStyle = '#2d2d2d'; g.fillRect(BUS.door + 9, -25, 6, 3);
    }
  }

  /* ---------- main entry points (bus-local coordinates) ---------- */
  Art.drawBusInterior = function (g, bus, t, env, inside) {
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
    drawEBox(g, b.lamp > 0, t);
    // dangling wires (before lamp)
    if (b.lamp <= 0) {
      g.strokeStyle = '#2d2d2d'; g.lineWidth = 1.6;
      for (const [x, len] of [[-20, 30], [58, 22]]) {
        const sw = Math.sin(t * 1.6 + x) * 3 * (1 + bus.speed * 0.01);
        g.beginPath(); g.moveTo(x, -138); g.quadraticCurveTo(x + sw, -138 + len * 0.6, x + sw * 1.5, -138 + len); g.stroke();
        g.fillStyle = '#c2793a'; g.beginPath(); g.arc(x + sw * 1.5, -138 + len, 1.6, 0, TAU); g.fill();
      }
    }
    // pothos (garden bonus)
    if (b.garden > 0.6) {
      const k = Ease.outBack(clamp((b.garden - 0.6) / 0.4, 0, 1));
      Art.blit(g, s.pothos, 30, -136, k, k, Math.sin(t * 1.3) * 0.04 * (0.4 + bus.speed * 0.004));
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
    if (b.bed > 0.15) drawBed(g, s, b.bed);
    // cargo
    drawCargo(g, bus.cargo);
    if (bus.decor && bus.decor.radio > 0) drawRadio(g, bus, t);
    // driver seat + controls
    Art.blit(g, s.driverSeat, 0, 0);
    drawDash(g, bus, t);
    if (inside) inside(g);
    // string lights
    if (b.lamp > 0) drawLights(g, bus, t);
    // ghost preview
    if (bus.ghost) drawGhost(g, bus.ghost, t);
    g.restore();
  };

  function drawBed(g, s, p) {
    const k1 = Ease.outBounce(clamp((p - 0.15) / 0.25, 0, 1));
    const k2 = clamp((p - 0.38) / 0.2, 0, 1);
    const k3 = clamp((p - 0.55) / 0.25, 0, 1);
    const k4 = clamp((p - 0.72) / 0.2, 0, 1);
    Art.blit(g, s.bedBase, -160, -60 * (1 - k1), 1, 1, 0, Math.min(1, k1 * 3));
    if (k2 > 0) {
      const sq = 1 + Math.sin(k2 * Math.PI) * 0.18;
      Art.blit(g, s.mattress, -156, -28 - 30 * (1 - Ease.outCubic(k2)), sq, 2 - sq);
    }
    if (k3 > 0) {
      g.save(); g.beginPath(); g.rect(-180, -60, 84 * Ease.outCubic(k3), 50); g.clip();
      Art.blit(g, s.blanket, -140, -20); g.restore();
    }
    if (k4 > 0) Art.blit(g, s.pillow, -192, -46, Ease.outBack(k4), Ease.outBack(k4));
  }

  function drawEBox(g, fixed, t) {
    g.beginPath(); Art.rr(g, 92, -114, 22, 28, 2); g.fillStyle = '#b9bfbc'; g.fill(); stroke(g, 1.4);
    g.fillStyle = '#e7b23a'; g.beginPath(); g.moveTo(104, -108); g.lineTo(99, -99); g.lineTo(103, -99); g.lineTo(101, -92); g.lineTo(107, -101); g.lineTo(103, -101); g.closePath(); g.fill();
    if (!fixed) {
      g.beginPath(); g.moveTo(114, -114); g.lineTo(124, -110); g.lineTo(124, -84); g.lineTo(114, -86); g.closePath(); g.fillStyle = '#a3aaa7'; g.fill(); stroke(g, 1.2);
    } else {
      g.fillStyle = `rgba(110,230,120,${0.6 + 0.4 * Math.sin(t * 3)})`; g.beginPath(); g.arc(110, -89, 1.8, 0, TAU); g.fill();
      g.strokeStyle = '#3a3a36'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(103, -114); g.lineTo(103, -128); g.lineTo(110, -134); g.stroke();
    }
  }

  function drawDash(g, bus, t) {
    // steering wheel + column
    g.strokeStyle = '#3a3c3e'; g.lineWidth = 3; g.beginPath(); g.moveTo(212, -58); g.lineTo(234, -36); g.stroke();
    g.save(); g.translate(210, -62); g.rotate(-0.5 + (bus.steer || 0));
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
    g.beginPath(); Art.rr(g, 160, -146, 74, 14, 3); g.fillStyle = '#1d2022'; g.fill();
    if (bus.board > 0.01) {
      g.globalAlpha = bus.board;
      Art.text(g, '余温号 · 西行', 197, -139, 9, '#ffb14d', { weight: 900 });
      g.globalAlpha = 1;
    } else {
      g.fillStyle = '#3a3e40'; for (let x = 166; x < 228; x += 5) g.fillRect(x, -140, 3, 2);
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
      const lit = clamp(on * 1.4 - i * 0.03, 0, 1) * (bus.flicker ? bus.flicker(i) : 1);
      g.save(); g.translate(x + sw, y + 2); g.scale(pop, pop);
      g.fillStyle = '#3a3a36'; g.fillRect(-1.6, 0, 3.2, 3);
      g.beginPath(); g.ellipse(0, 7, 3.6, 4.8, 0, 0, TAU);
      g.fillStyle = lit > 0.05 ? css(mix('#d9cdb3', P.bulbHot, lit)) : '#d9cdb3';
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

  Art.drawBusBody = function (g, bus, t, env) {
    const s = Art.busSprites();
    Art.blit(g, s.body, 0, 0);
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
      if (b.garden > 0.5) {
        const sprout = clamp((b.garden - 0.5) / 0.5, 0, 1);
        const growth = Math.max(bus.plants.growth, 0.16 * Ease.outBack(sprout));
        BUS.planters.forEach(([x], i) => {
          for (let j = 0; j < 3; j++) {
            const px = x + 18 + j * 28;
            g.save(); g.translate(0, roofY - 26);
            drawPlant(g, px, growth * (0.85 + ((i * 3 + j) % 3) * 0.08), 20 + i * 3 + j, t, bus.plants.wet, 0.5 + bus.speed * 0.006);
            g.restore();
          }
        });
        if (bus.plants.thirsty && bus.plants.growth < 1) {
          // little dry indicator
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
    if (bus.ghost === 'garden') ghostRoof(g, t, [[-178, roofY - 26, 194, 26]]);
    if (bus.ghost === 'barrel') ghostRoof(g, t, [[BUS.barrel.x - 8, roofY - 110, 64, 110]]);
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
      L.push({ x: -50, y: -70, r: 210, c: '#ffbf73', i: 0.95 * on, interior: true });
      L.push({ x: -170, y: -60, r: 120, c: '#ffcf8a', i: 0.6 * on, interior: true });
      for (const [x, y] of Art.bulbPositions()) L.push({ x, y: y + 9, r: 16, c: '#ffe2a6', i: 0.9 * on, bulb: true });
      if (bus.built.lamp > 0.85) L.push({ x: -208, y: -96, r: 40, c: '#ffd58c', i: 0.8 * on, bulb: true });
    }
    if (bus.head > 0.01) L.push({ x: 262, y: 4, r: 26, c: '#fff4d0', i: bus.head, cone: true });
    if (bus.running) L.push({ x: -270, y: 5, r: 18, c: '#ff6a4a', i: 0.6 });
    L.push({ x: 229, y: -43, r: 10, c: bus.engine >= 1 ? '#8ff0a0' : '#ff6a50', i: 0.7, bulb: true });
    if (bus.board > 0.01) L.push({ x: 197, y: -139, r: 30, c: '#ffb14d', i: 0.6 * bus.board });
    return L;
  };
})();
