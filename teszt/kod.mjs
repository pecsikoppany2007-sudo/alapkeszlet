// Minőségkapu, 2. rész: teljes kódellenőrzés. Futtatás: npm run kod   (az npm test is lefuttatja)
// Amit egy profi stúdió átadás előtt végignéz, és a kapu többi része nem:
//  A. forrás: HTML-érvényesség (html-validate), minden belső hivatkozás és horgony létezik, felesleges fájlok, ottfelejtett
//     TODO/lorem/debugger/eval, target=_blank rel nélkül, tel:/mailto: formátum, lang/charset/viewport (nagyítás tiltva = hiba),
//     _headers biztonsági fejlécek és gyorsítótár-verziózás, manifest, robots.txt, sitemap
//  B. betöltött oldal: billentyűzetes fókusz minden elemen látszik, JavaScript nélkül is olvasható, elmozdulás (CLS),
//     halott CSS, homályos vagy túl nagy képek, ő/ű minden betűben, érintési célméret, semmitmondó linkszöveg, magyar tipográfia
// Kivétel csak indoklással: oldal.json → "kod_kivetel": { "szabály-azonosító": "miért" }
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serve } from './szerver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'oldal.json'), 'utf8'));
const KIV = cfg.kod_kivetel || {};
const rovid = cfg.rovid || 'oldal';
const LANGS = cfg.nyelvek || ['hu'];
const exe = process.env.CHROME_PATH;
const SKIPDIR = /^(vendor|admin)$/;

const fails = [], warns = [], kivetelek = new Set();
const add = (arr, id, where, msg) => { if (KIV[id]) { kivetelek.add(`${id}: ${KIV[id]}`); return; } const s = `[${id}] ${where}: ${msg}`; if (!arr.includes(s)) arr.push(s); };
const fail = (id, where, msg) => add(fails, id, where, msg);
const warn = (id, where, msg) => add(warns, id, where, msg);

