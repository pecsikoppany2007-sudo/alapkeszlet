# Átadási lista (alapcsomag, minden oldalnál)

A kapu (`npm test`) a gépi részt ellenőrzi. Ez a lista a kézi lépéseké: ezek nélkül az oldal nem adja meg azt, amit egy profi stúdió minden csomagban ad.
Pipáld ki az ügyfél jegyzetében, és ami kimarad, annak írd oda az okát.

## Élesítés előtt

- [ ] `oldal.json`: üzemeltetői adatok, `leiras` (HU/DE/EN, 140–160 karakter), `gyik` (csak a tulaj által megerősített válasz, MINTA nem maradhat).
- [ ] Étlap: allergének számmal minden ételnél (vendéglátóhelynél kötelező tájékoztatás; a tulajtól kérjük, nem találjuk ki).
- [ ] Szövegírás: minden mondat ellenőrzött tény, az ügyfél jóváhagyta.
- [ ] 2–3 dizájnváltozat a stílusválasztóban, az ügyfél választott (a választás a döntésnaplóba).
- [ ] Régi oldal: minden fontos régi URL → `atiranyitasok` (301), hogy a Google-helyezés megmaradjon.
- [ ] Analitika csak, ha kéri: `meres.ga4` (G-…), `funkciok.analitika: true`. A sütisáv és a jogi szöveg magától jön.
- [ ] Hírlevél csak, ha kéri: `funkciok.hirlevel: true`, minta a `docs/minta-reszletek.html`-ben; a levelezőszolgáltató neve a jogi oldalra.
- [ ] `npm test` zöld (8 szélesség, 3 nyelv, axe, Lighthouse ≥ 90).

## Élesítés

- [ ] `python3 eszkozok/elesites.py domain.hu`, Netlify-on az apex ÉS a www domain is (www → apex átirányítás).
- [ ] `python3 eszkozok/domain_ellenorzes.py domain.hu` (vagy a `figyelo` Action kézi indítása): HTTPS, SSL, átirányítások, sitemap, robots, llms.txt.
- [ ] E-mail hitelesítés a domain DNS-ében: pontosan 1 SPF, DKIM a levelezőtől, DMARC (`v=DMARC1; p=none; rua=mailto:…` kezdésnek). Ettől nem megy spambe a levelük.
- [ ] Netlify Forms: értesítő e-mail beállítva az ügyfél címére, egy próbaküldés megérkezett.

## Élesítés után (első hét)

- [ ] Google Search Console: tulajdon hozzáadása (`meres.search_console` a meta kódnak), sitemap.xml beküldése.
- [ ] Google Cégprofil: weboldal-link, nyitvatartás egyezik az oldallal, fotók; ünnepnapok a `kivetelek`-ben és a profilban is.
- [ ] `figyelo` Action bekapcsolva (napi ellenőrzés; 60 nap repó-csend után a GitHub szünetelteti, ilyenkor egy kattintás az Actions fülön).
- [ ] QR-kód nyomdába: `python3 eszkozok/qr.py`.
- [ ] Valódi vélemények kérése (QR a pultra a Google-értékelő linkkel); idegen nevet az oldalon nem mutatunk.

## Gondozás (havonta)

- [ ] AI-keresők: megkérdezni a ChatGPT-t, a Geminit és a Perplexityt („jó … Sopronban”), és felírni, megjelenik-e. Ha nem: llms.txt, GYIK, Cégprofil frissítése.
- [ ] Search Console: hibák, lefedettség, a fő keresőszavak helyezése.
- [ ] GA4 (ha van): 3 havonta rövid jelentés az ügyfélnek (látogatók, honnan jönnek, mit néznek).
- [ ] Nyitvatartás, étlap, árak, ünnepnapok naprakészek.
