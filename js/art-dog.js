/* 余温公路 — 豆包, the companion dog (chapter 3). A small cut-out rig built from the Codex sheet
   art/raw/companion_dog.png (pieces in assets/dog/). Origin = between the paws on the ground, facing right.
   States: sit, walk, run, lie, cower, sniff. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, Art = YW.Art;
  const { clamp, lerp } = U;

  /* RIG: piece pivots in each piece's own pixels, and where they attach on the body, in body pixels.
     Measured against the assembled dog on the sheet; HEIGHT = standing height in sheet pixels. */
  const RIG = (Art.DOG_RIG = { height: 289.5, stand: 141.0,
    body: { pivot: [110.5, 61.0] },
    head: { pivot: [60.0, 107.5], at: [89.0, -41.0] },
    legF: { pivot: [33.0, 20.0], at: [64.0, -8.5], far: [76.0, -10.5] },
    legB: { pivot: [42.5, 20.0], at: [-75.0, -10.0], far: [-63.0, -12.0] },
    tail: { pivot: [75.0, 112.5], at: [-91.0, -26.0] } });
  const parts = {};
  for (const id of ['head', 'body', 'legF', 'legB', 'tail', 'bed']) {
    const img = new Image(); img.src = `assets/dog/${id}.webp`; parts[id] = img;
  }
  const ready = () => ['head', 'body', 'legF', 'legB', 'tail'].every((id) => parts[id].complete && parts[id].naturalWidth);
  Art.dogHeight = () => Art.heroHeight() * 0.42;

  function piece(g, id, x, y, ang, dark, fold = 1) {
    const img = parts[id], R = RIG[id];
    g.save(); g.translate(x, y); if (ang) g.rotate(ang);
    if (fold !== 1) g.scale(1, fold);   // a folded leg: shorter along its length
    if (dark) g.filter = 'brightness(0.72)';
    g.drawImage(img, -R.pivot[0], -R.pivot[1]);
    g.restore();
  }

  /* pose: leg swings, body pitch/drop, head and tail angles, by state and time */
  function pose(d, t) {
    const p = d.phase || 0;
    const P = { fn: 0, ff: 0, bn: 0, bf: 0, pitch: 0, drop: 0, head: 0, tail: 0, bob: 0, fold: 1 };
    const wag = Math.sin(t * 13);
    switch (d.state) {
      case 'walk': case 'run': {
        const a = d.state === 'run' ? 0.62 : 0.4;
        P.fn = Math.sin(p) * a; P.ff = -Math.sin(p) * a;
        P.bn = -Math.sin(p + 0.6) * a; P.bf = Math.sin(p + 0.6) * a;
        P.bob = -Math.abs(Math.sin(p)) * (d.state === 'run' ? 10 : 5);
        P.pitch = d.state === 'run' ? Math.sin(p * 2) * 0.05 : 0;
        P.head = d.state === 'run' ? 0.08 : Math.sin(p * 2) * 0.03;
        P.tail = -0.15 + wag * 0.25;
        break;
      }
      case 'sniff':
        P.head = 0.75 + Math.sin(t * 9) * 0.06; P.pitch = 0.12; P.tail = wag * 0.4;
        P.fn = 0.1; P.ff = -0.1;
        break;
      case 'lie':
        // belly down, front paws forward, head resting; slow breathing
        P.drop = 0.62; P.fn = -1.2; P.ff = -1.1; P.bn = -1.4; P.bf = -1.3;
        P.head = 0.22 + Math.sin(t * 1.6) * 0.02; P.tail = 0.9; P.bob = Math.sin(t * 1.6) * 1.5;
        break;
      case 'cower':
        // crouched low, head down, tail tucked, trembling
        P.drop = 0.56; P.fn = -1.15; P.ff = -1.05; P.bn = -1.3; P.bf = -1.2; P.pitch = 0.04;
        P.head = 0.5; P.tail = 1.4; P.bob = Math.sin(t * 40) * 1.2;
        break;
      default:   // sit: rear down, front legs straight, tail sweeping the floor
        // the hind legs fold under the haunch: tucked forward and shortened, paws flat just ahead of the rump
        P.pitch = -0.62; P.drop = 0.32; P.bn = -1.2; P.bf = -1.1; P.fold = 0.5; P.fn = 0.62; P.ff = 0.56;
        P.head = -0.1 + Math.sin(t * 2.1) * 0.03; P.tail = 0.6 + wag * 0.3;
    }
    return P;
  }

  Art.drawDog = function (g, d, t) {
    if (!ready()) return;
    const P = pose(d, t);
    const k = Art.dogHeight() / RIG.height;
    g.save();
    if (d.dir < 0) g.scale(-1, 1);
    g.scale(k, k);
    // soft contact shadow
    g.fillStyle = 'rgba(20,16,12,0.22)';
    g.beginPath(); g.ellipse(0, 0, RIG.height * 0.5, RIG.height * 0.06, 0, 0, Math.PI * 2); g.fill();
    const hy = -RIG.stand * (1 - P.drop) + P.bob;
    g.translate(0, hy);
    g.rotate(P.pitch);
    const L = RIG.legF, B = RIG.legB, H = RIG.head, T = RIG.tail;
    piece(g, 'legF', L.far[0], L.far[1], P.ff, true);
    piece(g, 'legB', B.far[0], B.far[1], P.bf, true, P.fold);
    piece(g, 'tail', T.at[0], T.at[1], P.tail);
    piece(g, 'body', 0, 0, 0);
    piece(g, 'legB', B.at[0], B.at[1], P.bn, false, P.fold);
    piece(g, 'legF', L.at[0], L.at[1], P.fn);
    // the head stays level-ish while the body pitches
    piece(g, 'head', H.at[0], H.at[1], P.head - P.pitch * 0.6);
    g.restore();
  };

  /* 豆包的小窝 (paid): the Codex bed sprite, sitting on the ground behind the parked bus */
  Art.drawDogBed = function (g, x, y) {
    const img = parts.bed;
    if (!img.complete || !img.naturalWidth) return;
    const w = Art.dogHeight() * 1.9, h = w * img.naturalHeight / img.naturalWidth;
    g.drawImage(img, x - w / 2, y - h * 0.92, w, h);
  };
})();
