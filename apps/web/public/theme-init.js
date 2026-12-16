// Applies the saved theme + accent before first paint to avoid a flash of the wrong theme.
// Mirrors src/features/theme/apply-theme.ts (which writes the cache read here).
(function () {
  var root = document.documentElement;
  var mode = 'dark';
  try {
    var prefersLight =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    var cache = JSON.parse(localStorage.getItem('sonara:theme-cache') || 'null');
    var pref = cache && cache.pref;
    mode = pref === 'light' || pref === 'dark' ? pref : prefersLight ? 'light' : 'dark';
    var vars = cache && cache.vars && cache.vars[mode];
    if (vars) {
      for (var k in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, k)) root.style.setProperty(k, vars[k]);
      }
    }
  } catch (e) {
    /* storage unavailable (private mode) — keep default dark */
  }
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
})();
