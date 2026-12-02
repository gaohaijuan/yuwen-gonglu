/* 余温公路 — eye-level cabin views, projected from the same vehicle interior. */
(function () {
  'use strict';
  const CabinArt = (window.YW.CabinArt = {});
  const BED = window.YW.Art.BED_STYLE, P = window.YW.Art.P;
  const WIDTH = 1152, HEIGHT = 648;
  const VIEWS = {
    bed:     { eye: [ 0.36, 1.52, 2.94], look: [-0.57, 0.77, 1.12] },
    shower:  { eye: [ 0.40, 1.55, 4.05], look: [-0.66, 1.17, 2.68] },
    table:   { eye: [-0.28, 1.52, 5.03], look: [ 0.64, 1.02, 3.73] },
    cabinet: { eye: [ 0.36, 1.52, 6.06], look: [-0.80, 1.20, 4.72] },
    stove:   { eye: [-0.30, 1.55, 6.93], look: [ 0.72, 1.01, 5.75] },
    purifier:{ eye: [ 0.35, 1.48, 6.51], look: [-0.79, 1.04, 5.98] },
  };
  const { sin, cos, hypot, PI } = Math;
  const TAU = 2 * PI;
  const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
  const blend = (a, b, q) => a + (b - a) * q;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => a.map((value, i) => value - b[i]);
  const norm = (a) => { const length = hypot(...a); return a.map((value) => value / length); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const tint = (hex, exposure) => {
    const rgb = Number.parseInt(hex.slice(1), 16);
    const r = clamp(Math.round((rgb >> 16) * exposure), 0, 255);
    const g = clamp(Math.round(((rgb >> 8) & 255) * exposure), 0, 255);
    const b = clamp(Math.round((rgb & 255) * exposure), 0, 255);
    return `rgb(${r},${g},${b})`;
  };

  function gradient(g, y1, y2, ...colors) {
    const grad = g.createLinearGradient(0, y1, 0, y2);
    colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c));
    return grad;
  }

  function path(g, points, close = true) {
    if (!points.length) return;
    g.beginPath();
    g.moveTo(...points[0]);
    for (const p of points.slice(1)) g.lineTo(...p);
    if (close) g.closePath();
  }

  function shape(g, points, fill, stroke, width = 1) {
    path(g, points);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = width;
      g.stroke();
    }
  }

  function line(g, points, color, width) {
    path(g, points, false);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }

  function rounded(g, x, y, w, h, r, fill, stroke) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  function ellipse(g, x, y, rx, ry, color) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }

  function glow(g, x, y, radius, color) {
    const grad = g.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    g.fillStyle = grad;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function perspective(eye, look) {
    const forward = norm(sub(look, eye));
    const right = norm(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const near = 0.14;
    const transform = (p) => {
      const f = sub(p, eye);
      return [dot(f, right), dot(f, up), dot(f, forward)];
    };
    const project = ([x, y, z]) => [WIDTH * 0.5 + x * 535 / z, HEIGHT * 0.47 - y * 535 / z];

    function clip(points, closed) {
      const input = points.map(transform);
      const out = [];
      for (let i = 0; i < input.length; i++) {
        const p = input[i], q = input[(i + 1) % input.length];
        if (p[2] >= near) out.push(project(p));
        if ((!closed && i === input.length - 1) || (p[2] >= near) === (q[2] >= near)) continue;
        const t = (near - p[2]) / (q[2] - p[2]);
        out.push(project([blend(p[0], q[0], t), blend(p[1], q[1], t), near]));
      }
      return out;
    }

    return { clip, depth: (p) => transform(p)[2], eye, project(p) {
      const q = transform(p);
      return q[2] >= near ? project(q) : null;
    } };
  }

  function outside(g, x, y, w, h, view, rear) {
    const dusk = clamp(view.tod || 0, 0, 1);
    const sky = dusk > 0.58 ? ['#192e49', '#51627a', '#9b7880'] : ['#436c87', '#839da9', '#dd9b75'];
    g.fillStyle = gradient(g, y, y + h * 0.74, ...sky);
    g.fillRect(x, y, w, h);
    const horizon = y + h * 0.56;
    if (rear && dusk < 0.76) {
      const sunX = x + w * 0.70, sunY = y + h * 0.36;
      glow(g, sunX, sunY, h * 0.32, 'rgba(255,170,96,0.24)');
      ellipse(g, sunX, sunY, h * 0.045, h * 0.045, '#e9c1a2');
    }
    for (let layer = 0; layer < 3; layer++) {
      const hills = [];
      const scroll = view.moving ? (view.time || 0) * (0.08 + layer * 0.13) : 0;
      for (let i = -1; i <= 26; i++) {
        const a = i / 24;
        const crest = sin(a * 13 + layer * 2.9 + scroll) * 0.05 + sin(a * 23 + layer - scroll * 0.6) * 0.026;
        hills.push([x + a * w, horizon + (crest + layer * 0.035) * h]);
      }
      hills.push([x + w * 1.1, y + h], [x - w * 0.1, y + h]);
      shape(g, hills, ['#596e78', '#405962', '#35494b'][layer]);
    }
    for (let i = 0; i < 22; i++) {
      const a = ((i * 0.618 + (view.moving && !rear ? (view.time || 0) * 0.08 : 0)) % 1);
      if (rear && a > 0.38 && a < 0.66) continue;
      const t = (i * 47 % 73) / 73, px = x + a * w, py = horizon + h * (0.09 + t * 0.14);
      const size = h * (0.038 + t * 0.093);
      shape(g, [[px, py - size], [px - size * 0.30, py - size * 0.35], [px - size * 0.17, py - size * 0.37], [px - size * 0.40, py], [px + size * 0.28, py], [px + size * 0.13, py - size * 0.35], [px + size * 0.25, py - size * 0.31]], '#293d40');
    }
    const roadX = x + w * 0.51;
    if (rear) {
      shape(g, [[roadX - w * 0.025, horizon + h * 0.035], [roadX + w * 0.032, horizon + h * 0.035], [x + w * 0.91, y + h], [x + w * 0.06, y + h]], gradient(g, horizon, y + h, '#7b7774', '#454951'));
      line(g, [[roadX + 4, horizon + h * 0.035], [x + w * 0.10, y + h]], '#8e8778', 1.3);
      line(g, [[roadX + 15, horizon + h * 0.035], [x + w * 0.86, y + h]], '#9a9280', 1.4);
      const phase = view.moving ? ((view.time || 0) * 1.5) % 1 : 0.2;
      for (let i = 0; i < 5; i++) {
        const p = (i + phase) / 5, loc = horizon + p * p * h * 0.67;
        line(g, [[roadX, loc], [roadX - p * 4, loc + h * (0.011 + p * p * 0.073)]], '#b7a277', 1 + p * 2);
      }
    }
    if (view.rain > 0.05) {
      g.strokeStyle = `rgba(182,210,232,${view.rain * 0.43})`;
      g.lineWidth = 0.8;
      g.beginPath();
      for (let i = 0; i < (rear ? 49 : 20); i++) {
        const dx = (i * 143 % 97) / 97 * w;
        const dy = ((i * 513 % 113) / 113 + (view.time || 0) * (0.21 + i % 3 * 0.17)) % 1 * h;
        g.moveTo(x + dx, y + dy);
        g.lineTo(x + dx - h * 0.021, y + dy + h * (0.035 + i % 4 * 0.018));
      }
      g.stroke();
    }
  }

  function room(g, cam, view) {
    const lit = view.lampOn;
    const side = (x, y, z, w, h) => [[x, y, z], [x, y, z + w], [x, y + h, z + w], [x, y + h, z]];
    const flat = (y, x, z, w, d) => [[x, y, z], [x + w, y, z], [x + w, y, z + d], [x, y, z + d]];
    const end = (z, x, y, w, h) => [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]];
    const surface = (points, top, bottom, stroke) => {
      const p = cam.clip(points, true);
      if (p.length < 3) return;
      const ys = p.map((v) => v[1]);
      const fill = bottom ? gradient(g, Math.min(...ys), Math.max(...ys), top, bottom) : top;
      shape(g, p, fill, stroke, 0.9);
      return p;
    };
    const drawLine = (a, b, color, width = 1) => {
      const p = cam.clip([a, b], false);
      if (p.length === 2) line(g, p, color, width);
    };
    const windowPane = (points, curtains = false) => {
      const p = cam.clip(points, true);
      if (p.length !== 4 || points.some((v) => cam.depth(v) < 0.26)) return;
      const lo = p.map((v) => v[0]), hi = p.map((v) => v[1]);
      const x = Math.min(...lo), y = Math.min(...hi), w = Math.max(...lo) - x, h = Math.max(...hi) - y;
      if (w < 3 || h < 4 || x + w < 0 || x > WIDTH || y > HEIGHT || y + h < 0) return;
      path(g, p);
      g.lineWidth = 13;
      g.strokeStyle = '#28342f';
      g.stroke();
      g.lineWidth = 9;
      g.strokeStyle = '#77756a';
      g.stroke();
      g.save();
      g.clip();
      outside(g, x, y, w, h, view, false);
      shape(g, [[x + w * 0.06, y], [x + w * 0.34, y], [x + w * 0.78, y + h], [x + w * 0.53, y + h]], 'rgba(225,226,218,0.12)');
      g.restore();
      path(g, p);
      g.lineWidth = 3;
      g.strokeStyle = '#26332f';
      g.stroke();
      line(g, [p[2], p[3]], 'rgba(232,223,196,0.45)', 1.5);
      if (!curtains) return;
      line(g, [onFace(p, 0.48, 0), onFace(p, 0.48, 1)], '#60635c', 2.3);
      line(g, [onFace(p, 0, 1.04), onFace(p, 1, 1.04)], '#684a32', 3.8);
      for (const [edge, dir] of [[0, 1], [1, -1]]) {
        const curtain = (u, v) => onFace(p, edge + u * dir, v);
        shape(g, [[-0.04, 1.065], [0.16, 1.06], [0.107, 0.57], [0.15, -0.045], [-0.034, -0.047], [-0.011, 0.57]].map(([u, v]) => curtain(u, v)),
          lit ? '#f8ecd4' : '#cfc1a6', '#61574b', 1.1);
        line(g, [[0.068, 1.03], [0.041, 0.56], [0.072, -0.018]].map(([u, v]) => curtain(u, v)), 'rgba(133,108,83,0.43)', 1.25);
        line(g, [curtain(-0.018, 0.55), curtain(0.11, 0.56)], '#b37b5f', 3);
      }
    };
    const L = 1.18, H = 2.08, length = 7.23;
    surface(end(0, -L, 0, L * 2, H), lit ? '#ad9574' : '#848378', '#404f49');
    surface(end(length, -L, 0, L * 2, H), '#716961', '#3b4646');
    for (const x of [-L, L]) {
      surface(side(x, 0, 0, length, H), lit ? '#b39a74' : '#8a8b80', lit ? '#927860' : '#5b6965');
      surface(side(x, 0, 0, length, 0.82), lit ? '#607772' : '#526966', '#253832');
      surface(side(x, 0.82, 0, length, 0.055), lit ? '#c8a47b' : '#999787', '#574f42');
      surface(side(x, 1.95, 0, length, 0.13), '#6b7164', lit ? '#a99878' : '#717c71');
      if (x === -L && view.built?.bed) {
        surface(side(x, 0, 0.10, 2.04, 1.95), lit ? '#b68a61' : '#8d6e52', lit ? '#87603f' : '#5b4739');
        for (let z = 0.22; z < 2.14; z += 0.21) {
          drawLine([x, 0, z], [x, 1.95, z], 'rgba(58,40,27,0.51)', 1.3);
        }
      }
      for (let z = 0.21; z < length; z += 1.53) {
        drawLine([x, 0, z], [x, H, z], '#454c43', 1.7);
        drawLine([x, 0, z + 0.012], [x, H, z + 0.012], 'rgba(227,218,188,0.28)', 1);
        const row = [z + 0.13, z + 0.28, z + 0.93, z + 1.12];
        for (const dotZ of row) {
          const p = cam.project([x, 0.89, dotZ]), d = cam.depth([x, 0.89, dotZ]);
          if (p) ellipse(g, p[0], p[1], clamp(2.8 / d, 1, 4), clamp(2.8 / d, 1, 4), '#666f63');
        }
        if (z + 1.30 < length) windowPane(side(x, 1.11, z + 0.14, 1.26, 0.66), !!view.built?.bed && x === -L && z < 2);
      }
    }
    windowPane(end(0.005, -0.88, 1.06, 1.76, 0.73));
    surface(flat(0, -L, 0, L * 2, length), lit ? '#8a664e' : '#6e594a', '#322c2a');
    for (let x = -1.12; x < L; x += 0.19) {
      drawLine([x, 0.001, 0], [x, 0.001, length], 'rgba(27,24,22,0.43)', 1.8);
      drawLine([x + 0.006, 0.001, 0], [x + 0.006, 0.001, length], 'rgba(232,178,119,0.24)', 0.9);
    }
    for (let z = 0.22; z < length; z += 0.19) {
      const x = (z * 31 % 2.1) - 1.03;
      drawLine([x, 0.002, z], [x + 0.14, 0.002, z + 0.011], 'rgba(41,29,23,0.21)', 0.9);
    }
    const shadows = [
      ['bed', -1.15, 0.19, 1.06, 2.05], ['shower', -1.15, 2.17, 0.95, 1.08],
      ['table', 0.20, 3.15, 0.97, 1.37], ['cabinet', -1.16, 4.14, 0.73, 1.17],
      ['stove', 0.35, 5.21, 0.81, 1.20],
      ['purifier', -1.15, 5.57, 0.66, 0.91],
    ];
    for (const [id, x, z, w, d] of shadows) {
      if (view.built?.[id]) surface(flat(0.003, x, z, w, d), 'rgba(48,30,27,0.29)', 'rgba(31,25,24,0.18)');
    }
    if (view.built?.bed || view.built?.table) {
      surface(flat(0.004, -0.31, 1.66, 0.53, 4.96), '#664b41', '#352e29');
      surface(flat(0.006, -0.29, 1.68, 0.49, 4.92), '#976b54', '#68453c');
      for (const x of [-0.26, -0.23, 0.135, 0.167]) {
        drawLine([x, 0.008, 1.70], [x, 0.008, 6.58], 'rgba(219,176,111,0.50)', 0.85);
      }
      for (let z = 1.77; z < 6.5; z += 0.33) {
        drawLine([-0.21, 0.008, z], [-0.05, 0.008, z + 0.1], 'rgba(211,176,121,0.25)');
        drawLine([-0.05, 0.008, z + 0.1], [0.115, 0.008, z], 'rgba(211,176,121,0.25)');
      }
      for (let x = -0.29; x <= 0.205; x += 0.025) {
        drawLine([x, 0.006, 1.68], [x + 0.014, 0.006, 1.62], '#ae8259', 0.8);
        drawLine([x, 0.006, 6.60], [x - 0.008, 0.006, 6.66], '#ae8259', 0.8);
      }
    }
    surface(flat(H, -L, 0, L * 2, length), '#50594e', lit ? '#94856d' : '#71786c');
    for (let z = 0.25; z <= length; z += 0.88) {
      surface(flat(H - 0.022, -L, z, L * 2, 0.039), '#646d5f', '#807d67');
    }
    if (lit) {
      for (let z = 0.5; z < length; z += 0.25) {
        const p = cam.project([-1.11, 1.88 + sin(z * 5) * 0.047, z]);
        if (!p || p[0] < -45 || p[0] > WIDTH + 45 || p[1] < -35 || p[1] > HEIGHT) continue;
        const depth = cam.depth([-1.11, 1.88, z]);
        const size = clamp(5 / depth, 2, 9);
        glow(g, p[0], p[1], size * 7.6, 'rgba(255,175,63,0.17)');
        ellipse(g, p[0], p[1], size, size * 0.72, '#ffd594');
        ellipse(g, p[0] - size * 0.07, p[1] - 0.4, size * 0.44, size * 0.38, '#fff3c0');
      }
    }
    return surface;
  }

  /* Volumes are made from individually lit planes and drawn in camera depth order. */
  function model(g, cam, lit, surface) {
    const faces = [];
    const exposure = lit ? 1.04 : 0.88;
    function face(points, color, bright, detail) {
      const toward = cross(sub(points[1], points[0]), sub(points[2], points[0]));
      if (dot(toward, sub(cam.eye, points[0])) <= 0) return;
      const depth = points.reduce((total, p) => total + cam.depth(p), 0) / points.length;
      if (depth > 0) faces.push({ points, color, bright, depth, detail });
    }
    function box(x, y, z, w, h, d, color, details = {}, rotate = (point) => point) {
      const a = rotate([x, y, z]), b = rotate([x + w, y, z]), c = rotate([x + w, y + h, z]), e = rotate([x, y + h, z]);
      const f = rotate([x, y, z + d]), i = rotate([x + w, y, z + d]), j = rotate([x + w, y + h, z + d]), k = rotate([x, y + h, z + d]);
      face([e, k, j, c], color, 1.18, details.top);
      face([b, a, e, c], color, 0.77, details.rear);
      face([f, i, j, k], color, 0.93, details.front);
      face([a, f, k, e], color, 0.86, details.left);
      face([i, b, c, j], color, 0.75, details.right);
      face([a, b, i, f], color, 0.64);
    }
    function render() {
      faces.sort((a, b) => b.depth - a.depth);
      for (const { points, color, bright, detail } of faces) {
        surface(points, tint(color, exposure * (bright + 0.05)), tint(color, exposure * (bright - 0.12)), 'rgba(52,38,31,0.52)');
        const p = detail && points.map((point) => cam.project(point));
        if (p && p.every(Boolean)) detail(g, p);
      }
    }
    return { box, render };
  }

  function onFace(p, u, v) {
    return [
      blend(blend(p[0][0], p[1][0], u), blend(p[3][0], p[2][0], u), v),
      blend(blend(p[0][1], p[1][1], u), blend(p[3][1], p[2][1], u), v),
    ];
  }

  function slab(g, p, u, v, w, h, fill, stroke) {
    shape(g, [onFace(p, u, v), onFace(p, u + w, v), onFace(p, u + w, v + h), onFace(p, u, v + h)], fill, stroke);
  }

  function woodgrain(g, p) {
    for (let i = 0; i < 8; i++) {
      const u = 0.12 + i * 0.097;
      const a = 0.04 + (i * 43 % 19) / 100;
      const b = 0.76 + (i * 27 % 19) / 100;
      line(g, [onFace(p, u, a), onFace(p, u + (i % 2 ? 0.02 : -0.015), (a + b) / 2), onFace(p, u, b)], i % 2 ? 'rgba(97,56,39,0.23)' : 'rgba(249,192,129,0.19)', 1);
    }
  }

  function bedDrawers(g, p) {
    woodgrain(g, p);
    for (const u of [0.06, 0.53]) {
      slab(g, p, u, 0.15, 0.41, 0.68, P.woodLo, 'rgba(61,39,24,0.72)');
      const [x, y] = onFace(p, u + 0.205, 0.51);
      const edge = onFace(p, u + 0.231, 0.51);
      const radius = clamp(hypot(edge[0] - x, edge[1] - y), 2, 6);
      ellipse(g, x + 0.6, y + 1, radius, radius, '#60442c');
      ellipse(g, x, y, radius * 0.88, radius * 0.88, BED.knob);
    }
  }

  function bedLinens(g, cam, surface, lit) {
    const gain = lit ? 1.06 : 0.89;
    const ink = 'rgba(71,58,44,0.67)';
    const curve = (sample, a = 0, b = 1, count = 18) =>
      Array.from({ length: count + 1 }, (_, i) => sample(blend(a, b, i / count)));
    const cloth = (u, v) => [
      -1.065 + 0.89 * u,
      0.56 + 0.045 * sin(PI * u) - 0.034 * u ** 6 - 0.032 * v ** 8
        + 0.013 * sin(v * 10 + u * 3),
      0.73 + 1.39 * v + (0.023 - v * 0.012) * sin(u * PI),
    ];
    const hem = (u, v) => {
      const p = cloth(u, v);
      p[1] -= 0.12 + 0.026 * sin((u + v) * 15);
      return p;
    };
    const strip = (sample, a, b, edge) => [
      ...curve(sample, a, b), ...curve(edge, b, a),
    ];
    const pale = tint(BED.quilt, gain * 1.04), tan = tint(BED.quiltShade, gain);
    const sideColor = tint(BED.quiltShade, gain * 0.8);
    // The cloth curves over the edge of the mattress and hangs below it.
    surface(strip(v => cloth(1, v), 0, 1, v => hem(1, v)), tan, sideColor, ink);
    surface(strip(u => cloth(u, 1), 0, 1, u => hem(u, 1)), tan, sideColor, ink);
    const top = [
      ...curve(u => cloth(u, 0)), ...curve(v => cloth(1, v)),
      ...curve(u => cloth(u, 1), 1, 0), ...curve(v => cloth(0, v), 1, 0),
    ];
    surface(top, pale, tan, ink);
    for (const v of [0.095, 0.285, 0.475, 0.665, 0.855]) {
      surface(strip(u => cloth(u, v), 0, 1, u => cloth(u, v + 0.05)), BED.rose);
      surface(strip(t => cloth(1, t), v, v + 0.05, t => hem(1, t)), BED.rose);
    }
    for (const u of [0.12, 0.37, 0.62, 0.87]) {
      surface(strip(v => cloth(u, v), 0, 1, v => cloth(u + 0.06, v)), BED.blue);
      surface(strip(t => cloth(t, 1), u, u + 0.06, t => hem(t, 1)), BED.blue);
    }
    for (const [u, color] of [[0.22, 'rgba(255,249,225,0.34)'], [0.73, 'rgba(100,75,52,0.16)']]) {
      const fold = cam.clip(curve(v => cloth(u + 0.038 * sin(7 * v), v), 0.08, 0.98), false);
      if (fold.length > 1) line(g, fold, color, 2);
    }

    const oval = (w, d, y) => curve(t => [-0.65 + w * cos(t * TAU), y + 0.014 * sin(t * TAU), 0.50 + d * sin(t * TAU)], 0, 1, 30);
    surface(oval(0.331, 0.178, 0.573), 'rgba(62,67,44,0.28)');
    surface(oval(0.318, 0.164, 0.610), tint(BED.pillow, gain * 1.07), tint(BED.pillowShade, gain * 0.82), ink);
    surface(oval(0.276, 0.135, 0.654), tint(BED.pillow, gain * 1.12), tint(BED.pillowShade, gain * 1.02));
    const piping = cam.clip(oval(0.279, 0.139, 0.635).slice(0, 13), false);
    if (piping.length > 1) line(g, piping, 'rgba(229,239,203,0.73)', 1.3);
  }

  function waterChamber(g, p, level, clean) {
    slab(g, p, 0.075, 0.07, 0.85, 0.86, clean ? '#a2b6aa' : '#a29876', '#526756');
    slab(g, p, 0.10, 0.08, 0.80, level, clean ? '#70aeb0' : '#8f744f');
    line(g, [onFace(p, 0.11, 0.08 + level), onFace(p, 0.88, 0.08 + level)], clean ? '#b9e1d4' : '#c8a178', 1.7);
    slab(g, p, 0.14, 0.13, 0.12, 0.74, 'rgba(241,249,218,0.33)');
    slab(g, p, 0.35, 0.16, 0.034, 0.65, 'rgba(237,244,215,0.22)');
    for (const tick of [0.25, 0.43, 0.61, 0.79]) {
      line(g, [onFace(p, 0.68, tick), onFace(p, 0.85, tick)], 'rgba(52,77,66,0.56)', 1.25);
    }
  }

  function furnishing(g, cam, view, surface, cabinetOpenness) {
    const { box, render } = model(g, cam, view.lampOn, surface);
    const b = view.built || {};
    const action = view.activity && view.activity.id;
    if (b.bed) {
      const frame = model(g, cam, view.lampOn, surface);
      frame.box(-1.08, 0.018, 0.26, 0.89, 0.42, 1.86, P.wood, { right: bedDrawers, front: woodgrain });
      frame.box(-1.09, 0.025, 0.23, 0.90, 0.64, 0.081, P.wood, { front: woodgrain });
      frame.box(-1.08, 0.017, 2.09, 0.89, 0.40, 0.065, P.woodLo, { front: woodgrain });
      frame.box(-1.055, 0.43, 0.32, 0.83, 0.124, 1.77, BED.linenShade, {
        top: (g, p) => slab(g, p, 0.005, 0.01, 0.98, 0.98, BED.linen),
        right: (g, p) => line(g, [onFace(p, 0.02, 0.60), onFace(p, 0.98, 0.60)], 'rgba(181,157,127,0.49)', 1.2),
      });
      frame.render();
      bedLinens(g, cam, surface, view.lampOn);
    }
    if (b.shower) {
      box(-1.12, 0.02, 2.21, 0.82, 0.11, 0.99, '#bac0aa', { top: (g, p) => {
        slab(g, p, 0.065, 0.055, 0.87, 0.89, '#6c9695', '#bad0c4');
        slab(g, p, 0.44, 0.49, 0.07, 0.08, '#467171', '#d0d8ba');
      } });
      box(-1.13, 0.12, 2.19, 0.06, 1.78, 1.04, '#547d79', { right: (g, p) => {
        for (let x = 1; x <= 5; x++) line(g, [onFace(p, x / 6, 0), onFace(p, x / 6, 1)], 'rgba(201,221,192,0.28)', 1);
        for (let y = 1; y <= 6; y++) line(g, [onFace(p, 0, y / 7), onFace(p, 1, y / 7)], 'rgba(201,221,192,0.28)', 1);
      } });
      box(-1.05, 1.86, 2.2, 0.77, 0.045, 0.046, '#c2b59b');
      box(-1.05, 1.86, 3.19, 0.77, 0.045, 0.046, '#c2b59b');
      box(-0.31, 1.86, 2.23, 0.043, 0.047, 0.99, '#c2b59b');
      const progress = view.activity ? view.activity.progress : 0;
      const drawn = action === 'shower' ? blend(0.13, 0.88, sin(clamp(progress * 1.18, 0, 1) * PI) ** 0.35) : 0.13;
      for (let i = 0; i < 8; i++) {
        box(-0.31 - (i % 2) * 0.013, 0.18 + (i % 4) * 0.012, 3.21 - drawn + i * drawn / 8, 0.031, 1.64, drawn / 8 + 0.005, i % 2 ? '#a5594a' : '#bd715c', { right: (g, p) => {
          for (const t of [0.1, 0.91]) line(g, [onFace(p, 0, t), onFace(p, 1, t)], 'rgba(241,168,125,0.49)', 0.7);
        } });
      }
      box(-1.08, 1.52, 2.38, 0.22, 0.046, 0.04, '#d3cbb3');
      box(-0.91, 1.50, 2.35, 0.06, 0.061, 0.10, '#889d93');
      box(-1.07, 0.94, 2.71, 0.12, 0.065, 0.23, '#bec4ac');
      box(-1.04, 1.00, 2.75, 0.08, 0.022, 0.10, '#dfb984');
    }
    if (b.table) {
      for (const z of [3.22, 4.27]) box(0.28, 0, z, 0.075, 0.76, 0.075, '#714c36');
      box(0.25, 0.75, 3.13, 0.90, 0.086, 1.32, '#b8784d', { top: woodgrain, left: woodgrain });
      box(0.81, 0.842, 3.52, 0.33, 0.008, 0.70, '#b5856d');
      box(0.49, 0.84, 3.55, 0.23, 0.035, 0.31, '#777c5c', { top: (g, p) => {
        slab(g, p, 0.08, 0.08, 0.84, 0.84, 'rgba(220,195,134,0.3)', '#cab487');
      } });
      box(0.9, 0.84, 4.11, 0.11, 0.105, 0.11, '#758d7f');
      box(0.888, 0.944, 4.098, 0.132, 0.014, 0.132, '#b4b8a0');
      box(0.912, 0.959, 4.122, 0.084, 0.003, 0.084, '#624735');
      box(1.01, 0.87, 4.13, 0.041, 0.047, 0.052, '#708d81');
    }
    if (b.cabinet) {
      box(-1.12, 0.045, 4.18, 0.065, 1.51, 1.09, '#72533c');
      for (const z of [4.18, 5.214]) box(-1.06, 0.045, z, 0.47, 1.51, 0.056, '#967051', { front: woodgrain });
      for (const y of [0.045, 0.49, 0.96, 1.516]) {
        box(-1.06, y, 4.23, 0.47, 0.037, 0.99, '#b28459', { top: woodgrain });
      }
      box(-1.136, 1.55, 4.15, 0.56, 0.057, 1.15, '#bc8756', { top: woodgrain });
      box(-1.124, 0.04, 4.18, 0.54, 0.079, 1.09, '#694b37');
      for (let i = 0; i < 5; i++) box(-0.92, 1.00, 4.28 + i * 0.125, 0.145, 0.17 + i % 3 * 0.045, 0.082, ['#b38363', '#729087', '#a16255'][i % 3]);
      box(-0.94, 0.53, 4.42, 0.23, 0.14, 0.39, '#8e8270', { top: woodgrain });
      box(-0.94, 0.10, 4.65, 0.23, 0.21, 0.38, '#654f44');
      const swing = 1.84 * cabinetOpenness;
      for (const [z, hinge, direction] of [[4.24, 4.24, -1], [4.74, 5.2, 1]]) {
        const rotate = ([x, y, z]) => [
          -0.583 + (x + 0.583) * cos(swing) - (z - hinge) * sin(swing) * direction,
          y,
          hinge + (x + 0.583) * sin(swing) * direction + (z - hinge) * cos(swing),
        ];
        box(-0.589, 0.13, z, 0.033, 1.37, 0.46, '#748573', { right: plankPanels, left: woodgrain }, rotate);
      }
      box(-1.05, 1.61, 4.32, 0.24, 0.14, 0.43, '#aaa07c', { top: woodgrain });
      box(-1.06, 1.6, 4.91, 0.14, 0.21, 0.11, '#7c6e54');
    }
    if (b.stove) {
      box(0.42, 0.09, 5.25, 0.72, 0.78, 1.10, '#55767a', { left: plankPanels, front: woodgrain });
      box(0.397, 0.87, 5.215, 0.77, 0.085, 1.17, '#b6b8a6', { top: (g, p) => {
        slab(g, p, 0.10, 0.09, 0.8, 0.39, '#495757', '#7b867f');
        slab(g, p, 0.10, 0.53, 0.8, 0.39, '#495757', '#7b867f');
      } });
      for (const z of [5.47, 5.73, 5.99]) box(0.39, 0.81, z, 0.044, 0.035, 0.055, '#333f3e');
      box(0.62, 0.956, 5.82, 0.285, 0.11, 0.26, '#a45a49', { left: (g, p) => {
        line(g, [onFace(p, 0.12, 0.78), onFace(p, 0.86, 0.78)], '#cb7961', 1.5);
      } });
      box(0.666, 1.068, 5.858, 0.192, 0.036, 0.18, '#b66b54');
      box(0.723, 1.10, 5.897, 0.07, 0.04, 0.09, '#3e4946');
      box(0.57, 0.998, 5.91, 0.058, 0.049, 0.091, '#a45a49');
      box(0.97, 0.955, 5.31, 0.12, 0.17, 0.16, '#a99b6e');
    }
    if (b.purifier) {
      // A narrow shelf holds the filter case and leaves the aisle clear.
      for (const z of [5.62, 6.34]) box(-0.60, 0.02, z, 0.062, 0.72, 0.062, '#75583f');
      box(-1.125, 0.42, 5.57, 0.58, 0.056, 0.86, '#9f7852', { top: woodgrain });
      box(-1.132, 0.74, 5.55, 0.61, 0.066, 0.89, '#ad8d63', { right: woodgrain, top: woodgrain });
      for (const z of [5.62, 5.971]) {
        box(-1.115, 0.805, z, 0.35, 0.59, 0.35, '#7b8b7d', { right: (g, p) => {
          slab(g, p, 0.055, 0.055, 0.89, 0.885, '#63796d', '#485e52');
          for (const [u, v] of [[0.09, 0.12], [0.9, 0.12], [0.09, 0.87], [0.9, 0.87]]) {
            const [x, y] = onFace(p, u, v);
            ellipse(g, x, y, 2.8, 2.1, '#adb8a2');
            line(g, [[x - 1, y + 0.45], [x + 1, y - 0.45]], '#5b6253', 0.7);
          }
        } });
      }
      box(-1.135, 1.39, 5.605, 0.435, 0.066, 0.733, '#b0b4a1');
      box(-0.996, 0.478, 5.73, 0.32, 0.19, 0.38, '#77704d', { top: woodgrain });
      const progress = action === 'purify' ? clamp(view.activity.progress, 0, 1) : 0;
      const rawLevel = view.rawWater === undefined ? 0.63 : 0.08 + 0.66 * clamp(view.rawWater / 4, 0, 1);
      const cleanLevel = view.cleanWater === undefined ? 0.21 : 0.08 + 0.66 * clamp(view.cleanWater / 6, 0, 1);
      const chambers = [
        { z: 5.69, y: 0.90, h: 0.37, color: '#ada28a', level: Math.max(0.05, rawLevel - progress * 0.36), clean: false },
        { z: 6.016, y: 0.872, h: 0.357, color: '#8eb2aa', level: Math.min(0.76, cleanLevel + progress * 0.36), clean: true },
      ];
      for (const { y, z, h, color, level, clean } of chambers) {
        box(-0.760, y, z, 0.087, h, 0.232, color, { right: (g, p) => waterChamber(g, p, level, clean) });
        box(-0.770, y + h - 0.012, z - 0.007, 0.107, 0.035, 0.246, '#aeb7a3');
        box(-0.752, y + h + 0.021, z + 0.081, 0.061, 0.034, 0.066, '#727b72');
      }
      box(-0.746, 1.307, 5.788, 0.045, 0.041, 0.363, '#435b52');
      box(-0.746, 1.253, 6.109, 0.043, 0.091, 0.043, '#4f665c');
      box(-0.753, 1.271, 6.205, 0.036, 0.072, 0.063, '#b27a57');
      box(-0.719, 1.287, 6.219, 0.012, 0.033, 0.034, '#e1b477');
    }
    render();
  }

  function curtain(g, x, y, height, flipped) {
    g.save();
    g.translate(x, y);
    g.scale(flipped ? -1 : 1, 1);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(52, 3, 79, 0, 121, 7);
    g.bezierCurveTo(111, 106, 98, height * 0.44, 67, height * 0.61);
    g.bezierCurveTo(62, height * 0.75, 96, height * 0.87, 106, height - 8);
    g.quadraticCurveTo(64, height + 10, 0, height);
    g.closePath();
    g.fillStyle = gradient(g, 0, height, '#a36354', '#76443f', '#4e3834');
    g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 12; i++) {
      const p = i * 10.5;
      g.beginPath();
      g.moveTo(p, -6);
      g.bezierCurveTo(p + 6, 76, p * 0.64 + 11, height * 0.55, p * 0.55 + 7, height * 0.63);
      g.bezierCurveTo(p * 0.57 + 9, height * 0.78, p * 0.91 + 5, height * 0.88, p * 1.08 + 2, height + 6);
      g.lineWidth = 4 + i % 2 * 3;
      g.strokeStyle = i % 2 ? 'rgba(52,31,31,0.29)' : 'rgba(235,144,108,0.23)';
      g.stroke();
    }
    for (let i = 0; i < 38; i++) {
      const p = i * 7.5 + 2;
      line(g, [[1, p], [119, p + 7]], 'rgba(217,181,145,0.10)', 0.7);
    }
    g.restore();
    g.beginPath();
    g.moveTo(3, height * 0.64 - 5);
    g.quadraticCurveTo(47, height * 0.64 + 8, 69, height * 0.64 - 2);
    g.strokeStyle = '#ca9a68';
    g.lineWidth = 4;
    g.stroke();
    g.restore();
  }

  function windowRoom(g, view) {
    const frame = { x: 214, y: 107, w: 724, h: 342 };
    const { x, y, w, h } = frame;
    const lit = view.lampOn;
    g.fillStyle = gradient(g, 0, HEIGHT, lit ? '#726556' : '#535955', lit ? '#a4876a' : '#69736a', '#283a36');
    g.fillRect(0, 0, WIDTH, HEIGHT);
    shape(g, [[0, 0], [x - 35, 42], [x - 35, HEIGHT - 57], [0, HEIGHT]], gradient(g, 0, HEIGHT, '#82715e', '#364b46', '#253830'));
    shape(g, [[WIDTH, 0], [x + w + 35, 42], [x + w + 35, HEIGHT - 57], [WIDTH, HEIGHT]], gradient(g, 0, HEIGHT, '#75685a', '#3d514c', '#253830'));
    shape(g, [[0, 0], [WIDTH, 0], [x + w + 29, 68], [x - 29, 68]], gradient(g, 0, 68, '#454a43', '#7f7b66', '#9e8868'));
    line(g, [[0, 28], [180, 68], [974, 68], [WIDTH, 28]], 'rgba(25,32,28,0.53)', 9);
    line(g, [[0, 32], [180, 71], [974, 71], [WIDTH, 32]], '#a28b61', 2.5);
    for (let i = 0; i < 18; i++) {
      const bx = 187 + i * 45.6;
      ellipse(g, bx, 65, 2.1, 2.1, '#4c5143');
      ellipse(g, bx - 0.3, 64.3, 0.8, 0.8, '#b49a76');
    }
    for (let i = 0; i < 17; i++) {
      const bx = 178 + i * 49.7;
      line(g, [[bx, 466], [bx, 648]], 'rgba(17,35,31,0.39)', 2);
      line(g, [[bx + 1, 468], [bx + 1, 645]], 'rgba(176,176,128,0.15)', 1);
    }
    line(g, [[0, 525], [178, 487], [x + w + 36, 487], [WIDTH, 533]], 'rgba(21,33,28,0.61)', 8);
    rounded(g, x - 25, y - 22, w + 50, h + 50, 31, 'rgba(17,25,24,0.64)');
    rounded(g, x - 17, y - 19, w + 34, h + 40, 25, gradient(g, 86, 480, '#b19b79', '#7d7967', '#474e44'), '#343b33');
    rounded(g, x - 7, y - 8, w + 14, h + 16, 17, '#292f2d', '#ac9b7e');
    g.save();
    rounded(g, x, y, w, h, 11);
    g.clip();
    outside(g, x, y, w, h, view, true);
    const haze = gradient(g, y + h * 0.4, y + h, 'rgba(223,207,177,0.04)', 'rgba(58,71,78,0.19)');
    g.fillStyle = haze;
    g.fillRect(x, y, w, h);
    g.restore();
    shape(g, [[x - 32, y + h + 5], [x + w + 38, y + h + 5], [x + w + 63, y + h + 40], [x - 55, y + h + 40]], gradient(g, 448, 506, '#b3875f', '#795743', '#544137'), '#4b3a32');
    shape(g, [[x - 55, y + h + 40], [x + w + 63, y + h + 40], [x + w + 55, y + h + 57], [x - 51, y + h + 57]], gradient(g, 488, 509, '#674637', '#3c352e'), '#403a31');
    line(g, [[x - 43, y + h + 38], [x + w + 57, y + h + 38]], '#c29669', 2.5);
    for (let i = 0; i < 11; i++) {
      const px = x + i * 63;
      line(g, [[px, 470 + i % 3 * 4], [px + 43, 469 + i % 3 * 4], [px + 52, 471 + i % 3 * 4]], 'rgba(221,170,110,0.24)', 1.2);
    }
    curtain(g, x - 125, y - 29, h + 60, false);
    curtain(g, x + w + 125, y - 29, h + 60, true);
    if (lit) {
      for (const [px, py] of [[130, 70], [245, 80], [337, 62], [433, 65], [530, 72], [626, 71], [726, 65], [820, 63], [917, 79], [1020, 71]]) {
        glow(g, px, py, 62, 'rgba(255,176,78,0.20)');
        ellipse(g, px, py, 5, 3.1, '#f5bd75');
        ellipse(g, px - 0.9, py - 0.2, 2.9, 1.5, '#fff0c9');
      }
    }
    return frame;
  }

  function book(g, p) {
    const y = (1 - p) * (1 - p) * 490 - 184;
    g.save();
    g.translate(0, y);
    g.rotate(-0.015 * p);
    glow(g, 572, 505, 279, 'rgba(235,173,86,0.14)');
    const left = [[322, 432], [425, 414], [574, 454], [571, 633], [378, 581]];
    const right = [[574, 454], [743, 420], [831, 442], [782, 590], [571, 633]];
    const shifted = (points) => points.map(([x, y]) => [x, y + 10]);
    shape(g, shifted(left), '#687651', '#494f43', 3);
    shape(g, shifted(right), '#697753', '#454d3d', 3);
    shape(g, left, gradient(g, 412, 644, '#ded2ad', '#ead5a6', '#ae8f68'), '#8f795c', 1);
    shape(g, right, gradient(g, 412, 644, '#efe3bd', '#e3cea6', '#aa8d68'), '#9b845e', 1);
    line(g, [[581, 455], [579, 536], [577, 623]], 'rgba(97,72,50,0.31)', 8);
    line(g, [[572, 457], [570, 543], [570, 630]], '#947a5c', 1.5);
    for (let i = 0; i < 11; i++) {
      const offset = (i * 47 % 13) * 2.7;
      const jy = 446 + i * 11.3;
      const lx = 380 + i * 2.9;
      line(g, [[lx, jy], [490, jy + 15], [544 - offset, jy + 20]], 'rgba(98,80,62,0.42)', 1.4);
      line(g, [[605, jy + 19], [695, jy + 8], [785 - i * 2.4 - offset, jy - 1]], 'rgba(101,81,59,0.45)', 1.4);
    }
    for (const [x, flip] of [[277, false], [880, true]]) {
      g.save();
      g.translate(x, 561);
      g.scale(flip ? -1 : 1, 1);
      g.beginPath();
      g.moveTo(-112, 169);
      g.lineTo(41, 28);
      g.bezierCurveTo(55, 10, 61, -15, 82, -15);
      g.bezierCurveTo(99, -15, 114, -11, 108, 0);
      g.lineTo(92, 18);
      g.bezierCurveTo(115, 29, 108, 44, 91, 46);
      g.bezierCurveTo(90, 65, 59, 59, 41, 76);
      g.lineTo(-55, 155);
      g.fillStyle = gradient(g, -16, 115, '#c89575', '#b57860', '#65493e');
      g.fill();
      g.strokeStyle = '#7a5648';
      g.lineWidth = 1.5;
      g.stroke();
      shape(g, [[-200, 300], [-8, 48], [16, 89], [-57, 308]], gradient(g, 50, 300, '#607b73', '#273e3c'), '#2c443e', 2.3);
      g.restore();
    }
    g.restore();
  }

  function steam(g, point, time, progress, warm) {
    for (let i = 0; i < 6; i++) {
      const age = (time * 0.78 + i * 0.169) % 1;
      const x = point[0] + sin(age * 5.4 + i * 4) * (5 + age * 20);
      const y = point[1] - age * 127;
      const opacity = sin(age * PI) * (warm ? 0.31 : 0.22) * progress;
      glow(g, x, y, 12 + 36 * age, `rgba(${warm ? '255,230,192' : '205,225,218'},${opacity})`);
    }
  }

  function effect(g, cam, view) {
    const activity = view.activity;
    if (!activity) return;
    const phase = clamp(activity.progress || 0, 0, 1);
    const pulse = Math.min(1, phase * 8, (1 - phase) * 7);
    const t = view.time || 0;
    if (activity.id === 'read') {
      book(g, pulse);
    } else if (activity.id === 'cook') {
      const point = cam.project([0.75, 1.1, 5.95]);
      if (point) {
        glow(g, point[0], point[1] + 36, 76, `rgba(239,160,79,${pulse * 0.18})`);
        steam(g, point, t, pulse, true);
      }
    } else if (activity.id === 'purify') {
      const lamp = cam.project([-0.701, 1.305, 6.234]);
      const spout = cam.project([-0.671, 1.183, 6.125]);
      const water = cam.project([-0.671, 0.987, 6.125]);
      if (lamp) {
        glow(g, lamp[0], lamp[1], 28, `rgba(174,231,176,${pulse * 0.52})`);
        ellipse(g, lamp[0], lamp[1], 2.3, 2.3, '#def1b2');
      }
      if (spout && water) {
        for (let i = 0; i < 4; i++) {
          const drop = (t * 2.2 + i * 0.25) % 1;
          const x = blend(spout[0], water[0], drop);
          const y = blend(spout[1], water[1], drop * drop);
          ellipse(g, x, y, 1.25, 2.65, `rgba(208,240,224,${pulse * (0.40 + drop * 0.43)})`);
        }
      }
    } else if (activity.id === 'shower') {
      const point = cam.project([-0.91, 1.5, 2.40]);
      if (point) {
        steam(g, [point[0] + 25, point[1] + 169], t, pulse, false);
        g.beginPath();
        for (let i = 0; i < 30; i++) {
          const tick = (i * 0.731 + t * 2.06) % 1;
          const x = point[0] + (i % 11 - 5) * (0.5 + tick * 7);
          const y = point[1] + tick * 200;
          g.moveTo(x, y);
          g.lineTo(x + tick * 8, y + 5);
        }
        g.lineWidth = 1;
        g.strokeStyle = `rgba(211,229,223,${pulse * 0.38})`;
        g.stroke();
      }
    } else if (activity.id === 'rest') {
      const edge = HEIGHT * 0.53 * pulse;
      g.fillStyle = gradient(g, 0, edge + 19, '#201f22', 'rgba(32,31,35,0.97)', 'rgba(32,31,35,0)');
      g.fillRect(0, 0, WIDTH, edge + 19);
      g.save();
      g.translate(WIDTH, HEIGHT);
      g.rotate(PI);
      g.fillRect(0, 0, WIDTH, edge + 19);
      g.restore();
    }
  }

  let grain = null, cabinetMotion = 0, lastFrameTime = 0;
  function finish(g, view) {
    if (view.lampOn) glow(g, WIDTH * 0.34, HEIGHT * 0.25, WIDTH * 0.78, 'rgba(254,178,83,0.11)');
    const shade = g.createRadialGradient(WIDTH * 0.48, HEIGHT * 0.44, HEIGHT * 0.18, WIDTH * 0.5, HEIGHT * 0.48, WIDTH * 0.63);
    shade.addColorStop(0, 'rgba(22,31,33,0)');
    shade.addColorStop(0.63, 'rgba(24,27,26,0.10)');
    shade.addColorStop(1, 'rgba(21,28,30,0.67)');
    g.fillStyle = shade;
    g.fillRect(0, 0, WIDTH, HEIGHT);
    if (!grain) {
      const paper = document.createElement('canvas');
      paper.width = paper.height = 128;
      const ink = paper.getContext('2d');
      const pix = ink.createImageData(128, 128);
      let seed = 1148;
      for (let i = 0; i < pix.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        pix.data[i] = pix.data[i + 1] = pix.data[i + 2] = (seed >>> 24) > 137 ? 235 : 7;
        pix.data[i + 3] = 3 + (seed >>> 16) % 14;
      }
      ink.putImageData(pix, 0, 0);
      grain = g.createPattern(paper, 'repeat');
    }
    g.fillStyle = grain;
    g.fillRect(0, 0, WIDTH, HEIGHT);
  }

  CabinArt.draw = function (g, w, h, view) {
    const sx = w / WIDTH, sy = h / HEIGHT;
    const time = view.time || 0;
    const delta = time - lastFrameTime;
    const end = view.storageOpen ? 1 : 0;
    cabinetMotion = delta < 0 || delta > 1
      ? end
      : clamp(cabinetMotion + Math.abs(delta) * (view.storageOpen ? 4 : -4), 0, 1);
    lastFrameTime = time;
    const cabinetOpenness = view.storageProgress ?? cabinetMotion * cabinetMotion * (3 - 2 * cabinetMotion);
    g.save();
    g.scale(sx, sy);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    let frame = null;
    if (view.station === 'window') {
      frame = windowRoom(g, view);
    } else {
      const camera = VIEWS[view.station] || VIEWS.bed;
      const from = VIEWS[view.fromStation] || camera;
      const turn = clamp(view.turnProgress ?? 1, 0, 1);
      const eye = camera.eye.map((value, i) => blend(from.eye[i], value, turn));
      const look = camera.look.map((value, i) => blend(from.look[i], value, turn));
      const cam = perspective(eye, look);
      g.fillStyle = '#4a534c';
      g.fillRect(0, 0, WIDTH, HEIGHT);
      const surface = room(g, cam, view);
      furnishing(g, cam, view, surface, cabinetOpenness);
      effect(g, cam, view);
    }
    finish(g, view);
    g.restore();
    return frame ? { x: frame.x * sx, y: frame.y * sy, w: frame.w * sx, h: frame.h * sy } : null;
  };
})();
