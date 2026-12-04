/* 余温公路 demo — characters: the hero and the horde. Origin = feet, facing right. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art, P = Art.P;
  const { TAU, clamp, lerp, Ease } = U;
  const { CLOTHES } = YW.DATA;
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
    const H = HEROES[id] = { id, meta: m, rig: id === 'kid' && !(m.legF && m.legF.seg) ? KID_RIG : Object.assign(deriveRig(m), id === 'kid' ? { smile: true } : {}), parts: {}, ready: false, failed: false };
    // jointed limbs (drawn as separate upper / lower pieces) bring two extra images each
    const names = NAMES.concat(...['armF', 'armB', 'legF', 'legB'].filter((n) => m[n] && m[n].seg).map((n) => [n + '_u', n + '_l']));
    let left = names.length;
    for (const n of names) {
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
  Art.heroHeight = () => cur?.meta._height || 67;
  /* world distance covered by one step (half a cycle) so the walk phase can follow the ground */
  Art.heroStride = (state) => { const legL = -(cur ? cur.rig.hipY : -22); return legL * (state === 'run' ? 1.55 : 1.08); };
  Art.heroRigReady = () => !!(cur && cur.ready);
  /* whoever drives, the eyes sit at one height behind the windscreen; shorter heroes get a cushion */
  const DRIVER_EYE = -92;                                      // bus units (y up is negative)
  const eyeAboveHip = (H) => { const r = H.rig; return r.neckY + (r.eye ? r.eye[1] : -10 * r.k) - r.hipY; };
  Art.driverBooster = (id) => {
    const H = id ? HEROES[id] : cur;
    if (!H || (H.id === 'kid' && H.rig === KID_RIG)) return Art.BUS.driverSeat.booster;
    return Math.max(0, Art.BUS.driverSeat.y - (DRIVER_EYE - eyeAboveHip(H)));
  };
  Art.eyeAboveHip = (id) => eyeAboveHip(HEROES[id] || cur);
  /* height relative to the tallest hero, so portraits keep true proportions */
  Art.heroScale = (id) => { const hs = Object.values(HEROES).map((x) => x.meta._height || 67); return HEROES[id] ? (HEROES[id].meta._height || 67) / Math.max(...hs) : 1; };
  Art.heroPortrait = (id) => (HEROES[id] ? `${HEROES[id].meta._dir}/full.png` : '');
  Art.heroPart = (n) => (cur && cur.ready ? { img: cur.parts[n], meta: cur.meta[n], upp: cur.rig.upp } : null);
  let RIG = KID_RIG, rigMeta = null, PARTS = null, outfit = null;
  const tintedParts = new WeakMap();

  function clothingStyle(h) {
    const pose = h.lifeActivity;
    const style = (id) => id === CLOTHES.first ? null : CLOTHES.items[id];
    if (h.quilt && (pose?.id !== 'shower' || pose.progress < CLOTHES.shower.undress || pose.progress >= CLOTHES.shower.dressed)) return CLOTHES.quilt;
    if (pose?.id === 'shower' && pose.fresh && pose.progress >= CLOTHES.shower.dressed) return style(pose.fresh);
    if (pose?.id === 'shower' && pose.progress >= CLOTHES.shower.undress) return CLOTHES.base;
    if (pose?.id === 'dress' && pose.progress > 0.65) return style(pose.garment);
    if (h.outfit === null) return CLOTHES.base;
    return h.outfit === CLOTHES.first ? null : CLOTHES.items[h.outfit];
  }

  function tintedPart(part, color, quilted = false) {
    if (!color) return part;
    let variants = tintedParts.get(part);
    if (!variants) { variants = new Map(); tintedParts.set(part, variants); }
    const key = quilted ? color + ':quilt' : color;
    if (!variants.has(key)) {
      const c = Art.canvas(part.naturalWidth || part.width, part.naturalHeight || part.height);
      const x = c.getContext('2d');
      x.drawImage(part, 0, 0);
      x.globalCompositeOperation = 'color';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'destination-in';
      x.drawImage(part, 0, 0);
      if (quilted) {
        x.globalCompositeOperation = 'source-atop';
        x.lineWidth = c.height * 0.012;
        x.strokeStyle = 'rgba(44,69,65,.72)';
        for (let y = c.height * 0.32; y < c.height; y += c.height * 0.14) {
          x.beginPath(); x.moveTo(0, y); x.quadraticCurveTo(c.width / 2, y + c.height * 0.09, c.width, y); x.stroke();
        }
      }
      variants.set(key, c);
    }
    return variants.get(key);
  }

  function part(g, n, x, y, rot, sx, sy) {
    const m = rigMeta[n], u = RIG.upp;
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if ((sx || 1) !== 1 || (sy || 1) !== 1) g.scale(sx || 1, sy || 1);
    const sprite = n === 'torso' ? tintedPart(PARTS[n], outfit?.color, outfit === CLOTHES.quilt) : PARTS[n];
    g.drawImage(sprite, -m.pivot[0] * u, -m.pivot[1] * u, m.w * u, m.h * u);
    g.restore();
  }
  function handAt(n, x, y, rot) {
    const L = rigMeta[n].len * RIG.upp * 0.93;
    return [x - Math.sin(rot) * L, y + Math.cos(rot) * L];
  }

  // Overlapping sprite cuts let the elbow or knee bend while the hand or foot stays planted.
  /* ---------------- jointed limbs ----------------
     Each illustrated limb is cut once (elbow / knee, plus ankle for legs) into canvases whose joint
     ends are round caps with a soft outline, so the pieces bend like a split-pin paper puppet. */
  function segments(H, n) {
    H.segs = H.segs || {};
    if (H.segs[n]) return H.segs[n];
    const m = H.meta[n], img = H.parts[n];
    const w = img.naturalWidth || m.w, h = img.naturalHeight || m.h;
    const leg = n[0] === 'l';
    const py = m.pivot[1], cx = m.pivot[0], len = m.len;
    // jointed art carries measured joints; whole-limb art is split at proportional heights
    const seg = m.seg && H.parts[n + '_u'];
    const boot = leg ? len * (H.id === 'kid' ? 0.27 : 0.2) : 0;
    const split = seg ? m.split : py + (len - boot) * (leg ? 0.52 : 0.5);
    const ankle = leg ? (seg && m.ankle ? m.ankle : py + len - boot) : h;
    const r = m.w * 0.34, ra = m.w * 0.3;
    const make = (clip, caps, src = img) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.save(); x.beginPath(); clip(x); x.clip(); x.drawImage(src, 0, 0, w, h); x.restore();
      x.globalCompositeOperation = 'source-atop';           // the cap line only shows on the limb itself
      x.strokeStyle = 'rgba(52,36,26,0.5)'; x.lineWidth = Math.max(1.5, m.w * 0.032); x.lineCap = 'round';
      for (const [cy, rr] of caps) { x.beginPath(); x.arc(cx, cy, rr * 0.96, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke(); }
      return c;
    };
    const cap = (x, cy, rr) => { x.moveTo(cx + rr, cy); x.arc(cx, cy, rr, 0, TAU); };
    const S = { split, ankle, grip: leg ? ankle : py + len * 0.94 };
    if (seg) {
      // the drawn pieces already end in round joint caps: use them whole, only the boot is cut off the shin
      const all = (x) => x.rect(0, 0, w, h);
      S.upper = make(all, [], H.parts[n + '_u']);
      const lo = H.parts[n + '_l'];
      S.lower = leg ? make((x) => { x.rect(0, 0, w, ankle); cap(x, ankle, ra); }, [[ankle, ra]], lo) : make(all, [], lo);
      if (leg) S.foot = make((x) => { x.rect(0, ankle, w, h - ankle); cap(x, ankle, ra); }, [], lo);
    } else {
      S.upper = make((x) => { x.rect(0, 0, w, split); cap(x, split, r); }, [[split, r]]);
      S.lower = make((x) => { x.rect(0, split, w, ankle - split); cap(x, split, r); if (leg) cap(x, ankle, ra); }, leg ? [[ankle, ra]] : []);
      if (leg) S.foot = make((x) => { x.rect(0, ankle, w, h - ankle); cap(x, ankle, ra); }, []);
    }
    H.segs[n] = S;
    return S;
  }
  /* forward kinematics: a = upper angle, b = elbow/knee bend, f = absolute foot angle (canvas rotation:
     the hanging limb turns toward (-sin r, cos r), negative = forward when facing right) */
  function limbFK(g, n, x, y, a, b, f) { return limbFKc(g, cur, RIG, n, x, y, a, b, f, n[0] === 'a' ? outfit?.shade : null); }
  function limbFKc(g, H, rig, n, x, y, a, b, f, shade) {
    const S = segments(H, n), m = H.meta[n], u = rig.upp;
    const U = (S.split - m.pivot[1]) * u, L = (S.grip - S.split) * u;
    const ex = x - Math.sin(a) * U, ey = y + Math.cos(a) * U;
    const a2 = a + b;
    const kx = ex - Math.sin(a2) * L, ky = ey + Math.cos(a2) * L;
    const blit = (cv, px, pyy, rot, oy) => {
      g.save(); g.translate(px, pyy); if (rot) g.rotate(rot);
      g.drawImage(cv, -m.pivot[0] * u, -oy * u, m.w * u, m.h * u);
      g.restore();
    };
    if (S.foot) blit(S.foot, kx, ky, f || 0, S.ankle);
    blit(S.lower, ex, ey, a2, S.split);
    blit(tintedPart(S.upper, shade), x, y, a, m.pivot[1]);
    return [kx, ky, a2];
  }
  /* hip → sole height of a leg pose (keeps the planted foot on the ground) */
  function legReach(n, a, b, f) { return legReachC(cur, RIG, n, a, b, f); }
  function legReachC(H, rig, n, a, b, f) {
    const S = segments(H, n), m = H.meta[n], u = rig.upp;
    const U = (S.split - m.pivot[1]) * u, L = (S.ankle - S.split) * u, F = (m.h - S.ankle) * u * 0.86;
    return U * Math.cos(a) + L * Math.cos(a + b) + F * Math.cos(f || 0);
  }

  /* two-bone IK onto the jointed limb (cabin life, scavenging reach, bed rest) */
  function bendLimb(g, n, x, y, target, amount, knee = false, foot = 0) {
    const S = segments(cur, n), m = rigMeta[n], u = RIG.upp;
    const upper = (S.split - m.pivot[1]) * u, lower = (S.grip - S.split) * u;
    const boot = knee ? (m.h - S.ankle) * u * 0.8 : 0;
    const restY = y + upper + lower + boot;
    const tx = x + (target[0] - x) * amount, ty = restY + (target[1] - restY) * amount;
    const dx = tx - x, dy = ty - boot - y;
    const dist = clamp(Math.hypot(dx, dy), Math.abs(upper - lower) + 0.1, upper + lower - 0.05);
    const dir = Math.atan2(dy, dx);
    const bend = Math.acos(clamp((upper ** 2 + dist ** 2 - lower ** 2) / (2 * upper * dist), -1, 1));
    const ang = dir + (knee ? -bend : bend);
    const ex = x + Math.cos(ang) * upper, ey = y + Math.sin(ang) * upper;
    const hx = x + Math.cos(dir) * dist, hy = y + Math.sin(dir) * dist;
    const a = ang - Math.PI / 2, a2 = Math.atan2(hy - ey, hx - ex) - Math.PI / 2;
    const out = limbFK(g, n, x, y, a, a2 - a, foot);
    return [out[0], out[1] + boot];
  }

  /* ---------------- motion clips ----------------
     Keyframed like a hand-drawn cycle (contact → down → passing → up), interpolated with a cyclic
     Catmull-Rom spline; states cross-fade over 0.2 s. Leg keys: [p, thigh, knee, foot]. */
  function cyc(keys, p) {
    p = ((p % 1) + 1) % 1;
    const n = keys.length;
    let i = 0; while (i < n - 1 && keys[i + 1][0] <= p) i++;
    const k1 = keys[i], k2 = keys[(i + 1) % n], k0 = keys[(i - 1 + n) % n], k3 = keys[(i + 2) % n];
    const p2 = k2[0] + (i + 1 >= n ? 1 : 0);
    const s = (p - k1[0]) / (p2 - k1[0]);
    const out = [];
    for (let j = 1; j < k1.length; j++) {
      const v0 = k0[j], v1 = k1[j], v2 = k2[j], v3 = k3[j];
      out.push(0.5 * (2 * v1 + (-v0 + v2) * s + (2 * v0 - 5 * v1 + 4 * v2 - v3) * s * s + (-v0 + 3 * v1 - 3 * v2 + v3) * s * s * s));
    }
    return out;
  }
  // a long, brisk stride: the game moves people quickly, so short steps would turn into a scurry
  const WALK = [[0, -0.6, 0.05, -0.22], [0.1, -0.43, 0.32, 0], [0.25, -0.02, 0.1, 0], [0.4, 0.38, 0.12, 0.12],
    [0.52, 0.5, 0.6, 0.55], [0.64, 0.07, 1.15, 0.3], [0.76, -0.36, 0.95, 0.05], [0.88, -0.62, 0.25, -0.14]];
  const RUN = [[0, -0.66, 0.25, -0.1], [0.1, -0.42, 0.6, 0], [0.22, 0, 0.35, 0.05], [0.36, 0.5, 0.25, 0.3],
    [0.48, 0.64, 0.75, 0.65], [0.6, 0.2, 1.75, 0.5], [0.74, -0.45, 1.55, 0.1], [0.88, -0.74, 0.6, -0.1]];
  Art.WALK_THIGH = 0.5; Art.RUN_THIGH = 0.66;
  const io = (x) => Ease.inOutSine(clamp(x, 0, 1));
  const lerpA = (a, b, e) => a + (b - a) * e;

  /* returns [armF a,b, armB a,b, legF a,b,f, legB a,b,f, lean, nod, lift, breathe, packDY] */
  function clipPose(h, st, ph, t, K) {
    const p = ph / TAU;
    if (st === 'walk' || st === 'run') {
      const run = st === 'run', K2 = run ? RUN : WALK;
      const F = cyc(K2, p), B = cyc(K2, p + 0.5);
      const amp = run ? 0.82 : 0.42;
      const aF = amp * Math.cos(TAU * p), aB = -aF;
      const elbow = (aa, q) => run ? -1.35 + 0.18 * Math.sin(TAU * q) : -0.22 - 0.4 * Math.max(0, -Math.cos(TAU * (q - 0.06)));
      return [aF, elbow(aF, p), aB, elbow(aB, p + 0.5), F[0], F[1], F[2], B[0], B[1], B[2],
        run ? 0.17 : 0.045, (run ? 0.04 : 0.025) * Math.sin(2 * TAU * (p - 0.2)),
        run ? 1.6 * K * Math.max(0, Math.cos(2 * TAU * (p - 0.52))) : 0, 0, (run ? 1 : 0.6) * K * Math.sin(2 * TAU * (p - 0.28))];
    }
    if (st === 'work') {
      // hammer: slow wind-up (anticipation), fast strike, settle with a small bounce
      const u = (t * 1.6) % 1;
      let a, b, lean, lift = 0;
      if (u < 0.58) { const e = io(u / 0.58); a = lerpA(-0.85, -2.75, e); b = lerpA(-0.35, -1.45, e); lean = lerpA(0.1, -0.03, e); }
      else if (u < 0.7) { const e = Math.pow((u - 0.58) / 0.12, 2.2); a = lerpA(-2.75, -0.78, e); b = lerpA(-1.45, -0.08, e); lean = lerpA(-0.03, 0.15, e); }
      else { const e = Ease.outCubic((u - 0.7) / 0.3); a = lerpA(-0.78, -0.85, e) + Math.sin(e * Math.PI) * 0.06; b = lerpA(-0.08, -0.35, e); lean = lerpA(0.15, 0.1, e); lift = -1.1 * K * (1 - e); }
      return [a, b, -0.55, -1.0, -0.34, 0.45, 0, 0.3, 0.2, 0.05, lean, 0.06 + lean * 0.4, lift, 0, 0];
    }
    if (st === 'search') {
      const r = t * 8;
      return [-0.95 + 0.3 * Math.sin(r), -0.45 - 0.35 * Math.sin(r + 1), -0.7 + 0.3 * Math.sin(r + 2.6), -0.55 - 0.25 * Math.sin(r + 3.4),
        -1.25, 2.1, -0.32, -0.12, 1.8, -0.32, 0.32, 0.18 + 0.03 * Math.sin(r * 0.5), 0, 0, 0];
    }
    if (st === 'climb') {
      const q = Math.sin(t * 7.5);
      return [-2.75 + 0.25 * q, -0.3 - 0.25 * Math.max(0, q), -2.5 - 0.25 * q, -0.35 - 0.25 * Math.max(0, -q),
        -0.95 + 0.45 * q, 1.3 - 0.4 * q, 0, -0.5 - 0.45 * q, 1.0 + 0.4 * q, 0, -0.04, -0.12, 0, 0, 0];
    }
    if (st === 'drive') {
      const w = Math.sin(t * 1.7) * 0.04;
      return [-0.78 + w, -0.6, -0.7 - w, -0.75, -1.38, 1.2, 0.1, -1.28, 1.25, 0.12, 0.02, 0.02 * Math.sin(t * 0.8), 0, Math.sin(t * 2) * 0.3 * K, 0];
    }
    if (st === 'sit') {
      const mug = h.hold === 'mug';
      return [mug ? -0.32 : 0.05, mug ? -1.95 : -1.4, 0.12, -1.35, -1.42, 1.35, 0, -1.32, 1.4, 0, 0.04, 0.03 * Math.sin(t * 0.9), 0, Math.sin(t * 2) * 0.35 * K, 0];
    }
    // idle / interact fallback: weight shift, breathing, arms swaying a touch
    const sway = Math.sin(t * 0.55 + (h.seed || 0));
    return [0.06 + 0.03 * Math.sin(t * 1.3), -0.14, -0.04 - 0.03 * Math.sin(t * 1.3 + 1), -0.12,
      -0.07 + 0.05 * sway, 0.07 + 0.05 * Math.max(0, sway), 0, 0.09 - 0.05 * sway, 0.05 + 0.05 * Math.max(0, -sway), 0,
      0.005, 0.015 * Math.sin(t * 0.7) + 0.01 * Math.sin(t * 1.9), 0, Math.sin(t * 2.1) * 0.4 * K, 0];
  }
  /* cross-fade between clips when the state changes */
  const HEAD_SINK = { woman: 1, man: 0, kid: 0 };   // rig units
  function blendPose(h, key, target, t) {
    const r = h._rig || (h._rig = { key, from: target, t0: -1, last: target });
    if (r.key !== key) { r.from = r.last; r.t0 = t; r.key = key; }
    const w = r.t0 < 0 ? 1 : io((t - r.t0) / 0.2);
    const out = w >= 1 ? target : target.map((v, i) => r.from[i] + (v - r.from[i]) * w);
    r.last = out;
    return out;
  }

  const ramp = (p, start, end) => Ease.inOutSine(clamp((p - start) / (end - start), 0, 1));
  const enterAndLeave = (p) => ramp(p, 0, 0.16) * (1 - ramp(p, 0.88, 1));

  function cabinPose(activity, k) {
    const p = clamp(activity.progress || 0, 0, 1);
    const amount = enterAndLeave(p);
    const { id } = activity;
    if (id === 'watch') {
      const seat = Art.BUS.bed.mattressY;
      return { id, seat, bed: true, amount: ramp(p, 0, 1), lean: -0.23,
        hand: [15, seat - 4], other: [10, seat - 5] };
    }
    if (id === 'sew') {
      const feed = Math.sin(p * TAU * 6);
      return { id, amount, seat: activity.table ? -17 : null, lean: 0.08,
        hand: [17 + feed * 1.8, -41], other: [22, -42 + feed] };
    }
    if (id === 'showCoat') {
      const lift = ramp(p, 0.09, 0.42);
      return { id, amount, lean: 0.04, hand: [17, -36 - 18 * lift], other: [11, -36 - 17 * lift] };
    }
    if (id === 'drink') {
      const sip = ramp(p, 0.13, 0.43) * (1 - ramp(p, 0.73, 0.92));
      return { id, amount, seat: activity.seat, lean: 0.04 - 0.12 * sip,
        sip, hand: [13, -36], other: [8, -29] };
    }
    if (id === 'read' || id === 'bedRead') {
      const phase = (p * 2.35 + 0.08) % 1;
      const page = ramp(phase, 0.54, 0.67) * (1 - ramp(phase, 0.67, 0.78));
      const bed = id === 'bedRead';
      const seat = bed ? Art.BUS.bed.mattressY : -17;
      const bookY = seat - (bed ? 6 : 12);
      return { id: 'read', amount, seat, bed, bookY, lean: 0.14, turn: page,
        hand: [18 - 6 * page, bookY - 2 - 7 * page], other: [14, bookY - 2] };
    }
    if (id === 'eat') {
      const phase = (p * 3.25 + 0.2) % 1;
      const bite = ramp(phase, 0.16, 0.43) * (1 - ramp(phase, 0.62, 0.89));
      const seat = activity.seat === undefined ? -17 : activity.seat;
      // between bites the spoon rests in the bowl: at table height when seated, chest height standing
      const seated = seat !== null && !activity.portable;
      return { id, amount, seat, portable: activity.portable,
        lean: 0.12 + 0.08 * bite, bite, hand: seated ? [12, -39] : [12, -45], other: seated ? [11, -31] : [15, -38], rest: seated ? -0.25 : 0.46 };
    }
    if (id === 'cook' || id === 'cookVeg') {
      const stir = p * TAU * 3.25;
      return { id: 'cook', amount, lean: 0.14, hand: [11 + Math.sin(stir) * 2.8, -55 + Math.cos(stir) * 2.2], other: [17, -46] };
    }
    if (id === 'purify') {
      const adjust = Math.sin(p * TAU * 2);
      return { id, amount, lean: 0.1, hand: [17, -51 + 2.4 * adjust], other: [12, -35] };
    }
    if (id === 'storage' || id === 'fridge') {
      const swing = ramp(p, 0.45, 0.82);
      return { id, amount, lean: 0.08, hand: [id === 'fridge' ? 13 - 5 * swing : 18 - 5 * swing, id === 'fridge' ? -35 : -48], other: [4, -29] };
    }
    if (id === 'wardrobe') {
      const swing = ramp(p, 0.22, 0.84);
      if (activity.take) {   // reach into the open wardrobe, unhook the clean set and pull it out
        const reachIn = ramp(p, 0.3, 0.55) * (1 - ramp(p, 0.62, 0.9));
        return { id, amount, lean: 0.05, hand: [9 + 8 * swing + 6 * reachIn, -57 + 6 * reachIn], other: [4, -29] };
      }
      return { id, amount, lean: 0.05, hand: [9 + 8 * swing, -57], other: [4, -29] };
    }
    if (id === 'drawer') {
      const pull = ramp(p, 0.42, 0.74);
      return { id, amount, crouch: 13 * k, lean: 0.31, hand: [27 - pull * 7, -15 + 7 * pull], other: [15, -23] };
    }
    if (id === 'toilet') {
      return { id, amount, seat: Art.BUS.toiletSeat.y, lean: 0.05, hand: [15, -27], other: [12, -27] };   // hands resting on the knees
    }
    if (id === 'cleanWaste') {
      return { id, amount, crouch: 11 * k, lean: 0.3, hand: [14 + Math.sin(p * Math.PI) * 5, -22], other: [12, -17] };
    }
    if (id === 'wash') {
      const rub = Math.sin(p * TAU * 4);
      return { id, amount, crouch: 5 * k, lean: 0.21, hand: [9 + rub * 4, -15], other: [11 - rub * 3, -17] };
    }
    if (id === 'dress' || id === 'hang') {
      const high = ramp(p, 0.1, 0.45);
      return { id, amount, lean: 0.06, hand: [14 + high * 3, -32 - high * 19], other: [12, -33 - high * 13] };
    }
    if (id === 'shower') {
      if (!activity.running) return { id, amount, lean: 0.07, hand: [12, -41], other: [9, -42] };
      const scrub = p * TAU * 3.1;
      return { id, amount: amount * ramp(p, 0.12, 0.3), lean: 0.08, hand: [(7 + 2.5 * Math.cos(scrub)) * k, (-52 + 2.4 * Math.sin(scrub)) * k], other: [6, -38] };
    }
    if (id === 'defend') {
      const recoil = ramp(p, 0.64, 0.72) * (1 - ramp(p, 0.72, 0.90));
      return { id, amount, lean: 0.13 - recoil * 0.09, hand: [16 - recoil * 3, -56], other: [12, -51] };
    }
    return null;
  }

  function drawBook(g, x, y, page) {
    g.save(); g.translate(x, y); g.rotate(-0.17);
    g.fillStyle = '#617f71'; g.strokeStyle = OUT; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-1, 2); g.lineTo(-9, -1); g.lineTo(-11, -10);
    g.quadraticCurveTo(-4, -11, 0, -7); g.quadraticCurveTo(5, -10, 11, -8);
    g.lineTo(7, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#f2e4c7';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-8, -3); g.lineTo(-10, -10);
    g.quadraticCurveTo(-4, -11, 0, -7); g.quadraticCurveTo(6, -10, 10, -8);
    g.lineTo(7, -2); g.closePath(); g.fill();
    g.strokeStyle = '#b69d77'; g.lineWidth = 0.55;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(0, 0);
    g.moveTo(-7, -7); g.lineTo(-2, -5); g.moveTo(-6, -5); g.lineTo(-2, -3);
    g.moveTo(2, -5); g.lineTo(7, -6); g.moveTo(2, -3); g.lineTo(6, -4); g.stroke();
    if (page > 0.03) {
      g.fillStyle = '#fff2d5';
      g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(5 - page * 8, -10 - page * 5, 9 - page * 13, -8 - page * 3);
      g.lineTo(7 - page * 13, -2 - page * 4); g.quadraticCurveTo(2, -4, 0, 0); g.closePath(); g.fill();
    }
    g.restore();
  }

  function drawUtensil(g, x, y, life) {
    const eating = life.id === 'eat';
    const angle = eating ? lerp(life.rest ?? 0.46, -2.84, life.bite) : -0.62;   // rest: dipped in the bowl
    g.save(); g.translate(x, y); g.rotate(angle);
    g.strokeStyle = eating ? '#efe6ce' : '#825e3b'; g.lineWidth = 1.45;
    g.beginPath(); g.moveTo(-2, 0); g.lineTo(7.2, 0); g.stroke();
    g.fillStyle = eating ? (life.bite > 0.18 ? '#d8a360' : '#d1cac0') : '#a5794c';
    g.beginPath(); g.ellipse(8.3, 0, 2.9, 1.7, 0, 0, TAU); g.fill();
    g.restore();
  }

  function drawBottle(g, x, y, sip) {
    g.save(); g.translate(x, y); g.rotate(-1.42 * sip);
    Art.fillRR(g, -1.6, -9, 3.2, 4.2, 0.6, '#acd1d3');
    g.beginPath(); Art.rr(g, -3.1, -5.7, 6.2, 12.8, 1.8);
    g.fillStyle = '#8bbbc4'; g.fill(); g.strokeStyle = '#3d656c'; g.lineWidth = 0.85; g.stroke();
    Art.fillRR(g, -2.9, -1.5, 5.8, 4.2, 0.5, '#e1e6cd');
    g.fillStyle = '#d4ebe5'; g.fillRect(-1.8, -4.2, 0.8, 2);
    g.restore();
  }

  function drawHeroRig(g, h, t) {
    RIG = cur.rig; rigMeta = cur.meta; PARTS = cur.parts;
    outfit = clothingStyle(h);
    const K = RIG.k;
    const st = h.state, ph = h.phase || 0;
    g.save();
    g.scale(h.dir < 0 ? -1 : 1, 1);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const walking = st === 'walk' || st === 'run';
    const life = h.lifeActivity && cabinPose(h.lifeActivity, K);
    const reach = h.reach;
    const rest = h.restBend > 0.02;
    const ik = !!(life || reach || rest);                 // poses driven by IK targets keep their own body offsets
    const sit = st === 'sit' || st === 'drive' || !!life?.seat;
    const seat = Art.BUS.driverSeat;
    const seatY = life?.seat ? lerp(RIG.hipY, life.seat, life.amount) : st === 'drive' ? seat.y - Art.driverBooster() : -9 * K;

    // FK clip, cross-faded between states
    const P = blendPose(h, sit ? 'sit:' + st : st, clipPose(h, st, ph, t, K), t);
    const [aF, bF, aB, bB, tF, kF, fF, tB, kB, fB, cLean, cNod, cLift, breathe, packDY] = P;

    let by, lean, crouch = 0;
    if (ik) {
      crouch = life?.crouch ? life.crouch * life.amount : life?.id === 'defend' ? 4 * life.amount
        : reach ? clamp(reach.y - RIG.shoulderY - 11, 0, -RIG.hipY * 0.62) * reach.amount : 0;
      by = sit ? seatY - RIG.hipY : crouch;
      // squatting folds the body forward over the knees
      const squat = reach ? clamp(crouch / (-RIG.hipY * 0.62), 0, 1) : 0;
      lean = life ? life.lean * life.amount : reach ? (0.15 + 0.22 * squat) * reach.amount : 0;
    } else if (sit) {
      by = seatY - RIG.hipY;
      lean = cLean;
    } else if (st === 'climb') {
      by = 0; lean = cLean;
    } else {
      // keep the lower foot planted: the hip sits exactly one leg-reach above the ground
      const reachF = legReach('legF', tF, kF, fF), reachB = legReach('legB', tB, kB, fB);
      by = -Math.max(reachF, reachB) - RIG.hipY - cLift;
      lean = cLean;
    }
    const sw = h.weapon ? swingPose(h) : null;
    if (sw) lean += sw.lean;
    h._by = by;

    // soft contact shadow (narrower while airborne)
    if (!sit && !h.noShadow) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.ellipse(1, 0, (12 - (cLift > 0 ? cLift : 0)) * K, 2.8, 0, 0, TAU); g.fill();
    }
    const hipY = RIG.hipY + by;
    g.save();
    g.translate(0, hipY); g.rotate(lean); g.translate(0, -hipY);
    const chest = ik ? 0 : -breathe;                        // breathing lifts shoulders and head, not the hips
    const shY = RIG.shoulderY + by + chest * 0.6;
    const local = (x, y) => {
      const dy = y - hipY;
      return [Math.cos(lean) * x + Math.sin(lean) * dy, -Math.sin(lean) * x + Math.cos(lean) * dy + hipY];
    };
    // back arm
    let swingHand = null;
    if (sw) {
      const [hx, hy, a2] = fkHand('armF', RIG.armX.f, shY, sw.a, sw.b);
      swingHand = [hx, hy, a2 + Math.PI / 2 + sw.twist];   // bat angle: along the forearm plus the wrist twist
    }
    if (life) {
      const at = bendLimb(g, 'armB', RIG.armX.b, shY, local(...life.other), life.amount);
      if (life.portable && life.id === 'eat' && life.amount > 0.12) {
        Art.fillRR(g, at[0] - 3, at[1] - 4.5, 9, 7.5, 2, '#a5b9a4');
        Art.fillRR(g, at[0] - 3.3, at[1] - 5.2, 9.6, 2.1, 0.9, '#c79b64');
      }
    }
    else if (sw && sw.inHand) {
      // second hand just below the first on the handle
      const back = 0.07 * Art.heroHeight();
      bendLimb(g, 'armB', RIG.armX.b, shY, [swingHand[0] - Math.cos(swingHand[2]) * back, swingHand[1] - Math.sin(swingHand[2]) * back], 1);
    } else limbFK(g, 'armB', RIG.armX.b, shY, aB, bB);
    // legs
    if (life?.seat) {
      const watching = life.id === 'watch';
      const footY = watching ? lerp(-2.6 * K, life.seat - 3, life.amount) : life.bed ? lerp(-2.6 * K, life.seat + 23, life.amount)
        : life.id === 'toilet' ? lerp(-2.6 * K, Art.BUS.toiletSeat.footY, life.amount) : -2.6 * K;
      // toilet: thighs level along the seat, shins straight down, feet flat on the floor in front of the bowl
      const toilet = life.id === 'toilet';
      bendLimb(g, 'legB', RIG.legX.b, hipY, local(lerp(-3, watching ? -RIG.hipY * 0.88 : toilet ? 11 : 8, life.amount), footY), 1, true);
      bendLimb(g, 'legF', RIG.legX.f, hipY, local(lerp(4, watching ? -RIG.hipY * 1.05 : toilet ? 14 : 12, life.amount), footY), 1, true);
    } else if (rest) {
      bendLimb(g, 'legB', RIG.legX.b, hipY, [5 * K, hipY * 0.28], h.restBend, true);
      bendLimb(g, 'legF', RIG.legX.f, hipY, [9 * K, hipY * 0.22], h.restBend, true);
    } else if (life?.id === 'defend') {
      bendLimb(g, 'legB', RIG.legX.b, hipY, local(-3 - 3 * life.amount, -2.6 * K), 1, true, -lean);
      bendLimb(g, 'legF', RIG.legX.f, hipY, local(4 + 4 * life.amount, -2.6 * K), 1, true, -lean);
    } else if ((reach || life?.crouch) && crouch > 0.7) {
      // a real squat: the front foot steps out so the knee juts forward past the coat, the back foot stays
      // under the hips. Both boots sit flat on the floor and point the way the body faces (the torso's lean
      // is undone on the feet, otherwise they tilt and splay)
      const k = clamp(crouch / (-RIG.hipY * 0.62), 0, 1);
      bendLimb(g, 'legB', RIG.legX.b, hipY, local(-(2 + 5 * k) * K, -2.6 * K), 1, true, -lean);
      bendLimb(g, 'legF', RIG.legX.f, hipY, local((5 + 8 * k) * K, -2.6 * K), 1, true, -lean);
    } else if (ik) {
      limbFK(g, 'legB', RIG.legX.b, hipY, 0.06, 0.05, 0);
      limbFK(g, 'legF', RIG.legX.f, hipY, -0.05, 0.05, 0);
    } else {
      limbFK(g, 'legB', RIG.legX.b, hipY, tB, kB, fB);
      limbFK(g, 'legF', RIG.legX.f, hipY, tF, kF, fF);
    }
    if (h.weapon && WEAPONS[h.weapon]?.back && h.pack !== false && !sit && !(sw && sw.inHand)) {
      // stuck in the backpack, handle down inside it, the barrel sticking up and back past the shoulder
      drawWeapon(g, h.weapon, RIG.pack[0] + 2 * K, RIG.pack[1] + by + chest * 0.5 + packDY + 6 * K, -2.0 - lean * 0.35 + packDY * 0.02);
    }
    // head: drawn before the torso so the scarf wraps over the neck; it trails the body a little
    // the head picture is cut flat under the chin: sink it a little into the scarf so the cut hides behind it
    const headY = RIG.neckY + by + chest + (HEAD_SINK[cur?.id] ?? 0);
    const nod = life ? (life.id === 'watch' ? 0.09 : life.id === 'drink' ? -0.16 * life.sip : life.id === 'defend' ? -0.21 : life.bed ? 0.18 : 0.12) * life.amount
      : reach ? clamp((reach.y - headY - 12) * 0.009, -0.1, 0.23) * reach.amount
      : cNod;
    part(g, 'head', 1, headY, nod);
    // blink / smile on the illustrated face
    const blink = h.closedEyes || Math.sin(t * 0.9 + (h.seed || 0)) > 0.985;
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
    // torso breathes from the hem
    const hem = RIG.hemY + by;
    g.save(); g.translate(0, hem); g.scale(1, 1 + (ik ? 0 : -chest * 0.012 / K)); g.translate(0, -hem);
    part(g, 'torso', 0, hem, 0);
    g.restore();
    if (h.pack !== false && !sit) {
      // the backpack lags the bounce and swings against the lean
      const full = clamp(h.bag || 0, 0, 1);
      part(g, 'pack', RIG.pack[0] - full * 1.2, RIG.pack[1] + by + chest * 0.5 + packDY, -lean * 0.35 + packDY * 0.02, 1 + full * 0.14, 1 + full * 0.1);
    }
    if (h.blanket) {
      if (RIG === KID_RIG) drawBlanket(g, by);
      else {
        // the throw was drawn for the seated kid (top -34, hem +10): stretch it from this hero's neck to the seat
        const top = RIG.neckY + by + 1.5 * K, bot = 10 * K;
        g.save(); g.translate(0, top); g.scale(K, (bot - top) / 44); g.translate(0, 34); drawBlanket(g, 13); g.restore();
      }
    }
    let hand;
    if (life) {
      if (life.id === 'read' && life.amount > 0.1) {
        g.save(); g.globalAlpha *= life.amount;
        drawBook(g, ...local(18, life.bookY), life.turn);
        g.restore();
      }
      const target = local(...life.hand);
      if (life.id === 'eat' || life.id === 'drink') {
        const sipping = life.id === 'drink', lift = sipping ? life.sip : life.bite;
        const eye = RIG.eye || [8 * K, -9 * K];
        const faceX = eye[0] + 2.3 * K, faceY = eye[1] + 4.2 * K;
        const lipX = 1 + Math.cos(nod) * faceX - Math.sin(nod) * faceY;
        const lipY = headY + Math.sin(nod) * faceX + Math.cos(nod) * faceY;
        // the spoon's bowl ends at the hand + 8 units along it: aim it at the mouth, below the nose, not the eye
        target[0] = lerp(target[0], lipX + (sipping ? 8.8 : 7.4), lift);
        target[1] = lerp(target[1], lipY + (sipping ? 1.4 : 2.5 + 3.4 * K), lift);
      }
      const at = bendLimb(g, 'armF', RIG.armX.f, shY, target, life.amount);
      if (life.id === 'drink' && life.amount > 0.08) drawBottle(g, ...at, life.sip);
      if (life.id === 'showCoat' && life.amount > 0.08) Art.drawGarment(g, ...at, 'quilt', Art.garmentScale());
      if ((life.id === 'eat' || life.id === 'cook') && life.amount > 0.1) {
        g.save(); g.globalAlpha *= life.amount;
        drawUtensil(g, ...at, life);
        g.restore();
      }
      if ((life.id === 'dress' || life.id === 'hang') && life.amount > 0.2) {
        Art.drawGarment(g, at[0], at[1], h.lifeActivity.garment, Art.garmentScale());
      }
      hand = [at[0], at[1], -1.2];
    } else if (reach) {
      const at = bendLimb(g, 'armF', RIG.armX.f, shY, local(reach.x, reach.y), reach.amount);
      hand = [at[0], at[1], -1.2];
    } else if (sw) {
      if (sw.inHand) h._tip = drawWeapon(g, h.weapon, swingHand[0], swingHand[1], swingHand[2]);   // under the fist
      hand = limbFK(g, 'armF', RIG.armX.f, shY, sw.a, sw.b);
    } else {
      hand = limbFK(g, 'armF', RIG.armX.f, shY, aF, bF);
    }
    drawHeld(g, h, st, hand[0], hand[1], hand[2], t);
    g.restore();
    g.restore();
  }

  /* ---------------- weapons ----------------
     Side-view sprites drawn by Codex (art/prompts/weapons), handle on the left, tip pointing +x.
     grip = where the fist closes (fractions of the sprite), len = full length in hero heights. */
  const WEAPONS = {
    bat: { grip: [0.13, 0.5], len: 0.52, back: true },
    pistol: { grip: [0.21, 0.6], len: 0.2, tip: [1, 0.26], ranged: true },
    crossbow: { grip: [0.1, 0.78], len: 0.34, tip: [0.97, 0.47], ranged: true },
    smg: { grip: [0.34, 0.66], len: 0.38, tip: [0.99, 0.27], ranged: true },
  };
  for (const id in WEAPONS) { const img = new Image(); img.src = `assets/weapons/${id}.webp`; WEAPONS[id].img = img; }
  const weaponReady = (id) => !!(WEAPONS[id] && WEAPONS[id].img.complete && WEAPONS[id].img.naturalWidth);
  Art.weaponReady = weaponReady;
  Art.weaponRanged = (id) => !!WEAPONS[id]?.ranged;
  function drawWeapon(g, id, x, y, ang) {
    if (!weaponReady(id)) return;
    const W = WEAPONS[id], img = W.img, L = W.len * Art.heroHeight(), H = L * img.naturalHeight / img.naturalWidth;
    g.save(); g.translate(x, y); g.rotate(ang);
    g.drawImage(img, -W.grip[0] * L, -W.grip[1] * H, L, H);
    // muzzle / tip in canvas pixels, for flashes and tracers
    const t = W.tip || [1, 0.5];
    const p = g.getTransform().transformPoint(new DOMPoint((t[0] - W.grip[0]) * L, (t[1] - W.grip[1]) * H));
    g.restore();
    return [p.x, p.y];
  }
  /* bat swing, keyed on progress: [p, upper arm, elbow, extra lean, bat twist from the forearm].
     Arm angles use the limb convention (0 = hanging, growing = swinging back, up, then forward).
     The hand reaches over the shoulder for the bat on the back, winds up, strikes level, follows
     through and settles into a low guard; SHEATH puts it back the same way. */
  const SWING = [
    [0.00, 0.10, -0.15, 0.00, -0.9],
    [0.18, 2.30, -1.90, -0.04, 2.2],
    [0.40, 2.62, -1.40, -0.12, 1.9],
    [0.55, 4.65, -0.15, 0.12, 0.25],
    [0.72, 5.35, -0.40, 0.09, -0.2],
    [1.00, 6.05, -1.25, 0.02, -1.0],
  ];
  const SHEATH = [
    [0.00, 6.05, -1.25, 0.02, -1.0],
    [0.55, 8.58, -1.90, -0.04, 2.2],
    [1.00, 6.38, -0.15, 0.00, -0.9],
  ];
  /* pistol: raise to aim, fire at 0.42 (kick up), settle, lower */
  const SHOOT = [
    [0.00, 0.10, -0.15, 0.00, 0],
    [0.30, -1.50, -0.05, -0.02, 0],
    [0.42, -1.50, -0.05, -0.02, 0],
    [0.50, -1.70, -0.15, -0.05, -0.08],
    [0.75, -1.50, -0.05, -0.02, 0],
    [1.00, 0.10, -0.15, 0.00, 0],
  ];
  const GRAB = 0.18, STOW = 0.55;                          // where the bat changes between back and hand
  function swingPose(h) {
    const gun = !!WEAPONS[h.weapon]?.ranged;
    const keys = h.sheath != null && !gun ? SHEATH : h.attack != null ? (gun ? SHOOT : SWING) : null;
    if (!keys) return null;
    const p = clamp(h.sheath != null && !gun ? h.sheath : h.attack, 0, 1);
    let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= p) i++;
    const k0 = keys[i], k1 = keys[i + 1], e = Ease.inOutSine(clamp((p - k0[0]) / (k1[0] - k0[0]), 0, 1));
    const v = (j) => lerp(k0[j], k1[j], e);
    const inHand = gun ? p > 0.08 && p < 0.95 : h.sheath != null ? p < STOW : p >= GRAB;
    return { a: v(1), b: v(2), lean: v(3), twist: v(4), inHand };
  }
  /* where the front hand ends up for upper-arm angle a and elbow bend b (same maths as limbFK) */
  function fkHand(n, x, y, a, b) {
    const S = segments(cur, n), m = rigMeta[n], u = RIG.upp;
    const U = (S.split - m.pivot[1]) * u, L = (S.grip - S.split) * u;
    const ex = x - Math.sin(a) * U, ey = y + Math.cos(a) * U;
    return [ex - Math.sin(a + b) * L, ey + Math.cos(a + b) * L, a + b];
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
    } else if (typeof h.hold === 'string' && h.hold.startsWith('clothes:')) {
      Art.drawFolded(g, ax + 4, ay + 2, h.hold.slice(8));   // the clean change, folded over the forearm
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

  Art.bedRestAmount = function (h) {
    if (h.state === 'sleep') return clamp(h.sleepProgress ?? 1, 0, 1);
    if (h.lifeActivity?.id !== 'rest') return 0;
    const p = h.lifeActivity.progress ?? 0;
    return ramp(p, 0, 0.23) * (1 - ramp(p, 0.80, 1));
  };

  function drawRestingHero(g, h, t, draw) {
    const lay = Art.bedRestAmount(h);
    const bed = Art.BUS.bed;
    const rig = cur?.ready ? cur.rig : KID_RIG;
    const head = cur?.ready ? cur.meta.head : null;
    const headLength = head ? head.h * rig.upp : 29;
    const headWidth = head ? head.w * rig.upp : 24;
    // A quarter turn swaps the head's upright axes. Align its center to the pillow for each rig.
    const headCenter = head ? rig.neckY + (head.h / 2 - head.pivot[1]) * rig.upp : -56;
    const headCross = head ? 1 + (head.w / 2 - head.pivot[0]) * rig.upp : 1;
    const feetX = bed.pillowX - headCenter;
    const feetY = bed.pillowY - Math.min(13, headWidth / 2) + 5 + headCross;
    const x = h.x ?? Art.BUS.slots.bed + 6, y = h.y ?? 0;
    const hipY = rig.hipY;
    const lift = Math.sin(Math.PI * lay) * 5;
    const start = bed.pillowX + headLength * 0.40;
    const tuck = ramp(lay, 0.87, 1);
    g.save();
    if (tuck > 0 && !h.coverStyle) {   // the bus bed tucks the body under its quilt; another bed (coverStyle) shows the whole body under its own blanket
      const edge = lerp(bed.footX + 12, start + 5, tuck);
      g.beginPath();
      g.rect(bed.pillowX - 32 - x, bed.mattressY - 52 - y, edge - bed.pillowX + 32, 76);
      g.clip();
    }
    g.translate(lerp(0, feetX - x + hipY, lay), lerp(hipY, feetY - y, lay) - lift);
    g.rotate(-Math.PI / 2 * lay);
    g.translate(0, -hipY);
    draw(g, { ...h, dir: 1, lifeActivity: null, pack: false, noShadow: lay > 0.1, restBend: Math.sin(Math.PI * lay) ** 2,
      hold: null, blanket: false, state: 'idle', closedEyes: lay > 0.85 }, t);
    g.restore();

    const cover = ramp(lay, 0.62, 1);
    if (cover <= 0) return;
    const style = h.coverStyle || Art.BED_STYLE;   // the cave passes its straw quilt / grey wool blanket colours
    // another bed (h.coverStyle) may be longer than the bus bunk and thinner-blanketed: cover to the feet, its own top/hem
    const length = (h.coverStyle ? feetX + 9 : Math.min(bed.footX, feetX + 7)) - start;
    const top = bed.mattressY + (style.top ?? -16);
    const hem = bed.mattressY + (style.hem ?? 13);
    const rise = (YW.Scene?.reduceMotion ? 0 : (1 + Math.sin(t * 2.05)) * 0.45) * cover;
    g.save();
    g.globalAlpha *= cover;
    g.translate(start - x, -y);
    g.beginPath();
    g.moveTo(0, top + 7);
    g.bezierCurveTo(4, top - 3 - rise, 13, top - 4 - rise, length * 0.45, top + 2);
    g.bezierCurveTo(length * 0.68, top + 1, length * 0.79, top + 5, length - 3, top + 6);
    g.quadraticCurveTo(length + 3, top + 15, length, hem - 2);
    g.quadraticCurveTo(length * 0.83, hem + 1, length * 0.67, hem - 2);
    g.quadraticCurveTo(length * 0.43, hem - 5, 9, hem - 1);
    g.quadraticCurveTo(-3, hem - 4, 0, top + 7);
    g.closePath();
    g.fillStyle = Art.vgrad(g, top - 3, hem, style.quilt, style.quiltShade);
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.25;
    g.stroke();
    g.clip();
    g.fillStyle = style.rose;
    for (let x = 3; x < length; x += 16) g.fillRect(x, top - 4, 4, hem - top + 5);
    g.fillStyle = style.blue;
    for (let y = top + 5; y < hem; y += 10) g.fillRect(-2, y, length + 4, 2.5);
    g.restore();
  }

  Art.drawHero = function (g, h, t) {
    const pose = h.lifeActivity;
    // Behind the closed curtain the wet-room renderer draws the soft figure instead (undressing, washing, dressing).
    if (pose?.id === 'shower' && pose.progress >= 0.11 && pose.progress < CLOTHES.shower.dressed) return;
    const draw = cur?.ready ? drawHeroRig : drawHeroVector;
    if (h.state === 'sleep' || h.lifeActivity?.id === 'rest') return drawRestingHero(g, h, t, draw);
    if (!cur?.ready && h.lifeActivity) {
      const life = cabinPose(h.lifeActivity, 1);
      if (life) {
        let [x, y] = life.hand;
        if (life.id === 'drink' || life.id === 'eat') {
          const lift = life.sip || life.bite || 0;
          x = lerp(x, 16, lift); y = lerp(y, life.seat ? -38 : -49, lift);
        }
        const seatLift = life.bed ? (life.seat + 17) * life.amount : 0;
        const reach = { x, y: y - seatLift, amount: life.amount };
        g.save(); g.translate(0, seatLift);
        draw(g, { ...h, state: life.seat ? 'sit' : h.state, reach }, t);
        g.save(); g.scale(h.dir < 0 ? -1 : 1, 1); g.globalAlpha *= life.amount;
        if (life.id === 'drink') drawBottle(g, x, y, life.sip);
        if (life.id === 'showCoat') Art.drawGarment(g, x, y, 'quilt', 0.8);
        if (life.id === 'read') drawBook(g, 18, life.bookY - seatLift, life.turn);
        if (life.id === 'eat' || life.id === 'cook') drawUtensil(g, x, y, life);
        g.restore();
        g.restore();
        return;
      }
    }
    draw(g, h, t);
  };

  /* original vector hero: fallback while the illustrated parts load */
  function drawHeroVector(g, h, t) {
    const st = h.state;
    const style = clothingStyle(h);
    const ph = h.phase || 0;
    g.save();
    g.scale(h.dir < 0 ? -1 : 1, 1);
    const walking = st === 'walk' || st === 'run';
    const swing = walking ? Math.sin(ph) : 0;
    const bob = walking ? -Math.abs(Math.cos(ph)) * (st === 'run' ? 3 : 2) : st === 'idle' ? Math.sin(t * 2.2) * 0.6 : 0;
    const sit = st === 'sit' || st === 'drive';
    const crouch = st === 'search' ? 6 : st === 'work' ? 3 : 0;
    const seat = Art.BUS.driverSeat;
    const by = (h.reach ? clamp(h.reach.y + 25, 0, 20) * h.reach.amount : st === 'drive' ? seat.y - seat.booster + 23 : sit ? 14 : crouch) + bob;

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
      const fold = h.restBend || 0;
      const [bx1, by1] = limb(g, -3, -18 + by, 14 - crouch * 0.4, -la + fold * 0.47, 6.5, P.pants);
      g.fillStyle = P.boots; g.beginPath(); Art.rr(g, bx1 - 4, by1 - 3, 10, 5, 2); g.fill();
      const [fx1, fy1] = limb(g, 3, -18 + by, 14 - crouch * 0.4, la + fold * 0.63, 6.5, P.pants);
      g.fillStyle = P.boots; g.beginPath(); Art.rr(g, fx1 - 4, fy1 - 3, 10, 5, 2); g.fill();
    }
    // back arm
    const armSwing = walking ? -swing * 0.7 : 0;
    limb(g, -5, -36 + by, 13, Math.PI * 0 + armSwing + (st === 'search' ? 0.6 : 0), 5.5, style?.shade || P.jacketDk);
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
    g.fillStyle = Art.vgrad(g, -42 + by, -15 + by, style?.color || '#f6ecd6', style?.shade || P.jacket); g.fill();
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
    const blink = h.closedEyes || Math.sin(t * 0.9 + (h.seed || 0)) > 0.985 ? 0.2 : 1;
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
    const [ax, ay] = h.reach
      ? limb(g, 4, -36 + by, Math.min(19, Math.hypot(h.reach.x - 4, h.reach.y + 36 - by)),
        Math.atan2(h.reach.x - 4, h.reach.y + 36 - by), 5.5, style?.color || P.jacket)
      : limb(g, 4, -36 + by, 13, -fa, 5.5, style?.color || P.jacket);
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
    } else if (typeof h.hold === 'string' && h.hold.startsWith('clothes:')) {
      Art.drawFolded(g, ax + 4, ay + 2, h.hold.slice(8));   // the clean change, folded over the forearm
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
    const names = NAMES.filter((n) => n !== 'pack').concat(...['armF', 'armB', 'legF', 'legB'].filter((n) => m[n] && m[n].seg).map((n) => [n + '_u', n + '_l']));
    let left = names.length;
    const parts = {};
    for (const n of names) {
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
  // special kinds (the brute) only appear where the game asks for them, never in the ordinary horde
  const SPECIAL = ['brute'];
  Art.zombieKinds = (all) => ZIDS.filter((id) => all || !SPECIAL.includes(id));
  Art.hasZombie = (id) => ZIDS.includes(id);

  function zpart(g, Z, P, n, x, y, rot) {
    const m = Z.meta[n], u = Z.rig.upp;
    g.save(); g.translate(x, y); if (rot) g.rotate(rot);
    g.drawImage(P[n], -m.pivot[0] * u, -m.pivot[1] * u, m.w * u, m.h * u);
    g.restore();
  }
  /* shamble: stiff front leg, the back foot drags on its toes; arms reach with almost straight elbows */
  const ZWALK = [[0, -0.4, 0.05, -0.05], [0.15, -0.26, 0.22, 0], [0.35, 0.04, 0.1, 0], [0.5, 0.26, 0.22, 0.3],
    [0.65, 0.3, 0.55, 0.6], [0.8, 0.02, 0.5, 0.45], [0.92, -0.3, 0.22, 0.1]];
  function drawZombieRig(g, Z, z, t, glow) {
    const R = Z.rig, K = R.k, shade = z.shade || 0, P = Z.shades[shade];
    const H = (Z.hosts || (Z.hosts = []))[shade] || (Z.hosts[shade] = { id: Z.id + shade, meta: Z.meta, parts: P });
    const ph = t * z.speed * 0.5 + z.phase, p = ph / TAU;
    g.save();
    g.scale(z.scale, z.scale);
    const F = cyc(ZWALK, p), B = cyc(ZWALK, p + 0.5);
    B[0] *= 0.8;                                            // the bad leg takes a shorter step
    const lean = 0.22 + Math.sin(TAU * p * 2) * 0.03 + (z.lean || 0);
    const by = -Math.max(legReachC(H, R, 'legF', F[0], F[1], F[2]), legReachC(H, R, 'legB', B[0], B[1], B[2])) - R.hipY;
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(2, 0, 13 * K, 2.6, 0, 0, TAU); g.fill();
    const hipY = R.hipY + by;
    const lurch = Math.sin(TAU * (p - 0.15)) * 0.06;       // the torso rolls over the planted leg
    g.save();
    g.translate(0, hipY); g.rotate(lean + lurch); g.translate(0, -hipY);
    const shY = R.shoulderY + by;
    const fa = -1.38 + Math.sin(ph * 0.9) * 0.12 + (z.reach || 0);
    const ba = -1.18 + Math.sin(ph * 0.9 + 1.3) * 0.14;
    limbFKc(g, H, R, 'armB', R.armX.b, shY, ba, -0.3 + Math.sin(ph * 0.9 + 2) * 0.1);
    limbFKc(g, H, R, 'legB', R.legX.b, hipY, B[0], B[1], B[2]);
    limbFKc(g, H, R, 'legF', R.legX.f, hipY, F[0], F[1], F[2]);
    // the head lolls and lags behind the lurch
    const headY = R.neckY + by;
    const droop = 0.24 + Math.sin(TAU * (p - 0.3)) * 0.09 + Math.sin(t * 1.3 + z.phase) * 0.04 + (z.tilt || 0);
    zpart(g, Z, P, 'head', 1, headY, droop);
    if (glow > 0.05 && z.eye && Z.rig.eye) {
      g.save(); g.translate(1, headY); g.rotate(droop);
      g.fillStyle = `rgba(220,240,140,${glow * 0.9})`;
      g.shadowColor = 'rgba(220,240,140,0.9)'; g.shadowBlur = 4;
      g.beginPath(); g.arc(Z.rig.eye[0], Z.rig.eye[1], 0.9, 0, TAU); g.fill();
      g.restore();
    }
    zpart(g, Z, P, 'torso', 0, R.hemY + by, 0);
    limbFKc(g, H, R, 'armF', R.armX.f, shY, fa, -0.12 + Math.sin(ph * 0.9 + 0.6) * 0.1);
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
    const r = U.rng(seed || 3), kinds = Art.zombieKinds();
    const cols = [P.zombie, P.zombieHi, P.zombieDk, '#30363c', '#262b31'];
    return Array.from({ length: n }, (_, i) => ({
      dx: -r() * 420 - (i % 5) * 8,
      dy: r() * 26 - 6,
      scale: 0.85 + r() * 0.35,
      speed: 4.5 + r() * 2.5,
      phase: r() * TAU,
      col: cols[i % cols.length],
      eye: r() < 0.6 ? 1 : 0,
      kind: kinds.length ? kinds[(i + Math.floor(r() * 3)) % kinds.length] : null,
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
