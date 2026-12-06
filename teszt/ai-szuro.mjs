// Minőségkapu, 3. rész: AI-jel szűrő. Futtatás: npm run ai-szuro   (az npm test is lefuttatja)
// Azt keresi, amiről egy designer vagy fejlesztő ránézésre vagy a forráskódból megmondja, hogy AI csinálta az oldalt.
// Forrás: /mnt/project-files/szabalyok/ai-mentes-weboldal-kutatas.md (Anthropic frontend-design, Krebs, avoid-ai-design, Impeccable, Vercel).
//  1. Impeccable (npx impeccable detect, 60+ szabály) a site/ HTML és CSS fájljain
//  2. saját ellenőrzés a betöltött oldalon (gépen és telefonon, minden nyelven): betűk, kiemelt szó a címben, nagybetűs címkék,
//     nyilak a gombokban, „A · B” sorok, gondolatjel, emoji, ragyogás, színes szegélycsík, üveg, elmosott gömbök, lila,
//     csillagsor, 01/02/03, be nem töltött betű, egyforma lekerekítés, végtelen pulzálás
//  3. forráskód: szakaszt megnevező kommentek, console.log, generátor-nyomok, transition: all, emoji a kódban
// Kivétel csak indoklással: oldal.json → "ai_kivetel": { "szabály-azonosító": "miért tudatos döntés" }
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serve } from './szerver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'oldal.json'), 'utf8'));
const KIV = cfg.ai_kivetel || {};
const rovid = cfg.rovid || 'oldal';
const LANGS = cfg.nyelvek || ['hu'];
const PAGES = fs.readdirSync(SITE).filter(f => f.endsWith('.html'));
const exe = process.env.CHROME_PATH;

const fails = [], warns = [], kivetelek = new Set();
const add = (arr, id, where, msg) => {
  if (KIV[id]) { kivetelek.add(`${id}: ${KIV[id]}`); return; }
  const s = `[${id}] ${where}: ${msg}`; if (!arr.includes(s)) arr.push(s);
};
const fail = (id, where, msg) => add(fails, id, where, msg);
const warn = (id, where, msg) => add(warns, id, where, msg);

