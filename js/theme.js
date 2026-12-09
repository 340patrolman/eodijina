/* 어디지나 낮·밤 — 그리기 전에 머리(head)에서 바로 적용해 깜빡임을 막는다. 고른 값은 이 기기에만(eodi_theme). 처음 = 밤(v0.1.0 과 같음). */
(function () {
  var K = 'eodi_theme';
  function get() { try { return localStorage.getItem(K) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  function apply(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'light' ? '#dfe8f3' : '#13203a');
  }
  apply(get());
  window.EodiTheme = {
    get: get,
    set: function (t) { t = t === 'light' ? 'light' : 'dark'; try { localStorage.setItem(K, t); } catch (e) {} apply(t); document.dispatchEvent(new Event('eodi-theme')); return t; },
    toggle: function () { return this.set(get() === 'light' ? 'dark' : 'light'); }
  };
})();
