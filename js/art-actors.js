/* 余温公路 demo — characters: the hero and the horde. Origin = feet, facing right. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P;
  const { TAU, clamp } = U;
  const OUT = 'rgba(46,38,32,0.9)';

  function limb(g, x0, y0, len, ang, w, color) {
    const x1 = x0 + Math.sin(ang) * len, y1 = y0 + Math.cos(ang) * len;
    g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    return [x1, y1];
  }

  /* ---------------- hero: illustrated cutout rig ----------------
     Parts are AI-illustrated pieces (assets/hero, see art/prompts/hero_parts.prompt.txt) hung on the same
     joint angles the old vector hero used, so every existing pose (walk, run, climb, work, drive, sit) still works.
     Units: world units, origin at the feet, facing right. */
  /* Several heroes share one rig: tables come from js/hero-meta.js (tools/build_hero.py).
     The original kid keeps its hand-tuned joints; adults derive theirs from the measured pieces. */
  const KID_RIG = {
    upp: 0.2087, k: 1,
    hipY: -22, hemY: -20, neckY: -41, shoulderY: -36.2,
    legX: { f: 2.5, b: -1.5 }, armX: { f: 1, b: 3.5 }, pack: [-11, -29],
    eye: [7.6, -11.4], eyeR: [2.1, 3], skin: '#f3cfaa', smile: true,
  };
  function deriveRig(m) {
    const u = m._unitsPerPx, H = m._height || 74, k = H / 67;
    const legL = m.legF.len * u;
    const hipY = -legL;
    const hemY = hipY + 0.03 * H;
    const torsoH = (m.torso.pivot[1] - (m.torso.top || 0)) * u;
    const top = hemY - torsoH;
    const back = -m.torso.pivot[0] * u;
    const packW = m.pack.w * u;
    const r = {
      upp: u, k,
      hipY, hemY, neckY: top + 0.035 * H, shoulderY: top + 0.27 * torsoH,
      legX: { f: 2.5 * k, b: -1.5 * k }, armX: { f: 1 * k, b: 3.5 * k },
      pack: [back - 0.12 * packW, hemY - 0.45 * torsoH],
      eye: null, eyeR: [2.1, 3], skin: m._skin || '#f0c8a4', smile: false,   // adult faces already carry an expression
    };
    if (m.head.eye) {
      r.eye = [(m.head.eye[0] - m.head.pivot[0]) * u, (m.head.eye[1] - m.head.pivot[1]) * u];
      r.eyeR = [m.head.eyeSize[0] * u * 0.75 + 0.4, m.head.eyeSize[1] * u * 0.75 + 0.4];
    }
    return Object.assign(r, m._rig || {});
  }
  const NAMES = ['head', 'torso', 'pack', 'armF', 'armB', 'legF', 'legB', 'full'];
  const HEROES = {};
  const META = (window.YW && YW.HERO_META) || {};
  for (const id in META) {
    const m = META[id];
    const H = HEROES[id] = { id, meta: m, rig: id === 'kid' ? KID_RIG : deriveRig(m), parts: {}, ready: false, failed: false };
    let left = NAMES.length;
    for (const n of NAMES) {
      const img = new Image();
      img.onload = () => { if (--left === 0) H.ready = true; };
      img.onerror = () => { H.failed = true; };
      img.src = `${m._dir}/${n}.png`;
      H.parts[n] = img;
    }
  }
  let cur = HEROES.kid || null;
  Art.heroes = () => Object.keys(HEROES).filter((id) => !HEROES[id].failed);
  Art.setHero = (id) => { if (HEROES[id]) cur = HEROES[id]; return cur && cur.id; };
  Art.heroId = () => (cur ? cur.id : 'kid');
  Art.heroRigReady = () => !!(cur && cur.ready);
  /* height relative to the tallest hero, so portraits keep true proportions */
  Art.heroScale = (id) => { const hs = Object.values(HEROES).map((x) => x.meta._height || 67); return HEROES[id] ? (HEROES[id].meta._height || 67) / Math.max(...hs) : 1; };
  Art.heroPortrait = (id) => (HEROES[id] ? `${HEROES[id].meta._dir}/full.png` : '');
  Art.heroPart = (n) => (cur && cur.ready ? { img: cur.parts[n], meta: cur.meta[n], upp: cur.rig.upp } : null);
  let RIG = KID_RIG, rigMeta = null, PARTS = null;

  function part(g, n, x, y, rot, sx, sy) {
    const m = rigMeta[n], u = RIG.upp;
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if ((sx || 1) !== 1 || (sy || 1) !== 1) g.scale(sx || 1, sy || 1);
    g.drawImage(PARTS[n], -m.pivot[0] * u, -m.pivot[1] * u, m.w * u, m.h * u);
    g.restore();
  }
  function handAt(n, x, y, rot) {
    const L = rigMeta[n].len * RIG.upp * 0.93;
    return [x - Math.sin(rot) * L, y + Math.cos(rot) * L];
  }

  function drawHeroRig(g, h, t) {
    RIG = cur.rig; rigMeta = cur.meta; PARTS = cur.parts;
    const K = RIG.k;
    const st = h.state, ph = h.phase || 0;
    g.save();
    g.scale(h.dir < 0 ? -1 : 1, 1);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const walking = st === 'walk' || st === 'run';
    const run = st === 'run';
    const swing = walking ? Math.sin(ph) : 0;
    const bob = walking ? -Math.abs(Math.cos(ph)) * (run ? 2.6 : 1.6) : st === 'idle' ? Math.sin(t * 2.2) * 0.5 : 0;
    const sit = st === 'sit' || st === 'drive';
    const crouch = (st === 'search' ? 4 : st === 'work' ? 2 : 0) * K;
    // seated hip sits at the same seat height for everyone (bus seats were built for the kid)
    const by = (sit ? RIG.hipY * -1 - 9 * K : crouch) + bob;
    const lean = run ? 0.08 : walking ? 0.03 : st === 'work' ? 0.06 : 0;

    // soft contact shadow
    if (!sit && !h.noShadow) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.ellipse(1, 0, 12 * K, 2.8, 0, 0, TAU); g.fill();
    }
    // legs (rotation = -angle-from-down; crouching shortens them)
    const hipY = RIG.hipY + by;
    const legScale = sit ? 1 : (RIG.hipY + crouch) / RIG.hipY;
    let lb, lf;
    if (sit) { lb = -1.25; lf = -1.15; }
    else if (st === 'climb') { lb = -0.9; lf = 0.3; }
    else { const la = walking ? swing * (run ? 0.7 : 0.5) : st === 'search' ? 0.35 : 0; lb = la; lf = -la; }
    // arms
    // canvas rotation r turns the hanging limb toward (-sin r, cos r): negative = forward (facing right)
    const armSwing = walking ? swing * (run ? 0.85 : 0.6) : 0;
    let fa;
    if (st === 'work') fa = -2.4 + Math.max(0, Math.sin(t * 12)) * 1.9;
    else if (st === 'search') fa = -1.1 + Math.sin(t * 9) * 0.35;
    else if (st === 'drive') fa = -1.3;
    else if (st === 'sit' && h.hold) fa = -1.5;
    else if (st === 'climb') fa = -2.6;
    else fa = walking ? armSwing : 0.04;           // opposite to the front leg
    const ba = walking ? -armSwing * 0.9 : st === 'search' ? -0.6 : st === 'climb' ? -2.1 : sit ? -0.5 : -0.03;

    g.save();
    g.translate(0, hipY); g.rotate(lean); g.translate(0, -hipY);
    const shY = RIG.shoulderY + by;
    part(g, 'armB', RIG.armX.b, shY, ba);
    part(g, 'legB', RIG.legX.b, hipY, lb, 1, legScale);
    part(g, 'legF', RIG.legX.f, hipY, lf, 1, legScale);
    // head bobs a touch behind the body; drawn before the torso so the scarf wraps over the neck
    const headY = RIG.neckY + by + (walking ? Math.cos(ph * 2) * 0.35 : 0);
    const nod = st === 'work' ? Math.sin(t * 12) * 0.03 : walking ? Math.sin(ph) * 0.02 : Math.sin(t * 1.3) * 0.015;
    part(g, 'head', 1, headY, nod);
    // blink / smile on the illustrated face
    const blink = Math.sin(t * 0.9 + (h.seed || 0)) > 0.985;
    const smile = h.smile && RIG.smile;
    if (RIG.eye && (blink || smile)) {
      const E = RIG.eye, R = RIG.eyeR;
      g.save(); g.translate(1, headY); g.rotate(nod);
      if (blink) {
        g.fillStyle = RIG.skin; g.beginPath(); g.ellipse(E[0], E[1], R[0], R[1], 0, 0, TAU); g.fill();
        g.strokeStyle = '#3a2620'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(E[0] - R[0] * 0.8, E[1] + 0.6); g.quadraticCurveTo(E[0], E[1] + 1.6, E[0] + R[0] * 0.8, E[1] + 0.6); g.stroke();
      }
      if (smile) { g.strokeStyle = '#7a3a2a'; g.lineWidth = 0.9; g.lineCap = 'round'; g.beginPath(); g.arc(E[0] + 2 * K, E[1] + 6.2 * K, 1.6, 0.25, 2.5); g.stroke(); }
      g.restore();
    }
    part(g, 'torso', 0, RIG.hemY + by, 0);
    if (h.pack !== false && !sit) {
      const full = clamp(h.bag || 0, 0, 1);
      part(g, 'pack', RIG.pack[0] - full * 1.2, RIG.pack[1] + by + (walking ? Math.sin(ph * 2) * 0.4 : 0), walking ? -swing * 0.04 : 0, 1 + full * 0.14, 1 + full * 0.1);
    }
    if (h.blanket) {
      if (RIG === KID_RIG) drawBlanket(g, by);
      else {
        // the throw was drawn for the seated kid (top -34, hem +10): stretch it from this hero's neck to the seat
        const top = RIG.neckY + by + 1.5 * K, bot = 10 * K;
        g.save(); g.translate(0, top); g.scale(K, (bot - top) / 44); g.translate(0, 34); drawBlanket(g, 13); g.restore();
      }
    }
    part(g, 'armF', RIG.armX.f, shY, fa);
    const [ax, ay] = handAt('armF', RIG.armX.f, shY, fa);
    drawHeld(g, h, st, ax, ay, fa, t);
    g.restore();
    g.restore();
  }

  function drawHeld(g, h, st, ax, ay, rot, t) {
    if (h.hold === 'hammer' && st === 'work') {
      g.save(); g.translate(ax, ay); g.rotate(rot);
      g.fillStyle = '#8a5a34'; g.strokeStyle = OUT; g.lineWidth = 0.9;
      g.beginPath(); Art.rr(g, -1.3, -1, 2.6, 13, 1); g.fill(); g.stroke();
      g.fillStyle = '#7d878c'; g.beginPath(); Art.rr(g, -5, 10, 10, 4.5, 1.2); g.fill(); g.stroke();
      g.restore();
    } else if (h.hold === 'wrench' && st === 'work') {
      g.save(); g.translate(ax, ay); g.rotate(rot);
      g.fillStyle = '#9aa3a8'; g.strokeStyle = OUT; g.lineWidth = 0.9;
      g.beginPath(); Art.rr(g, -1.3, -1, 2.6, 13, 1); g.fill(); g.stroke();
      g.beginPath(); g.arc(0, 13, 3.4, 0, TAU); g.fill(); g.stroke();
      g.restore();
    } else if (h.hold === 'mug') {
      // enamel mug with a handle: cream body, red rim, warm drink
      g.strokeStyle = OUT; g.lineWidth = 0.9;
      g.beginPath(); g.arc(ax - 1.4, ay - 3.2, 2.4, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
      g.fillStyle = Art.vgrad(g, ay - 8, ay + 1, '#fbf4e4', '#e3d6bc'); g.beginPath(); Art.rr(g, ax - 0.5, ay - 8, 8, 9, 1.8); g.fill(); g.stroke();
      g.fillStyle = '#c9463a'; g.fillRect(ax - 0.5, ay - 8, 8, 1.6);
      g.fillStyle = '#7a4a2a'; g.beginPath(); g.ellipse(ax + 3.5, ay - 7.6, 3.4, 0.9, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.2;
      for (let i = 0; i < 2; i++) { const k = (t * 0.6 + i * 0.5) % 1; g.globalAlpha = 1 - k; g.beginPath(); g.moveTo(ax + 2 + i * 3, ay - 9 - k * 10); g.quadraticCurveTo(ax + 5 + i * 3, ay - 13 - k * 10, ax + 2 + i * 3, ay - 17 - k * 10); g.stroke(); }
      g.globalAlpha = 1;
    } else if (h.hold === 'can') {
      g.fillStyle = '#5fa8d0'; g.beginPath(); Art.rr(g, ax - 3, ay - 8, 12, 9, 3); g.fill(); g.strokeStyle = OUT; g.lineWidth = 1; g.stroke();
      g.fillRect(ax + 8, ay - 7, 6, 2);
    }
  }
  /* plaid throw draped over the shoulders (matches the bed blanket) */
  function drawBlanket(g, by) {
    const y = by;
    g.save();
    const shape = new Path2D();
    const P2 = shape;
    P2.moveTo(-9, -47 + y);
    P2.bezierCurveTo(-2, -51 + y, 8, -50 + y, 12, -45 + y);   // over the shoulders
    P2.bezierCurveTo(17, -36 + y, 19, -20 + y, 18, -7 + y);    // front drape
    P2.bezierCurveTo(10, -3 + y, 2, -6 + y, -4, -4 + y);       // soft wavy hem
    P2.bezierCurveTo(-10, -2 + y, -15, -5 + y, -17, -8 + y);
    P2.bezierCurveTo(-18, -24 + y, -16, -38 + y, -9, -47 + y); // back drape
    P2.closePath();
    g.fillStyle = Art.vgrad(g, -51 + y, -3 + y, '#f6e7c8', '#dcc298');
    g.fill(shape);
    g.save(); g.clip(shape);
    g.fillStyle = 'rgba(201,141,107,0.38)';
    for (let x = -16; x < 20; x += 7) g.fillRect(x, -52 + y, 2.4, 52);
    g.fillStyle = 'rgba(169,185,138,0.35)';
    for (let yy = -46; yy < 0; yy += 7) g.fillRect(-18, yy + y, 38, 2);
    // fold shading on the far side, highlight on the shoulder
    g.fillStyle = 'rgba(90,60,30,0.16)'; g.beginPath(); g.ellipse(-12, -24 + y, 6, 20, 0.1, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(4, -46 + y, 7, 2, -0.15, 0, TAU); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(70,48,30,0.85)'; g.lineWidth = 1.1; g.lineJoin = 'round';
    g.stroke(shape);
    // fringe
    g.strokeStyle = 'rgba(150,110,70,0.8)'; g.lineWidth = 0.8;
    for (let x = -14; x < 17; x += 3) { const hy = -5 + y + Math.sin(x * 0.5) * 1.2; g.beginPath(); g.moveTo(x, hy); g.lineTo(x + 0.4, hy + 2.6); g.stroke(); }
    g.restore();
  }

  Art.drawHero = function (g, h, t) {
    if (cur && cur.ready) return drawHeroRig(g, h, t);
    return drawHeroVector(g, h, t);
  };

  /* original vector hero: fallback while the illustrated parts load */
  function drawHeroVector(g, h, t) {
    const st = h.state;
    const ph = h.phase || 0;
    g.save();
    g.scale(h.dir < 0 ? -1 : 1, 1);
    const walking = st === 'walk' || st === 'run';
    const swing = walking ? Math.sin(ph) : 0;
    const bob = walking ? -Math.abs(Math.cos(ph)) * (st === 'run' ? 3 : 2) : st === 'idle' ? Math.sin(t * 2.2) * 0.6 : 0;
    const sit = st === 'sit' || st === 'drive';
    const crouch = st === 'search' ? 6 : st === 'work' ? 3 : 0;
    const by = (sit ? 14 : crouch) + bob; // body offset (down = +)

    // shadow
    if (!sit && !h.noShadow) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.ellipse(0, 0, 13, 3, 0, 0, TAU); g.fill();
    }
    // legs
    if (sit) {
      // thighs forward, shins down
      g.fillStyle = P.pants;
      g.beginPath(); Art.rr(g, -6, -20 + by - 12, 22, 9, 4); g.fill();
      limb(g, 14, -14 + by - 10, 12, 0.1, 6.5, P.pants);
      g.fillStyle = P.boots; g.beginPath(); Art.rr(g, 12, -4 + by - 8, 11, 6, 2); g.fill();
    } else if (st === 'climb') {
      limb(g, -3, -18 + by, 10, 0.9, 6.5, P.pants);
      limb(g, 3, -18 + by, 12, -0.3, 6.5, P.pants);
    } else {
      const la = walking ? swing * 0.55 : st === 'search' ? 0.5 : 0;
      const [bx1, by1] = limb(g, -3, -18 + by, 14 - crouch * 0.4, -la, 6.5, P.pants);
      g.fillStyle = P.boots; g.beginPath(); Art.rr(g, bx1 - 4, by1 - 3, 10, 5, 2); g.fill();
      const [fx1, fy1] = limb(g, 3, -18 + by, 14 - crouch * 0.4, la, 6.5, P.pants);
      g.fillStyle = P.boots; g.beginPath(); Art.rr(g, fx1 - 4, fy1 - 3, 10, 5, 2); g.fill();
    }
    // back arm
    const armSwing = walking ? -swing * 0.7 : 0;
    limb(g, -5, -36 + by, 13, Math.PI * 0 + armSwing + (st === 'search' ? 0.6 : 0), 5.5, P.jacketDk);
    // backpack
    if (h.pack !== false && !sit) {
      const full = clamp(h.bag || 0, 0, 1);
      g.fillStyle = P.bag;
      g.beginPath(); Art.rr(g, -17 - full * 3, -41 + by, 11 + full * 3, 20 + full * 2, 4); g.fill();
      g.strokeStyle = OUT; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#7a5a38'; g.fillRect(-16 - full * 3, -41 + by, 9 + full * 3, 5);
    }
    // body (jacket)
    g.beginPath();
    g.moveTo(-9, -40 + by); g.quadraticCurveTo(0, -43 + by, 9, -40 + by);
    g.lineTo(10, -17 + by); g.quadraticCurveTo(0, -14 + by, -10, -17 + by); g.closePath();
    g.fillStyle = Art.vgrad(g, -42 + by, -15 + by, '#f6ecd6', P.jacket); g.fill();
    g.strokeStyle = OUT; g.lineWidth = 1.3; g.stroke();
    g.strokeStyle = 'rgba(140,120,90,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(3, -36 + by); g.lineTo(3, -18 + by); g.stroke();
    // scarf
    g.fillStyle = P.scarf;
    g.beginPath(); Art.rr(g, -9, -44 + by, 19, 6, 3); g.fill();
    g.beginPath(); g.moveTo(-6, -40 + by); g.quadraticCurveTo(-12 - (walking ? 3 + Math.sin(ph * 2) * 2 : 1), -34 + by, -11 - (walking ? 5 : 1), -28 + by); g.lineTo(-7, -30 + by); g.closePath(); g.fill();
    // head
    const hy = -53 + by;
    g.fillStyle = P.skin; g.beginPath(); g.arc(1, hy, 11.5, 0, TAU); g.fill();
    g.strokeStyle = OUT; g.lineWidth = 1.3; g.stroke();
    // hair
    g.fillStyle = P.hair;
    g.beginPath(); g.moveTo(-11, hy - 2); g.quadraticCurveTo(-12, hy + 9, -6, hy + 10); g.lineTo(-4, hy - 1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-6, hy - 5); g.quadraticCurveTo(4, hy - 2, 11, hy - 5); g.lineTo(11, hy - 8); g.lineTo(-8, hy - 8); g.closePath(); g.fill();
    // beanie
    g.fillStyle = P.beanie;
    g.beginPath(); g.moveTo(-12, hy - 5); g.quadraticCurveTo(-11, hy - 20, 1, hy - 20); g.quadraticCurveTo(13, hy - 20, 13, hy - 5); g.closePath(); g.fill();
    g.strokeStyle = OUT; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = P.beanieDk; g.beginPath(); Art.rr(g, -13, hy - 8, 27, 5, 2.5); g.fill();
    g.strokeStyle = 'rgba(90,50,25,0.5)'; g.lineWidth = 1;
    for (let x = -8; x < 12; x += 4) { g.beginPath(); g.moveTo(x, hy - 18); g.lineTo(x + 1, hy - 9); g.stroke(); }
    // face
    const blink = (Math.sin(t * 0.9 + (h.seed || 0)) > 0.985) ? 0.2 : 1;
    g.fillStyle = '#2b2220';
    g.beginPath(); g.ellipse(4, hy + 1, 1.4, 1.9 * blink, 0, 0, TAU); g.ellipse(9.5, hy + 1, 1.3, 1.8 * blink, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(230,120,100,0.45)'; g.beginPath(); g.ellipse(9, hy + 5.5, 2.6, 1.6, 0, 0, TAU); g.fill();
    if (h.smile) { g.strokeStyle = '#6a3a2a'; g.lineWidth = 1; g.beginPath(); g.arc(7.5, hy + 5, 2.2, 0.3, 2.6); g.stroke(); }
    // front arm + held item
    let fa;
    if (st === 'work') fa = -2.2 + Math.max(0, Math.sin(t * 12)) * 1.9;
    else if (st === 'search') fa = -1.1 + Math.sin(t * 9) * 0.35;
    else if (st === 'drive') fa = -1.35;
    else if (st === 'sit' && h.hold) fa = -1.45;
    else if (st === 'climb') fa = -2.6;
    else fa = walking ? swing * 0.75 : -0.05;
    const [ax, ay] = limb(g, 4, -36 + by, 13, -fa, 5.5, P.jacket);
    g.strokeStyle = OUT; g.lineWidth = 1;
    g.fillStyle = P.skin; g.beginPath(); g.arc(ax, ay, 2.8, 0, TAU); g.fill();
    if (h.hold === 'hammer' && st === 'work') {
      g.save(); g.translate(ax, ay); g.rotate(-fa + Math.PI);
      g.fillStyle = '#8a5a34'; g.fillRect(-1.5, -2, 3, 14);
      g.fillStyle = '#7d878c'; g.fillRect(-5, 10, 10, 5);
      g.restore();
    } else if (h.hold === 'wrench' && st === 'work') {
      g.save(); g.translate(ax, ay); g.rotate(-fa + Math.PI);
      g.fillStyle = '#9aa3a8'; g.fillRect(-1.4, -1, 2.8, 14);
      g.beginPath(); g.arc(0, 14, 3.5, 0, TAU); g.fill();
      g.restore();
    } else if (h.hold === 'mug') {
      g.fillStyle = '#f3ead8'; g.beginPath(); Art.rr(g, ax - 1, ay - 7, 8, 8, 2); g.fill(); g.strokeStyle = OUT; g.lineWidth = 1; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.2;
      for (let i = 0; i < 2; i++) { const k = (t * 0.6 + i * 0.5) % 1; g.globalAlpha = 1 - k; g.beginPath(); g.moveTo(ax + 2 + i * 3, ay - 9 - k * 10); g.quadraticCurveTo(ax + 5 + i * 3, ay - 13 - k * 10, ax + 2 + i * 3, ay - 17 - k * 10); g.stroke(); }
      g.globalAlpha = 1;
    } else if (h.hold === 'can') {
      g.fillStyle = '#5fa8d0'; g.beginPath(); Art.rr(g, ax - 3, ay - 8, 12, 9, 3); g.fill(); g.strokeStyle = OUT; g.lineWidth = 1; g.stroke();
      g.fillRect(ax + 8, ay - 7, 6, 2);
    }
    // blanket over shoulders
    if (h.blanket) {
      g.beginPath(); g.moveTo(-13, -46 + by); g.quadraticCurveTo(2, -50 + by, 14, -44 + by); g.lineTo(18, -10 + by); g.quadraticCurveTo(0, -4 + by, -16, -12 + by); g.closePath();
      g.fillStyle = Art.vgrad(g, -50 + by, -6 + by, '#f1dfbd', '#d8bf95'); g.fill();
      g.strokeStyle = OUT; g.lineWidth = 1.2; g.stroke();
      g.save(); g.clip(); g.fillStyle = 'rgba(201,141,107,0.55)'; for (let x = -14; x < 18; x += 8) g.fillRect(x, -50 + by, 3, 46); g.restore();
    }
    g.restore();
  }

  /* ---------------- zombies: illustrated cutout rig ----------------
     Three walkers drawn by Codex (art/prompts/zombie_*.prompt.txt, tools/build_hero.py --kind zombie).
     Parts are pre-baked in three shades so the back rows sink into the dusk without per-frame filters. */
  const ZMETA = (window.YW && YW.ZOMBIE_META) || {};
  const ZOMBIES = {};
  const ZSHADES = [[0.92, 0.95], [0.66, 0.8], [0.45, 0.65]];   // [brightness, saturation] per depth row
  function bake(img, b, sat) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.filter = `brightness(${b}) saturate(${sat})`;
    x.drawImage(img, 0, 0);
    // cool dusk tint
    x.filter = 'none'; x.globalCompositeOperation = 'source-atop';
    x.fillStyle = `rgba(40,52,70,${(1 - b) * 0.45})`; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  for (const id in ZMETA) {
    const m = ZMETA[id];
    const Z = ZOMBIES[id] = { id, meta: m, rig: deriveRig(Object.assign({ pack: { w: 0 } }, m)), shades: [[], [], []], ready: false };
    let left = NAMES.length - 1;
    const parts = {};
    for (const n of NAMES) {
      if (n === 'pack') continue;
      const img = new Image();
      img.onload = () => {
        if (--left > 0) return;
        for (let k = 0; k < ZSHADES.length; k++) { Z.shades[k] = {}; for (const nn in parts) Z.shades[k][nn] = bake(parts[nn], ZSHADES[k][0], ZSHADES[k][1]); }
        Z.ready = true;
      };
      img.src = `${m._dir}/${n}.png`;
      parts[n] = img;
    }
  }
  const ZIDS = Object.keys(ZOMBIES);
  Art.zombieKinds = () => ZIDS.slice();

  function zpart(g, Z, P, n, x, y, rot) {
    const m = Z.meta[n], u = Z.rig.upp;
    g.save(); g.translate(x, y); if (rot) g.rotate(rot);
    g.drawImage(P[n], -m.pivot[0] * u, -m.pivot[1] * u, m.w * u, m.h * u);
    g.restore();
  }
  function drawZombieRig(g, Z, z, t, glow) {
    const R = Z.rig, K = R.k, P = Z.shades[z.shade || 0];
    const ph = t * z.speed * 0.5 + z.phase;
    g.save();
    g.scale(z.scale, z.scale);
    // shamble: one leg drags, the body rolls over it
    const step = Math.sin(ph), drag = Math.max(0, Math.sin(ph + 0.6));
    const bob = Math.abs(Math.cos(ph)) * 1.8 * K;
    const lean = 0.2 + Math.sin(ph * 0.5) * 0.05 + (z.lean || 0);
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(2, 0, 13 * K, 2.6, 0, 0, TAU); g.fill();
    const hipY = R.hipY + bob * 0.4;
    const lf = -step * 0.5, lb = step * 0.35 + drag * 0.1;
    // arms reach forward (negative = toward facing), swaying out of phase
    const fa = -1.42 + Math.sin(ph * 0.9) * 0.14 + (z.reach || 0);
    const ba = -1.2 + Math.sin(ph * 0.9 + 1.3) * 0.16;
    g.save();
    g.translate(0, hipY); g.rotate(lean); g.translate(0, -hipY);
    const shY = R.shoulderY + bob * 0.4;
    zpart(g, Z, P, 'armB', R.armX.b, shY, ba);
    zpart(g, Z, P, 'legB', R.legX.b, hipY, lb);
    zpart(g, Z, P, 'legF', R.legX.f, hipY, lf);
    const headY = R.neckY + bob * 0.4;
    const droop = 0.22 + Math.sin(ph * 0.5 + 0.8) * 0.08 + (z.tilt || 0);
    zpart(g, Z, P, 'head', 1, headY, droop);
    if (glow > 0.05 && z.eye && Z.rig.eye) {
      g.save(); g.translate(1, headY); g.rotate(droop);
      g.fillStyle = `rgba(220,240,140,${glow * 0.9})`;
      g.shadowColor = 'rgba(220,240,140,0.9)'; g.shadowBlur = 4;
      g.beginPath(); g.arc(Z.rig.eye[0], Z.rig.eye[1], 0.9, 0, TAU); g.fill();
      g.restore();
    }
    zpart(g, Z, P, 'torso', 0, R.hemY + bob * 0.4, 0);
    zpart(g, Z, P, 'armF', R.armX.f, shY, fa);
    g.restore();
    g.restore();
  }

  Art.drawZombie = function (g, z, t, glow) {
    const Z = ZOMBIES[z.kind];
    if (Z && Z.ready) return drawZombieRig(g, Z, z, t, glow);
    return drawZombieVector(g, z, t, glow);
  };
  function drawZombieVector(g, z, t, glow) {
    const ph = t * z.speed + z.phase;
    const s = z.scale;
    g.save();
    g.translate(0, 0);
    g.scale(s, s);
    const lean = 0.28 + Math.sin(ph * 0.5) * 0.08;
    const bob = Math.abs(Math.sin(ph)) * 2.5;
    const col = z.col;
    // legs (shamble)
    g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 6;
    const l1 = Math.sin(ph) * 0.5, l2 = -Math.sin(ph) * 0.5;
    g.beginPath(); g.moveTo(-2, -26 - bob); g.lineTo(-2 + Math.sin(l1) * 26, -26 - bob + Math.cos(l1) * 26); g.stroke();
    g.beginPath(); g.moveTo(3, -26 - bob); g.lineTo(3 + Math.sin(l2) * 26, -26 - bob + Math.cos(l2) * 26); g.stroke();
    // torso
    g.save(); g.translate(0, -26 - bob); g.rotate(lean);
    g.fillStyle = col;
    g.beginPath(); g.moveTo(-9, 0); g.quadraticCurveTo(-12, -20, -4, -34); g.lineTo(9, -32); g.quadraticCurveTo(12, -16, 9, 0); g.closePath(); g.fill();
    // torn edge
    g.beginPath(); g.moveTo(-9, 0); g.lineTo(-6, 4); g.lineTo(-2, 0); g.lineTo(2, 5); g.lineTo(6, 0); g.lineTo(9, 3); g.lineTo(9, 0); g.fill();
    // arms reaching
    g.strokeStyle = col; g.lineWidth = 5;
    const a1 = -1.25 + Math.sin(ph * 0.9) * 0.18, a2 = -1.05 + Math.sin(ph * 0.9 + 1) * 0.2;
    g.beginPath(); g.moveTo(4, -28); g.lineTo(4 + Math.cos(a1) * 22, -28 + Math.sin(a1) * 22 + 22); g.stroke();
    g.beginPath(); g.moveTo(0, -26); g.lineTo(Math.cos(a2) * 24, -26 + Math.sin(a2) * 24 + 24); g.stroke();
    // head
    g.fillStyle = col;
    g.beginPath(); g.ellipse(6, -40, 8, 9, 0.3, 0, TAU); g.fill();
    if (glow > 0.05) {
      g.fillStyle = `rgba(220,240,140,${glow * z.eye})`;
      g.beginPath(); g.arc(10, -41, 1.3, 0, TAU); g.arc(6, -41.5, 1.1, 0, TAU); g.fill();
    }
    g.restore();
    g.restore();
  }

  Art.makeHorde = function (n, seed) {
    const r = U.rng(seed || 3);
    const cols = [P.zombie, P.zombieHi, P.zombieDk, '#30363c', '#262b31'];
    return Array.from({ length: n }, (_, i) => ({
      dx: -r() * 420 - (i % 5) * 8,
      dy: r() * 26 - 6,
      scale: 0.85 + r() * 0.35,
      speed: 4.5 + r() * 2.5,
      phase: r() * TAU,
      col: cols[i % cols.length],
      eye: r() < 0.6 ? 1 : 0,
      kind: ZIDS.length ? ZIDS[(i + Math.floor(r() * 3)) % ZIDS.length] : null,
      lean: (r() - 0.5) * 0.12, reach: (r() - 0.5) * 0.3, tilt: (r() - 0.5) * 0.2,
    })).sort((a, b) => a.dy - b.dy).map((z, i, arr) => {
      // rows further back (drawn first) are darker
      z.shade = i < arr.length * 0.35 ? 2 : i < arr.length * 0.7 ? 1 : 0;
      return z;
    });
  };

  /* tiny far-away horde on the skyline (prep late phase) */
  Art.drawFarHorde = function (g, x, y, n, t, color, scale) {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const px = x + i * 7 + Math.sin(i * 12.9) * 4;
      const bob = Math.abs(Math.sin(t * 5 + i)) * 0.8;
      const h = (8 + Math.abs(Math.sin(i * 7.3)) * 3) * scale;
      g.fillRect(px, y - h - bob, 2.6 * scale, h);
      g.beginPath(); g.arc(px + 1.6 * scale, y - h - bob - 1.5 * scale, 1.8 * scale, 0, TAU); g.fill();
    }
  };
})();