/* ---------- 1. Impeccable ---------- */
function impeccable() {
  let out = '';
  try {
    out = execFileSync('npx', ['--no-install', 'impeccable', 'detect', '--json', '--no-design-system', 'site/'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180e3 });
  } catch (e) { out = e.stdout || ''; if (!out) { warn('impeccable', 'eszköz', 'nem futott le: ' + String(e.message).split('\n')[0].slice(0, 120)); return; } }
  let list; try { list = JSON.parse(out); } catch { warn('impeccable', 'eszköz', 'olvashatatlan kimenet'); return; }
  // a jogi oldal, a 404 és a vendor kód nem számít; a „slop” kategória buktat, a többi (minőség, tanácsoló) figyelmeztet
  for (const x of list) {
    const rel = path.relative(SITE, x.file || '');
    if (/(^|\/)(vendor|admin)\//.test(rel)) continue;
    const where = rel + (x.line ? ':' + x.line : '');
    const msg = `${x.name}: ${(x.snippet || '').slice(0, 110)}`;
    // flat-type-hierarchy: a statikus elemzés a clamp()-os méreteket nem érti, ezt a betöltött oldalon mérjük (cim-hierarchia)
    // ffd68c: az alapkészlet lámpáinak izzója, valódi fényforrás (kit.css .lampa__izzo)
    if (x.antipattern === 'dark-glow' && /ffd68c/i.test(x.snippet || '')) continue;
    const soft = x.severity === 'advisory' || x.category !== 'slop' || x.antipattern === 'flat-type-hierarchy' || /^(jogi|404)\.html$/.test(rel);
    (soft ? warn : fail)(x.antipattern, where, msg);
  }
}

/* ---------- 2. a betöltött oldal ---------- */
// betűk, amiket az AI-eszközök reflexből választanak (Krebs, r/UXDesign, Anthropic, Impeccable, avoid-ai-design T1/T2)
const SLOP_FONTS = ['Inter', 'Roboto', 'Open Sans', 'Lato', 'Arial', 'Helvetica', 'Poppins', 'Montserrat', 'Jost', 'Geist', 'Geist Mono', 'Space Grotesk',
  'Space Mono', 'Instrument Serif', 'Instrument Sans', 'Fraunces', 'Bricolage Grotesque', 'Sora', 'Syne', 'Young Serif', 'Bodoni Moda', 'Cal Sans',
  'Playfair Display', 'Playfair', 'Cormorant', 'Cormorant Garamond', 'DM Serif Display', 'DM Serif Text', 'DM Sans', 'DM Mono', 'Plus Jakarta Sans',
  'Manrope', 'Outfit', 'Satoshi', 'General Sans', 'Clash Display', 'JetBrains Mono', 'IBM Plex Mono', 'Recoleta', 'Newsreader'];
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', '-apple-system', 'blinkmacsystemfont', 'segoe ui', 'emoji', 'math', 'inherit']);

async function scanPage(browser, url, file, lang, w) {
  const where = `${file} ${lang} ${w}px`;
  const c = await browser.newContext({ viewport: { width: w, height: 900 }, ...(w < 800 ? { hasTouch: true, isMobile: true } : {}), reducedMotion: 'no-preference' });
  await c.addInitScript(([k, l]) => { try { localStorage.setItem(k + '-lang', l); sessionStorage.setItem(k + '-intro', '1'); } catch (e) {} }, [rovid, lang]);
  const p = await c.newPage();
  await p.goto(`${url}/${file}`, { waitUntil: 'load' });
  await p.waitForTimeout(900);
  await p.evaluate(async () => { // végiggörget, hogy minden betöltődjön és megjelenjen
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * .8) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
    scrollTo(0, 0); await document.fonts.ready;
  });
  await p.waitForTimeout(500);
  const r = await p.evaluate((SLOP) => {
    const out = {};
    const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01 && b.width > 0 && b.height > 0; };
    const all = [...document.body.querySelectorAll('*')].filter(e => !e.closest('script,style,noscript,svg,[aria-hidden="true"].dekor'));
    const textEls = all.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1) && vis(e));
    const txt = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const first = ff => ff.split(',')[0].trim().replace(/^["']|["']$/g, '');
    // betűk karakterszám szerint
    const fam = {}; for (const e of textEls) { const f = first(getComputedStyle(e).fontFamily); fam[f] = (fam[f] || 0) + txt(e).length; }
    out.fonts = fam;
    out.slop = Object.keys(fam).filter(f => SLOP.some(s => f.toLowerCase() === s.toLowerCase() || f.toLowerCase().startsWith(s.toLowerCase() + ' ')));
    out.notLoaded = Object.keys(fam).filter(f => !['serif', 'sans-serif', 'monospace', 'system-ui'].includes(f.toLowerCase()) && !document.fonts.check(`16px "${f}"`) );
    out.notLoaded = out.notLoaded.filter(f => ![...document.fonts].some(ff => ff.family.replace(/["']/g, '') === f && ff.status === 'loaded'));
    // kiemelt szó a címben: a cím egy része más színű, dőlt, vastagabb vagy más betűs
    out.accent = [];
    for (const h of document.querySelectorAll('h1,h2,h3')) {
      if (!vis(h)) continue; const hs = getComputedStyle(h);
      for (const k of h.querySelectorAll('em,i,strong,b,span,mark')) {
        if (!vis(k) || !k.textContent.trim() || k.textContent.trim() === h.textContent.trim()) continue;
        const ks = getComputedStyle(k);
        if (ks.color !== hs.color || ks.fontStyle !== hs.fontStyle || Math.abs(parseInt(ks.fontWeight) - parseInt(hs.fontWeight)) >= 200 || first(ks.fontFamily) !== first(hs.fontFamily) || /gradient/.test(ks.backgroundImage))
          out.accent.push(h.textContent.trim().slice(0, 50));
      }
    }
    // nagybetűs, ritkított apró címkék (kicker / eyebrow)
    out.caps = textEls.filter(e => { const s = getComputedStyle(e); const t = txt(e); return t.length >= 3 && t.length < 40 && parseFloat(s.fontSize) < 16 && (s.textTransform === 'uppercase' || (t === t.toUpperCase() && /[A-ZÁÉÍÓÖŐÚÜŰ]{3}/.test(t))) && parseFloat(s.letterSpacing) / parseFloat(s.fontSize) > 0.06; }).map(e => txt(e).slice(0, 30));
    out.kicker = [...document.querySelectorAll('h1,h2')].filter(h => { const pr = h.previousElementSibling; if (!pr || !vis(pr)) return false; const s = getComputedStyle(pr); return pr.textContent.trim().length < 40 && (s.textTransform === 'uppercase' || s.fontFamily.toLowerCase().includes('mono')) && parseFloat(s.fontSize) < 15; }).length;
    // szöveges jelek
    const body = document.body.innerText;
    out.arrows = [...document.querySelectorAll('a,button')].filter(e => vis(e) && /[→↗➔➜⟶]/.test(e.textContent)).map(e => e.textContent.trim().slice(0, 30));
    out.dots = (body.match(/\S+ · \S+ · \S+/g) || []).slice(0, 3);
    out.emdash = (body.match(/.{0,25}—.{0,25}/g) || []).slice(0, 3);
    out.ellipsis = (body.match(/\S*\.\.\.\S*/g) || []).slice(0, 3);
    out.emoji = (body.match(/\p{Extended_Pictographic}/gu) || []).filter(c => !/[©®™]/.test(c)).slice(0, 5);
    out.stars = /★{4,}|⭐{3,}/.test(body);
    out.numbers = textEls.filter(e => /^0[1-9]\.?$/.test(txt(e))).length;
    out.titleCase = [...document.querySelectorAll('h1,h2,h3,button,a,nav li')].filter(e => vis(e) && document.documentElement.lang === 'hu').map(e => e.textContent.trim()).filter(t => { const w = t.split(/\s+/).filter(x => /^[a-záéíóöőúüű]/i.test(x) && x.length > 2); return w.length >= 3 && w.every(x => /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(x) && x !== x.toUpperCase()); }).slice(0, 3);
    // felületek
    const sat = c => { const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/); if (!m) return null; const [r, g, b] = [m[1], m[2], m[3]].map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return { h, s, l }; };
    out.glow = 0; out.stripe = 0; out.glass = 0; out.orb = 0; out.purple = 0; out.pulse = 0; out.gradText = 0; const radii = {};
    for (const e of all) {
      if (!vis(e)) continue; const s = getComputedStyle(e); const b = e.getBoundingClientRect();
      for (const sh of (s.boxShadow === 'none' ? [] : s.boxShadow.split(/,(?![^(]*\))/))) { const col = sat(sh); const blur = (sh.match(/(-?[\d.]+)px/g) || []).map(parseFloat); if (col && col.s > .45 && (blur[2] || 0) >= 14) { out.glow++; break; } }
      if (parseFloat(s.textShadow === 'none' ? 0 : 1) && sat(s.textShadow)?.s > .45 && /\s([1-9]\d)px/.test(s.textShadow)) out.glow++;
      const bl = parseFloat(s.borderLeftWidth), bt = parseFloat(s.borderTopWidth), br = parseFloat(s.borderRightWidth), bb = parseFloat(s.borderBottomWidth);
      if (b.height > 40 && b.width > 120 && ((bl >= 2 && br === 0 && bt === 0 && sat(s.borderLeftColor)?.s > .35) || (bt >= 3 && bb === 0 && bl === 0 && br === 0 && sat(s.borderTopColor)?.s > .35 && parseFloat(s.borderRadius) > 0))) out.stripe++;
      if (s.backdropFilter && s.backdropFilter !== 'none' && b.width < innerWidth * .95) out.glass++;
      if (/blur\((\d{2,})px\)/.test(s.filter) && parseFloat(s.borderRadius) >= Math.min(b.width, b.height) / 2.2) out.orb++;
      if (/clip/.test(s.webkitBackgroundClip + s.backgroundClip) && /gradient/.test(s.backgroundImage) && (s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || s.color === 'rgba(0, 0, 0, 0)')) out.gradText++;
      if (e.matches('a,button,[role=button]')) { const c = sat(s.backgroundColor); if (c && c.s > .4 && c.h >= 235 && c.h <= 290 && c.l > .2) out.purple++; }
      if (s.animationIterationCount === 'infinite' && s.animationName !== 'none' && b.width < 40 && b.height < 40) out.pulse++;
      const rad = parseFloat(s.borderTopLeftRadius); if (rad > 0 && rad < 40 && b.width > 60 && b.height > 30 && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0)) radii[rad] = (radii[rad] || 0) + 1;
    }
    out.radii = radii;
    const fs = e => e ? parseFloat(getComputedStyle(e).fontSize) : 0;
    const h1 = [...document.querySelectorAll('h1')].find(vis), para = [...document.querySelectorAll('main p')].find(vis);
    out.hier = h1 && para ? fs(h1) / fs(para) : 9;
    out.balance = [...document.querySelectorAll('h1,h2')].filter(h => vis(h) && !/balance|pretty/.test(getComputedStyle(h).textWrap || getComputedStyle(h).textWrapStyle || '')).length;

    // --- szerkezet és szín (2026-12-06) ---
    const rgb = c => { const m = (c || '').match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/); return m && (m[4] === undefined || +m[4] > .5) ? [+m[1], +m[2], +m[3]] : null; };
    const near = (a, hex, d) => { if (!a) return false; const b = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < d; };
    const bgOf = e => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c) return c; } return [255, 255, 255]; };
    const pageBg = bgOf(document.querySelector('main') || document.body);
    const accents = []; for (const e of document.querySelectorAll('a,button,h1,h2,h3,.btn,[class*=gomb]')) { if (!vis(e)) continue; const s = getComputedStyle(e); for (const c of [s.backgroundColor, s.color, s.borderTopColor]) { const v = rgb(c); const t = sat(c); if (v && t && t.s > .35 && t.l > .15 && t.l < .85) accents.push({ v, t }); } }
    const bigBgs = [pageBg, ...all.filter(e => { const b = e.getBoundingClientRect(); return vis(e) && b.width > innerWidth * .6 && b.height > 250; }).map(e => rgb(getComputedStyle(e).backgroundColor)).filter(Boolean)];
    out.claudeLook = bigBgs.some(bg => ['#F4F1EA', '#FAF9F5', '#F5F0E8', '#F3EEE3', '#FAF7F2'].some(h => near(bg, h, 14))) && accents.some(a => ['#D97757', '#C96442', '#CC785C', '#DA7756', '#C15F3C'].some(h => near(a.v, h, 40)));
    const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
    out.acid = lum(pageBg) < .09 && accents.some(a => a.t.s > .75 && a.t.l > .4 && ((a.t.h >= 65 && a.t.h <= 150) || (a.t.h >= 170 && a.t.h <= 195)));
    out.mono = textEls.filter(e => { const s = getComputedStyle(e); return /mono|courier|code/i.test(s.fontFamily.split(',')[0]) && parseFloat(s.fontSize) < 15 && txt(e).length < 60; }).map(e => txt(e).slice(0, 25));
    out.cards = 0;
    for (const par of document.querySelectorAll('body *')) { const k = [...par.children].filter(vis); if (k.length < 3 || k.length > 6) continue;
      const b0 = k[0].getBoundingClientRect(); if (b0.width < 140) continue;
      const same = k.every(x => { const b = x.getBoundingClientRect(); return Math.abs(b.width - b0.width) < 3 && Math.abs(b.height - b0.height) < 6; });
      const icony = k.every(x => x.querySelector('h2,h3,h4') && x.querySelector('p') && [...x.querySelectorAll('svg,img,i')].some(i => { const b = i.getBoundingClientRect(); return b.width > 0 && b.width <= 72 && b.height <= 72; }));
      if (same && icony) out.cards++; }
    const boxy = e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return b.width > 100 && b.height > 40 && parseFloat(s.borderTopLeftRadius) > 0 && (parseFloat(s.borderTopWidth) > 0 || rgb(s.backgroundColor) || s.boxShadow !== 'none'); };
    out.nested = all.filter(e => vis(e) && boxy(e) && [...e.querySelectorAll('*')].some(x => boxy(x) && [...x.querySelectorAll('*')].some(boxy))).length;
    out.bigNum = textEls.filter(e => { const b = e.getBoundingClientRect(); return b.top < innerHeight && parseFloat(getComputedStyle(e).fontSize) >= 72 && /^[\d\s.,+%×x/]+$/.test(txt(e)); }).map(txt).slice(0, 2);
    out.iconLib = !!document.querySelector('svg.lucide,[class*="lucide-"],svg.feather,[class*="heroicon"],i[class*="fa-"],.material-icons,.material-symbols-outlined,[class*="ph-"],iconify-icon');
    const secs = [...document.querySelectorAll('main section, main > div')].filter(vis);
    const rv = {}; for (const sct of secs) { const toks = new Set([sct, ...sct.querySelectorAll('*')].flatMap(x => [...x.classList, ...Object.keys(x.dataset).map(d => 'data-' + d)]).filter(t => /reveal|fade|anim|aos|appear|felbukkan|megjelen|beuszik|sr-/i.test(t))); toks.forEach(t => rv[t] = (rv[t] || 0) + 1); }
    out.sameReveal = secs.length >= 4 ? Object.entries(rv).filter(([, n]) => n / secs.length >= .8).map(([t]) => t) : [];
    const lc = body.toLowerCase();
    const HARD = ['nem csupán', 'fedezze fel', 'fedezd fel', 'legyen szó', 'kulináris utazás', 'ízek harmóniája', 'páratlan élmény', 'felejthetetlen élmény', 'egyedülálló élmény', 'varázslatos hangulat', 'fáradjon beljebb', 'válasszon bátran', 'gondosan válogatott', 'kényeztesse', 'minden falat', 'a város szívében', 'ahol a hagyomány', 'entdecken sie', 'tauchen sie ein', 'unvergessliches erlebnis', 'mehr als nur', 'ein ort, an dem', 'elevate', 'seamless', 'unlock', 'delve', 'nestled', 'a testament to', "whether you're", 'more than just', 'embark', 'unforgettable experience', 'curated', 'crafted with', 'look no further', 'in the heart of'];
    const SOFT = ['várjuk szeretettel', 'szenvedély', 'prémium minőség', 'tökéletes választás', 'élmény', 'különleges', 'exkluzív', 'egyedi hangulat', 'erlebnis', 'experience'];
    out.phrases = HARD.filter(x => lc.includes(x)); out.phrasesSoft = SOFT.filter(x => lc.includes(x));
    if (/nem csak .{1,40}, hanem/i.test(body)) out.phrases.push('nem csak…, hanem');
    if (/ahol (a|az) .{1,30} találkozik/i.test(body)) out.phrases.push('ahol a … találkozik');
    if (/where .{1,30} meets/i.test(body)) out.phrases.push('where … meets');
    out.triad = [...document.querySelectorAll('h1,h2,h3')].filter(vis).map(h => h.textContent.trim()).filter(t => /^[^,.]{2,22}, [^,.]{2,22} (és|und|and|&) [^,.]{2,22}\.?$/i.test(t)).slice(0, 2);
    return out;
  }, SLOP_FONTS);
  await c.close();

  const fontList = Object.entries(r.fonts).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  if (r.slop.length) fail('betu-sablon', where, 'AI-sablonbetű: ' + r.slop.join(', ') + ' (válassz műhelybetűt vagy ritkább családot, lásd a kutatás 2. fejezetét)');
  if (r.notLoaded.length) fail('betu-nincs-betoltve', where, 'a CSS-ben szerepel, de nem töltődött be: ' + r.notLoaded.join(', '));
  if (fontList.filter(f => !GENERIC.has(f.toLowerCase())).length > 3) warn('betu-tul-sok', where, 'több mint 3 betűcsalád: ' + fontList.join(', '));
  if (r.accent.length) fail('kiemelt-szo-cimben', where, 'a cím egy része más színű/dőlt/vastag: „' + r.accent[0] + '”');
  if (r.caps.length >= 3) fail('nagybetus-cimkek', where, `${r.caps.length} apró, ritkított nagybetűs címke (pl. ${r.caps.slice(0, 3).join(' | ')})`);
  else if (r.caps.length) warn('nagybetus-cimkek', where, 'apró nagybetűs címke: ' + r.caps.join(' | '));
  if (r.kicker >= 2) fail('kicker-cim-folott', where, `${r.kicker} cím fölött apró nagybetűs/mono címke`);
  if (r.arrows.length) fail('nyil-gombban', where, 'nyíl a gomb/link szövegében: ' + r.arrows.slice(0, 3).join(' | '));
  if (r.dots.length) warn('pontozott-sor', where, '„A · B · C” sor: ' + r.dots[0]);
  if (r.emdash.length) fail('gondolatjel', where, 'gondolatjel a szövegben: „' + r.emdash[0] + '”');
  if (r.ellipsis.length) warn('harom-pont', where, 'három pont a „…” helyett: ' + r.ellipsis[0]);
  if (r.emoji.length) fail('emoji', where, 'emoji a szövegben: ' + r.emoji.join(' '));
  if (r.stars) fail('csillagsor', where, 'öt csillag sor a véleményeknél');
  if (r.numbers >= 3) warn('szamozas-01', where, `${r.numbers} db 01/02/03 jelölés: csak akkor jó, ha tényleg sorrend`);
  if (r.titleCase.length) fail('title-case', where, 'Minden Szó Nagybetűs a magyar szövegben: ' + r.titleCase[0]);
  if (r.glow) fail('szines-ragyogas', where, `${r.glow} elemen színes ragyogó árnyék`);
  if (r.stripe >= 2) fail('szines-szegelycsik', where, `${r.stripe} dobozon színes bal/felső szegélycsík`);
  if (r.glass >= 2) fail('uveg', where, `${r.glass} üvegkártya (backdrop-filter)`);
  if (r.orb) fail('elmosott-gomb', where, `${r.orb} elmosott színes gömb/folt`);
  if (r.gradText) fail('atmenetes-szoveg', where, 'színátmenetes szöveg');
  if (r.purple) fail('lila-gomb', where, `${r.purple} lila/indigó gomb`);
  if (r.pulse) warn('pulzalo-pont', where, `${r.pulse} apró, végtelenül animált elem (pulzáló pötty?) – csak valódi élő adat mellett`);
  const rv = Object.entries(r.radii).sort((a, b) => b[1] - a[1]); const tot = rv.reduce((s, x) => s + x[1], 0);
  if (tot >= 6 && rv[0][1] / tot > .85 && +rv[0][0] >= 6) warn('egyforma-lekerekites', where, `${tot} doboz közül ${rv[0][1]} ugyanazzal a ${rv[0][0]} px lekerekítéssel`);
  if (r.hier < 1.6) fail('cim-hierarchia', where, `a h1 csak ${r.hier.toFixed(2)}× akkora, mint a szöveg (legalább 1,6×, inkább 3× kell)`);
  if (r.balance && w >= 1280) warn('text-wrap', where, `${r.balance} főcímen nincs text-wrap: balance`);

  if (r.claudeLook) fail('claude-szinek', where, 'krém háttér + terrakotta kiemelés: ez a „Claude-kinézet”, a leggyakoribb AI-paletta');
  if (r.acid) fail('sav-kiemeles', where, 'majdnem fekete háttér + egy neon (sav-zöld/türkiz) kiemelés: második rendű AI-alapértelmezés');
  if (r.mono.length >= 3) fail('mono-cimkek', where, `${r.mono.length} apró monospace címke (pl. ${r.mono.slice(0, 3).join(' | ')}): csak ha a történethez kötődik`);
  if (r.cards) fail('egyforma-kartyak', where, `${r.cards} sor egyforma ikon + cím + szöveg kártya (a legismertebb AI-sablon)`);
  if (r.nested >= 2) warn('doboz-a-dobozban', where, `${r.nested} helyen lekerekített doboz a dobozban a dobozban`);
  if (r.bigNum.length) warn('nagy-szam', where, 'óriás szám az első képernyőn: ' + r.bigNum.join(' | '));
  if (r.iconLib) fail('ikonkeszlet', where, 'általános ikonkészlet (Lucide/Feather/Heroicons/Font Awesome/Material): saját vagy a helyhez kötött jel kell');
  if (r.sameReveal.length) warn('ugyanaz-a-megjelenes', where, `a szakaszok 80%-a ugyanazzal a megjelenéssel jön be (${r.sameReveal.join(', ')}): változtass vagy hagyd el`);
  if (r.phrases.length) fail('ai-szoveg', where, 'AI-szófordulat: ' + r.phrases.slice(0, 4).join(' | '));
  if (r.phrasesSoft.length >= 2) warn('ai-szoveg-gyanus', where, 'gyakori töltelékszavak: ' + r.phrasesSoft.join(' | '));
  if (r.triad.length) warn('harmas-cim', where, 'hármas felsorolás a címben: ' + r.triad[0]);
  // halmozás: egy-egy jel még lehet véletlen, 4 különböző együtt már AI-oldal (Krebs, 1590 oldal)
  const tells = new Set([...fails, ...warns].filter(x => x.includes(`] ${where}:`)).map(x => x.slice(1, x.indexOf(']'))).filter(id => !['text-wrap', 'impeccable', 'teszt'].includes(id)));
  if (tells.size >= 4) fail('halmozas', where, `${tells.size} különböző AI-jel egy oldalon (${[...tells].join(', ')}): külön-külön kicsi, együtt elárulja`);
}

