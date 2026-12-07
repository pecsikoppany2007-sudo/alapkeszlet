// Minőségkapu helyi módban: felhős konténerben vagy gépen, ahol az npm nem éri el a registryt.
// A globálisan telepített Playwrightot köti be, lefuttatja a kaput, a kódellenőrzést és az AI-szűrőt.
// Ami helyben hiányzik (axe-core, html-validate, impeccable, Lighthouse), azt figyelmeztetésként jelzi:
// a teljes ítéletet a GitHub Action (minosegkapu) adja minden push után. Zöld helyi futás ≠ átadható oldal.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NM = path.join(ROOT, 'node_modules');
const has = m => fs.existsSync(path.join(NM, m, 'package.json'));

if (!has('playwright')) {
  let globalRoot = '';
  try { globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(); } catch {}
  const jeloltek = [globalRoot, '/opt/node22/lib/node_modules', '/opt/npm-tools/node_modules', '/usr/local/lib/node_modules', '/usr/lib/node_modules'].filter(Boolean);
  const forras = jeloltek.find(d => fs.existsSync(path.join(d, 'playwright', 'package.json')));
  if (!forras) { console.error('Nincs Playwright se helyben, se globálisan: futtasd az `npm ci`-t hálózattal, vagy push után nézd a GitHub Actiont.'); process.exit(2); }
  fs.mkdirSync(NM, { recursive: true });
  for (const m of ['playwright', 'playwright-core']) {
    const cel = path.join(NM, m);
    if (!fs.existsSync(cel) && fs.existsSync(path.join(forras, m))) fs.symlinkSync(path.join(forras, m), cel, 'dir');
  }
  console.log(`Playwright bekötve innen: ${forras}`);
}
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync('/opt/pw-browsers')) process.env.PLAYWRIGHT_BROWSERS_PATH = '/opt/pw-browsers';

const hianyzik = ['axe-core', 'html-validate', 'impeccable', 'lighthouse'].filter(m => !has(m));
if (hianyzik.length) console.log(`Helyben hiányzik: ${hianyzik.join(', ')} → ezek a részek csak a GitHub Actionben futnak.\n`);

const env = { ...process.env, KAPU_HELYI: '1' };
let bukott = false;
for (const t of ['kapu.mjs', 'kod.mjs', 'ai-szuro.mjs']) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'teszt', t)], { cwd: ROOT, env, stdio: 'inherit' });
  if (r.status !== 0) bukott = true;
}
if (has('lighthouse') && has('chrome-launcher')) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'teszt', 'lighthouse.mjs')], { cwd: ROOT, env, stdio: 'inherit' });
  if (r.status !== 0) bukott = true;
} else console.log('\nLighthouse kihagyva helyben: a GitHub Action méri (mobil, 3 futás mediánja, ≥ 90).');

console.log(bukott ? '\nHELYI KAPU: BUKOTT' : '\nHELYI KAPU: ÁTMENT (a teljes ítélet a GitHub Actioné: gh run list)');
process.exit(bukott ? 1 : 0);
