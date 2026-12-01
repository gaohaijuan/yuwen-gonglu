/* 余温公路 demo — local save (doc §25.2 本地存档：继续、重新开始).
   Only the preparation phase is saved: the road segment is a short scripted run, so continuing
   from a save always returns the player to the moment before departure. */
(function () {
  'use strict';
  const YW = window.YW;
  const KEY = 'yuwen.opening.v1';
  const FIELDS = ['remaining', 'spent', 'inv', 'locs', 'built', 'warmth', 'seen', 'said', 'hero'];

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
      for (const k of FIELDS) data[k] = st[k];
      try { s.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
    },
    load() {
      const s = storage();
      if (!s) return null;
      try {
        const d = JSON.parse(s.getItem(KEY) || 'null');
        if (!d || d.v !== 1 || typeof d.remaining !== 'number' || !d.inv || !d.built || !d.locs) return null;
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
