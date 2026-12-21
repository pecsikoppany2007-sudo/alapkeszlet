/* Süti-sáv + Google Analytics 4, Consent Mode v2 (alap mód): csak ha az oldal.json "meres.ga4" ki van töltve.
   Hozzájárulás előtt SEMMI nem töltődik be a Google-től (a minőségkapu ezt nézi). „Elfogadom” után: consent update, majd gtag.js.
   A két gomb egyforma súlyú (az elutasítás ugyanolyan könnyű, mint az elfogadás). Újranyitás: bármelyik [data-suti] gomb (lábléc).
   A döntés helye: localStorage "<rovid>-suti" = "igen" | "nem". */
(function () {
  'use strict';
  var K = window.KIT, id = K.cfg.ga4;
  K.$$('[data-suti]').forEach(function (b) { b.hidden = !id; });
  if (!id) return;
  var KEY = (K.cfg.rovid || 'oldal') + '-suti', T = {
    cim: ['Sütik', 'Cookies', 'Cookies'],
    szoveg: ['Szeretnénk látni, hányan nézik az oldalt és mit keresnek rajta (Google Analytics). Ehhez sütik kellenek, de csak ha engedi.',
      'Wir möchten sehen, wie viele Menschen die Seite besuchen und was sie suchen (Google Analytics). Dafür braucht es Cookies, aber nur mit Ihrer Erlaubnis.',
      'We would like to see how many people visit the site and what they look for (Google Analytics). That needs cookies, but only if you allow it.'],
    igen: ['Elfogadom', 'Akzeptieren', 'Accept'],
    nem: ['Csak a szükségesek', 'Nur notwendige', 'Only necessary'],
    tobb: ['Részletek', 'Details', 'Details']
  };
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  var loaded = false;
  function load() {
    if (loaded) return; loaded = true;
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
    gtag('consent', 'update', { analytics_storage: 'granted' });
    gtag('js', new Date());
    gtag('config', id);
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);
  }
  var bar = null;
  function txt() {
    if (!bar) return;
    bar.querySelector('h2').textContent = K.L(T.cim);
    bar.querySelector('p span').textContent = K.L(T.szoveg) + ' ';
    bar.querySelector('p a').textContent = K.L(T.tobb);
    bar.querySelector('[data-suti-igen]').textContent = K.L(T.igen);
    bar.querySelector('[data-suti-nem]').textContent = K.L(T.nem);
  }
  function show() {
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'suti'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-labelledby', 'suti-cim');
      bar.innerHTML = '<h2 id="suti-cim"></h2><p><span></span><a href="jogi.html#sutik"></a></p><div class="suti__gombok"><button type="button" data-suti-nem></button><button type="button" data-suti-igen></button></div>';
      document.body.appendChild(bar);
      bar.addEventListener('click', function (e) {
        var y = e.target.closest('[data-suti-igen]'), n = e.target.closest('[data-suti-nem]');
        if (!y && !n) return;
        var was = get(); set(y ? 'igen' : 'nem'); bar.hidden = true;
        if (y) load(); else if (was === 'igen') location.reload(); /* visszavonás: a betöltött kódot csak újratöltés állítja le */
      });
      K.onLang(txt);
    }
    txt(); bar.hidden = false;
  }
  K.$$('[data-suti]').forEach(function (b) { b.addEventListener('click', show); });
  var v = get();
  if (v === 'igen') load(); else if (v !== 'nem') show();
})();
