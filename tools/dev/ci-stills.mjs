// Pictures of a running city without a graphics card, for a build server:  node tools/dev/ci-stills.mjs <folder> [url]
// Slow (the picture is drawn in software) and at a modest size; for a good one use tools/dev/shot.mjs on a real machine.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'stills', url = 'http://localhost:8787/'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 675 } }), errs = new Set(); p.on('pageerror', (e) => errs.add(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.add(m.text().slice(0, 300)); });
// the page declines to run without a graphics card unless told to
await p.addInitScript(() => { try { sessionStorage.setItem('lb.force', '1'); } catch { /* no storage */ } });
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.e?.city?.meta && !document.querySelector('.boot'), null, { timeout: 180000 }).catch(() => errs.add('the page did not finish loading'));
const views = await p.evaluate(async () => { const c = await fetch('/api/health').then((r) => r.ok).catch(() => false); return { ok: c }; }); console.log('server', JSON.stringify(views));
if (!await p.evaluate(() => !!window.lb?.e)) { console.log([...errs].join('\n')); await b.close(); throw new Error('the city did not start'); }
const { readFileSync } = await import('node:fs'); const city = JSON.parse(readFileSync(`cities/${process.env.CITY}/city.json`, 'utf8')), list = [['opening', city.view.open], ...(city.places ?? [])].slice(0, +(process.env.STILLS || 6));
for (const [name, q] of list) {
  await p.evaluate((q) => { const r = window.lb.e.rig; r.follow = null; r.snap(q); }, q); await p.waitForTimeout(3000);
  await p.waitForFunction(() => window.lb.e.city.pending === 0 && window.lb.e.city.stats().queue === 0, null, { timeout: 90000 }).catch(() => errs.add(`${name}: tiles still loading`)); await p.waitForTimeout(3000);
  const f = `${out}/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 88, timeout: 120000 }).then(() => console.log(f)).catch((e) => errs.add(`${name}: ${e.message.split('\n')[0]}`));
}
if (errs.size) console.log([...errs].join('\n')); await b.close();