const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (SKIPDIR.test(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const FILES = walk(SITE);
const rel = f => path.relative(SITE, f).split(path.sep).join('/');
const HTML = FILES.filter(f => f.endsWith('.html'));
const CODE = FILES.filter(f => /\.(html|css|js|mjs|json|webmanifest|xml|txt)$/.test(f) && !/\.min\./.test(f));
const PAGES = HTML.map(rel).filter(f => f !== '404.html');
const read = f => fs.readFileSync(f, 'utf8');

/* ---------- A1. HTML-érvényesség ---------- */
function validate() {
  let out = '';
  try { out = execFileSync('npx', ['--no-install', 'html-validate', '--formatter', 'json', ...HTML.map(rel)], { cwd: SITE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120e3 }); }
  catch (e) { out = e.stdout || ''; if (!out) { (process.env.KAPU_HELYI ? warn : fail)('html-ervenyes', 'eszköz', (process.env.KAPU_HELYI ? 'helyben kihagyva, a GitHub Action futtatja; ' : '') + 'a html-validate nem futott le: ' + String(e.message).split('\n')[0].slice(0, 120)); return; } }
  let list; try { list = JSON.parse(out); } catch { fail('html-ervenyes', 'eszköz', 'olvashatatlan kimenet'); return; }
  for (const f of list) for (const m of f.messages) (m.severity === 2 ? fail : warn)('html-ervenyes', `${path.relative(SITE, path.resolve(SITE, f.filePath))}:${m.line}`, `${m.ruleId}: ${m.message.slice(0, 140)}`);
}

/* ---------- A2. hivatkozások, horgonyok, felesleges fájlok ---------- */
const ids = {}; // oldal → id-k
for (const f of HTML) ids[rel(f)] = new Set([...read(f).matchAll(/\sid=["']([^"']+)["']/g)].map(m => m[1]));
const referenced = new Set();
function refs() {
  for (const f of CODE) {
    const r = rel(f), src = read(f), dir = path.posix.dirname(r);
    const found = [];
    if (/\.html$/.test(f)) {
      for (const m of src.matchAll(/\s(?:href|src|poster|data-src|data-kep|action)=["']([^"']+)["']/g)) found.push(m[1]);
      for (const m of src.matchAll(/\scontent=["']([^"'#][^"']*\.(?:jpe?g|png|webp|avif|svg|ico))["']/gi)) found.push(m[1]);
      for (const m of src.matchAll(/\s(?:srcset|data-srcset)=["']([^"']+)["']/g)) m[1].split(',').forEach(x => found.push(x.trim().split(/\s+/)[0]));
    }
    if (/\.(css|html)$/.test(f)) for (const m of src.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) found.push(m[1]);
    if (/\.(js|mjs|json|webmanifest)$/.test(f)) for (const m of src.matchAll(/["'`]((?:\.{0,2}\/)?(?:img|fonts|data|css|js|video)\/[^"'`\s?#]+\.[a-z0-9]{2,5})/gi)) found.push(m[1]);
    for (let u of found) {
      u = u.trim();
      const own = [cfg.netlify, cfg.domain && 'https://' + cfg.domain].filter(Boolean).find(o => u.startsWith(o + '/'));
      if (own) u = u.slice(own.length);
      if (!u || /^(https?:|mailto:|tel:|data:|blob:|javascript:|\/\/|\$|\{)/i.test(u) || u.includes('${')) continue;
      const [p0, hash] = u.split('#'); const p = p0.split('?')[0];
      if (!p) { // ugyanazon az oldalon horgony
        if (hash && /\.html$/.test(f) && !ids[r]?.has(decodeURIComponent(hash)) && hash !== 'top' && hash !== '') fail('horgony', r, `#${hash} cél nincs az oldalon`);
        continue;
      }
      if (/\.html$/.test(f) && !/\.[a-z0-9]{2,5}$/i.test(p) && !p.endsWith('/')) continue; // meta content szöveg, nem út
      const target = p.startsWith('/') ? p.slice(1) : path.posix.normalize(path.posix.join(/\.(js|mjs|json|webmanifest)$/.test(f) ? '' : dir, p));
      let t = target.endsWith('/') ? target + 'index.html' : target;
      if (/^(js\/vendor|admin)\//.test(t)) continue;
      referenced.add(t);
      if (!fs.existsSync(path.join(SITE, t)) && !fs.existsSync(path.join(SITE, t + '.html'))) fail('hianyzo-fajl', r, `hivatkozott fájl nem létezik: ${u}`);
      else if (hash && t.endsWith('.html') && !ids[t]?.has(decodeURIComponent(hash))) fail('horgony', r, `${u}: a #${hash} cél nincs meg`);
    }
  }
  for (const m of JSON.stringify(cfg).matchAll(/"((?:img|fonts|data|video)\/[^"]+)"/g)) referenced.add(m[1]);
  const SPECIAL = /^(404\.html|robots\.txt|sitemap\.xml|_headers|_redirects|favicon\.(svg|ico)|apple-touch-icon\.png|site\.webmanifest|[^/]+\.html)$/;
  for (const f of FILES) { const r = rel(f); if (/(^|\/)\./.test(r) || SPECIAL.test(r) || referenced.has(r) || /^js\/kit\//.test(r)) continue;
    if (/^(img|fonts|data|video|css|js)\//.test(r)) warn('felesleges-fajl', r, `semmi nem hivatkozik rá (${Math.round(fs.statSync(f).size / 1024)} KB): töröld, vagy kösd be`); }
}

/* ---------- A3. ottfelejtett dolgok, veszélyes kód, linkek, fej ---------- */
function source() {
  for (const f of CODE) {
    const r = rel(f), lines = read(f).split('\n');
    lines.forEach((l, i) => {
      const at = `${r}:${i + 1}`;
      if (/lorem ipsum|\bdolor sit amet\b/i.test(l)) fail('lorem', at, 'lorem ipsum maradt');
      if (/\b(TODO|FIXME|XXX|HACK)\b/.test(l)) fail('todo', at, 'ottfelejtett jegyzet: ' + l.trim().slice(0, 70));
      if (/\.(js|mjs)$/.test(f)) {
        if (/^\s*debugger\s*;?/.test(l)) fail('debugger', at, 'debugger maradt');
        if (/\beval\s*\(|new Function\s*\(|document\.write\s*\(/.test(l)) fail('veszelyes-kod', at, 'eval / new Function / document.write');
        if (/\balert\s*\(|\bconfirm\s*\(|\bprompt\s*\(/.test(l) && !/\/\//.test(l.split(/alert|confirm|prompt/)[0])) fail('alert', at, 'böngésző-párbeszéd (alert/confirm/prompt)');
        if (/\.innerHTML\s*=\s*[^;]*(location|search|hash|getItem|value)\b/.test(l)) fail('xss', at, 'felhasználói adat innerHTML-be: textContent kell');
      }
      if (/\.html$/.test(f)) {
        for (const m of l.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/g)) if (!/rel=["'][^"']*noopener/.test(m[0])) fail('blank-rel', at, 'target="_blank" rel="noopener" nélkül');
        for (const m of l.matchAll(/href=["']tel:([^"']+)["']/g)) if (!/^\+\d{6,15}$/.test(m[1])) fail('tel-formatum', at, `tel: csak +36… szóköz nélkül: ${m[1]}`);
        for (const m of l.matchAll(/href=["']mailto:([^"'?]+)/g)) if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(m[1])) fail('mailto-formatum', at, `hibás e-mail: ${m[1]}`);
        if (/<a\b[^>]*href=["']#["']/.test(l)) fail('ures-link', at, 'href="#" link: gomb kell (button) vagy valódi cél');
        if (/style=["'][^"']{120,}/.test(l)) warn('inline-stilus', at, 'hosszú inline style: tedd CSS-be');
      }
      if (/\.css$/.test(f) && /!important/.test(l) && !/prefers-reduced-motion|\[hidden\]/.test(l)) warn('important', at, '!important');
    });
  }
  for (const f of HTML) {
    const r = rel(f), s = read(f);
    if (!/<html[^>]*\slang=["'][a-z]{2}/i.test(s)) fail('lang', r, 'nincs lang a <html>-en');
    if (!/<meta\s+charset=["']?utf-8/i.test(s)) fail('charset', r, 'nincs <meta charset="utf-8">');
    const vp = s.match(/<meta\s+name=["']viewport["']\s+content=["']([^"']+)/i);
    if (!vp) fail('viewport', r, 'nincs viewport meta');
    else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(vp[1])) fail('viewport', r, 'a nagyítás tiltva (akadálymentességi hiba)');
    if (r !== '404.html' && !/<link[^>]+rel=["'][^"']*icon/i.test(s)) fail('favicon', r, 'nincs favicon link');
    if (r !== '404.html' && !/<meta\s+name=["']theme-color/i.test(s)) warn('theme-color', r, 'nincs theme-color');
    // gyorsítótár: ha a css/js egy évig tárolódik, a hivatkozásnak ?v= kell
    const hd = fs.existsSync(path.join(SITE, '_headers')) ? read(path.join(SITE, '_headers')) : '';
    const imm = hd.split(/\n(?=\S)/).filter(b => /Cache-Control:[^\n]*immutable/i.test(b)).map(b => b.split('\n')[0].trim().replace(/\*.*$/, ''));
    for (const m of s.matchAll(/(?:href|src)=["']\/?((?:css|js)\/[^"'?]+\.(?:css|js))(\?v=[^"']+)?["']/g))
      if (!m[2] && imm.some(p => ('/' + m[1]).startsWith(p)) && !/vendor\//.test(m[1])) fail('verzio', r, `${m[1]} egy évig gyorsítótárazott, de nincs ?v= a hivatkozáson (a látogató a régit kapja)`);
  }
  // _headers
  const hp = path.join(SITE, '_headers');
  if (!fs.existsSync(hp)) fail('fejlecek', '_headers', 'nincs _headers fájl');
  else {
    const h = read(hp);
    for (const [k, id] of [['X-Content-Type-Options', 'nosniff'], ['Referrer-Policy', ''], ['Permissions-Policy', '']]) if (!h.includes(k)) fail('fejlecek', '_headers', `hiányzik: ${k}`);
    if (!/X-Frame-Options|frame-ancestors/.test(h)) fail('fejlecek', '_headers', 'hiányzik: X-Frame-Options vagy CSP frame-ancestors (clickjacking)');
    if (!/Strict-Transport-Security/.test(h)) warn('fejlecek', '_headers', 'nincs Strict-Transport-Security (HSTS): élesítéskor tedd be');
    if (!/Content-Security-Policy/.test(h)) warn('fejlecek', '_headers', 'nincs Content-Security-Policy: élesítéskor érdemes');
  }
  const mf = path.join(SITE, 'site.webmanifest');
  if (fs.existsSync(mf)) { try { const m = JSON.parse(read(mf)); if (!m.name || !m.icons?.length) fail('manifest', 'site.webmanifest', 'nincs name vagy icons'); } catch { fail('manifest', 'site.webmanifest', 'hibás JSON'); } }
  if (!fs.existsSync(path.join(SITE, 'robots.txt'))) fail('robots', 'robots.txt', 'nincs robots.txt');
  const noindex = HTML.some(f => /noindex/.test(read(f))) || /noindex/.test(fs.existsSync(hp) ? read(hp) : '');
  if (!noindex && !fs.existsSync(path.join(SITE, 'sitemap.xml'))) fail('sitemap', 'sitemap.xml', 'élesített oldal, de nincs sitemap.xml (eszkozok/elesites.py)');
  for (const f of FILES.filter(f => /\.json$/.test(f))) { try { JSON.parse(read(f)); } catch { fail('json', rel(f), 'hibás JSON'); } }
}

/* ---------- B. a betöltött oldal ---------- */
async function newPage(browser, opts, lang) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference', ...opts });
  await c.addInitScript(([k, l]) => { try { localStorage.setItem(k + '-lang', l); sessionStorage.setItem(k + '-intro', '1'); } catch (e) {} }, [rovid, lang]);
  return { c, p: await c.newPage() };
}
const scrollAll = p => p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * .7) { scrollTo(0, y); await new Promise(r => setTimeout(r, 80)); } scrollTo(0, 0); await document.fonts.ready; });

async function focusCheck(browser, url, file, lang) {
  const where = `${file} ${lang}`;
  const { c, p } = await newPage(browser, {}, lang);
  await p.goto(`${url}/${file}`, { waitUntil: 'load' }); await p.waitForTimeout(600);
  const total = await p.evaluate(() => document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])').length);
  const seen = new Set(); let bad = [], hiddenF = [];
  for (let i = 0; i < Math.min(total + 2, 60); i++) {
    await p.keyboard.press('Tab');
    const r = await p.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const key = e.outerHTML.slice(0, 80) + e.getBoundingClientRect().top;
      const sty = el => { const s = getComputedStyle(el); return [s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? 'o' : '', s.boxShadow, s.textDecorationLine, s.backgroundColor, s.color, s.borderColor].join('|'); };
      const on = sty(e); e.blur(); const off = sty(e); e.focus({ preventScroll: true });
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      const visible = b.width > 1 && b.height > 1 && s.visibility !== 'hidden' && +s.opacity > .05 && !e.closest('[hidden],[inert]');
      return { key, name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), changed: on !== off, visible };
    });
    if (!r) continue; if (seen.has(r.key)) break; seen.add(r.key);
    if (!r.visible) hiddenF.push(r.name); else if (!r.changed) bad.push(r.name);
  }
  if (bad.length) fail('fokusz-lathato', where, `${bad.length} elemen nem látszik a billentyűzetes fókusz (pl. ${bad.slice(0, 3).join(' | ')}): :focus-visible stílus kell`);
  if (hiddenF.length) fail('fokusz-rejtett', where, `a Tab láthatatlan elemre ugrik (${hiddenF.slice(0, 3).join(' | ')}): rejtett menünél inert vagy tabindex=-1`);
  await c.close();
}

async function noJs(browser, url, file) {
  const ctxJ = await browser.newContext({ viewport: { width: 1280, height: 800 } }), pj = await ctxJ.newPage();
  await pj.goto(`${url}/${file}`, { waitUntil: 'load' }); await pj.waitForTimeout(500);
  const withJs = await pj.evaluate(() => document.body.innerText.length); await ctxJ.close();
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: false }), p = await c.newPage();
  await p.goto(`${url}/${file}`, { waitUntil: 'load' });
  const r = await p.evaluate(() => ({ len: document.body.innerText.length, h1: !!document.querySelector('h1') && getComputedStyle(document.querySelector('h1')).visibility !== 'hidden' && +getComputedStyle(document.querySelector('h1')).opacity > .1 }));
  if (r.len < withJs * .5 || !r.h1) fail('js-nelkul', file, `JavaScript nélkül a szöveg ${Math.round(r.len / Math.max(withJs, 1) * 100)}%-a látszik${r.h1 ? '' : ', a h1 rejtve'} (a rejtést .js osztályhoz kösd)`);
  await c.close();
}

async function pageCheck(browser, url, file, lang, mobile) {
  const where = `${file} ${lang} ${mobile ? 'telefon' : 'gép'}`;
  const opts = mobile ? { viewport: { width: 375, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  const { c, p } = await newPage(browser, opts, lang);
  await p.addInitScript(() => { window.__cls = 0; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {} });
  await p.coverage.startCSSCoverage();
  await p.goto(`${url}/${file}`, { waitUntil: 'load' }); await p.waitForTimeout(800);
  await scrollAll(p); await p.waitForTimeout(400);
  const cov = await p.coverage.stopCSSCoverage();
  for (const e of cov) { const u = e.url.replace(url + '/', '').split('?')[0]; if (!/^css\//.test(u) || u === 'css/kit.css') continue; const used = e.ranges.reduce((s, r) => s + r.end - r.start, 0); (cssUse[u] ||= { len: e.text.length, used: new Set() }); e.ranges.forEach(r => cssUse[u].used.add(r.start + ':' + r.end)); cssUse[u].usedLen = Math.max(cssUse[u].usedLen || 0, used); }
  const r = await p.evaluate(([mobile, hu]) => {
    const out = {}; out.cls = window.__cls;
    const vis = e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > .01 && b.width > 2 && b.height > 2; };
    // képek: homályos (kevés pixel) vagy fölöslegesen nagy
    out.blurry = []; out.huge = [];
    for (const i of document.querySelectorAll('img')) { if (!vis(i) || !i.naturalWidth || /\.svg/.test(i.currentSrc)) continue;
      const need = i.getBoundingClientRect().width * devicePixelRatio, fit = getComputedStyle(i).objectFit;
      /* srcset w-leírónál a naturalWidth sűrűséggel osztott CSS-méret, nem a valódi pixel: a valódi szélesség a kiválasztott jelölt w-je */
      let rw = i.naturalWidth; const pic = i.closest('picture'), cur = i.currentSrc;
      for (const e of [...(pic ? pic.querySelectorAll('source') : []), i]) for (const cnd of (e.getAttribute('srcset') || '').split(',')) {
        const [src, d] = cnd.trim().split(/\s+/); if (src && d && /w$/.test(d) && cur.endsWith(src.replace(/^\.?\//, ''))) rw = parseInt(d); }
      const rh = i.naturalHeight * rw / i.naturalWidth;
      const natural = fit === 'cover' ? Math.min(rw, rh * i.getBoundingClientRect().width / i.getBoundingClientRect().height) : rw;
      if (natural < need * .55 && i.getBoundingClientRect().width > 120) out.blurry.push(`${i.currentSrc.split('/').pop()} (${Math.round(natural)} px, kellene ~${Math.round(need)})`);
      if (rw > need * 2.6 && rw > 1200) out.huge.push(`${i.currentSrc.split('/').pop()} (${rw} px, elég ~${Math.round(need)}): sizes/srcset`); }
    // ő/ű a betűkben (mérés: a betűvel és két különböző tartalék betűvel ugyanakkora-e)
    out.noHu = [];
    if (hu) { const cv = document.createElement('canvas').getContext('2d'); const fams = new Set();
      for (const e of document.querySelectorAll('body *')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e)) fams.add(getComputedStyle(e).fontFamily.split(',')[0].trim().replace(/["']/g, ''));
      for (const f of fams) { if (![...document.fonts].some(x => x.family.replace(/["']/g, '') === f && x.status === 'loaded')) continue; /* csak a letöltött webbetűk (a rendszerbetű a látogató gépén múlik) */ const w = fb => { cv.font = `40px "${f}", ${fb}`; return cv.measureText('őŐűŰ').width; }; const base = fb => { cv.font = `40px ${fb}`; return cv.measureText('őŐűŰ').width; };
        if (Math.abs(w('monospace') - base('monospace')) < .5 && Math.abs(w('serif') - base('serif')) < .5 && document.fonts.check(`40px "${f}"`)) out.noHu.push(f); } }
    // érintési célméret (WCAG 2.2: 24×24), a szövegközi linkek kivételével
    out.small = mobile ? [...document.querySelectorAll('a[href],button,input,select,[role=button]')].filter(e => { if (!vis(e)) return false; const b = e.getBoundingClientRect(); const inline = getComputedStyle(e).display === 'inline'; return !inline && (b.width < 24 || b.height < 24); }).map(e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 20)).slice(0, 4) : [];
    // semmitmondó linkszöveg
    out.vague = [...document.querySelectorAll('a[href]')].filter(e => vis(e) && !e.getAttribute('aria-label') && /^((kattints|kattintson) (ide|itt)|kattints|kattintson|ide|itt|tovább|bővebben|részletek|click here|here|read more|learn more|more|mehr|hier|weiter|mehr erfahren)\.?$/i.test(e.textContent.trim())).map(e => e.textContent.trim()).slice(0, 3);
    // magyar tipográfia a látható szövegben
    const t = document.body.innerText;
    out.typo = [];
    if (hu && document.documentElement.lang === 'hu') {
      if (/(^|[\s(])"[^"\n]{1,80}"/.test(t)) out.typo.push('egyenes idézőjel ("…") a „…” helyett');
      const sp = t.match(/\S {2,}\S/); if (sp) out.typo.push('dupla szóköz: „' + sp[0] + '”');
      const pu = t.match(/\S \s*[,.;:!?](\s|$)/); if (pu && !/\d [.:]/.test(pu[0])) out.typo.push('szóköz írásjel előtt: „' + pu[0].trim() + '”');
      const hy = t.match(/\d+\s?-\s?\d+\s?(óra|Ft|perc|fő)/); if (hy) out.typo.push('kötőjel helyett nagykötőjel kell: „' + hy[0] + '” → 10–12');
    }
    return out;
  }, [mobile, LANGS.includes('hu') && lang === 'hu']);
  if (r.cls > .1) fail('cls', where, `az oldal ugrál betöltéskor/görgetéskor (CLS ${r.cls.toFixed(3)}, max 0,1)`); else if (r.cls > .05) warn('cls', where, `CLS ${r.cls.toFixed(3)}`);
  if (r.blurry.length) fail('homalyos-kep', where, 'kevés pixel, homályos: ' + r.blurry.slice(0, 3).join(' | '));
  if (r.huge.length) warn('tul-nagy-kep', where, r.huge.slice(0, 3).join(' | '));
  if (r.noHu.length) fail('betu-ou', where, 'a betűben nincs ő/ű (tartalék betű ugrik be): ' + r.noHu.join(', '));
  if (r.small.length) warn('celmeret', where, 'érintésre 24×24 px-nél kisebb: ' + r.small.join(' | '));
  if (r.vague.length) fail('linkszoveg', where, 'semmitmondó linkszöveg: ' + r.vague.join(' | '));
  r.typo.forEach(x => warn('tipografia', where, x));
  await c.close();
}
const cssUse = {};

const t0 = Date.now();
validate(); refs(); source();
const { srv, url } = await serve();
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
for (const f of PAGES) {
  const run = async (fn, where) => { try { await fn(); } catch (e) { fail('teszt', where, 'elakadt: ' + String(e.message).split('\n')[0].slice(0, 140)); } };
  await run(() => noJs(browser, url, f), f);
  for (const l of LANGS) {
    await run(() => focusCheck(browser, url, f, l), `${f} ${l}`);
    for (const m of [true, false]) await run(() => pageCheck(browser, url, f, l, m), `${f} ${l}`);
  }
}
await browser.close(); srv.close();
for (const [u, x] of Object.entries(cssUse)) { const pct = Math.round((1 - x.usedLen / x.len) * 100); if (pct > 45 && x.len > 4000) warn('halott-css', u, `kb. ${pct}% sehol nem használt (minden oldal, nyelv, telefon és gép után): takaríts`); }

const rep = { ido_mp: Math.round((Date.now() - t0) / 1000), hibak: fails, figyelmeztetesek: warns, kivetelek: [...kivetelek] };
fs.mkdirSync(path.join(ROOT, 'teszt', 'eredmeny'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'teszt', 'eredmeny', 'kod.json'), JSON.stringify(rep, null, 2));
console.log(`Kódellenőrzés: ${HTML.length} HTML, ${CODE.length} fájl, ${LANGS.length} nyelv, ${rep.ido_mp} mp`);
rep.kivetelek.forEach(k => console.log('  ~ kivétel: ' + k));
warns.forEach(w => console.log('  ! ' + w));
if (fails.length) { console.log(`BUKOTT, ${fails.length} hiba:`); fails.slice(0, 80).forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('ÁTMENT ✓');
