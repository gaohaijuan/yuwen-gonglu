/* 余温公路 demo — world art: sky, parallax layers, town locations, road, props. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P;
  const { lerp, clamp, ramp, css, mix, TAU } = U;

  const W = (Art.W = {
    GROUND: 468,     // wheels touch here
    WALK: 480,       // characters walk here (in front of the bus)
    BASE: 410,       // buildings stand here
    HORIZON: 352,    // where far layers sit
  });

  /* ---------------- time of day ---------------- */
  const SKY = {
    top: [[0, '#86a9c2'], [0.28, '#7184ac'], [0.5, '#4d5888'], [0.68, '#2b325c'], [0.84, '#171d3b'], [1, '#0f142a']],
    mid: [[0, '#dccfb4'], [0.28, '#cea097'], [0.5, '#b77886'], [0.68, '#5f4c72'], [0.84, '#2d2f52'], [1, '#1a1f3a']],
    hor: [[0, '#f4d29c'], [0.28, '#f3b57f'], [0.5, '#ec9165'], [0.68, '#bd6b6c'], [0.84, '#544a69'], [1, '#2c2f4d']],
  };
  const STORM = { top: '#29323f', mid: '#3a4552', hor: '#4f5964' };
  const STORM_NIGHT = { top: '#0f141d', mid: '#18202b', hor: '#252e3a' };

  Art.env = function (tod, rain) {
    const st = { top: mix(STORM.top, STORM_NIGHT.top, tod), mid: mix(STORM.mid, STORM_NIGHT.mid, tod), hor: mix(STORM.hor, STORM_NIGHT.hor, tod) };
    const top = mix(ramp(SKY.top, tod), st.top, rain * 0.85);
    const mid = mix(ramp(SKY.mid, tod), st.mid, rain * 0.85);
    const hor = mix(ramp(SKY.hor, tod), st.hor, rain * 0.8);
    // how dark the near world gets (0 = daylight)
    const dark = clamp(lerp(0.04, 0.0, 0) + U.smooth(clamp((tod - 0.18) / 0.72, 0, 1)) * 0.7 + rain * 0.16, 0, 0.84);
    const nightTint = mix(mix('#3a2f4a', '#141c33', clamp(tod * 1.3 - 0.2, 0, 1)), '#16202c', rain * 0.6);
    return { tod, rain, top, mid, hor, dark, nightTint };
  };

  /* ---------------- sky ---------------- */
  let stars = null, clouds = null;
  function initSky() {
    const r = U.rng(5);
    stars = Array.from({ length: 110 }, () => ({ x: r(), y: r() * 0.55, s: 0.5 + r() * 1.3, p: r() * TAU }));
    clouds = Array.from({ length: 9 }, (_, i) => {
      const path = new Path2D();
      const w = 120 + r() * 200, h = 22 + r() * 26;
      const n = 5 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const cx = (k / (n - 1) - 0.5) * w * 0.8;
        const rr = h * (0.6 + r() * 0.7) * (1 - Math.abs(k / (n - 1) - 0.5) * 0.9);
        path.moveTo(cx + rr, 0);
        path.arc(cx, 0, rr, 0, TAU);
      }
      path.rect(-w * 0.42, 0, w * 0.84, h * 0.35);
      return { path, x: r() * 1.4 - 0.2, y: 0.08 + r() * 0.3 + (i % 3) * 0.05, w, h, speed: 4 + r() * 8, depth: 0.3 + r() * 0.7 };
    });
  }

  Art.drawSky = function (g, vw, vh, env, t, camShift, horizonY) {
    if (!stars) initSky();
    const gr = g.createLinearGradient(0, 0, 0, horizonY + 40);
    gr.addColorStop(0, css(env.top));
    gr.addColorStop(0.62, css(env.mid));
    gr.addColorStop(1, css(env.hor));
    g.fillStyle = gr;
    g.fillRect(0, 0, vw, vh);
    // stars
    const sa = clamp((env.tod - 0.62) / 0.25, 0, 1) * (1 - env.rain);
    if (sa > 0.01) {
      g.fillStyle = '#fff6e0';
      for (const s of stars) {
        const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + s.p);
        g.globalAlpha = sa * tw * 0.85;
        g.fillRect(((s.x * vw - camShift * 0.01) % vw + vw) % vw, s.y * horizonY, s.s, s.s);
      }
      g.globalAlpha = 1;
    }
    // sun
    const sunT = clamp(env.tod / 0.6, 0, 1);
    if (sunT < 1 && env.rain < 0.9) {
      const sx = vw * 0.8 - camShift * 0.015, sy = lerp(horizonY - vh * 0.3, horizonY + 18, sunT);
      const sr = Math.max(18, vh * 0.045);
      const a = (1 - env.rain) * (1 - U.smooth(clamp((sunT - 0.85) / 0.15, 0, 1)));
      const halo = g.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 6);
      halo.addColorStop(0, css(mix('#ffe6b0', '#ff9b5e', sunT), 0.55 * a));
      halo.addColorStop(1, css('#ff9b5e', 0));
      g.fillStyle = halo;
      g.fillRect(sx - sr * 6, sy - sr * 6, sr * 12, sr * 12);
      g.fillStyle = css(mix('#fff1c9', '#ffb06a', sunT), a);
      g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();
    }
    // moon
    const ma = clamp((env.tod - 0.7) / 0.2, 0, 1) * (1 - env.rain * 0.9);
    if (ma > 0.01) {
      const mx = vw * 0.22 - camShift * 0.01, my = horizonY * 0.28;
      const mr = Math.max(12, vh * 0.026);
      const halo = g.createRadialGradient(mx, my, mr, mx, my, mr * 5);
      halo.addColorStop(0, `rgba(220,230,255,${0.18 * ma})`); halo.addColorStop(1, 'rgba(220,230,255,0)');
      g.fillStyle = halo; g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
      g.fillStyle = `rgba(244,240,226,${ma})`;
      g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
      g.fillStyle = `rgba(200,198,190,${ma * 0.5})`;
      g.beginPath(); g.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.22, 0, TAU); g.arc(mx + mr * 0.35, my + mr * 0.3, mr * 0.15, 0, TAU); g.fill();
    }
    // clouds
    const s = vh / 540;
    const lit = mix(env.hor, '#fff1dc', 0.35 * (1 - env.rain));
    const shade = mix(env.mid, env.top, 0.4);
    for (const c of clouds) {
      const span = vw + c.w * s * 2;
      let x = (c.x * vw + t * c.speed * s - camShift * 0.02 * c.depth) % span;
      if (x < 0) x += span;
      x -= c.w * s;
      const y = c.y * horizonY;
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      g.fillStyle = css(shade, 0.55 + env.rain * 0.3);
      g.fill(c.path);
      g.translate(-6, -5);
      g.fillStyle = css(lit, 0.5 * (1 - env.rain * 0.7) * (1 - clamp((env.tod - 0.75) * 3, 0, 0.8)));
      g.fill(c.path);
      g.restore();
    }
    // storm deck
    if (env.rain > 0.01) {
      const deck = g.createLinearGradient(0, 0, 0, horizonY * 0.9);
      deck.addColorStop(0, css(mix(env.top, '#0b0f15', 0.4), 0.9 * env.rain));
      deck.addColorStop(1, css(env.mid, 0));
      g.fillStyle = deck;
      g.fillRect(0, 0, vw, horizonY);
    }
  };

  /* ---------------- far layers (Path2D, recolored per frame) ---------------- */
  const LAYERS = {};
  function hills(seed, period, base, amp, rough) {
    const n1 = U.noise1D(seed, 24), n2 = U.noise1D(seed + 9, 48);
    const p = new Path2D();
    p.moveTo(0, base + 200);
    for (let x = 0; x <= period; x += 8) {
      const u = (x / period) * 24, v = (x / period) * 48;
      const y = base - (n1(u) * amp + n2(v) * amp * rough);
      p.lineTo(x, y);
    }
    p.lineTo(period, base + 200);
    p.closePath();
    return p;
  }
  function skyline(seed, period, ruined) {
    const r = U.rng(seed);
    const body = new Path2D(), wins = new Path2D(), winsLit = new Path2D(), detail = new Path2D();
    const base = W.HORIZON + 30;
    let x = 0;
    const fires = [];
    const blocks = [];
    while (x < period) {
      const w = r.range(34, 92), h = r.range(50, 170) * (r.chance(0.18) ? 1.35 : 1);
      blocks.push({ x, w, h });
      x += w + r.range(-6, 16);
    }
    for (const b of blocks) {
      for (const off of [0, period]) {
        const bx = b.x + off;
        if (bx > period + 100) continue;
        const top = base - b.h;
        if (ruined && r.chance(0.6)) {
          // broken top: jagged
          body.moveTo(bx, base);
          body.lineTo(bx, top + r.range(0, 30));
          const steps = 4 + Math.floor(r() * 4);
          for (let i = 1; i <= steps; i++) body.lineTo(bx + (b.w * i) / steps, top + r.range(0, 46));
          body.lineTo(bx + b.w, base);
          body.closePath();
          if (r.chance(0.35)) fires.push({ x: bx + b.w * r.range(0.2, 0.8), y: top + 20, s: r.range(0.6, 1.2) });
        } else {
          body.rect(bx, top, b.w, b.h + 30);
          if (r.chance(0.3)) { body.rect(bx + b.w * 0.3, top - 14, b.w * 0.2, 14); }
          if (r.chance(0.25)) { detail.rect(bx + b.w * 0.6, top - 26, 2, 26); }
        }
        // windows grid
        for (let wy = top + 10; wy < base - 10; wy += 13) {
          for (let wx = bx + 6; wx < bx + b.w - 8; wx += 11) {
            if (r.chance(ruined ? 0.25 : 0.55)) {
              if (!ruined && r.chance(0.35)) winsLit.rect(wx, wy, 5, 6);
              else wins.rect(wx, wy, 5, 6);
            }
          }
        }
      }
    }
    if (!ruined) {
      // water tower + crane
      const tx = period * 0.7;
      for (const off of [0, period]) {
        detail.rect(tx + off - 1, base - 210, 3, 80);
        detail.rect(tx + off + 26, base - 210, 3, 80);
        body.moveTo(tx + off - 6, base - 210);
        body.ellipse(tx + off + 14, base - 214, 24, 16, 0, Math.PI, 0);
        body.rect(tx + off - 10, base - 214, 48, 18);
      }
    } else {
      // broken overpass
      const ox = period * 0.4;
      for (const off of [0, period]) {
        body.rect(ox + off, base - 92, 260, 14);
        body.moveTo(ox + off + 260, base - 92);
        body.lineTo(ox + off + 300, base - 70);
        body.lineTo(ox + off + 290, base - 64);
        body.lineTo(ox + off + 258, base - 78);
        for (let k = 0; k < 4; k++) body.rect(ox + off + 30 + k * 64, base - 80, 12, 80);
      }
    }
    return { body, wins, winsLit, detail, fires };
  }
  function midLayer(seed, period, ruined) {
    const r = U.rng(seed);
    const p = new Path2D(), poles = new Path2D(), warmWins = new Path2D();
    const base = W.HORIZON + 62;
    const polesX = [];
    let x = 0;
    while (x < period) {
      const kind = r();
      for (const off of [0, period]) {
        const bx = x + off;
        if (kind < 0.45) {
          // tree clump
          const n = 2 + Math.floor(r() * 3);
          for (let i = 0; i < n; i++) {
            const cx = bx + i * 16, h = r.range(30, 70), rr = r.range(14, 26);
            p.moveTo(cx + rr, base - h);
            p.arc(cx, base - h, rr, 0, TAU);
            p.rect(cx - 2, base - h, 4, h);
          }
        } else if (kind < 0.75) {
          // house
          const w = r.range(46, 80), h = r.range(26, 46);
          p.rect(bx, base - h, w, h + 20);
          p.moveTo(bx - 6, base - h);
          p.lineTo(bx + w / 2, base - h - r.range(18, 30));
          p.lineTo(bx + w + 6, base - h);
          p.closePath();
          if (ruined && r.chance(0.5)) {
            // collapsed corner
            p.moveTo(bx + w, base - h); p.lineTo(bx + w + 10, base - h * 0.4); p.lineTo(bx + w, base);
          } else if (!ruined && r.chance(0.7)) warmWins.rect(bx + w * 0.25, base - h + 10, 7, 8);
        } else {
          // pole
          polesX.push(bx);
          const lean = ruined ? r.range(-0.2, 0.2) : r.range(-0.03, 0.03);
          poles.moveTo(bx, base + 10);
          poles.lineTo(bx + 3, base + 10);
          poles.lineTo(bx + 3 + lean * 120, base - 118);
          poles.lineTo(bx + lean * 120, base - 118);
          poles.closePath();
          poles.rect(bx - 12 + lean * 110, base - 110, 28, 3);
        }
      }
      x += r.range(60, 150);
    }
    return { p, poles, warmWins, polesX, base };
  }

  Art.initLayers = function () {
    LAYERS.hillsFar = hills(11, 3000, W.HORIZON + 6, 70, 0.35);
    LAYERS.hillsNear = hills(23, 3000, W.HORIZON + 28, 42, 0.5);
    LAYERS.town = skyline(31, 2400, false);
    LAYERS.ruins = skyline(37, 2400, true);
    LAYERS.midTown = midLayer(41, 2600, false);
    LAYERS.midRuin = midLayer(47, 2600, true);
    initSky();
  };

  /* draw a repeating path layer. xf: layer transform {s, tx, ty} ; period in layer units */
  function tiled(g, xf, vw, period, fn) {
    const left = -xf.tx / xf.s;
    const k0 = Math.floor(left / period) - 1;
    const k1 = Math.floor((left + vw / xf.s) / period) + 1;
    for (let k = k0; k <= k1; k++) {
      g.save();
      g.setTransform(xf.dpr * xf.s, 0, 0, xf.dpr * xf.s, xf.dpr * (xf.tx + k * period * xf.s), xf.dpr * xf.ty);
      fn(k);
      g.restore();
    }
  }

  Art.drawFar = function (g, which, xf, vw, env, t, cityness) {
    const hor = env.hor;
    if (which === 'hillsFar') {
      tiled(g, xf, vw, 3000, () => { g.fillStyle = css(mix(hor, mix(env.mid, '#6e7d93', 0.5), 0.5)); g.fill(LAYERS.hillsFar); });
    } else if (which === 'hillsNear') {
      tiled(g, xf, vw, 3000, () => { g.fillStyle = css(mix(hor, mix(env.mid, '#56657a', 0.6), 0.62)); g.fill(LAYERS.hillsNear); });
    } else if (which === 'skyline') {
      const col = mix(hor, mix(env.mid, '#4a566a', 0.55), 0.72);
      const nightLit = clamp((env.tod - 0.25) / 0.4, 0, 1);
      for (const [L, a] of [[LAYERS.town, cityness], [LAYERS.ruins, 1 - cityness]]) {
        if (a <= 0.01) continue;
        tiled(g, xf, vw, 2400, () => {
          g.globalAlpha = a;
          g.fillStyle = css(col);
          g.fill(L.body);
          g.fill(L.detail);
          g.fillStyle = css(mix(col, '#0c1018', 0.25));
          g.fill(L.wins);
          if (L === LAYERS.town && nightLit > 0) {
            g.fillStyle = css('#ffcf7a', 0.85 * nightLit * a * (1 - env.powerCut));
            g.fill(L.winsLit);
          }
          if (L === LAYERS.ruins) {
            for (const f of L.fires) {
              const fl = 0.7 + 0.3 * Math.sin(t * 9 + f.x);
              const gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 26 * f.s);
              gr.addColorStop(0, `rgba(255,170,80,${0.55 * fl * a})`); gr.addColorStop(1, 'rgba(255,120,60,0)');
              g.fillStyle = gr; g.fillRect(f.x - 30, f.y - 30, 60, 60);
            }
          }
          g.globalAlpha = 1;
        });
      }
    } else if (which === 'mid') {
      const col = mix(hor, mix(env.mid, '#36424f', 0.75), 0.86);
      for (const [L, a] of [[LAYERS.midTown, cityness], [LAYERS.midRuin, 1 - cityness]]) {
        if (a <= 0.01) continue;
        tiled(g, xf, vw, 2600, () => {
          g.globalAlpha = a;
          g.fillStyle = css(col);
          g.fill(L.p);
          g.fill(L.poles);
          // sagging wires
          g.strokeStyle = css(col, 0.8); g.lineWidth = 1;
          g.beginPath();
          for (let i = 0; i < L.polesX.length - 1; i++) {
            const a1 = L.polesX[i], a2 = L.polesX[i + 1];
            if (a2 - a1 > 420) continue;
            g.moveTo(a1, L.base - 108); g.quadraticCurveTo((a1 + a2) / 2, L.base - 84, a2, L.base - 108);
          }
          g.stroke();
          if (L === LAYERS.midTown && env.tod > 0.25) {
            g.fillStyle = css('#ffcf7a', 0.75 * clamp((env.tod - 0.25) / 0.3, 0, 1) * a * (1 - env.powerCut));
            g.fill(L.warmWins);
          }
          g.globalAlpha = 1;
        });
      }
    }
  };

  /* haze band behind a layer (used with destination-over) */
  Art.haze = function (g, vw, vh, y, h, color, alpha) {
    const gr = g.createLinearGradient(0, y - h, 0, y + h * 0.3);
    gr.addColorStop(0, css(color, 0));
    gr.addColorStop(0.7, css(color, alpha));
    gr.addColorStop(1, css(color, alpha));
    g.fillStyle = gr;
    g.fillRect(0, y - h, vw, vh - y + h);
  };

  /* smoke columns on the horizon (road phase) */
  Art.drawSmokeColumns = function (g, xf, vw, env, t, amount) {
    if (amount <= 0.01) return;
    tiled(g, xf, vw, 2400, () => {
      for (const sx of [260, 1180, 1900]) {
        for (let i = 0; i < 9; i++) {
          const k = (t * 0.06 + i / 9) % 1;
          const x = sx + Math.sin(k * 4 + i) * 10 + k * 60;
          const y = W.HORIZON - 40 - k * 220;
          const r = 14 + k * 46;
          g.fillStyle = css(mix(env.mid, '#2b2f36', 0.55), (0.42 * (1 - k)) * amount);
          g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        }
      }
    });
  };

  /* ---------------- town locations ---------------- */
  const OUT = 'rgba(52,44,38,0.78)';
  function outline(g, w) { g.lineWidth = w || 1.6; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke(); }

  function drawGarage(g, st) {
    const rnd = U.rng(101);
    // lean-to
    g.beginPath(); g.rect(-118, -104, 40, 104); g.fillStyle = '#b5ab99'; g.fill(); outline(g);
    // main wall
    g.beginPath(); g.rect(-100, -150, 200, 150); g.fillStyle = Art.vgrad(g, -150, 0, '#d3c9b6', '#bdb19c'); g.fill();
    g.save(); g.clip(); Art.grime(g, -100, -150, 200, 150, rnd, { n: 260 });
    for (let i = 0; i < 5; i++) Art.streak(g, -90 + rnd() * 180, -150, 30 + rnd() * 40, 6, 'rgba(90,70,50,0.18)');
    g.restore();
    g.beginPath(); g.rect(-100, -150, 200, 150); outline(g);
    // roof (corrugated)
    g.beginPath(); g.moveTo(-122, -150); g.lineTo(122, -150); g.lineTo(110, -178); g.lineTo(-110, -178); g.closePath();
    g.fillStyle = Art.vgrad(g, -178, -150, '#7f8e95', '#5f6d74'); g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgba(40,50,56,0.35)'; g.lineWidth = 1;
    for (let x = -120; x < 122; x += 7) { g.beginPath(); g.moveTo(x, -180); g.lineTo(x + 2, -148); g.stroke(); }
    for (let i = 0; i < 4; i++) Art.rustSpot(g, -100 + rnd() * 200, -170 + rnd() * 14, 4 + rnd() * 3, rnd);
    g.restore();
    g.beginPath(); g.moveTo(-122, -150); g.lineTo(122, -150); g.lineTo(110, -178); g.lineTo(-110, -178); g.closePath(); outline(g);
    g.fillStyle = 'rgba(30,30,30,0.35)'; g.fillRect(-100, -150, 200, 5);
    // bay
    g.beginPath(); g.rect(-80, -112, 142, 112);
    g.fillStyle = Art.vgrad(g, -112, 0, '#2b2a28', '#3e3b35'); g.fill();
    g.save(); g.clip();
    // pegboard + tools
    g.fillStyle = '#7d6a4e'; g.fillRect(-72, -100, 66, 44);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = -68; x < -8; x += 6) for (let y = -96; y < -58; y += 6) g.fillRect(x, y, 1.2, 1.2);
    const tools = st >= 1 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5];
    g.strokeStyle = '#2f3134'; g.lineCap = 'round';
    for (const i of tools) {
      const tx = -66 + i * 10;
      g.lineWidth = 3; g.beginPath(); g.moveTo(tx, -94); g.lineTo(tx, -70); g.stroke();
      g.lineWidth = 2; g.beginPath(); g.arc(tx, -95, 3.2, 0.3, Math.PI * 2 - 0.3); g.stroke();
    }
    // bench
    g.fillStyle = '#8a6440'; g.fillRect(-74, -40, 70, 7);
    g.fillStyle = '#5f4630'; g.fillRect(-70, -33, 4, 33); g.fillRect(-12, -33, 4, 33);
    g.fillStyle = '#b5b9ba'; g.fillRect(-60, -47, 18, 7);
    // tool chest
    g.beginPath(); Art.rr(g, 8, -52, 38, 52, 3); g.fillStyle = '#b8432f'; g.fill();
    g.strokeStyle = 'rgba(60,20,10,0.6)'; g.lineWidth = 1;
    for (let y = -44; y < 0; y += 9) { g.beginPath(); g.moveTo(10, y); g.lineTo(44, y); g.stroke(); }
    if (st >= 1) { g.fillStyle = '#d2614a'; g.fillRect(6, -35, 42, 7); }
    // hanging lamp
    g.strokeStyle = '#222'; g.lineWidth = 1; g.beginPath(); g.moveTo(-20, -112); g.lineTo(-20, -96); g.stroke();
    g.beginPath(); g.moveTo(-30, -88); g.lineTo(-10, -88); g.lineTo(-15, -97); g.lineTo(-25, -97); g.closePath(); g.fillStyle = '#4b5a3e'; g.fill();
    g.restore();
    // roll-up door half open
    g.beginPath(); g.rect(-80, -112, 142, st >= 2 ? 10 : 22); g.fillStyle = '#8f999c'; g.fill();
    g.strokeStyle = 'rgba(40,46,50,0.5)'; g.lineWidth = 1;
    for (let y = -108; y < -112 + (st >= 2 ? 10 : 22); y += 4) { g.beginPath(); g.moveTo(-80, y); g.lineTo(62, y); g.stroke(); }
    g.beginPath(); g.rect(-80, -112, 142, 112); outline(g);
    // window
    g.beginPath(); g.rect(70, -104, 24, 30); g.fillStyle = '#3d4b52'; g.fill(); outline(g, 1.2);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(72, -102, 6, 26);
    // sign
    g.beginPath(); Art.rr(g, -86, -146, 172, 28, 4); g.fillStyle = '#ebdcbc'; g.fill(); outline(g, 2);
    g.strokeStyle = '#6b5235'; g.lineWidth = 1; g.beginPath(); Art.rr(g, -82, -142, 164, 20, 3); g.stroke();
    Art.text(g, '老周修理铺', 10, -131.5, 17, '#2d2724', { spacing: 1 });
    g.strokeStyle = '#2d2724'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-72, -125); g.lineTo(-62, -137); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(-61, -138, 3.5, -0.6, 4.2); g.stroke();
    // tires
    const tires = st >= 2 ? [[-104, -10], [-104, -28], [-92, -6, true]] : [[-104, -10], [-104, -28], [-104, -46], [-104, -64]];
    for (const [tx, ty, flat] of tires) {
      g.beginPath();
      if (flat) g.ellipse(tx + 34, ty, 9, 16, Math.PI / 2, 0, TAU);
      else g.ellipse(tx, ty, 17, 9, 0, 0, TAU);
      g.fillStyle = '#2d2f33'; g.fill(); outline(g, 1.2);
      g.beginPath(); g.ellipse(flat ? tx + 34 : tx, ty, flat ? 3 : 8, flat ? 7 : 3.5, flat ? Math.PI / 2 : 0, 0, TAU); g.fillStyle = '#4a4d52'; g.fill();
    }
    // drum
    g.beginPath(); Art.rr(g, 72, -40, 26, 40, 3); g.fillStyle = '#3f6f9a'; g.fill(); outline(g, 1.2);
    g.fillStyle = '#2c4a63'; g.fillRect(72, -30, 26, 3); g.fillRect(72, -14, 26, 3);
  }

  function drawStore(g, st) {
    const rnd = U.rng(202);
    // body
    g.beginPath(); g.rect(-104, -204, 208, 204); g.fillStyle = Art.vgrad(g, -204, 0, '#e8dcc2', '#d4c4a5'); g.fill();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(120,96,70,0.13)'; g.lineWidth = 1;
    for (let y = -200; y < -110; y += 8) { g.beginPath(); g.moveTo(-104, y); g.lineTo(104, y); g.stroke(); }
    Art.grime(g, -104, -204, 208, 204, rnd, { n: 260 });
    g.restore();
    g.beginPath(); g.rect(-104, -204, 208, 204); outline(g);
    g.fillStyle = '#b9a988'; g.fillRect(-108, -208, 216, 7);
    // upper windows
    for (const wx of [-80, 30]) {
      g.beginPath(); g.rect(wx, -164, 50, 32); g.fillStyle = '#3e4a55'; g.fill(); outline(g, 1.2);
      g.fillStyle = '#d8c6a6'; g.fillRect(wx + 2, -162, 12, 28); g.fillRect(wx + 36, -162, 12, 28);
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(wx + 16, -162, 4, 28);
    }
    // sign box
    g.beginPath(); Art.rr(g, -86, -200, 172, 30, 4); g.fillStyle = '#f6eedb'; g.fill(); outline(g, 2);
    Art.text(g, '街角超市', 12, -185, 17, '#8a3326', { spacing: 1 });
    // basket icon
    g.strokeStyle = '#8a3326'; g.lineWidth = 2; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-74, -190); g.lineTo(-56, -190); g.lineTo(-59, -179); g.lineTo(-71, -179); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(-71, -190); g.quadraticCurveTo(-65, -199, -59, -190); g.stroke();
    // awning
    const ay = -120;
    g.save();
    g.beginPath(); g.moveTo(-110, ay); g.lineTo(110, ay); g.lineTo(110, ay + 20);
    for (let x = 110; x > -110; x -= 18.33) g.arc(x - 9.17, ay + 20, 9.17, 0, Math.PI);
    g.closePath();
    g.clip();
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#f3ead8' : '#c9463a'; g.fillRect(-110 + i * 18.33, ay, 18.33, 32); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-110, ay + 14, 220, 20);
    g.restore();
    g.beginPath(); g.moveTo(-110, ay); g.lineTo(110, ay); g.lineTo(110, ay + 20);
    for (let x = 110; x > -110; x -= 18.33) g.arc(x - 9.17, ay + 20, 9.17, 0, Math.PI);
    g.closePath(); outline(g, 1.6);
    // storefront glass (interior)
    g.beginPath(); g.rect(-94, -92, 148, 86);
    g.fillStyle = Art.vgrad(g, -92, -6, '#f6deaa', '#e9c78a'); g.fill();
    g.save(); g.clip();
    const keep = st === 0 ? 0.92 : st === 1 ? 0.45 : 0.15;
    const goods = ['#d9553f', '#4f8fb8', '#f0c04a', '#7fb35d', '#e88b5a', '#a36db5', '#f3efe2'];
    for (let row = 0; row < 3; row++) {
      const sy = -82 + row * 26;
      g.fillStyle = '#9b8466'; g.fillRect(-94, sy + 18, 148, 3);
      for (let x = -90; x < 50; x += 7) {
        if (rnd() > keep) continue;
        g.fillStyle = goods[Math.floor(rnd() * goods.length)];
        const h = 8 + rnd() * 9;
        g.fillRect(x, sy + 18 - h, 5.5, h);
      }
    }
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.moveTo(-60, -92); g.lineTo(-40, -92); g.lineTo(-80, -6); g.lineTo(-94, -6); g.lineTo(-94, -20); g.closePath(); g.fill();
    g.restore();
    g.fillStyle = '#6d5a45';
    g.fillRect(-46, -92, 3, 86); g.fillRect(4, -92, 3, 86);
    g.beginPath(); g.rect(-94, -92, 148, 86); outline(g, 2);
    // door
    const open = st >= 1;
    g.beginPath(); g.rect(60, -92, 34, 92); g.fillStyle = open ? '#2f2a24' : '#cfe0e2'; g.fill(); outline(g, 2);
    if (open) { g.beginPath(); g.moveTo(94, -92); g.lineTo(106, -86); g.lineTo(106, -4); g.lineTo(94, 0); g.closePath(); g.fillStyle = '#b8cfd2'; g.fill(); outline(g, 1.4); }
    else { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(64, -88, 6, 84); }
    // open sign
    g.save(); g.translate(77, -60); g.rotate(st >= 2 ? 0.35 : 0);
    g.beginPath(); Art.rr(g, -12, -7, 24, 14, 2); g.fillStyle = '#fff7e6'; g.fill(); outline(g, 1);
    Art.text(g, st >= 2 ? '暂停' : '营业中', 0, 0.5, 6.5, '#b0392b');
    g.restore();
    // cooler + crates
    g.beginPath(); Art.rr(g, -100, -30, 34, 30, 3); g.fillStyle = '#e9eef0'; g.fill(); outline(g, 1.2);
    g.fillStyle = '#4f8fb8'; g.fillRect(-96, -24, 26, 6);
    if (st < 2) { g.beginPath(); g.rect(-62, -20, 24, 20); g.fillStyle = '#b88452'; g.fill(); outline(g, 1.2); g.fillStyle = '#e88b5a'; g.fillRect(-58, -26, 16, 6); }
    else { g.save(); g.translate(-50, -8); g.rotate(0.5); g.beginPath(); g.rect(-12, -10, 24, 20); g.fillStyle = '#b88452'; g.fill(); outline(g, 1.2); g.restore(); }
  }

  function drawGas(g, st, o) {
    o = o || {};
    const rnd = U.rng(o.seed || 303);
    // kiosk behind
    g.beginPath(); g.rect(-30, -150, 156, 150); g.fillStyle = Art.vgrad(g, -150, 0, '#ddd2bd', '#c7b9a0'); g.fill();
    g.save(); g.clip(); Art.grime(g, -30, -150, 156, 150, rnd, { n: 160 }); g.restore();
    g.beginPath(); g.rect(-30, -150, 156, 150); outline(g);
    g.beginPath(); g.rect(14, -112, 60, 40); g.fillStyle = '#f0d9a6'; g.fill(); outline(g, 1.4);
    g.fillStyle = '#6d5a45'; g.fillRect(43, -112, 2, 40);
    g.beginPath(); g.rect(86, -92, 28, 92); g.fillStyle = '#5a6c72'; g.fill(); outline(g, 1.4);
    // drums
    const drums = st >= 2 ? [[96, -22, 0.0, '#3f6f9a'], [118, -10, 1.4, '#c9463a']] : [[96, -22, 0, '#3f6f9a'], [118, -22, 0, '#c9463a']];
    for (const [dx, dy, rot, col] of drums) {
      g.save(); g.translate(dx, dy); g.rotate(rot);
      g.beginPath(); Art.rr(g, -11, -22, 22, 44, 3); g.fillStyle = col; g.fill(); outline(g, 1.2);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-11, -10, 22, 2.5); g.fillRect(-11, 8, 22, 2.5);
      g.restore();
    }
    // pillars
    for (const px of [-112, 88]) {
      g.beginPath(); g.rect(px - 6, -182, 13, 182); g.fillStyle = '#efe6d1'; g.fill(); outline(g, 1.4);
      g.fillStyle = '#c9463a'; g.fillRect(px - 6, -150, 13, 8); g.fillRect(px - 6, -40, 13, 8);
    }
    // canopy
    g.beginPath(); Art.rr(g, -136, -216, 272, 34, 3); g.fillStyle = Art.vgrad(g, -216, -182, o.canopy ? o.canopy[0] : '#d4503f', o.canopy ? o.canopy[1] : '#b63d2e'); g.fill(); outline(g, 2);
    g.fillStyle = '#efe6d1'; g.fillRect(-136, -186, 272, 4);
    g.fillStyle = '#5a4b44'; g.fillRect(-130, -182, 260, 5);
    // canopy lights
    for (let x = -100; x <= 100; x += 50) { g.fillStyle = '#fff1c8'; g.fillRect(x - 6, -178, 12, 2.5); }
    // badge + text
    g.beginPath(); Art.rr(g, -88, -211, 24, 24, 4); g.fillStyle = '#f6eedb'; g.fill();
    g.fillStyle = '#c9463a'; g.fillRect(-82, -206, 9, 14); g.fillRect(-73, -204, 4, 2); g.fillRect(-71, -204, 2, 9);
    g.fillStyle = '#f6eedb'; g.fillRect(-80, -204, 5, 4);
    Art.text(g, o.name || '远山加油站', 12, -199, o.nameSize || 19, '#fbf3e3', { spacing: 2 });
    // pump
    g.beginPath(); Art.rr(g, -52, -86, 34, 86, [5, 5, 0, 0]); g.fillStyle = Art.vgrad(g, -86, 0, '#e2604a', '#c4473a'); g.fill(); outline(g, 1.6);
    g.beginPath(); Art.rr(g, -47, -78, 24, 16, 2); g.fillStyle = '#f7efdc'; g.fill();
    g.fillStyle = '#3a3a3a'; g.fillRect(-44, -74, 18, 3); g.fillRect(-44, -68, 12, 3);
    g.fillStyle = '#efe6d1'; g.fillRect(-52, -50, 34, 6);
    g.strokeStyle = '#2d2d2d'; g.lineWidth = 2.6; g.lineCap = 'round';
    g.beginPath();
    if (st >= 1) { g.moveTo(-18, -60); g.quadraticCurveTo(10, -40, 2, -4); g.lineTo(16, -2); }
    else { g.moveTo(-18, -60); g.quadraticCurveTo(-4, -50, -12, -30); }
    g.stroke();
    g.fillStyle = '#2d2d2d';
    if (st >= 1) g.fillRect(14, -6, 10, 5); else g.fillRect(-16, -38, 6, 10);
    // jerrycans
    const cans = st >= 2 ? 1 : st >= 1 ? 2 : 3;
    for (let i = 0; i < cans; i++) {
      g.beginPath(); Art.rr(g, -126 + i * 6, -20 - i * 2, 16, 20, 2); g.fillStyle = '#d9533f'; g.fill(); outline(g, 1);
    }
  }

  function drawNursery(g, st) {
    const rnd = U.rng(404);
    // back wall planks
    g.beginPath(); g.rect(-100, -132, 200, 132); g.fillStyle = Art.vgrad(g, -132, 0, '#a57a50', '#8c6542'); g.fill();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(60,40,25,0.35)'; g.lineWidth = 1;
    for (let x = -100; x < 100; x += 12) { g.beginPath(); g.moveTo(x, -132); g.lineTo(x, 0); g.stroke(); }
    Art.grime(g, -100, -132, 200, 132, rnd, { n: 120 });
    g.restore();
    g.beginPath(); g.rect(-100, -132, 200, 132); outline(g);
    // roof
    g.beginPath(); g.moveTo(-116, -128); g.lineTo(0, -184); g.lineTo(116, -128); g.lineTo(108, -122); g.lineTo(0, -174); g.lineTo(-108, -122); g.closePath();
    g.fillStyle = '#6f4f34'; g.fill(); outline(g, 1.6);
    g.beginPath(); g.moveTo(-104, -124); g.lineTo(0, -174); g.lineTo(104, -124); g.closePath(); g.fillStyle = '#8b6a48'; g.fill();
    // posts
    for (const px of [-100, 96]) { g.beginPath(); g.rect(px - 3, -126, 8, 126); g.fillStyle = '#6f4f34'; g.fill(); outline(g, 1.2); }
    // sign
    g.beginPath(); Art.rr(g, -70, -156, 140, 26, 4); g.fillStyle = '#f6eedb'; g.fill();
    g.strokeStyle = '#3f6b45'; g.lineWidth = 2; g.stroke();
    Art.text(g, '路边小花圃', 10, -142.5, 15, '#2f5a35', { spacing: 1 });
    g.fillStyle = '#5e9b5c';
    g.beginPath(); g.ellipse(-56, -145, 5, 3, -0.6, 0, TAU); g.ellipse(-50, -146, 5, 3, 0.6, 0, TAU); g.fill();
    // shelves
    const keep = st === 0 ? 1 : st === 1 ? 0.6 : 0.3;
    const flowers = ['#f29bb0', '#f6f1e6', '#f4c95a', '#e2604a', '#c9a0e0'];
    for (let row = 0; row < 2; row++) {
      const sy = -78 + row * 44;
      g.fillStyle = '#6a4a30'; g.fillRect(-90, sy, 160, 5);
      for (let x = -82; x < 64; x += 19) {
        if (rnd() > keep) continue;
        g.beginPath(); g.moveTo(x - 6, sy); g.lineTo(x + 6, sy); g.lineTo(x + 4.5, sy - 11); g.lineTo(x - 4.5, sy - 11); g.closePath();
        g.fillStyle = '#c06a45'; g.fill();
        g.beginPath(); Art.blob(g, x, sy - 17, 9, 7, rnd, 7); g.fillStyle = '#5f9b55'; g.fill();
        g.fillStyle = flowers[Math.floor(rnd() * flowers.length)];
        for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 12, sy - 18 + (rnd() - 0.5) * 8, 2.4, 0, TAU); g.fill(); }
      }
    }
    // vines
    g.strokeStyle = '#4f7f45'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-104, -124); g.bezierCurveTo(-90, -100, -110, -70, -98, -40); g.stroke();
    for (let i = 0; i < 26; i++) {
      const t = i / 26;
      const x = -112 + t * 224, y = -124 - Math.min(t, 1 - t) * 100 + 4;
      g.fillStyle = rnd() < 0.15 ? '#f29bb0' : rnd() < 0.5 ? '#78b55c' : '#5a9550';
      g.beginPath(); g.ellipse(x, y, 4, 2.6, rnd() * 3, 0, TAU); g.fill();
    }
    // sunflowers
    for (const [sx, sh] of [[84, 70], [100, 86], [112, 62]]) {
      g.strokeStyle = '#4f7f45'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, -sh); g.stroke();
      g.fillStyle = '#f2c33d'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; g.ellipse(sx + Math.cos(a) * 6, -sh + Math.sin(a) * 6, 4, 2, a, 0, TAU); } g.fill();
      g.fillStyle = '#6a4127'; g.beginPath(); g.arc(sx, -sh, 4, 0, TAU); g.fill();
    }
    // lamp
    g.strokeStyle = '#222'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, -126); g.lineTo(10, -112); g.stroke();
    g.beginPath(); g.moveTo(1, -104); g.lineTo(19, -104); g.lineTo(14, -113); g.lineTo(6, -113); g.closePath(); g.fillStyle = '#3f5a45'; g.fill();
    // sacks
    const sacks = st >= 1 ? 1 : 2;
    for (let i = 0; i < sacks; i++) {
      g.beginPath(); g.moveTo(-90 + i * 22, 0); g.quadraticCurveTo(-94 + i * 22, -24, -84 + i * 22, -28); g.lineTo(-72 + i * 22, -28); g.quadraticCurveTo(-64 + i * 22, -20, -68 + i * 22, 0); g.closePath();
      g.fillStyle = '#c9a774'; g.fill(); outline(g, 1.2);
    }
    if (st >= 1) { g.beginPath(); g.ellipse(-60, -2, 12, 3, 0, 0, TAU); g.fillStyle = '#c9a774'; g.fill(); }
  }

  function drawHouse(g, seed) {
    const r = U.rng(seed);
    const w = 150, h = 118;
    g.beginPath(); g.rect(-w / 2, -h, w, h); g.fillStyle = Art.vgrad(g, -h, 0, '#c9bba0', '#b3a486'); g.fill(); outline(g);
    g.beginPath(); g.moveTo(-w / 2 - 12, -h); g.lineTo(0, -h - 52); g.lineTo(w / 2 + 12, -h); g.closePath(); g.fillStyle = '#6f5a4a'; g.fill(); outline(g);
    for (const [x, y] of [[-48, -92], [16, -92], [-48, -46]]) { g.beginPath(); g.rect(x, y, 30, 26); g.fillStyle = '#3d4a52'; g.fill(); outline(g, 1.2); }
    g.beginPath(); g.rect(20, -44, 26, 44); g.fillStyle = '#6a4a34'; g.fill(); outline(g, 1.2);
    g.save(); g.beginPath(); g.rect(-w / 2, -h, w, h); g.clip(); Art.grime(g, -w / 2, -h, w, h, r, { n: 120 }); g.restore();
  }

  /* building defs (local: base center at 0,0) */
  Art.BUILDINGS = {
    garage: { x: -380, w: 250, h: 190, draw: drawGarage,
      windows: [{ x: -80, y: -112, w: 142, h: 112, a: 0.35 }],
      lights: [{ x: -20, y: -88, r: 70, c: '#ffc477', i: 0.9 }], door: -10 },
    store: { x: -122, w: 224, h: 212, draw: drawStore,
      windows: [{ x: -94, y: -92, w: 148, h: 86, a: 0.5 }, { x: -80, y: -164, w: 50, h: 32, a: 0.4 }],
      lights: [{ x: -20, y: -50, r: 110, c: '#ffd58a', i: 1 }, { x: 0, y: -186, r: 70, c: '#ff8f6b', i: 0.6, flicker: true }], door: 76 },
    gas: { x: 150, w: 276, h: 222, draw: drawGas,
      windows: [{ x: 14, y: -112, w: 60, h: 40, a: 0.5 }],
      lights: [{ x: -100, y: -170, r: 60, c: '#fff0c4', i: 0.8 }, { x: 0, y: -170, r: 60, c: '#fff0c4', i: 0.8 }, { x: 100, y: -170, r: 60, c: '#fff0c4', i: 0.8 }], door: -36 },
    nursery: { x: 404, w: 236, h: 190, draw: drawNursery,
      windows: [],
      lights: [{ x: 10, y: -100, r: 80, c: '#ffc477', i: 0.85 }], door: 4 },
  };
  Art.FILLERS = [{ x: -600, seed: 7 }, { x: 618, seed: 9 }];

  /* roadside stop (M1 第一次停车): an abandoned highway station.
     state bits: 1 = pump drained, 2 = duty room searched */
  function drawRoadGas(g, st) {
    drawGas(g, st & 1 ? 1 : 0, { name: '国道服务站', nameSize: 18, canopy: ['#a95a4b', '#8a4236'], seed: 911 });
    // the duty-room door: boarded up, or kicked open once searched
    if (st & 2) {
      g.beginPath(); g.rect(86, -92, 28, 92); g.fillStyle = '#20262a'; g.fill(); outline(g, 1.4);
      g.beginPath(); g.moveTo(114, -92); g.lineTo(130, -86); g.lineTo(130, 4); g.lineTo(114, 0); g.closePath(); g.fillStyle = '#5a6c72'; g.fill(); outline(g, 1.2);
      g.fillStyle = 'rgba(255,214,140,0.25)'; g.fillRect(88, -40, 24, 40);
    } else {
      g.save(); g.translate(100, -50);
      for (const [y, r] of [[-22, -0.18], [6, 0.14]]) {
        g.save(); g.translate(0, y); g.rotate(r);
        g.beginPath(); g.rect(-20, -5, 40, 10); g.fillStyle = '#b88452'; g.fill(); outline(g, 1);
        g.restore();
      }
      g.restore();
    }
    // window sign
    g.save(); g.translate(44, -92); g.rotate(-0.06);
    g.beginPath(); g.rect(-24, -9, 48, 18); g.fillStyle = '#f3ead6'; g.fill(); outline(g, 1);
    Art.text(g, '暂停营业', 0, 0, 10, '#9a3b2e', {});
    g.restore();
    // weeds & a toppled cone: nobody has been here for days
    g.fillStyle = '#5e7a4a';
    for (const x of [-150, -128, 60, 134]) { g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 3, -16, x + 8, -22); g.quadraticCurveTo(x + 6, -10, x + 10, 0); g.fill(); }
    g.save(); g.translate(-100, -4); g.rotate(1.35);
    g.beginPath(); g.moveTo(-7, 6); g.lineTo(0, -12); g.lineTo(7, 6); g.closePath(); g.fillStyle = '#e8803a'; g.fill(); outline(g, 1);
    g.restore();
  }

  // The storm crossed the shop's threshold but left part of the loading ramp exposed.
  function drawRoadMarket(g, st) {
    const random = U.rng(1206);
    g.fillStyle = '#515b4e';
    g.fillRect(-157, 0, 314, 16);
    g.beginPath(); g.rect(-143, -151, 285, 151);
    g.fillStyle = Art.vgrad(g, -151, 0, '#d6ceac', '#938e76');
    g.fill();
    outline(g);
    Art.grime(g, -143, -147, 285, 147, random, { n: 280 });
    g.fillStyle = '#7a6253'; g.fillRect(-149, -155, 298, 9);
    g.fillStyle = '#a96c54'; g.fillRect(-149, -120, 298, 9);
    g.fillStyle = '#e0cfac'; g.fillRect(-149, -111, 298, 4);
    g.beginPath(); Art.rr(g, -130, -143, 165, 25, 3);
    g.fillStyle = '#576b57'; g.fill(); outline(g, 1.3);
    Art.text(g, '临河超市', -47, -129, 16, '#f3e4ba', { spacing: 3 });
    for (const x of [50, 78, 103]) {
      g.fillStyle = '#766f5f'; g.fillRect(x, -140, 12, 15);
      g.fillStyle = '#534e45'; g.fillRect(x + 2, -134, 8, 1);
    }

    // Entrance windows and the gap in the sliding doors.
    g.beginPath(); g.rect(-133, -99, 150, 99);
    g.fillStyle = Art.vgrad(g, -99, 0, '#8ea298', '#42595f');
    g.fill(); outline(g, 2);
    g.fillStyle = '#586154';
    for (let y = -74; y < -20; y += 22) g.fillRect(-130, y, 116, 3);
    if (!(st & 1)) {
      g.fillStyle = '#bb9c71'; g.fillRect(-120, -65, 14, 12); g.fillRect(-99, -65, 12, 12);
      g.fillStyle = '#a8c1b2'; g.fillRect(-123, -28, 26, 14);
    }
    g.fillStyle = 'rgba(224,234,212,.17)';
    g.beginPath(); g.moveTo(-123, -98); g.lineTo(-105, -98); g.lineTo(-130, -45); g.lineTo(-130, -64); g.closePath(); g.fill();
    g.fillStyle = '#636e61';
    for (const x of [-84, -35, -5]) g.fillRect(x, -99, 3, 98);
    g.fillStyle = '#353e3a'; g.fillRect(-80, -96, 45, 95);
    g.fillStyle = 'rgba(221,181,118,.23)'; g.fillRect(-80, -94, 6, 39);
    g.fillStyle = '#8c856e'; g.fillRect(-135, -3, 156, 5);

    // Personnel door and the separate loading bay.
    g.beginPath(); g.rect(25, -91, 41, 91);
    g.fillStyle = st & 2 ? '#2d3938' : '#66766b'; g.fill(); outline(g, 2);
    g.fillStyle = '#38433c'; g.fillRect(32, -81, 27, 18);
    g.fillStyle = '#cdad77'; g.fillRect(56, -44, 5, 2);
    g.beginPath(); g.rect(76, -101, 67, 101);
    g.fillStyle = '#545e58'; g.fill(); outline(g, 2);
    g.fillStyle = '#6a6e61';
    for (let y = -96; y < -33; y += 6) g.fillRect(79, y, 61, 2);
    g.fillStyle = '#303a38'; g.fillRect(79, -31, 61, 31);
    if (!(st & 4)) {
      g.fillStyle = '#98775c'; g.fillRect(103, -25, 15, 23);
      g.fillStyle = '#b19a68'; g.fillRect(103, -20, 15, 3); g.fillRect(103, -10, 15, 3);
    }
    g.fillStyle = '#8b8370'; g.fillRect(75, -2, 70, 7);
    g.fillStyle = '#e3b982'; g.fillRect(42, -103, 9, 4); g.fillRect(113, -106, 10, 4);

    // The water line cuts across the facade, with small breaks around the ramp.
    g.fillStyle = 'rgba(93,145,151,.58)';
    g.beginPath(); g.moveTo(-158, 3); g.quadraticCurveTo(-134, -17, -104, -13);
    g.quadraticCurveTo(-68, -5, -47, -12); g.quadraticCurveTo(-18, -18, 17, -8);
    g.quadraticCurveTo(48, -12, 74, -3); g.lineTo(118, 6);
    g.quadraticCurveTo(92, 20, 36, 18); g.lineTo(-151, 16); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(184,220,214,.41)'; g.lineWidth = 1;
    for (const [x, y, width] of [[-145, 6, 39], [-112, -8, 28], [-72, 4, 34], [-23, -8, 34], [26, 5, 29], [47, 14, 31]]) {
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + width / 2, y - 2, x + width, y); g.stroke();
    }
  }

  // one shed drawing serves several camps: the board over the door carries each camp's own name
  function drawCampShed(g, searched, maintenance, sign) {
    const structure = maintenance ? '#819594' : '#9e8a70';
    const roof = maintenance ? '#42636a' : '#62594c';
    g.beginPath(); g.rect(-88, -5, 176, 9);
    g.fillStyle = '#898679'; g.fill(); outline(g, 1.6);
    g.beginPath(); g.rect(-78, -108, 156, 106);
    g.fillStyle = Art.vgrad(g, -108, -2, structure, '#5a594f'); g.fill(); outline(g, 2);
    g.beginPath(); g.rect(-62, -80, 124, 76);
    g.fillStyle = Art.vgrad(g, -80, -4, '#364949', '#4d4c40'); g.fill(); outline(g, 1.6);
    g.beginPath(); g.moveTo(-88, -102); g.lineTo(-69, -126); g.lineTo(68, -126);
    g.lineTo(89, -102); g.closePath();
    g.fillStyle = roof; g.fill(); outline(g, 2);
    for (let x = -68; x < 74; x += 12) {
      g.beginPath(); g.moveTo(x * 0.84, -124); g.lineTo(x, -104);
      g.strokeStyle = 'rgba(224, 215, 186, .22)'; g.lineWidth = 1; g.stroke();
    }
    Art.fillRR(g, -40, -100, 80, 16, 3, '#dfd0a7');
    Art.text(g, sign, 0, -91, sign.length > 5 ? 9.5 : 11, '#4f483a');
    for (const y of [-55, -36, -9]) {
      g.fillStyle = '#776651'; g.fillRect(-61, y, 122, 3);
      g.fillStyle = '#a39376'; g.fillRect(-61, y, 119, 1);
    }
    if (!searched) {
      g.beginPath(); g.ellipse(-37, -42, 10, 5.2, 0.18, 0, TAU);
      g.strokeStyle = '#bd8960'; g.lineWidth = 3.1; g.stroke();
      g.beginPath(); g.ellipse(-37, -42, 7.3, 3.6, 0.18, 0, TAU);
      g.strokeStyle = '#83634c'; g.lineWidth = 1.2; g.stroke();
      Art.fillRR(g, -16, -52, 26, 15, 2, '#a37156');
      Art.fillRR(g, -9, -54, 11, 3, 1, '#c29d76');
      Art.fillRR(g, 24, -69, 23, 13, 2, '#91a49c');
      Art.fillRR(g, 26, -58, 19, 2, 1, '#5f716c');
      for (let i = 0; i < 3; i++) {
        Art.fillRR(g, -5 + (i % 2) * 3, -14 - i * 4, 52, 4, 1, i % 2 ? '#ac8862' : '#bc9870');
      }
    }
    for (const x of [-68, 67]) {
      g.fillStyle = '#59584d'; g.fillRect(x - 2, -81, 3, 77);
      g.fillStyle = '#a2a393'; g.fillRect(x - 2, -81, 1, 73);
    }
    Art.fillRR(g, -7, -83, 14, 4, 1.5, '#e0bb7d');
  }

  Art.SITES = {
    roadGas: { w: 276, h: 222, draw: drawRoadGas,
      lights: [{ x: -50, y: -170, r: 60, c: '#fff0c4', i: 0.55, flicker: true }],
      spots: { pump: -36, office: 100 } },
    roadMarket: { w: 300, h: 155, draw: drawRoadMarket,
      lights: [{ x: -60, y: -78, r: 64, c: '#cbe1cb', i: 0.3 }, { x: 46, y: -100, r: 54, c: '#ebc98c', i: 0.42, flicker: true }],
      spots: { shelves: -60, supply: 44, loading: 128 } },
    campRepair: { draw: (g, searched) => drawCampShed(g, searched, false, '营地检修棚'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
    campMaintenance: { draw: (g, searched) => drawCampShed(g, searched, true, '公路养护棚'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
    // 第二章: exteriors drawn by Codex (art/prompts/site_*), standing on the ground line
    // the plaza is wider than the bus: park well short of it (spot x measured on the picture)
    roadToll: { w: 820, h: 214, img: 'toll', park: -820, lights: [{ x: 60, y: -186, r: 70, c: '#fff0c4', i: 0.45, flicker: true }],
      spots: { booth: -271, patrol: -130, tanker: 255 } },
    roadLumber: { w: 580, h: 250, img: 'lumber', park: -620, lights: [{ x: 70, y: -100, r: 60, c: '#ffd59a', i: 0.5 }],
      spots: { sawmill: -164, cabin: 3, generator: 188 } },
    campRanger: { draw: (g, searched) => drawCampShed(g, searched, false, '山脚护林站'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
    campPass: { draw: (g, searched) => drawCampShed(g, searched, true, '山口观景台'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
    // 第三章 (sizes and spot x are set once the Codex exteriors are in)
    roadDock: { w: 760, h: 229, img: 'dock', park: -760, lights: [{ x: -230, y: -120, r: 60, c: '#ffe0a8', i: 0.4 }, { x: 225, y: -140, r: 46, c: '#fff0c4', i: 0.4, flicker: true }],
      spots: { fishstall: -228, boathouse: -15, fuel: 160 } },
    roadClinic: { w: 496, h: 250, img: 'clinic', park: -560, lights: [{ x: -50, y: -167, r: 50, c: '#ffe7b8', i: 0.45 }, { x: -35, y: -75, r: 56, c: '#fff0c4', i: 0.4, flicker: true }],
      spots: { pharmacy: -159, ward: -35, boiler: 139 } },
    campLake: { draw: (g, searched) => drawCampShed(g, searched, false, '湖畔钓鱼小屋'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
    campTown: { draw: (g, searched) => drawCampShed(g, searched, true, '小镇消防站'),
      lights: [{ x: 0, y: -81, r: 58, c: '#ffdaa3', i: 0.29 }] },
  };
  // a Codex-painted exterior (assets/sites/<img>.webp), fitted into the site box with its feet on the
  // ground line; a code-drawn site keeps its own drawing as the fallback until the picture loads
  Art.useSiteImage = function (S) {
    if (!S.img || S.image) return;
    const fallback = S.draw;
    const img = new Image(); img.src = `assets/sites/${S.img}.webp`; S.image = img;
    S.draw = (g, st) => {
      if (!img.naturalWidth) return fallback?.(g, st);
      const k = Math.min(S.w / img.naturalWidth, S.h / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      g.drawImage(img, -w / 2, -h, w, h);
    };
  };
  for (const id in Art.SITES) Art.useSiteImage(Art.SITES[id]);
  const sCache = {};
  Art.site = function (id, st) {
    const key = id + st + '@' + Art.res + (Art.SITES[id].image?.naturalWidth ? 'i' : '');
    const S = Art.SITES[id], w = Math.max(320, (S.w || 0) + 40), h = Math.max(270, (S.h || 0) + 40);   // tall sites (the lighthouse) get a taller sprite
    if (!sCache[key]) sCache[key] = Art.sprite(w, h, w / 2, h - 20, (g) => S.draw(g, st));
    return sCache[key];
  };

  const bCache = {};
  Art.building = function (id, st) {
    const key = id + st + '@' + Art.res;
    if (bCache[key]) return bCache[key];
    for (const k of Object.keys(bCache)) if (k.startsWith(id)) delete bCache[k];
    const B = Art.BUILDINGS[id];
    const spr = Art.sprite(320, 270, 160, 250, (g) => B.draw(g, st));
    bCache[key] = spr;
    return spr;
  };
  const hCache = {};
  Art.house = function (seed) {
    const key = seed + '@' + Art.res;
    if (!hCache[key]) hCache[key] = Art.sprite(200, 190, 100, 180, (g) => drawHouse(g, seed));
    return hCache[key];
  };
  Art.clearCaches = function () {
    for (const k in bCache) delete bCache[k];
    for (const k in hCache) delete hCache[k];
    for (const k in propCache) delete propCache[k];
    for (const k in sCache) delete sCache[k];
  };

  /* ---------------- road ---------------- */
  Art.drawRoad = function (g, x0, x1, env, t, opts) {
    const townL = -720, townR = 740;
    // ground behind the road (sidewalk in town, grass verge outside)
    g.fillStyle = css(mix('#8a8a82', '#6d7068', 0.2));
    g.fillRect(Math.max(x0, townL), W.BASE - 6, Math.min(x1, townR) - Math.max(x0, townL), 30);
    if (x1 > townR) {
      g.fillStyle = '#56604f';
      g.fillRect(Math.max(x0, townR), W.BASE - 10, x1 - Math.max(x0, townR), 34);
    }
    if (x0 < townL) {
      g.fillStyle = '#56604f';
      g.fillRect(x0, W.BASE - 10, townL - x0, 34);
    }
    // curb
    g.fillStyle = '#9b9b93'; g.fillRect(x0, W.BASE + 20, x1 - x0, 6);
    g.fillStyle = '#6e6e68'; g.fillRect(x0, W.BASE + 26, x1 - x0, 3);
    // asphalt
    const gr = g.createLinearGradient(0, W.BASE + 29, 0, 620);
    gr.addColorStop(0, '#53575a'); gr.addColorStop(0.4, '#4a4e51'); gr.addColorStop(1, '#3d4144');
    g.fillStyle = gr; g.fillRect(x0, W.BASE + 29, x1 - x0, 300);
    // texture blotches (deterministic by world x)
    const step = 64;
    for (let x = Math.floor(x0 / step) * step; x < x1; x += step) {
      const r = U.rng(Math.abs(Math.floor(x / step) * 7919) + 3);
      g.fillStyle = 'rgba(30,32,34,0.18)';
      g.beginPath(); g.ellipse(x + r() * step, W.BASE + 50 + r() * 70, 10 + r() * 22, 2 + r() * 3, 0, 0, TAU); g.fill();
      if (r() < 0.25) {
        g.strokeStyle = 'rgba(25,26,28,0.45)'; g.lineWidth = 1;
        const cx = x + r() * step, cy = W.BASE + 60 + r() * 60;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 10, cy + 4); g.lineTo(cx + 16, cy + 1); g.lineTo(cx + 26, cy + 6); g.stroke();
      }
    }
    // lane dashes
    g.fillStyle = 'rgba(226,218,196,0.75)';
    for (let x = Math.floor(x0 / 90) * 90; x < x1; x += 90) g.fillRect(x, 528, 46, 4);
    // edge line
    g.fillStyle = 'rgba(226,218,196,0.35)'; g.fillRect(x0, W.BASE + 34, x1 - x0, 2);
    // wet sheen
    if (env.rain > 0.05) {
      g.fillStyle = `rgba(150,170,190,${0.1 * env.rain})`;
      g.fillRect(x0, W.BASE + 30, x1 - x0, 200);
    }
    // town puddle
    if (x0 < 330 && x1 > 230) {
      g.fillStyle = css(mix(env.hor, '#5a6470', 0.35), 0.7);
      g.beginPath(); g.ellipse(290, 512, 46, 6, 0, 0, TAU); g.fill();
      g.fillStyle = css('#ffffff', 0.12);
      g.beginPath(); g.ellipse(282, 510, 22, 2, 0, 0, TAU); g.fill();
    }
    // guardrail (highway)
    const gx0 = Math.max(x0, townR + 40);
    if (x1 > gx0) {
      g.fillStyle = '#6b6f6f';
      for (let x = Math.ceil(gx0 / 70) * 70; x < x1; x += 70) g.fillRect(x, W.BASE - 6, 5, 30);
      g.fillStyle = Art.vgrad(g, W.BASE - 4, W.BASE + 8, '#b9bcb6', '#7f837f');
      g.fillRect(gx0, W.BASE - 4, x1 - gx0, 11);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(gx0, W.BASE + 7, x1 - gx0, 2);
    }
  };

  /* foreground grass silhouettes (drawn in screen space with parallax > 1) */
  let fgPath = null;
  Art.drawForeground = function (g, xf, vw, env) {
    if (!fgPath) {
      const r = U.rng(66);
      fgPath = new Path2D();
      for (let x = 0; x < 1800; x += r.range(40, 160)) {
        const n = 4 + Math.floor(r() * 6);
        for (let i = 0; i < n; i++) {
          const bx = x + i * 5, h = r.range(20, 62), lean = r.range(-12, 12);
          fgPath.moveTo(bx - 3, 600);
          fgPath.quadraticCurveTo(bx + lean * 0.3, 600 - h * 0.6, bx + lean, 600 - h);
          fgPath.quadraticCurveTo(bx + lean * 0.4 + 2, 600 - h * 0.5, bx + 4, 600);
        }
        if (r() < 0.4) { fgPath.moveTo(x + 30, 600); fgPath.ellipse(x + 20, 590, 30, 22, 0, 0, TAU); }
      }
    }
    tiled(g, xf, vw, 1800, () => {
      g.fillStyle = css(mix('#1c2621', env.top, 0.25), 0.92);
      g.fill(fgPath);
    });
  };

  /* ---------------- roadside props (highway) ---------------- */
  const propCache = {};
  function drawPole(g) {
    g.fillStyle = '#5a4e46'; g.fillRect(-3, -230, 7, 230);
    g.fillStyle = '#4a403a'; g.fillRect(-26, -214, 54, 5); g.fillRect(-18, -192, 38, 4);
    g.fillStyle = '#d8d2c2'; for (const x of [-22, -6, 10, 24]) g.fillRect(x - 1.5, -220, 3, 6);
  }
  function drawTree(g, seed) {
    const r = U.rng(seed);
    g.fillStyle = '#4b3a2e'; g.fillRect(-4, -70, 8, 70);
    const cols = ['#3f5a46', '#4d6b52', '#365043'];
    for (let i = 0; i < 6; i++) {
      g.beginPath(); Art.blob(g, r.range(-22, 22), -78 - r.range(0, 46), r.range(20, 34), r.range(16, 26), r, 9);
      g.fillStyle = cols[i % 3]; g.fill();
    }
  }
  function drawWreck(g, seed) {
    const r = U.rng(seed);
    const col = r.pick(['#7a6f63', '#8a5a4a', '#5f6b70', '#9a8a6a']);
    g.save(); g.rotate(r.range(-0.04, 0.04));
    g.beginPath(); g.moveTo(-62, -14); g.lineTo(-58, -30); g.lineTo(-30, -34); g.lineTo(-16, -54); g.lineTo(26, -54); g.lineTo(44, -34); g.lineTo(62, -30); g.lineTo(64, -12); g.closePath();
    g.fillStyle = col; g.fill(); outline(g, 1.4);
    g.save(); g.clip(); Art.grime(g, -64, -56, 130, 50, r, { n: 80, color: 'rgba(90,45,25,' }); for (let i = 0; i < 4; i++) Art.rustSpot(g, r.range(-50, 50), r.range(-30, -16), 4, r); g.restore();
    g.beginPath(); g.moveTo(-12, -50); g.lineTo(22, -50); g.lineTo(36, -35); g.lineTo(-24, -35); g.closePath(); g.fillStyle = '#2d3338'; g.fill();
    g.strokeStyle = 'rgba(220,230,235,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -48); g.lineTo(6, -40); g.lineTo(2, -36); g.stroke();
    for (const wx of [-36, 38]) { g.beginPath(); g.ellipse(wx, -10, 12, 10, 0, 0, TAU); g.fillStyle = '#25272a'; g.fill(); g.fillStyle = '#5a5e60'; g.beginPath(); g.arc(wx, -10, 4, 0, TAU); g.fill(); }
    g.restore();
  }
  function drawSign(g, seed) {
    const r = U.rng(seed);
    g.fillStyle = '#5c625e'; g.fillRect(-40, -150, 5, 150); g.fillRect(36, -150, 5, 150);
    g.beginPath(); Art.rr(g, -58, -190, 118, 56, 5); g.fillStyle = '#2f6b4e'; g.fill(); outline(g, 2);
    g.strokeStyle = '#e8efe6'; g.lineWidth = 1.6; g.beginPath(); Art.rr(g, -54, -186, 110, 48, 4); g.stroke();
    const t = r.pick([['G318 国道', '西 · 补给站 120 km'], ['前方 立交', '西行 · 远山 86 km']]);
    Art.text(g, t[0], 2, -172, 14, '#f3f5ee');
    Art.text(g, t[1], 2, -151, 10, '#dfe8dc', { weight: 700 });
  }
  function drawBarricade(g) {
    for (const x of [-60, 20]) {
      g.save(); g.translate(x, 0);
      g.fillStyle = '#d9d2c0'; g.fillRect(-2, -40, 4, 40); g.fillRect(50, -40, 4, 40);
      g.beginPath(); g.rect(-6, -44, 64, 14); g.fillStyle = '#f3ead8'; g.fill(); outline(g, 1.2);
      g.save(); g.beginPath(); g.rect(-6, -44, 64, 14); g.clip();
      g.fillStyle = '#c9463a'; for (let k = -10; k < 70; k += 14) { g.beginPath(); g.moveTo(k, -30); g.lineTo(k + 7, -30); g.lineTo(k + 14, -44); g.lineTo(k + 7, -44); g.closePath(); g.fill(); }
      g.restore();
      g.restore();
    }
    g.beginPath(); Art.rr(g, -30, -84, 74, 26, 3); g.fillStyle = '#f3ead8'; g.fill(); outline(g, 1.4);
    Art.text(g, '前方封锁', 7, -71, 12, '#b0392b');
    g.fillStyle = '#5c625e'; g.fillRect(5, -58, 4, 14);
  }
  Art.prop = function (kind, seed) {
    const key = kind + seed + '@' + Art.res;
    if (propCache[key]) return propCache[key];
    let spr;
    if (kind === 'pole') spr = Art.sprite(70, 240, 35, 236, drawPole);
    else if (kind === 'tree') spr = Art.sprite(110, 150, 55, 146, (g) => drawTree(g, seed));
    else if (kind === 'wreck') spr = Art.sprite(150, 70, 75, 66, (g) => drawWreck(g, seed));
    else if (kind === 'sign') spr = Art.sprite(140, 200, 70, 196, (g) => drawSign(g, seed));
    else if (kind === 'barricade') spr = Art.sprite(160, 100, 70, 96, drawBarricade);
    propCache[key] = spr;
    return spr;
  };
})();
