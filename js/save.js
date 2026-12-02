/* Preparation, dawn and completed-journey checkpoints share the original save key. */
(function () {
  'use strict';
  const YW = window.YW;
  const KEY = 'yuwen.opening.v1';
  const FIELDS = ['remaining', 'spent', 'inv', 'locs', 'built', 'warmth', 'seen', 'said', 'hero', 'life', 'day', 'morning', 'freeBuild', 'weapon', 'companion', 'survival'];

  function storage() {
    try { const s = window.localStorage; s.setItem(KEY + '.t', '1'); s.removeItem(KEY + '.t'); return s; } catch (e) { return null; }
  }

  YW.Save = {
    available: () => !!storage(),
    has() { return !!this.load(); },
    save(st) {
      const s = storage();
      if (!s) return false;
      const data = { v: 1, at: Date.now() };
      if (st.phase === 'dawn') data.checkpoint = 'dawn';
      if (st.phase === 'end' && st.life.coast?.arrival) data.checkpoint = 'arrival';
      for (const k of FIELDS) data[k] = st[k];
      try { s.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
    },
    load() {
      const s = storage();
      if (!s) return null;
      try {
        const d = JSON.parse(s.getItem(KEY) || 'null');
        if (!d || d.v !== 1 || typeof d.remaining !== 'number' || !d.inv || !d.built || !d.locs) return null;
        if (d.checkpoint === 'dawn' && (!(d.day >= 2) || !YW.DATA.dayDef(d.day) || !Number.isFinite(d.morning?.x))) return null;
        if (d.checkpoint === 'arrival') {
          const coast = d.life?.coast;
          if (YW.DATA.dayDef(d.day)?.nightEvent !== 'arrival' || !Number.isFinite(coast?.arrival?.x) ||
              !Number.isFinite(coast?.arrival?.dock) || !['garden', 'table', 'berth'].includes(coast.welcome)) return null;
        }
        return d;
      } catch (e) { return null; }
    },
    clear() { const s = storage(); if (s) s.removeItem(KEY); },
    /* settings live under their own key so a restart never resets them */
    pref(name, value) {
      const s = storage();
      const k = KEY + '.pref.' + name;
      if (value === undefined) { if (!s) return null; const v = s.getItem(k); return v === null ? null : JSON.parse(v); }
      if (s) s.setItem(k, JSON.stringify(value));
      return value;
    },
  };
})();