/* ---------- 3. forráskód ---------- */
function scanSource() {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (/^(vendor|admin|fonts|img)$/.test(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
  const files = walk(SITE).filter(f => /\.(html|css|js|mjs)$/.test(f) && !/\.min\./.test(f));
  const SECTION = /(<!--|\/\*|\/\/)\s*(=+\s*)?(hero|features?|pricing|testimonials?|footer|header|navbar|navigation|cta|about|contact|section|gallery|faq)(\s+section)?\s*(=+\s*)?(-->|\*\/|$)/i;
  for (const f of files) {
    const rel = path.relative(SITE, f), src = fs.readFileSync(f, 'utf8');
    const lines = src.split('\n'); let restating = 0;
    const sec = lines.filter(l => SECTION.test(l.trim())).length;
    if (sec >= 2) fail('szakasz-komment', rel, `${sec} szakaszt megnevező komment (pl. „<!-- Hero Section -->”): töröld, vagy írd le a döntést`);
    lines.forEach((l, i) => {
      if (/console\.(log|debug|info)\(/.test(l) && !/\.css$/.test(f)) fail('console-log', `${rel}:${i + 1}`, 'console.log maradt a kódban');
      if (/lovable|gpt-engineer|v0\.dev|bolt\.new|data-start=|data-end=|Generated by|generated with (ai|chatgpt|claude)/i.test(l)) fail('generator-nyom', `${rel}:${i + 1}`, 'generátor-nyom: ' + l.trim().slice(0, 80));
      if (/transition\s*:\s*all\b/.test(l)) fail('transition-all', `${rel}:${i + 1}`, 'transition: all (sorold fel a mozgó tulajdonságokat)');
      if (/(\/\/|\/\*|<!--).*\p{Extended_Pictographic}/u.test(l)) fail('emoji-kodban', `${rel}:${i + 1}`, 'emoji kommentben');
      if (/(\/\/|\/\*|<!--)\s*(initialize|init the|add event listener|get the|set the|create (a|the)|function to|handle the|main container|wrapper for|this (function|code|section))/i.test(l)) restating++;
      if (/\bclass=["'][^"']*\b(hero-section|cta-button|feature-card|features-grid|testimonial-card|pricing-card|glass-card|gradient-text|section-title|card-grid)\b/.test(l)) warn('ai-osztalynev', `${rel}:${i + 1}`, 'sablonos osztálynév: ' + (l.match(/(hero-section|cta-button|feature-card|features-grid|testimonial-card|pricing-card|glass-card|gradient-text|section-title|card-grid)/) || [''])[0]);
      if (/\b(bg-gradient-to-[a-z]+|from-(purple|indigo|violet|pink)-\d{3})\b/.test(l)) fail('tailwind-atmenet', `${rel}:${i + 1}`, 'Tailwind lila/indigó színátmenet');
    });
    if (restating >= 3) fail('magyarazo-komment', rel, `${restating} kommentár csak elmondja, amit a kód csinál (AI-szokás): töröld vagy írd le a miértet`);
  }
}

const t0 = Date.now();
impeccable();
scanSource();
const { srv, url } = await serve();
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
for (const f of PAGES.filter(f => !/^(jogi|404)\.html$/.test(f))) for (const l of LANGS) for (const w of [1440, 375]) {
  try { await scanPage(browser, url, f, l, w); } catch (e) { fail('teszt', `${f} ${l} ${w}px`, 'elakadt: ' + String(e.message).split('\n')[0].slice(0, 140)); }
}
await browser.close(); srv.close();

const rep = { ido_mp: Math.round((Date.now() - t0) / 1000), hibak: fails, figyelmeztetesek: warns, kivetelek: [...kivetelek] };
fs.mkdirSync(path.join(ROOT, 'teszt', 'eredmeny'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'teszt', 'eredmeny', 'ai-szuro.json'), JSON.stringify(rep, null, 2));
console.log(`AI-jel szűrő: ${PAGES.length} oldal, ${LANGS.length} nyelv, gép + telefon, ${rep.ido_mp} mp`);
rep.kivetelek.forEach(k => console.log('  ~ kivétel: ' + k));
warns.forEach(w => console.log('  ! ' + w));
if (fails.length) { console.log(`BUKOTT, ${fails.length} AI-jel:`); fails.slice(0, 60).forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('ÁTMENT ✓');
