/* Tap-to-counter encounters on the road and outside camp. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Scene: S, Game: G, Art, UI, U, DATA: D } = YW;
  const JUMP = 2.8, LAND = 4;
  const { clamp, lerp } = U;
  let target = null, fall = null;

  function start(outdoor = false, direction = 'rear') {
    const kinds = Art.zombieKinds();
    target = {
      outdoor, direction, age: 0, targeted: false,
      actor: { kind: kinds[(G.state().day - 1) % kinds.length], scale: 1.13, speed: 12, phase: 0.65, shade: 0, eye: 1 },
    };
    YW.Audio.sfx('alert');
    if (!outdoor && G.dogHelps?.()) {
      YW.Audio.sfx('bark');
      UI.toast(`豆包冲着${D.BOW_MOUNTS[direction].side}狂叫<small>有僵尸要扑上来了。</small>`, 'dog', 2.2, 'warn');
    }
  }

  function position(z) {
    const { age } = z;
    if (z.outdoor) return [S.bus.x + lerp(352, 264, clamp(age / 7, 0, 1)), Art.W.WALK];
    if (z.direction === 'left' || z.direction === 'right') {
      const t = clamp(age / LAND, 0, 1);
      const [x, y] = Art.sideApproach(z.direction, t);
      return [S.bus.x + x, y - Math.sin(clamp((t - 0.7) / 0.3, 0, 1) * Math.PI) * 18];
    }
    const sign = z.direction === 'rear' ? -1 : 1;
    if (age < JUMP) return [S.bus.x + sign * lerp(414, 321, age / JUMP), Art.W.GROUND + 3];
    const q = clamp((age - JUMP) / (LAND - JUMP), 0, 1);
    const lift = Math.sin(q * Math.PI) * 56 + q * 48;
    return [S.bus.x + sign * lerp(321, 276, q), Art.W.GROUND + 3 - lift + Math.sin((age - LAND) * 13) * 3 * q];
  }

  function hit(automatic = false) {
    const z = target;
    const [x, y] = position(z);
    const withBolt = !z.outdoor && G.launchBolt([x, y - 41], z.direction);
    if (automatic && !withBolt) return false;
    target = null;
    const floor = z.direction === 'left' ? Art.W.WALK + 40 : z.direction === 'right' ? Art.W.BASE + 9 : Art.W.WALK;
    fall = { ...z, x, y, floor, age: 0, drift: z.direction === 'rear' ? -110 : 85 };
    S.addTrauma(withBolt ? 0.08 : 0.17);
    S.burst('dust', x, y - 28, 7, { speed: 68, size: 3, grow: 6, life: 0.35, color: '#d1b995', alpha: 0.65 });
    S.bus.shake = 0.42;
    if (withBolt) {
      YW.Audio.sfx('boltHit');
      UI.toast(`${D.BOW_MOUNTS[z.direction].side}弩${automatic ? '自动' : ''}射杀了一只僵尸`, 'crossbow', 2.5);
    } else {
      YW.Audio.sfx('batHit');
      UI.toast('反击成功，僵尸被打退了', 'zombie', 2);
    }
    if (z.outdoor) G.finishOutdoorToilet(true, true);
    return true;
  }

  function attack() {
    if (!target || YW.Clock.paused || document.querySelector('#modals .veil') || YW.Scav.open) return;
    if (!target.outdoor && S.hero.space !== 'bus' && Math.abs(S.hero.x - position(target)[0]) > 90) return;
    if (target.outdoor || target.age >= LAND || G.boltReady(target.direction)) hit();
    else target.targeted = true;
  }

  function update(dt) {
    const st = G.state(), r = st.road;
    if (fall) {
      fall.age += dt;
      fall.x += fall.drift * dt;
      fall.y = Math.min(fall.floor, fall.y + 150 * dt);
      if (fall.age > 0.68) fall = null;
    }
    const chase = st.phase === 'road' && !r.ending && r.pursuit;
    if (target && !target.outdoor && !chase) target = null;
    if (!target && chase && !r.boardingWave && !r.stop?.inside && S.bus.x - S.horde.x < 1170) {
      r.boardingWave = true;
      const directions = Object.keys(D.BOW_MOUNTS);
      start(false, directions[(st.day - 1) % directions.length]);
    }
    if (!target) return;
    target.age += dt;
    // a mounted bow fires as soon as the zombie is clearly coming at its side, well before it reaches the bus
    const autoAt = target.direction === 'right' ? 1.2 : target.direction === 'left' ? 1.4 : 1.6;
    if (!target.outdoor && target.age >= autoAt && G.boltReady(target.direction)) { hit(!target.targeted); return; }
    // nothing shot it before it reached the bus (no crossbow on that side, or no bolts): it always does damage —
    // the front one cracks the windscreen, the sides and rear dent the body. Already wrecked: it gets at the people.
    if (!target.outdoor && !target.struck && target.age >= LAND) {
      target.struck = true;
      if (!G.damageBus(target.direction === 'front' ? 'glass' : 'body')) {
        const side = D.BOW_MOUNTS[target.direction].side;
        target = null;
        S.bus.shake = 0.85; S.addTrauma(0.24);
        G.loseHealth(10, `${side}已经被撞破，僵尸从缺口扑进来，生命 −10。`);
        return;
      }
    }
    if (!target.outdoor && target.targeted && target.age >= LAND) { hit(); return; }
    if (target.age >= (target.outdoor ? 7.5 : 8)) {
      const { outdoor, direction } = target;
      target = null;
      if (outdoor) G.finishOutdoorToilet(false);
      else {
        S.bus.shake = 0.85;
        S.addTrauma(0.24);
        G.loseHealth(10, `僵尸扑上${D.BOW_MOUNTS[direction].side}，生命 −10。`);
      }
    }
  }

  function draw(g, far = false) {
    if (fall && (fall.direction === 'right') === far) {
      g.save();
      g.translate(fall.x, fall.y);
      const sign = fall.direction === 'rear' ? 1 : -1;
      g.rotate(-sign * clamp(fall.age * 4, 0, 1.38));
      g.scale(sign, 1);
      g.globalAlpha *= clamp((0.68 - fall.age) / 0.3, 0, 1);
      Art.drawZombie(g, fall.actor, S.t, 0.7);
      g.restore();
    }
    if (!target || (target.direction === 'right') !== far) return;
    const [x, y] = position(target);
    g.save();
    g.translate(x, y);
    if (target.direction !== 'rear') g.scale(-1, 1);
    if (!target.outdoor && target.age >= JUMP) g.rotate(0.17);
    Art.drawZombie(g, target.actor, S.t, 0.9);
    g.restore();
  }

  function tap(wx, wy) {
    if (!target) return false;
    const [x, y] = position(target);
    if (Math.abs(wx - x) > 36 || wy < y - 83 || wy > y + 12) return false;
    attack();
    return true;
  }

  function hint() {
    if (!target) return null;
    const [x, y] = position(target);
    return { x, y: y - 40, outdoor: target.outdoor, direction: target.direction, text: target.targeted ? '已锁定 · 靠近后反击'
      : target.outdoor ? '僵尸来了 · 点它反击' : `${D.BOW_MOUNTS[target.direction].side} · 点僵尸反击` };
  }

  YW.VehicleDefense = { update, draw, tap, hint, attack, startOutdoor: () => start(true, 'front'),
    reset: () => { target = fall = null; } };
})();
