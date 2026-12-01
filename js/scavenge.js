/* 余温公路 demo — 搜刮现场: step inside a location and open its containers one by one.
   Feedback chain per container (game-visual-polish §05):
     0.00 tap        container squashes (scale 1.08/0.88 → 0.96/1.06 → 1), soft "thunk"
     0.07 open       door / lid / flap swings with an overshoot, dust puff
     0.14 pop        loot icons burst out of the opening (outBack, 70 ms stagger, rising pitch)
     0.65 fly        icons arc into the real inventory chips (0.5 s, 70 ms stagger); each landing
                     adds its share to the chip, chip bumps, a bright tick that climbs in pitch
     done            label turns into "✓ 木板 +7"; when every container is open a banner pops
   Quantities come from DATA.LOCS rounds; DATA.SCAV only says which container holds which item. */
(function () {
  'use strict';
  const YW = window.YW;
  const U = YW.U, D = YW.DATA, I = D.ICON, UI = YW.UI;
  const { clamp } = U;
  const sfx = (n, r) => YW.Audio && YW.Audio.sfx(n, r);

  const Scav = (YW.Scav = { open: false });

  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- container art (code drawn, one light from the top-left, soft floor shadow) ---------- */
  const OL = 'stroke="#3a2f28" stroke-width="2" stroke-linejoin="round"';
  function grad(id, a, b) { return `<linearGradient id="${id}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`; }
  function shade(hex, k) {
    const c = U.hex(hex);
    return U.css(k > 0 ? U.mix(c, '#ffffff', k) : U.mix(c, '#1b1512', -k));
  }
  let gid = 0;
  function art(type, tint) {
    const id = 'sc' + gid++;
    const shadow = '<ellipse cx="60" cy="113" rx="50" ry="6" fill="rgba(20,14,10,0.28)" filter="url(#blur)"/>';
    const defs = (extra) => `<defs><filter id="blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>${extra}</defs>`;
    if (type === 'cabinet') {
      const t = tint || '#5c7a8a';
      return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', shade(t, 0.25), shade(t, -0.15)) + grad(id + 'b', shade(t, 0.12), shade(t, -0.28)))}${shadow}
        <rect x="14" y="22" width="92" height="90" rx="7" fill="url(#${id}b)" ${OL}/>
        <g class="inside"><rect x="19" y="28" width="82" height="78" rx="3" fill="#2b2622"/>
          <path d="M19 54h82M19 80h82" stroke="#4a403a" stroke-width="2.5"/>
          <rect x="26" y="42" width="12" height="10" rx="2" fill="#6a5d50"/><rect x="74" y="70" width="16" height="8" rx="2" fill="#6a5d50"/></g>
        <g class="door door-l"><rect x="17" y="26" width="43" height="82" rx="4" fill="url(#${id}a)" ${OL}/>
          <rect x="23" y="34" width="31" height="6" rx="2" fill="rgba(255,255,255,0.22)"/><rect x="52" y="60" width="4" height="14" rx="2" fill="#e8d9b8" stroke="#3a2f28" stroke-width="1.2"/></g>
        <g class="door door-r"><rect x="60" y="26" width="43" height="82" rx="4" fill="url(#${id}a)" ${OL}/>
          <rect x="66" y="34" width="31" height="6" rx="2" fill="rgba(255,255,255,0.22)"/><rect x="64" y="60" width="4" height="14" rx="2" fill="#e8d9b8" stroke="#3a2f28" stroke-width="1.2"/></g>
        <rect x="10" y="17" width="100" height="9" rx="4" fill="${shade(t, 0.35)}" ${OL}/></svg>`;
    }
    if (type === 'crate') {
      const t = tint || '#b88452';
      return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', shade(t, 0.22), shade(t, -0.2)))}${shadow}
        <rect x="18" y="46" width="84" height="66" rx="4" fill="#2b2622" ${OL}/>
        <g class="inside"><circle cx="44" cy="58" r="7" fill="#5a4a3c"/><circle cx="72" cy="60" r="6" fill="#4a3d32"/></g>
        <rect x="16" y="54" width="88" height="58" rx="4" fill="url(#${id}a)" ${OL}/>
        <path d="M16 73h88M16 92h88" stroke="${shade(t, -0.35)}" stroke-width="2"/><path d="M20 58l80 50M100 58l-80 50" stroke="${shade(t, -0.3)}" stroke-width="3" opacity=".55"/>
        <rect x="22" y="58" width="76" height="4" rx="2" fill="rgba(255,255,255,0.25)"/>
        <g class="lid"><rect x="12" y="42" width="96" height="14" rx="4" fill="${shade(t, 0.12)}" ${OL}/><rect x="18" y="45" width="84" height="3" rx="1.5" fill="rgba(255,255,255,0.3)"/></g></svg>`;
    }
    if (type === 'lumber') {
      const t = tint || '#c49058';
      let planks = '';
      for (let i = 0; i < 5; i++) {
        const y = 96 - i * 13, x = 14 + (i % 2) * 6;
        planks += `<rect x="${x}" y="${y}" width="${86 - (i % 2) * 6}" height="13" rx="3" fill="${shade(t, 0.15 - i * 0.04)}" ${OL}/><circle cx="${x + 10}" cy="${y + 6.5}" r="2.2" fill="${shade(t, -0.35)}"/>`;
      }
      return `<svg viewBox="0 0 120 120">${defs('')}${shadow}<g class="inside">${planks}</g>
        <g class="tarp"><path d="M10 52 Q60 30 110 50 L108 112 Q60 104 12 112 Z" fill="#5f7d6a" ${OL}/>
          <path d="M22 60 Q60 46 98 58" stroke="rgba(255,255,255,0.25)" stroke-width="4" fill="none"/>
          <path d="M60 36 L62 110" stroke="#3a2f28" stroke-width="1.5" opacity=".4"/>
          <rect x="54" y="40" width="12" height="70" fill="#c9a774" opacity=".9"/></g></svg>`;
    }
    if (type === 'box') {
      const t = tint || '#c9a06a';
      return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', shade(t, 0.2), shade(t, -0.18)))}${shadow}
        <rect x="20" y="52" width="80" height="60" rx="3" fill="#3a2e24" ${OL}/>
        <g class="flap flap-l"><path d="M20 54 L60 54 L56 42 L24 42 Z" fill="${shade(t, 0.28)}" ${OL}/></g>
        <g class="flap flap-r"><path d="M60 54 L100 54 L96 42 L64 42 Z" fill="${shade(t, 0.18)}" ${OL}/></g>
        <rect x="18" y="54" width="84" height="58" rx="3" fill="url(#${id}a)" ${OL}/>
        <rect x="52" y="54" width="16" height="58" fill="rgba(240,225,190,0.55)"/>
        <rect x="24" y="60" width="72" height="4" rx="2" fill="rgba(255,255,255,0.25)"/>
        <path d="M30 96 l8 -8 l8 8" stroke="#6a4a2a" stroke-width="2" fill="none" opacity=".6"/></svg>`;
    }
    if (type === 'drawer') {
      const t = tint || '#9a6b45';
      return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', shade(t, 0.22), shade(t, -0.22)))}${shadow}
        <rect x="12" y="38" width="96" height="74" rx="5" fill="url(#${id}a)" ${OL}/>
        <rect x="8" y="30" width="104" height="11" rx="4" fill="${shade(t, 0.3)}" ${OL}/>
        <rect x="22" y="54" width="76" height="26" rx="3" fill="#2b2622"/>
        <rect x="22" y="86" width="76" height="20" rx="3" fill="${shade(t, 0.05)}" ${OL}/><rect x="54" y="93" width="12" height="4" rx="2" fill="#e8d9b8"/>
        <g class="drawer"><rect x="20" y="52" width="80" height="30" rx="3" fill="${shade(t, 0.12)}" ${OL}/>
          <rect x="26" y="56" width="68" height="4" rx="2" fill="rgba(255,255,255,0.25)"/><rect x="52" y="64" width="16" height="6" rx="3" fill="#e8d9b8" stroke="#3a2f28" stroke-width="1.2"/></g></svg>`;
    }
    if (type === 'fridge') {
      return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', '#f4f1ea', '#cfd6d4'))}${shadow}
        <rect x="22" y="10" width="76" height="102" rx="7" fill="url(#${id}a)" ${OL}/>
        <g class="inside"><rect x="28" y="20" width="64" height="76" rx="3" fill="#cfe6ee"/>
          <path d="M28 46h64M28 72h64" stroke="#9fb9c2" stroke-width="2"/>
          ${[34, 46, 58, 70, 82].map((x) => `<rect x="${x - 3}" y="27" width="7" height="17" rx="2" fill="#7fbfe0" stroke="#3a6a85" stroke-width="1"/>`).join('')}
          ${[38, 52, 66, 80].map((x) => `<rect x="${x - 3}" y="53" width="7" height="17" rx="2" fill="#9fd3ec" stroke="#3a6a85" stroke-width="1"/>`).join('')}</g>
        <g class="door door-r"><rect x="26" y="16" width="68" height="84" rx="4" fill="rgba(190,225,238,0.55)" ${OL}/>
          <path d="M34 24 L50 24 L36 60 Z" fill="rgba(255,255,255,0.55)"/><rect x="86" y="44" width="4" height="20" rx="2" fill="#8a9a9a"/></g>
        <rect x="22" y="100" width="76" height="12" rx="3" fill="#3f9b8a" ${OL}/></svg>`;
    }
    // drum
    const t = tint || '#c9463a';
    return `<svg viewBox="0 0 120 120">${defs(grad(id + 'a', shade(t, 0.25), shade(t, -0.25)))}${shadow}
      <rect x="28" y="30" width="64" height="82" rx="8" fill="url(#${id}a)" ${OL}/>
      <path d="M28 54h64M28 86h64" stroke="${shade(t, -0.4)}" stroke-width="4"/>
      <rect x="34" y="36" width="8" height="70" rx="4" fill="rgba(255,255,255,0.22)"/>
      <ellipse cx="60" cy="31" rx="32" ry="6" fill="${shade(t, 0.1)}" ${OL}/>
      <g class="inside"><ellipse cx="72" cy="31" rx="6" ry="2.4" fill="#2b2622"/></g>
      <g class="cap"><rect x="66" y="22" width="12" height="9" rx="2" fill="#d9d2bd" ${OL}/></g></svg>`;
  }

  /* split n units of one item into 1–5 flying icons */
  function pieces(k, n) {
    const m = Math.max(1, Math.min(5, n <= 3 ? n : Math.ceil(n / 2)));
    const base = Math.floor(n / m), extra = n - base * m;
    return Array.from({ length: m }, (_, i) => ({ k, n: base + (i < extra ? 1 : 0) }));
  }

  const toUI = (r) => [(r.left + r.width / 2 - UI.rect.left) / UI.s, (r.top + r.height / 2 - UI.rect.top) / UI.s];

  /* ---------- small DOM particles (few, cheap) ---------- */
  function puff(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const p = h(`<i class="sc-puff" style="background:${color}"></i>`);
      UI.el.flyLayer.appendChild(p);
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, d = 26 + Math.random() * 30, s = 10 + Math.random() * 12;
      p.animate([
        { transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(0.4)`, opacity: 0.75 },
        { transform: `translate(${x + Math.cos(a) * d}px,${y + Math.sin(a) * d}px) translate(-50%,-50%) scale(${s / 10})`, opacity: 0 },
      ], { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }).onfinish = () => p.remove();
    }
  }
  function sparkle(x, y, color) {
    const ring = h('<i class="sc-ring"></i>');
    ring.style.borderColor = color || '#ffd58c';
    UI.el.flyLayer.appendChild(ring);
    ring.animate([
      { transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(0.3)`, opacity: 0.95 },
      { transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(1.6)`, opacity: 0 },
    ], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }).onfinish = () => ring.remove();
    for (let i = 0; i < 4; i++) {
      const st = h('<i class="sc-star"></i>');
      UI.el.flyLayer.appendChild(st);
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.6, d = 18 + Math.random() * 10;
      st.animate([
        { transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(0.2) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${x + Math.cos(a) * d}px,${y + Math.sin(a) * d}px) translate(-50%,-50%) scale(1) rotate(90deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x + Math.cos(a) * d * 1.3}px,${y + Math.sin(a) * d * 1.3}px) translate(-50%,-50%) scale(0) rotate(180deg)`, opacity: 0 },
      ], { duration: 480, easing: 'ease-out', fill: 'forwards' }).onfinish = () => st.remove();
    }
  }

  /* rising pitch for quick successive pops (combo), reset after a pause */
  let combo = 0, lastPop = 0;
  function comboRate() {
    const now = performance.now();
    combo = now - lastPop < 1300 ? combo + 1 : 0;
    lastPop = now;
    return Math.min(2, Math.pow(1.0595, combo)); // one semitone per pop
  }

  /* ---------- main entry ---------- */
  Scav.run = function (L, roundIdx, loot, onGain) {
    return new Promise((resolve) => {
      const def = D.SCAV[L.id];
      const conts = def.rounds[roundIdx].map((c) => {
        const items = {};
        for (const k of c.keys) if (loot[k]) items[k] = loot[k];
        return Object.assign({}, c, { items, opened: false });
      });
      Scav.open = true;
      combo = 0;
      const root = h(`
        <div class="scav ${def.theme}">
          <div class="sc-room paper">
            <div class="sc-hd">${I[L.id]}<b>${L.name}</b><span class="tag">第 ${roundIdx + 1}/2 次</span><span class="hint">点一点，把东西翻出来</span></div>
            <div class="sc-stage">
              <div class="sc-wall"></div><div class="sc-lamp"></div><div class="sc-floor"></div>
              <div class="sc-row">${conts.map((c, i) => `
                <button class="sc-cont" data-i="${i}" aria-label="翻找${c.name}">
                  <div class="sc-art">${art(c.art, c.tint)}</div>
                  <div class="sc-lbl"><b>${c.name}</b><span class="sc-peek">${Object.keys(c.items).map((k) => I[k]).join('')}</span></div>
                </button>`).join('')}</div>
              <div class="sc-banner">搜刮完成</div>
            </div>
            <div class="sc-ft"><span class="sc-count">还剩 <b>${conts.length}</b> 处</span><button class="btn ghost sm" data-a="all">全部翻找</button></div>
          </div>
        </div>`);
      UI.el.ui.insertBefore(root, UI.el.flyLayer);
      const contEls = [...root.querySelectorAll('.sc-cont')];
      const countEl = root.querySelector('.sc-count b');
      let left = conts.length, flying = 0, closing = false;

      async function openOne(i) {
        const c = conts[i], el = contEls[i];
        if (c.opened) return;
        c.opened = true;
        left--;
        countEl.textContent = left;
        el.classList.add('busy');
        // 0.00 tap: squash & stretch around the floor contact point
        el.querySelector('.sc-art').animate([
          { transform: 'scale(1,1)' }, { transform: 'scale(1.08,0.88)', offset: 0.25 },
          { transform: 'scale(0.96,1.06)', offset: 0.6 }, { transform: 'scale(1,1)' },
        ], { duration: 380, easing: 'ease-out' });
        sfx('thunk');
        await wait(70);
        // 0.07 open
        el.classList.add('open');
        sfx(c.art === 'drum' ? 'pop' : 'open', c.art === 'drum' ? 0.7 : 1);
        const ar = el.querySelector('.sc-art').getBoundingClientRect();
        const [mx, my0] = toUI(ar);
        const my = my0 - (ar.height / UI.s) * 0.12;
        puff(mx, my, 'rgba(220,206,180,0.9)', 6);
        await wait(70);
        // 0.14 pop: icons burst out of the opening and hang for a beat
        const list = Object.entries(c.items).flatMap(([k, n]) => pieces(k, n));
        const gap = 54; // icons are 46 px wide: keep them apart
        const nodes = list.map((p, j) => {
          const node = h(`<div class="sc-item">${I[p.k]}<i>+${p.n}</i></div>`);
          UI.el.flyLayer.appendChild(node);
          const tx = mx + (j - (list.length - 1) / 2) * gap;
          const ty = my - 40 - (j % 2) * 16 - Math.random() * 6;
          node._x = tx; node._y = ty;
          node.animate([
            { transform: `translate(${mx}px,${my}px) translate(-50%,-50%) scale(0.2) rotate(0deg)`, opacity: 0 },
            { transform: `translate(${(mx + tx) / 2}px,${ty - 22}px) translate(-50%,-50%) scale(1.22) rotate(${(Math.random() - 0.5) * 24}deg)`, opacity: 1, offset: 0.6 },
            { transform: `translate(${tx}px,${ty}px) translate(-50%,-50%) scale(1) rotate(0deg)`, opacity: 1 },
          ], { duration: 420, delay: j * 70, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' });
          setTimeout(() => { sfx('pop', comboRate()); if (j === 0) sparkle(tx, ty); }, j * 70 + 180);
          return { node, p };
        });
        await wait(420 + list.length * 70 + 180);
        // 0.65 fly into the real inventory chips
        flying++;
        await Promise.all(nodes.map(({ node, p }, j) => new Promise((res) => {
          setTimeout(() => {
            const chip = UI.chips[p.k];
            const [x1, y1] = UI.center(chip);
            const x0 = node._x, y0 = node._y;
            const cx = (x0 + x1) / 2 + (Math.random() - 0.5) * 60, cy = Math.min(y0, y1) - 70 - Math.random() * 40;
            const frames = [];
            for (let s = 0; s <= 14; s++) {
              const t = s / 14;
              const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
              const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
              frames.push({ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(${1 - t * 0.35})`, offset: t });
            }
            node.animate(frames, { duration: 480, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' }).onfinish = () => {
              node.remove();
              onGain(p.k, p.n);
              sfx('tick', comboRate());
              sparkle(x1, y1, '#fff1c4');
              res();
            };
          }, j * 70);
        })));
        flying--;
        const got = Object.entries(c.items).map(([k, n]) => `${D.MAT[k].name} +${n}`).join('　');
        el.querySelector('.sc-lbl').innerHTML = `<b>✓ ${c.name}</b><span class="sc-got">${got}</span>`;
        el.classList.remove('busy');
        el.classList.add('done');
        if (left === 0 && flying === 0) finish();
      }

      async function finish() {
        if (closing) return;
        closing = true;
        root.querySelector('[data-a="all"]').disabled = true;
        const b = root.querySelector('.sc-banner');
        b.classList.add('show');
        sfx('harvest');
        await wait(1000);
        root.classList.add('out');
        await wait(280);
        root.remove();
        Scav.open = false;
        Scav.next = null;
        resolve();
      }

      contEls.forEach((el, i) => el.addEventListener('click', () => openOne(i)));
      root.querySelector('[data-a="all"]').addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        for (let i = 0; i < conts.length; i++) { if (!conts[i].opened) { openOne(i); await wait(360); } }
      });
      Scav.next = () => { const i = conts.findIndex((c) => !c.opened); if (i >= 0) openOne(i); };
      // no auto-focus ring; Enter / Space opens the next container (handled in game.js)
    });
  };
})();
