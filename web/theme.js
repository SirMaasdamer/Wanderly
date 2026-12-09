// Wygląd: motyw jasny / ciemny / jak w telefonie. Ładowany w <head>, żeby nie mignęło.
(function () {
  // Aplikacja nie działa osadzona w ramce cudzej strony (ochrona przed „clickjackingiem”);
  // GitHub Pages nie pozwala ustawić nagłówka frame-ancestors, więc robimy to tutaj.
  if (window.top !== window.self) { document.documentElement.style.display = 'none'; if (window.stop) window.stop(); return; }
  function get() { try { return localStorage.getItem('wly_theme') || 'auto'; } catch (e) { return 'auto'; } }
  var mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  function apply() {
    var t = get(), dark = t === 'dark' || (t === 'auto' && mq && mq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', apply);
  window.THEME = { apply: apply, set: function (t) { try { localStorage.setItem('wly_theme', t); } catch (e) {} apply(); }, get: get };
  apply();
})();
