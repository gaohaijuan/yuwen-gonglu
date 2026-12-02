/* Chapter four's river crossings and roadside facilities. */
(function () {
  'use strict';
  const { Art, U } = window.YW;
  const edge = '#343c40';

  function panel(g, x, y, w, h, r, top, bottom, stroke = edge) {
    g.beginPath(); Art.rr(g, x, y, w, h, r);
    g.fillStyle = Art.vgrad(g, y, y + h, top, bottom); g.fill();
    g.strokeStyle = stroke; g.lineWidth = 2; g.stroke();
  }

  function beam(g, x, y, x2, y2, width, color) {
    g.strokeStyle = color; g.lineWidth = width;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
  }

  function ground(g, wide) {
    g.fillStyle = 'rgba(23,32,37,.25)';
    g.beginPath(); g.ellipse(0, 4, wide / 2, 11, 0, 0, U.TAU); g.fill();
    Art.fillRR(g, -wide / 2, -10, wide, 21, 5, '#566466');
    beam(g, -wide / 2 + 5, -8, wide / 2 - 5, -8, 1.5, '#92979a');
  }

  function sign(g, x, y, text, w) {
    panel(g, x - w / 2, y - 12, w, 24, 4, '#d8caa8', '#a29477');
    Art.text(g, text, x, y + 1, 12, '#3c4441', { weight: 900 });
  }

  function hazard(g, x, y, w) {
    panel(g, x, y, w, 12, 2, '#ddd09e', '#a39272');
    g.save();
    g.beginPath(); g.rect(x + 1, y + 1, w - 2, 10); g.clip();
    g.fillStyle = '#905f4c';
    for (let k = x - 10; k < x + w; k += 25) {
      g.beginPath(); g.moveTo(k, y + 12); g.lineTo(k + 10, y + 12);
      g.lineTo(k + 20, y); g.lineTo(k + 10, y); g.fill();
    }
    g.restore();
  }

  function shelter(g, x, width, label) {
    panel(g, x, -103, width, 103, 5, '#8d9c91', '#485f5e');
    for (let i = 10; i < width; i += 14) beam(g, x + i, -100, x + i, -4, 1, '#5d726d');
    panel(g, x - 8, -112, width + 16, 13, 4, '#657475', '#39494e');
    panel(g, x + width - 50, -80, 39, 80, 4, '#545e5c', '#334345');
    panel(g, x + 11, -82, width - 68, 44, 3, '#d3bc8d', '#657a75');
    beam(g, x + 11, -59, x + width - 57, -59, 2, '#475e58');
    sign(g, x + width / 2, -96, label, width - 18);
  }

  function poleLight(g, x, y) {
    beam(g, x, 0, x, y, 5, '#4c5a5e');
    beam(g, x + 2, 0, x + 2, y, 1.4, '#839390');
    panel(g, x - 13, y, 28, 11, 3, '#967d58', '#4e5855');
    Art.fillRR(g, x - 9, y + 2, 20, 4, 1, '#ecd199');
  }

  function supplies(g, x, type, searched) {
    g.save(); g.translate(x, 0);
    const wood = type === 'crate', barrel = type === 'fuel';
    const w = barrel ? 31 : wood ? 47 : 40;
    const h = barrel ? 44 : wood ? 25 : 50;
    const top = barrel ? '#ac8b66' : wood ? '#af8e61' : '#97aaa2';
    const bottom = barrel ? '#785646' : wood ? '#725940' : '#536a69';
    panel(g, -w / 2, -h, w, h, 4, top, bottom);
    if (barrel || wood) {
      beam(g, -w / 2, -h + 12, w / 2, -h + 12, 3, bottom);
      beam(g, -w / 2, -8, w / 2, -8, 3, bottom);
      g.save(); g.translate(-w / 2, -h); if (searched) g.rotate(-0.32);
      panel(g, 0, -3, w, 6, 2, top, bottom); g.restore();
    } else {
      panel(g, -13, -42, 26, 31, 2, '#566664', '#354b4c');
      if (!searched) panel(g, -12, -41, 24, 30, 2, '#9ea596', top);
      beam(g, -5, -26, 7, -26, 2, bottom);
    }
    g.restore();
  }

  function drawCheckpoint(g, state) {
    ground(g, 650);
    const rng = U.rng(280);
    for (let x = -306; x <= 320; x += 24) {
      beam(g, x, -13, x, -56 + rng.range(-4, 3), 1.6, '#657575');
      beam(g, x - 19, -18, x, -40, 0.8, '#687779');
    }
    beam(g, -320, -56, 310, -56, 2.5, '#96a19a');
    poleLight(g, 200, -193);
    shelter(g, 78, 126, '桥头检查站');
    panel(g, -309, -82, 142, 75, 7, '#9fae92', '#586b60');
    panel(g, -182, -48, 61, 41, 5, '#8f9a88', '#596761');
    panel(g, -167, -42, 30, 17, 4, '#638083', '#42595c');
    panel(g, -297, -68, 99, 50, 3, '#536860', '#394b48');
    for (const x of [-278, -151]) {
      g.fillStyle = '#363c3a'; g.beginPath(); g.arc(x, -8, 13, 0, U.TAU); g.fill();
      g.fillStyle = '#a5a69a'; g.beginPath(); g.arc(x, -8, 6, 0, U.TAU); g.fill();
    }
    supplies(g, -234, 'crate', state & 1);
    supplies(g, -101, 'locker', state & 2);
    supplies(g, 109, 'fuel', state & 4);
    panel(g, 221, -38, 19, 38, 3, '#a0a49a', '#647370');
    hazard(g, 235, -32, 91);
    sign(g, 2, -124, '国道封锁线', 90);
    beam(g, 0, -111, 0, -56, 3, '#52656b');
  }

  function bridgeTruss(g, x, width, floor, raised) {
    const y = floor - 106, n = Math.round(width / 61), step = width / n;
    for (let i = 0; i < n; i++) {
      const a = x + i * step, b = a + step;
      beam(g, a, floor, a, y, 4, '#57676e');
      beam(g, a, i % 2 ? floor : y, b, i % 2 ? y : floor, 4.2, '#788b8e');
      beam(g, a, i % 2 ? floor - 1 : y - 1, b, i % 2 ? y - 1 : floor - 1, 1, '#a5a9a1');
    }
    beam(g, x - 2, y, x + width - 2, y, 6, '#8c9897');
    beam(g, x, y + 6, x + width, y + 6, 3, '#455b63');
    const tail = raised ? x : x + width;
    g.fillStyle = '#53626a'; g.beginPath(); g.moveTo(x, floor - 4);
    g.lineTo(x + width, floor - 4); g.lineTo(x + width, floor + 14);
    g.lineTo(tail + (raised ? -13 : 13), floor + 7); g.lineTo(x, floor + 16); g.closePath(); g.fill();
    beam(g, x, floor - 4, x + width, floor - 4, 2, '#8e9593');
  }

  function drawBrokenBridge(g, state) {
    const rng = U.rng(93);
    panel(g, -395, -84, 790, 85, 8, '#688589', '#496572', '#556c71');
    for (let i = 0; i < 35; i++) {
      const x = rng.range(-380, 352), y = rng.range(-62, -4);
      beam(g, x, y, x + rng.range(8, 37), y, 1.3, i % 3 ? '#87979a' : '#a2a4a0');
    }
    for (const x of [-288, 228]) panel(g, x, -133, 43, 105, 2, '#7b898c', '#526970');
    bridgeTruss(g, -383, 294, -123, false);
    bridgeTruss(g, 141, 240, -123, true);
    beam(g, -89, -122, -60, -101, 2, '#51616a');
    beam(g, 141, -124, 117, -109, 2, '#51616a');
    ground(g, 626);
    for (const x of [-304, -34, 51]) hazard(g, x, -19, 49);
    sign(g, -69, -67, '桥面中断', 85);
    beam(g, -68, -54, -68, -9, 3, '#758584');
    supplies(g, -242, 'crate', state & 1);
    supplies(g, -144, 'locker', state & 2);
    supplies(g, 100, 'fuel', state & 4);
  }

  function drawBridgeHead(g, state) {
    ground(g, 246);
    poleLight(g, 80, -186);
    shelter(g, -67, 137, '桥头工棚');
    panel(g, 67, -80, 45, 45, 4, '#738a84', '#43585b');
    panel(g, 77, -69, 25, 12, 3, '#9e875e', '#635949');
    g.fillStyle = '#ecd198'; g.fillRect(81, -66, 15, 3);
    supplies(g, -81, 'crate', state & 1);
  }

  function drawFloodgate(g, state) {
    ground(g, 276);
    shelter(g, -107, 114, '水闸值班房');
    const raised = state & 2;
    for (const x of [22, 107]) panel(g, x, -192, 14, 192, 2, '#788989', '#4e6267');
    panel(g, 19, -197, 106, 16, 3, '#9a9e8f', '#5e7170');
    panel(g, 40, raised ? -171 : -114, 69, 113, 2, '#848e89', '#445c62');
    for (let x = 48; x < 104; x += 11) beam(g, x, raised ? -170 : -113, x, raised ? -61 : -4, 1.2, '#586e72');
    hazard(g, 39, raised ? -71 : -14, 70);
    if (raised) Art.fillRR(g, 59, -45, 23, 8, 2, '#a9c884');
    supplies(g, -113, 'locker', state & 1);
  }

  Object.assign(Art.SITES, {
    // Codex-painted exteriors (art/prompts/site_*_ext); the code drawings stay as the fallback
    roadCheckpoint: { w: 760, h: 193, img: 'checkpoint', park: -700, draw: drawCheckpoint,
      spots: { bridgeRelief: -213, bridgeParts: -76, bridgeReserve: 268 },
      lights: [{ x: 230, y: -175, r: 90, c: '#efd6a2', i: 0.5, flicker: true }, { x: 190, y: -106, r: 64, c: '#ffd59a', i: 0.48 }] },
    roadBridge: { w: 795, h: 173, img: 'bridge', park: -720, draw: drawBrokenBridge,
      spots: { bridgeCache: -310, bridgeLocker: -207, bridgeDiesel: 151 },
      lights: [{ x: 354, y: -85, r: 70, c: '#e1bb84', i: 0.42 }, { x: 196, y: -76, r: 56, c: '#ffe0a8', i: 0.36 }] },
    campBridgeHead: { draw: drawBridgeHead,
      lights: [{ x: 80, y: -171, r: 120, c: '#efd6a2', i: 0.56 }, { x: -25, y: -66, r: 80, c: '#ffce8c', i: 0.49 }] },
    campFloodgate: { draw: drawFloodgate,
      lights: [{ x: -77, y: -66, r: 82, c: '#eac58a', i: 0.52 }, { x: 77, y: -190, r: 77, c: '#b1d5ce', i: 0.39 }] },
  });
  Art.useSiteImage(Art.SITES.roadCheckpoint);
  Art.useSiteImage(Art.SITES.roadBridge);

  Art.drawBridgeWorker = function (g, x, y, step, boarding) {
    g.save(); g.translate(x, y);
    g.globalAlpha *= 1 - boarding;
    g.fillStyle = '#27383e55'; g.beginPath(); g.ellipse(1, 1, 16, 3, 0, 0, U.TAU); g.fill();
    const stride = Math.sin(step) * (1 - boarding) * 8;
    beam(g, 4, -23, 5 + stride, -3, 7, '#465b60');
    beam(g, -4, -23, -4 - stride, -4, 7, '#5d6d6d');
    beam(g, -8 + stride, -3, 8 + stride, -3, 4, '#374144');
    panel(g, -12, -49, 25, 31, 5, '#d8b36c', '#9c6a45');
    Art.fillRR(g, -13, -31, 25, 4, 1, '#d8c391');
    panel(g, -11, -65, 19, 18, 6, '#d2af8c', '#92765c');
    panel(g, -14, -68, 23, 8, 3, '#d5ab73', '#927451');
    Art.fillRR(g, -18, -62, 25, 4, 1, '#b88c5c');
    beam(g, -7, -45, -18, -35 - stride * 0.15, 6, '#b28b56');
    Art.fillRR(g, -25, -39 - stride * 0.15, 9, 6, 2, '#fbda91');
    g.restore();
  };
})();
