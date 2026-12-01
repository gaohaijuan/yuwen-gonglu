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

  /* h: { dir, state, phase, bag, hold:'hammer'|'can'|'mug'|null, blanket } */
  Art.drawHero = function (g, h, t) {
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
  };

  /* ---------------- zombies ---------------- */
  Art.drawZombie = function (g, z, t, glow) {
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
  };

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
    })).sort((a, b) => a.dy - b.dy);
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
