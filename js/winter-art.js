/* Winter valley plate, modular buildings and weather on the main canvas. */
(function () {
  'use strict';
  const YW = window.YW, { Art, U } = YW;
  const bg = new Image();
  bg.src = 'assets/winter-valley.webp';
  const points = {
    claim: [0.454, 0.676, 0.61], house: [0.447, 0.677, 0.49], fire: [0.574, 0.747, 0.665],
    garden: [0.7, 0.699, 0.595], pond: [0.841, 0.751, 0.66], fence: [0.628, 0.618, 0.532],
    forest: [0.075, 0.65, 0.539], stream: [0.942, 0.642, 0.535], kiln: [0.223, 0.642, 0.525],
    guest: [0.318, 0.746, 0.654], bus: [0.173, 0.77, 0],
  };
  const W = (YW.WinterArt = {});
  W.position = (id, house) => {
    const [x, ground, label] = id === 'fire' && house >= 2 ? [0.476, 0.7, 0.687] : points[id];
    return { x, ground, label };
  };
  const outline = '#3f4b4c';
  const rr = (g, x, y, w, h, r, fill, edge = outline) => {
    g.beginPath();
    Art.rr(g, x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 1.8; g.stroke(); }
  };
  function poly(g, ps, fill, edge = outline, width = 2) {
    g.beginPath();
    ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = width; g.stroke(); }
  }
  function oval(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill();
  }
  function line(g, ps, c, w = 2) {
    g.beginPath();
    ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.strokeStyle = c; g.lineWidth = w;
    g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  }
  const snow = '#dfe9ea';
  const glint = '#faf4d6';
  const seed = n => (Math.sin(n * 12.9898 + 40.2) * 43758.5453 % 1 + 1) % 1;

  function pine(g, height, color) {
    rr(g, -5, -height / 3, 10, height / 3, 2, '#68615a', null);
    for (let i = 2; i >= 0; i--) {
      const y = -height + i * height * 0.228, width = height * (0.2 + i * 0.078);
      poly(g, [[0, y], [width, y + height * 0.46], [width * 0.38, y + height * 0.43], [0, y + height * 0.51],
        [-width * 0.53, y + height * 0.42], [-width, y + height * 0.48]], color, null);
      line(g, [[0, y + 2], [-width * 0.33, y + height * 0.18], [-width * 0.65, y + height * 0.33]], '#b9cbd0', 2.5);
    }
  }
  function landscape(g, w, h, weather) {
    if (bg.complete && bg.naturalWidth) {
      const z = Math.max(w / bg.naturalWidth, h / bg.naturalHeight);
      const iw = bg.naturalWidth * z, ih = bg.naturalHeight * z;
      g.drawImage(bg, (w - iw) / 2, (h - ih) * 0.58, iw, ih);
    } else {
      g.fillStyle = Art.vgrad(g, 0, h, '#8ca6af', '#dde7e8');
      g.fillRect(0, 0, w, h);
      const ridge = Array.from({ length: 13 }, (_, i) => [i * w / 12, h * (0.29 + 0.13 * seed(i + 5))]);
      poly(g, [[0, h], ...ridge, [w, h]], '#a9c0c9', null);
      for (let i = 0; i < 31; i++) {
        g.save(); g.translate(w * i / 30, h * (0.56 + seed(i + 8) * 0.027));
        pine(g, h * (0.11 + seed(i + 13) * 0.13), i % 3 === 0 ? '#7d9697' : '#668286');
        g.restore();
      }
      poly(g, [[0, h * 0.57], [w * 0.4, h * 0.55], [w, h * 0.61], [w, h], [0, h]], '#c6d6d7', null);
      const wash = Art.vgrad(g, h * 0.58, h, '#ecf0eb', '#829ba3');
      g.fillStyle = wash; g.fillRect(0, h * 0.59, w, h * 0.41);
    }
    if (weather) {
      g.fillStyle = 'rgba(179,200,212,' + weather * 0.16 + ')';
      g.fillRect(0, 0, w, h);
    }
  }
  function glow(g, x, y, r, color, alpha) {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha *= alpha;
    const p = g.createRadialGradient(x, y, 0, x, y, r);
    p.addColorStop(0, color); p.addColorStop(1, 'rgba(255,171,89,0)');
    g.fillStyle = p; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  function windowFrame(g, x, y, heat, decorated) {
    const fill = heat ? Art.vgrad(g, y, y + 39, '#ffedb8', '#de8c42') : Art.vgrad(g, y, y + 39, '#879da0', '#526a73');
    rr(g, x - 3, y - 3, 49, 46, 3, '#74604e');
    rr(g, x, y, 43, 39, 2, fill);
    line(g, [[x + 20, y], [x + 20, y + 38]], '#765b4b', 2.7);
    line(g, [[x, y + 19], [x + 42, y + 19]], '#765b4b', 2.7);
    if (decorated) {
      poly(g, [[x + 2, y + 3], [x + 14, y + 3], [x + 10, y + 27], [x + 2, y + 30]], '#aa5346', null);
      poly(g, [[x + 29, y + 3], [x + 41, y + 3], [x + 41, y + 30], [x + 34, y + 27]], '#aa5346', null);
    }
    rr(g, x - 5, y + 39, 53, 7, 2, snow, '#8d9da1');
  }
  function roof(g, left, right, y, peak, color) {
    const center = (left + right) / 2;
    poly(g, [[left - 15, y], [center, peak], [right + 15, y], [right + 8, y + 12], [center, peak + 14],
      [left - 9, y + 12]], color);
    line(g, [[left - 14, y - 1], [center, peak - 3], [right + 14, y - 1]], '#93a6a9', 11);
    line(g, [[left - 14, y - 3], [center, peak - 5], [right + 12, y - 3]], snow, 8);
    line(g, [[left - 9, y + 6], [center, peak + 9], [right + 9, y + 6]], '#e0b68c', 2);
  }
  function garland(g, x, y, width, t) {
    const sag = 11;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + width / 2, y + sag * 2, x + width, y);
    g.strokeStyle = '#6b5747'; g.lineWidth = 1.6; g.stroke();
    for (let i = 0; i < 9; i++) {
      const q = i / 8, px = x + q * width, py = y + Math.sin(q * Math.PI) * sag;
      glow(g, px, py + 2, 12, '#ffc87b', 0.25 + 0.22 * Math.sin(t * 3 + i));
      oval(g, px, py + 2, 3, 3.5, i % 3 === 1 ? '#fdd59c' : '#ffae68');
    }
  }
  function cabin(g, home, t, decor, night) {
    const tier = home.house;
    oval(g, 1, 3, tier >= 4 ? 167 : tier === 1 ? 80 : 117, 17, 'rgba(48,70,75,.24)');
    if (!tier) {
      poly(g, [[-72, 2], [-38, -28], [39, -27], [74, 0], [32, 13], [-34, 12]], '#bbbfb5', '#829694', 1.3);
      line(g, [[-51, 2], [-25, -18], [27, -18], [55, 2]], '#e2e9e6', 2);
      for (const x of [-64, 57]) rr(g, x, -14, 7, 17, 2, '#927b60');
      return;
    }
    if (tier === 1) {
      rr(g, -67, -66, 135, 67, 4, '#887160');
      poly(g, [[-62, -58], [-6, -88], [50, -58], [54, -1], [-61, -1]], '#b99873');
      rr(g, -39, -45, 57, 44, 3, Art.vgrad(g, -45, 0, '#594b3e', '#897262'));
      rr(g, -45, -14, 50, 8, 3, '#e3c5a1');
      line(g, [[-66, 0], [-66, -68]], '#bc9a71', 6);
      line(g, [[66, 0], [66, -69]], '#bc9a71', 6);
      roof(g, -67, 68, -63, -101, '#698e82');
      if (decor) garland(g, -60, -52, 118, t);
      return;
    }
    const w = tier >= 4 ? 275 : tier === 3 ? 214 : 183;
    const height = tier >= 3 ? 116 : 103;
    const x = -w / 2, right = w / 2;
    const mainLeft = tier === 4 ? x + 65 : x;
    const top = -height, peak = top - (tier >= 3 ? 57 : 45);
    const brick = tier >= 3;
    rr(g, x, top, w, height, 3, Art.vgrad(g, top, 0, brick ? '#bd8b75' : '#b4956f', brick ? '#936653' : '#816448'));
    for (let y = top + 10; y < -6; y += brick ? 15 : 13) {
      line(g, [[x + 1, y], [right - 1, y]], brick ? '#dfb4a0' : '#826a52', brick ? 1.1 : 1.8);
      if (brick) for (let xx = x + 15 + (Math.round(y / 15) % 2 ? 9 : 0); xx < right - 3; xx += 24) {
        line(g, [[xx, y], [xx, y + 13]], '#d6ae98', 1);
      }
    }
    rr(g, x - 4, -12, w + 8, 15, 3, '#79878a');
    for (let xx = x + 8; xx < right - 1; xx += 22) line(g, [[xx, -10], [xx + 2, 0]], '#52636a', 1);
    const doorX = tier === 4 ? -32 : -23;
    rr(g, doorX, -83, 42, 72, [9, 9, 2, 2], '#51716d');
    rr(g, doorX + 7, -73, 24, 22, 3, home.fire ? '#e8b579' : '#899f9d');
    oval(g, doorX + 32, -35, 2.5, 2.5, '#e6bc69');
    rr(g, doorX - 5, -10, 52, 10, 2, snow, '#a6b9b9');
    const heat = home.fire > 0;
    windowFrame(g, right - 59, top + 28, heat, decor);
    if (tier >= 3) windowFrame(g, x + 16, top + 28, heat, decor);
    if (tier === 4) {
      windowFrame(g, x + 76, top + 28, heat, decor);
      roof(g, x - 4, mainLeft + 11, top + 9, top - 24, '#5b777f');
    }
    const chimney = right - 25;
    rr(g, chimney, peak - 12, 19, 48, 3, brick ? '#855f54' : '#6d6864');
    rr(g, chimney - 3, peak - 14, 25, 6, 2, snow, '#819398');
    roof(g, mainLeft, right, top + 1, peak, brick ? '#53737b' : '#627f73');
    poly(g, [[mainLeft + 5, top + 4], [(mainLeft + right) / 2, peak + 15], [right - 5, top + 4]], brick ? '#8f6858' : '#9b7d5f', null);
    oval(g, (mainLeft + right) / 2, peak + 32, 10, 10, heat ? '#e5a86a' : '#7d9695');
    if (heat) {
      for (let i = 0; i < 7; i++) {
        const q = (t * 0.49 + i / 7) % 1;
        oval(g, chimney + 8 - q * 51, peak - 17 - q * 67, 6 + q * 14, 4 + q * 8,
          'rgba(197,211,217,' + (1 - q) * 0.55 + ')');
      }
      glow(g, right - 37, top + 50, 67, '#ffb669', 0.16 + night * 0.25);
    }
    if (decor) {
      garland(g, mainLeft + 7, top + 13, right - mainLeft - 14, t);
      oval(g, doorX + 21, -49, 10, 9, '#486e59'); oval(g, doorX + 21, -49, 6, 5, '#52716a');
      for (let i = 0; i < 3; i++) oval(g, doorX + 17 + i * 4, -43, 2, 2, '#d68b67');
    }
  }
  function fence(g, tier) {
    if (!tier) return;
    const iron = tier === 2, width = 410, left = -width / 2;
    for (const y of [-33, -12]) line(g, [[left, y], [width / 2, y]], iron ? '#485b64' : '#9f876b', iron ? 4 : 8);
    for (let x = left; x <= width / 2; x += 20) {
      poly(g, [[x - 4, -1], [x - 4, -44], [x, -51], [x + 4, -44], [x + 4, -1]], iron ? '#627580' : '#b19674', iron ? '#40515a' : '#76644d', 1.3);
      line(g, [[x - 3, -44], [x, -49], [x + 3, -44]], snow, 2.3);
    }
  }
  function logPile(g) {
    oval(g, 0, 2, 54, 10, '#a6b6b9');
    for (const [x, y] of [[-36, -10], [-11, -9], [14, -8], [-27, -27], [-2, -26]]) {
      rr(g, x, y - 7, 50, 14, 7, '#806a54');
      oval(g, x + 44, y, 7, 6, '#caad87');
      oval(g, x + 44, y, 3, 3, '#917757');
      line(g, [[x + 3, y - 6], [x + 30, y - 7]], snow, 4);
    }
  }
  function stones(g, cx = 0, width = 78) {
    for (let i = 0; i < 6; i++) {
      const x = cx + (i / 5 - 0.5) * width;
      const w = 10 + seed(i + 28) * 10;
      poly(g, [[x - w, 0], [x - w + 5, -14], [x, -19], [x + w - 4, -12], [x + w, 1]], i % 2 ? '#94a6ac' : '#7d9299', '#677e83', 1.3);
      line(g, [[x - w + 5, -14], [x, -19], [x + w - 4, -12]], snow, 3);
    }
  }
  function kiln(g) {
    oval(g, 0, 2, 64, 11, '#8da2a8');
    poly(g, [[-55, 0], [-55, -37], [-44, -63], [-25, -74], [30, -74], [48, -57], [54, -29], [56, 0]], '#aa7965');
    rr(g, -29, -48, 57, 47, [20, 20, 2, 2], '#4f514e', '#78594d');
    for (const y of [-64, -53, -36, -18]) line(g, [[-48, y], [-31, y]], '#c69e88', 1.5);
    line(g, [[-49, -60], [-28, -73], [31, -75], [49, -57]], snow, 7);
    rr(g, 43, -16, 20, 14, 2, '#a36c5a');
    rr(g, 55, -5, 23, 8, 2, '#bf886e');
  }
  function garden(g, home) {
    if (!home.garden) { stones(g, 0, 42); return; }
    poly(g, [[-65, 3], [-42, -29], [61, -29], [74, 3], [69, 14], [-65, 14]], '#8c7459');
    poly(g, [[-59, 2], [-39, -24], [57, -24], [68, 2]], '#514d42', '#caa77d', 2.9);
    for (const y of [-14, -5]) line(g, [[-43, y], [57, y]], '#766455', 2);
    if (home.crop >= 0) for (let i = 0; i < 11; i++) {
      const x = (i % 6 - 2.6) * 17 + (i < 6 ? 0 : 7), y = i < 6 ? -13 : 1;
      const h = 6 + home.crop * 5 + seed(i + 7) * 4;
      line(g, [[x, y], [x, y - h]], '#697e4b', 1.7);
      oval(g, x - 3, y - h + 3, 5, 2.7, i % 2 ? '#819a63' : '#adc084');
      if (home.crop) oval(g, x + 4, y - h + 2, 6, 2.7, '#638a58');
    }
    if (home.garden > 1) {
      poly(g, [[-62, 1], [-43, -44], [58, -44], [68, 1]], 'rgba(138,188,189,.25)', '#79a7a6', 2);
      for (const x of [-43, -8, 24, 57]) line(g, [[x, -43], [x + 1, 1]], '#b0d3d1', 2);
    }
  }
  function pond(g, home, t) {
    if (!home.pond) { oval(g, 0, -3, 59, 14, '#a0b8be'); return; }
    oval(g, 0, 2, 78, 24, '#778a8c');
    oval(g, 0, -2, 68, 21, home.ice ? '#cedfdf' : Art.vgrad(g, -22, 19, '#93bdc1', '#4e7c89'));
    for (let i = 0; i < 8; i++) {
      const x = -65 + i * 19;
      oval(g, x, i % 2 ? 15 : 13, 13, 6, i % 2 ? '#a3b5b6' : '#bdcbca');
    }
    if (home.ice) line(g, [[-54, -5], [-13, 3], [4, -5], [23, 5], [44, -2]], '#a9c0c7', 1.5);
    else {
      const wave = (t * 0.7) % 1;
      oval(g, Math.sin(t * 0.4) * 27, -4, 4 + 12 * wave, 1.5 + wave * 1.7, 'rgba(211,237,231,' + (1 - wave) * 0.7 + ')');
      if (home.fish > 0) for (let i = 0; i <= home.fish; i++) {
        const x = Math.sin(t + i * 2) * 41;
        oval(g, x, -3 + i * 4, 7 + home.fish, 2.7, '#45616c');
        poly(g, [[x - 4, -3 + i * 4], [x - 11, -6 + i * 4], [x - 11, i * 4]], '#45616c', null);
      }
    }
    if (home.pond > 1) {
      rr(g, -66, -62, 6, 58, 2, '#947260');
      rr(g, 65, -62, 6, 58, 2, '#947260');
      poly(g, [[-73, -58], [0, -81], [75, -60], [66, -52], [-66, -51]], '#718f90');
      line(g, [[-72, -59], [0, -81], [73, -59]], snow, 5);
    }
  }
  function fireplace(g, t, bundles, night) {
    stones(g, 0, 61);
    line(g, [[-15, -4], [15, -11]], '#744e39', 6);
    line(g, [[-11, -14], [13, -4]], '#8c694c', 5);
    if (!bundles) return;
    const f = Math.sin(t * 12) * 4, h = 32 + bundles * 5 + f;
    glow(g, 0, -18, 96 + bundles * 12, '#ff9d50', 0.22 + 0.37 * night);
    poly(g, [[-18, -10], [-19, -24], [-9, -23], [-5, -h], [5, -h + 14], [13, -h + 7],
      [19, -24], [16, -10], [0, -6]], '#e48a42', null);
    poly(g, [[-10, -11], [-7, -23], [1, -h + 12], [9, -26], [11, -13], [1, -9]], '#ffdc83', null);
    for (let i = 0; i < 7; i++) {
      const q = (t * 0.82 + i * 0.141) % 1;
      oval(g, (seed(i + 43) - 0.5) * 31 + q * 17, -23 - q * 65, 2 - q, 2 - q,
        'rgba(255,199,117,' + (1 - q) * 0.84 + ')');
    }
  }
  function villager(g, who, t, walking) {
    const sway = walking ? Math.sin(t * 8) * 5 : 0;
    oval(g, 0, 2, 17, 4, 'rgba(32,51,60,.18)');
    line(g, [[-6, -22], [-8 - sway, -4], [-13 - sway, -3]], '#485255', 6);
    line(g, [[7, -23], [8 + sway, -5], [14 + sway, -4]], '#526365', 6);
    rr(g, -15, -55, 31, 34, [10, 10, 6, 6], who.color);
    oval(g, 0, -64, 12, 13, '#dcb79b');
    rr(g, -13, -78, 25, 13, [8, 8, 2, 2], who.color);
    line(g, [[-13, -65], [12, -65]], '#d0d8cc', 3);
    rr(g, -13, -54, 24, 7, 3, '#c9a16e');
    oval(g, 5, -62, 1.3, 1.2, '#56483d');
  }
  function van(g, scene, t) {
    const b = scene.bus;
    g.save();
    g.scale(0.345, 0.345);
    oval(g, 1, 4, 296, 17, 'rgba(45,63,64,.25)');
    g.translate(0, -Art.BUS.ground);
    Art.drawBusInterior(g, b, t, { rain: 0 });
    Art.drawBusBody(g, b, t, { rain: 0 });
    Art.drawBusRoof(g, b, t, { rain: 0 });
    line(g, [[-204, -222], [-153, -233], [149, -233], [198, -225]], snow, 10);
    g.restore();
  }
  function flakes(g, w, h, t, amount, night) {
    if (!amount) return;
    g.fillStyle = night > 0.4 ? 'rgba(220,237,246,.63)' : 'rgba(255,255,247,.82)';
    g.beginPath();
    for (let i = 0; i < 124 * amount; i++) {
      const x = ((seed(i + 130) * (w + 30) - t * (17 + amount * 28) * (1 + seed(i + 170))) % (w + 30) + w + 30) % (w + 30) - 15;
      const y = (seed(i + 115) * h + t * (10 + 27 * seed(i + 5))) % h;
      const r = 0.6 + seed(i + 182) * 1.5;
      g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
    }
    g.fill();
  }
  W.draw = function (scene, view) {
    const { ctx: g, vw: w, vh: h, dpr } = scene;
    const { home, walker, effect, time: t, sky, night, decor, guest, people } = view;
    const scale = U.clamp(Math.min(w / 1100, h / 580), 0.28, 1.6);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    landscape(g, w, h, sky.snow);
    const groundHaze = Art.vgrad(g, h * 0.58, h, 'rgba(217,229,231,0)', 'rgba(125,155,166,.58)');
    g.fillStyle = groundHaze; g.fillRect(0, h * 0.57, w, h * 0.43);
    if (home.fire) glow(g, w * 0.5, h * 0.67, w * 0.29, '#edaa66', 0.08 + night * 0.23);
    const assets = {
      forest: logPile, stream: (c) => stones(c), kiln,
      house: (c) => cabin(c, home, t, decor, night), fence: (c) => fence(c, home.fence),
      garden: (c) => garden(c, home), pond: (c) => pond(c, home, t),
      fire: (c) => fireplace(c, t, home.house < 2 ? home.fire : 0, night),
      guest: (c) => villager(c, guest, t, false),
      bus: (c) => van(c, scene, t),
    };
    const drawn = ['forest', 'stream', 'bus', 'house'];
    if (home.phase !== 'survey') drawn.push('garden', 'pond', 'fence', 'fire');
    if (home.house >= 2) drawn.push('kiln');
    if (guest && home.phase === 'day') drawn.push('guest');
    drawn.sort((a, b) => points[a][1] - points[b][1]);
    for (const id of drawn) {
      const [x, y] = points[id];
      g.save(); g.translate(x * w, y * h); g.scale(scale, scale);
      assets[id](g);
      g.restore();
    }
    if (home.phase !== 'night') {
      people.forEach((person, i) => {
        const x = 0.49 + i * 0.105 + Math.sin(t * 0.56 + i * 1.5) * 0.029;
        g.save(); g.translate(x * w, (0.759 + i * 0.014) * h); g.scale(scale * 0.75, scale * 0.75);
        villager(g, person, t, true); g.restore();
      });
      g.save();
      g.translate(walker.x * w, h * 0.774);
      oval(g, 0, 2, 17 * scale, 4 * scale, 'rgba(40,59,64,.25)');
      g.scale(scale * 0.79, scale * 0.79);
      g.scale(walker.dir, 1);
      Art.drawHero(g, walker, t);
      g.restore();
    }
    if (night > 0.003) {
      if (home.fire) {
        const x = w * (home.house >= 2 ? 0.47 : 0.53), y = h * (home.house >= 2 ? 0.63 : 0.73);
        const dusk = g.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.5);
        dusk.addColorStop(0, 'rgba(28,42,51,' + night * 0.12 + ')');
        dusk.addColorStop(0.42, 'rgba(25,43,61,' + night * 0.53 + ')');
        dusk.addColorStop(1, 'rgba(18,33,50,' + night * 0.83 + ')');
        g.fillStyle = dusk;
      } else g.fillStyle = 'rgba(20,39,56,' + night * 0.7 + ')';
      g.fillRect(0, 0, w, h);
    }
    if (effect && !scene.reduceMotion) {
      const q = U.clamp((t - effect.time) / 1.5, 0, 1);
      const point = W.position(effect.id, home.house);
      const x = point.x * w, y = point.ground * h;
      g.save(); g.globalAlpha = Math.min(1, (1 - q) * 2.5);
      for (let i = 0; i < 10; i++) {
        const dx = (seed(i + 313) - 0.5) * q * 103 * scale;
        oval(g, x + dx, y - (Math.sin(q * Math.PI) * 36 + 12 * seed(i + 43)) * scale, 2, 2, glint);
      }
      if (effect.label) {
        g.font = '800 ' + Math.max(12, 23 * scale) + 'px sans-serif';
        g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = '#4a594e'; g.fillStyle = glint;
        g.strokeText(effect.label, x, y - (34 + q * 43) * scale);
        g.fillText(effect.label, x, y - (34 + q * 43) * scale);
      }
      g.restore();
    }
    flakes(g, w, h, scene.reduceMotion ? 0 : t, sky.snow, night);
  };
})();
