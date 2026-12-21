/* Gyakori kérdések az oldal.json "gyik" részéből. A beallit.py az első nyelvet beírja a HTML-be ([data-gyik] és FAQPage JSON-LD),
   ez a modul csak nyelvváltáskor írja újra. A válasz a tulaj megerősített szövege: ne találj ki semmit. */
(function () {
  'use strict';
  var K = window.KIT, box = K.$('[data-gyik]'), q = K.cfg.gyik || [];
  if (!box || !q.length) return;
  K.onLang(function () {
    box.innerHTML = q.map(function (x) { return '<details class="gyik__k"><summary>' + K.esc(K.L(x.k)) + '</summary><p>' + K.esc(K.L(x.v)) + '</p></details>'; }).join('');
  });
})();
