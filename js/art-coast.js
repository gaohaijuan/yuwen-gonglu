/* Coastal water, the lighthouse, and the shelters along the final stretch. */
(function () {
  'use strict';
  const { Art, U } = window.YW;
  const { css, mix, clamp, TAU } = U;

  function beam(g, points, color, width = 2) {
    g.beginPath();
    g.moveTo(...points[0]);
    for (const point of points.slice(1)) g.lineTo(...point);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }

  function shape(g, points, color) {
    g.beginPath();
    g.moveTo(...points[0]);
    for (const point of points.slice(1)) g.lineTo(...point);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }

  function panel(g, x, y, w, h, shade, light, r = 3) {
    Art.fillRR(g, x, y, w, h, r, '#313f42');
    Art.fillRR(g, x + 2, y + 2, w - 4, h - 4, r, Art.vgrad(g, y, y + h, light, shade));
  }

  function label(g, title, x, y, width) {
    panel(g, x - width / 2, y - 11, width, 23, '#a6997c', '#e4d5af');
    Art.text(g, title, x, y + 1, 12, '#374746', { weight: 900 });
  }

  function quay(g, a, b) {
    Art.fillRR(g, a, -6, b - a, 14, 3, '#66696a');
    beam(g, [[a + 3, -5], [b - 3, -5]], '#b0ab99');
    for (let x = a + 21; x < b; x += 35) {
      beam(g, [[x - 3, 3], [x + 6, -2]], '#858378', 1);
    }
  }

  function crate(g, x, searched, color = '#bd9a6f', wide = 49) {
    const left = x - wide / 2;
    panel(g, left, -30, wide, 30, '#6a624e', color);
    beam(g, [[left + 5, -3], [left + wide - 5, -24]], '#72624d', 3);
    if (searched) {
      shape(g, [[left, -26], [left - 11, -44], [left + wide - 11, -44], [left + wide, -26]], '#817457');
    } else {
      Art.fillRR(g, left + 1, -32, wide - 2, 5, 2, '#c5b08a');
    }
  }

  function barrel(g, x, searched) {
    panel(g, x - 16, -48, 32, 48, '#725c58', '#ad7565', 7);
    beam(g, [[x - 14, -34], [x + 14, -34]], '#5c5550', 3);
    beam(g, [[x - 14, -14], [x + 14, -14]], '#5c5550', 3);
    Art.fillRR(g, x + 4, searched ? -56 : -50, 9, 4, 2, '#bfac8a');
  }

  function hut(g, x, w, title, lit) {
    panel(g, x, -105, w, 105, '#576c68', '#a1aaa0');
    for (let y = -91; y < -1; y += 11) beam(g, [[x + 3, y], [x + w - 3, y]], '#64756f', 1);
    shape(g, [[x - 9, -95], [x + 6, -122], [x + w - 3, -122], [x + w + 12, -95]], '#435d66');
    beam(g, [[x - 9, -95], [x + 6, -122], [x + w - 3, -122]], '#8c9791');
    panel(g, x + 13, -83, w - 69, 37, lit ? '#b28558' : '#4e696d', lit ? '#f0cd8b' : '#8da3a2');
    panel(g, x + w - 49, -83, 36, 83, '#394f52', '#667c77');
    beam(g, [[x + (w - 43) / 2, -81], [x + (w - 43) / 2, -48]], '#485a57');
    label(g, title, x + w / 2, -101, w - 29);
  }

  function lighthouse(g, state) {
    quay(g, -286, 258);
    const accent = '#975e56';
    shape(g, [[-47, -8], [-25, -183], [29, -183], [52, -8]], '#263a42');
    shape(g, [[-42, -10], [-22, -178], [25, -178], [47, -10]],
      Art.vgrad(g, -178, -10, '#e1d8c1', '#98978c'));
    shape(g, [[-30, -118], [33, -118], [39, -83], [-35, -83]], accent);
    shape(g, [[-39, -48], [42, -48], [47, -10], [-43, -10]], accent);
    panel(g, -15, -56, 30, 48, '#3e5559', '#718786');
    panel(g, -8, -151, 17, 23, '#50686d', '#a0b4b2');
    panel(g, -44, -188, 92, 14, '#4d6668', '#bac4b5');
    panel(g, -28, -220, 60, 34, '#46616b', '#90a7a6');
    beam(g, [[-7, -217], [-7, -189]], '#48636c');
    beam(g, [[13, -217], [13, -189]], '#48636c');
    shape(g, [[-36, -220], [1, -244], [40, -220]], '#704c4d');
    beam(g, [[-36, -220], [1, -244]], '#ae8581');
    hut(g, 98, 145, '巡灯站', false);
    crate(g, -224, state & 1);
    crate(g, -122, state & 2, '#909e8e', 38);
    barrel(g, 101, state & 4);
  }

  function seawall(g, state) {
    quay(g, -300, 278);
    shape(g, [[-293, -8], [-259, -56], [169, -56], [237, -8]],
      Art.vgrad(g, -56, 0, '#88938d', '#5d696a'));
    beam(g, [[-260, -56], [168, -56]], '#b3b9a9', 4);
    for (let x = -237; x <= 145; x += 32) {
      beam(g, [[x, -55], [x - 14, -10]], '#687779');
    }
    hut(g, 11, 185, '退潮装卸点', true);
    for (const x of [-272, -174, 196, 262]) {
      panel(g, x - 5, -33, 10, 29, '#565c56', '#b3a78b');
    }
    crate(g, -225, state & 1);
    crate(g, -104, state & 2, '#9da783', 57);
    barrel(g, 147, state & 4);
  }

  function beacon(g, state) {
    quay(g, -123, 145);
    hut(g, -116, 187, '海堤信号亭', true);
    const lit = !!(state & 2);
    beam(g, [[102, -7], [102, -207]], '#415356', 7);
    beam(g, [[100, -6], [100, -207]], '#87978b', 1);
    beam(g, [[73, -91], [102, -62]], '#929a86', 3);
    for (const y of [-206, -181]) {
      panel(g, 86, y, 32, 22, '#6e6b50', '#8e9e93', 5);
      Art.fillRR(g, 91, y + 5, 22, 12, 3, lit ? '#ffe1a0' : '#586c6d');
    }
    crate(g, -54, state & 1);
  }

  function harbor(g, state) {
    quay(g, -268, 305);
    hut(g, -65, 219, '港湾接应站', true);
    crate(g, -76, state & 1);
    const lit = !!(state & 2);
    const posts = [-252, -131, 178, 293];
    for (const x of posts) {
      beam(g, [[x, -6], [x, -154]], '#4a5c5d', 7);
      beam(g, [[x - 2, -6], [x - 2, -154]], '#82918a', 1);
    }
    for (let i = 1; i < posts.length; i++) {
      const start = posts[i - 1], span = posts[i] - start;
      g.beginPath();
      g.moveTo(start, -151);
      g.quadraticCurveTo(start + span / 2, -120, posts[i], -151);
      g.strokeStyle = '#627674'; g.lineWidth = 2; g.stroke();
      for (let u = 0.18; u < 0.9; u += 0.18) {
        const x = start + span * u, y = -151 + 62 * u * (1 - u);
        Art.fillRR(g, x - 4, y, 8, 11, 3, lit ? '#fadb9d' : '#7a8f86');
      }
    }
    for (const x of [212, 246]) {
      panel(g, x - 6, -28, 12, 26, '#65776e', '#c2b094');
    }
    beam(g, [[211, -21], [225, -14], [244, -22], [262, -7]], '#b8a689', 3);
  }

  Object.assign(Art.SITES, {
    // Codex-painted exteriors (art/prompts/site_*_ext); the code drawings stay as the fallback
    roadLighthouse: { w: 556, h: 330, img: 'lighthouse', park: -620, draw: lighthouse, spots: { lightRations: -211, lightParts: -106, lightDiesel: 150 },
      lights: [{ x: 74, y: -256, r: 80, c: '#fff0c4', i: 0.55, flicker: true }, { x: -168, y: -75, r: 50, c: '#ffd59a', i: 0.4 }] },
    roadSeawall: { w: 640, h: 143, img: 'seawall', park: -680, draw: seawall, spots: { tideRations: -264, tideSeeds: -192, tideDiesel: 270 },
      lights: [{ x: -67, y: -83, r: 52, c: '#e9c28e', i: 0.42 }, { x: 48, y: -68, r: 46, c: '#ffe0a8', i: 0.36 }] },
    campBeacon: { w: 277, draw: beacon, lights: [
      { x: -45, y: -68, r: 92, c: '#ffc58c', i: 0.49 },
      { x: 102, y: -188, r: 150, c: '#fce0a3', i: 0.76, state: 2 },
    ] },
    campHarbor: { w: 610, draw: harbor, lights: [
      { x: 13, y: -64, r: 90, c: '#ffd398', i: 0.54 },
      ...[-199, 23, 222].map((x) => ({ x, y: -135, r: 116, c: '#ffcf82', i: 0.58, state: 2 })),
    ] },
  });
  Art.useSiteImage(Art.SITES.roadLighthouse);
  Art.useSiteImage(Art.SITES.roadSeawall);

  const ripples = Array.from({ length: 56 }, (_, i) => {
    const r = U.rng(i * 57 + 3);
    return { x: r() * 1300, depth: r(), length: 8 + r() * 38, phase: r() * TAU };
  });

  Art.drawCoastSea = function (g, layer, vw, env, t) {
    const { s, tx, ty, dpr } = layer;
    const y = ty + (Art.W.HORIZON - 53) * s;
    const bottom = y + 202 * s;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sea = g.createLinearGradient(0, y, 0, bottom);
    sea.addColorStop(0, css(mix('#77a3a9', env.hor, 0.48)));
    sea.addColorStop(1, css(mix('#355c68', env.top, 0.36 + env.rain * 0.32)));
    const shift = ((tx * 0.16) % 1300 + 1300) % 1300;
    for (const r of ripples) {
      const sy = y + (5 + r.depth ** 1.5 * 151) * s;
      const len = r.length * (0.4 + r.depth * 0.8) * s;
      g.fillStyle = css('#d8e2d4', clamp((0.16 + Math.sin(t * 1.1 + r.phase) * 0.09) * (1 - env.rain * 0.6), 0, 1));
      for (let lx = (r.x + shift) % 1300 - 1300; lx < vw; lx += 1300) g.fillRect(lx, sy, len, r.depth > 0.68 ? 1.8 : 1);
    }
    g.fillStyle = sea;
    g.fillRect(0, y, vw, bottom - y);
  };
})();
