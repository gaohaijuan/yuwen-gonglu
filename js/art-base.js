/* 余温公路 demo — art helpers: hi-DPI sprites, paths, painterly texture, palette. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U;

  const Art = (YW.Art = { res: 2, cache: {} });

  /* palette — matched to the Codex 效果图 */
  Art.P = {
    ink: '#2b2a2c',
    line: '#2f4040',
    cream: '#efe6d1', creamHi: '#f8f1e2', creamLo: '#d9ccb0',
    teal: '#5e8f8b', tealHi: '#7aa7a1', tealLo: '#466e6a', tealDeep: '#35514e',
    rust: '#a5603a', rustDk: '#7a4126',
    tire: '#2b2d31', rim: '#a9aeac', rimDk: '#6f7774',
    glass: '#a9c7cf', glassDk: '#6f8f99',
    wood: '#b88452', woodHi: '#d5a26a', woodLo: '#8c5f38', woodDk: '#6a4429',
    metalWall: '#8f9b97', metalWallDk: '#75817d', metalWallHi: '#a8b2ad',
    floor: '#6f6f6a', floorDk: '#575752',
    mattress: '#f3e8d4', blanket: '#e9d6b2', blanketStripe: '#c98d6b', pillow: '#a9b98a',
    leaf: '#78b55c', leafDk: '#4f8c45', leafHi: '#a4d27a', soil: '#5b3e2b',
    bulb: '#ffd98a', bulbHot: '#fff2c4',
    barrel: '#3f6f9a', barrelHi: '#5c8fbd', barrelBand: '#2c4a63',
    funnel: '#e8dcc2',
    skin: '#f2cfa6', hair: '#4a3226', beanie: '#a8693b', beanieDk: '#8a5430', scarf: '#c9463a',
    jacket: '#ece0c6', jacketDk: '#cdbf9f', pants: '#5d4b3d', boots: '#3a2c22', bag: '#8b6a45',
    zombie: '#2a3038', zombieHi: '#3d4652', zombieDk: '#1b2026',
    asphalt: '#4b4f52', asphaltDk: '#3e4245', lane: '#d9d2bd', curb: '#8e8f8a', sidewalk: '#9d9b92',
    red: '#c9463a', redHi: '#de6b54',
  };

  Art.canvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };

  /* sprite in logical units; (ox, oy) is where local (0,0) sits inside the sprite */
  Art.sprite = function (w, h, ox, oy, draw, res) {
    const r = res || Art.res;
    const c = Art.canvas(w * r, h * r);
    const g = c.getContext('2d');
    g.setTransform(r, 0, 0, r, ox * r, oy * r);
    draw(g);
    return { c, w, h, ox, oy };
  };
  Art.blit = function (ctx, s, x, y, sx, sy, rot, alpha) {
    if (!s || alpha === 0) return;
    sx = sx === undefined ? 1 : sx; sy = sy === undefined ? sx : sy;
    if (!rot && sx === 1 && sy === 1 && (alpha === undefined || alpha === 1)) {
      ctx.drawImage(s.c, x - s.ox, y - s.oy, s.w, s.h);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if (alpha !== undefined && alpha < 1) ctx.globalAlpha *= alpha;
    ctx.drawImage(s.c, -s.ox, -s.oy, s.w, s.h);
    ctx.restore();
  };

  /* rounded rect; r can be a number or [tl, tr, br, bl] */
  Art.rr = function (g, x, y, w, h, r) {
    const R = Array.isArray(r) ? r : [r, r, r, r];
    const m = Math.min(w, h) / 2;
    const [tl, tr, br, bl] = R.map((v) => Math.min(v || 0, m));
    g.moveTo(x + tl, y);
    g.lineTo(x + w - tr, y);
    tr ? g.arcTo(x + w, y, x + w, y + tr, tr) : g.lineTo(x + w, y);
    g.lineTo(x + w, y + h - br);
    br ? g.arcTo(x + w, y + h, x + w - br, y + h, br) : g.lineTo(x + w, y + h);
    g.lineTo(x + bl, y + h);
    bl ? g.arcTo(x, y + h, x, y + h - bl, bl) : g.lineTo(x, y + h);
    g.lineTo(x, y + tl);
    tl ? g.arcTo(x, y, x + tl, y, tl) : g.lineTo(x, y);
    g.closePath();
  };
  Art.fillRR = function (g, x, y, w, h, r, fill) {
    g.beginPath(); Art.rr(g, x, y, w, h, r); g.fillStyle = fill; g.fill();
  };

  /* irregular blob (rust, bushes, smoke) */
  Art.blob = function (g, cx, cy, rx, ry, rnd, n) {
    n = n || 9;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * U.TAU;
      const k = 0.72 + rnd() * 0.5;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    g.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    g.closePath();
  };

  /* soft vertical gradient fill of current path */
  Art.vgrad = function (g, y0, y1, c0, c1) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    return gr;
  };

  /* painterly grime: speckles + soft blotches inside current clip */
  Art.grime = function (g, x, y, w, h, rnd, opts) {
    opts = opts || {};
    const n = opts.n || Math.round((w * h) / 140);
    const col = opts.color || 'rgba(70,50,30,';
    for (let i = 0; i < n; i++) {
      const px = x + rnd() * w, py = y + rnd() * h;
      const r = 0.4 + rnd() * (opts.size || 1.3);
      g.fillStyle = col + (0.05 + rnd() * (opts.alpha || 0.18)).toFixed(3) + ')';
      g.beginPath(); g.arc(px, py, r, 0, U.TAU); g.fill();
    }
    const blot = opts.blots === undefined ? Math.round(n / 40) : opts.blots;
    for (let i = 0; i < blot; i++) {
      const px = x + rnd() * w, py = y + rnd() * h;
      const rr = 6 + rnd() * 18;
      const gr = g.createRadialGradient(px, py, 0, px, py, rr);
      gr.addColorStop(0, col + (0.05 + rnd() * 0.07).toFixed(3) + ')');
      gr.addColorStop(1, col + '0)');
      g.fillStyle = gr;
      g.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
  };

  /* rust spot with bright core and dark rim */
  Art.rustSpot = function (g, x, y, s, rnd) {
    g.beginPath(); Art.blob(g, x, y, s * 1.25, s * 0.85, rnd, 8);
    g.fillStyle = 'rgba(122,65,38,0.55)'; g.fill();
    g.beginPath(); Art.blob(g, x + s * 0.1, y - s * 0.05, s * 0.75, s * 0.5, rnd, 7);
    g.fillStyle = 'rgba(176,102,58,0.75)'; g.fill();
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(110,55,30,0.55)';
      g.beginPath(); g.arc(x + (rnd() - 0.5) * s * 3.2, y + (rnd() - 0.5) * s * 2, 0.6 + rnd() * 1.1, 0, U.TAU); g.fill();
    }
  };

  /* drip streaks below a point (rust/dirt runs) */
  Art.streak = function (g, x, y, len, w, color) {
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.lineTo(x + w * 0.2, y + len); g.lineTo(x - w * 0.2, y + len); g.closePath(); g.fill();
  };

  /* text that renders with the loaded web font when available */
  Art.text = function (g, str, x, y, size, color, opts) {
    opts = opts || {};
    g.save();
    g.font = `${opts.weight || 900} ${size}px ${opts.family || '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif'}`;
    g.textAlign = opts.align || 'center';
    g.textBaseline = 'middle';
    if (opts.spacing && g.letterSpacing !== undefined) g.letterSpacing = opts.spacing + 'px';
    if (opts.shadow) { g.fillStyle = opts.shadow; g.fillText(str, x + 0.8, y + 1.2); }
    g.fillStyle = color;
    g.fillText(str, x, y);
    g.restore();
  };

  /* 160px grain tile used for the full-screen paper texture */
  Art.makeGrain = function () {
    const S = 180;
    const c = Art.canvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const rnd = U.rng(77);
    for (let i = 0; i < S * S; i++) {
      const v = 128 + (rnd() - 0.5) * 120;
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // a few fibres
    g.globalAlpha = 0.12;
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = rnd() < 0.5 ? '#000' : '#fff';
      g.lineWidth = 0.6;
      const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 4 + rnd() * 10;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return c;
  };
})();
