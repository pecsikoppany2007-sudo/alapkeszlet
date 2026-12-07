# Claude: olvasd el, mielőtt ebben a repóban dolgozol

Ez egy kettő-weboldal, az alapkészlet sablonból indítva.

## 1. Közös tudás (kötelező, minden munka elején)

Az összes szabály, módszer és tanulság a privát `pecsikoppany2007-sudo/ketto-tudas` repóban van. Munka előtt húzd le a legfrissebbet, és kövesd az ottani `CLAUDE.md`-t:

```
git clone https://github.com/pecsikoppany2007-sudo/ketto-tudas ../ketto-tudas 2>/dev/null || git -C ../ketto-tudas pull
```

Ha nem éred el (nincs hozzáférés), szólj egy mondatban az embernek: a repó tulajdonosa hívja meg a GitHub-fiókodat a ketto-tudas repóba.

A munka végén minden új tanulságot írj vissza a ketto-tudas repóba (ott a `CLAUDE.md` leírja, hogyan), commit + push.

## 2. Ebben a repóban

- Beállítás: `oldal.json`, majd `python3 eszkozok/beallit.py` (a `site/js/kit.js` generált fájl: a `site/js/kit/*.js` modulokat szerkeszd).
- Telepítés: `npm ci` és `npx playwright install chromium`.
- Ha az `npm ci` nem éri el a registryt: `npm run test:helyi` (helyi részek), a teljes ítélet a GitHub Actioné.
- Minőségkapu minden előnézet és átadás előtt: `npm test` (kapu + kódellenőrzés + AI-szűrő + Lighthouse). Zöld nélkül nincs átadás.
- Részletek: `README.md`, `docs/minosegi-szabalyok.md`.
