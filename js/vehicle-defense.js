/* Tap-to-counter encounters on the road and outside camp. */
(function () {
  'use strict';
  const YW = window.YW;
  const { Scene: S, Game: G, Art, UI, U } = YW;
  const JUMP = 2.8, LAND = 4, REAR_TIMES = [3.5, 29];
  const { clamp, lerp } = U;
  let target = null, fall = null;

  function start(outdoor = false) {
    const kinds = Art.zombieKinds();
    target = {
      outdoor, age: 0, targeted: false,
      actor: { kind: kinds[(G.state().day - 1) % kinds.length], scale: 1.13, speed: 12, phase: 0.65, shade: 0, eye: 1 },
    };
    YW.Audio.sfx('alert');
  }

  function position(z) {
    const { age } = z;
    if (z.outdoor) return [S.bus.x + lerp(352, 264, clamp(age / 7, 0, 1)), Art.W.WALK];
    if (age < JUMP) return [S.bus.x + lerp(-414, -321, age / JUMP), Art.W.GROUND + 3];
    const q = clamp((age - JUMP) / (LAND - JUMP), 0, 1);
    const lift = Math.sin(q * Math.PI) * 56 + q * 48;
    return [S.bus.x + lerp(-321, -276, q), Art.W.GROUND + 3 - lift + Math.sin((age - LAND) * 13) * 3 * q];
  }

  function hit(automatic = false) {
    const z = target;
    const [x, y] = position(z);
    const withBolt = !z.outdoor && G.launchBolt([x, y - 41]);
    if (automatic && !withBolt) return false;
    target = null;
    fall = { ...z, x, y, age: 0, drift: z.outdoor ? 62 : -110 };
    S.addTrauma(withBolt ? 0.08 : 0.17);
    S.burst('dust', x, y - 28, 7, { speed: 68, size: 3, grow: 6, life: 0.35, color: '#d1b995', alpha: 0.65 });
    S.bus.shake = 0.42;
    if (withBolt) {
      YW.Audio.sfx('boltHit');
      UI.toast(automatic ? '车尾弩自动射退了攀车僵尸' : '车尾弩击退了僵尸', 'crossbow', 2.5);
    } else {
      YW.Audio.sfx('batHit');
      UI.toast('反击成功，僵尸被打退了', 'zombie', 2);
    }
    if (z.outdoor) G.finishOutdoorToilet(true, true);
    return true;
  }

  function attack() {
    if (!target || YW.Clock.paused || document.querySelector('#modals .veil') || YW.Scav.open) return;
    if (target.outdoor || target.age >= LAND || G.boltReady()) hit();
    else target.targeted = true;
  }

  function update(dt) {
    const st = G.state(), r = st.road;
    if (fall) {
      fall.age += dt;
      fall.x += fall.drift * dt;
      fall.y = Math.min(Art.W.GROUND + 3, fall.y + 150 * dt);
      if (fall.age > 0.68) fall = null;
    }
    const stop = r.stop?.phase;
    const driving = st.phase === 'road' && !r.ending && !st.busy && S.hero.space === 'bus' &&
      !['offer', 'braking', 'parked', 'leaving'].includes(stop);
    if (target && !target.outdoor && !driving) target = null;
    if (!target && driving && r.t < 37 && r.t >= REAR_TIMES[r.rearWaves || 0]) {
      r.rearWaves = (r.rearWaves || 0) + 1;
      start();
    }
    if (!target) return;
    target.age += dt;
    if (!target.outdoor && target.age >= JUMP + 0.38 && G.boltReady()) { hit(!target.targeted); return; }
    if (!target.outdoor && target.targeted && target.age >= LAND) { hit(); return; }
    if (target.age >= (target.outdoor ? 7.5 : 8)) {
      const outdoor = target.outdoor;
      target = null;
      if (outdoor) G.finishOutdoorToilet(false);
      else {
        S.bus.shake = 0.85;
        S.addTrauma(0.24);
        G.loseHealth(10, '僵尸攀上车尾，生命 −10。');
      }
    }
  }

  function draw(g) {
    if (fall) {
      g.save();
      g.translate(fall.x, fall.y);
      g.rotate((fall.outdoor ? 1 : -1) * clamp(fall.age * 4, 0, 1.38));
      g.scale(fall.outdoor ? -1 : 1, 1);
      g.globalAlpha *= clamp((0.68 - fall.age) / 0.3, 0, 1);
      Art.drawZombie(g, fall.actor, S.t, 0.7);
      g.restore();
    }
    if (!target) return;
    const [x, y] = position(target);
    g.save();
    g.translate(x, y);
    if (target.outdoor) g.scale(-1, 1);
    else if (target.age >= JUMP) g.rotate(0.17);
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
    return { x, y: y - 40, outdoor: target.outdoor, text: target.targeted ? '已锁定 · 靠近后反击'
      : target.outdoor ? '僵尸来了 · 点它反击' : '点僵尸 · 自动反击' };
  }

  YW.VehicleDefense = { update, draw, tap, hint, attack, startOutdoor: () => start(true),
    reset: () => { target = fall = null; } };
})();
