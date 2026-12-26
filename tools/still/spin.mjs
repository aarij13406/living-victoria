// Draws the 3D views that can be spun without a graphics card: one full turn of the camera about a place, frame by frame.
//   node tools/still/spin.mjs <out> <url> <part>/<parts> [scene] [every]
import { chromium } from 'playwright'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [out = 'spin', url = 'http://localhost:8800/', part = '0/1', only = '', every = '1'] = process.argv.slice(2), [pi, pn] = part.split('/').map(Number), P = JSON.parse(readFileSync(new URL('./spin.json', import.meta.url), 'utf8')); mkdirSync(out, { recursive: true });
const jobs = P.scenes.flatMap((s) => Array.from({ length: P.frames }, (_, i) => [s, i])).filter(([s, i]) => (!only || s.id === only) && i % +every === 0), a = Math.floor((jobs.length * pi) / pn), z = Math.floor((jobs.length * (pi + 1)) / pn);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: P.w, height: P.h } }); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.addInitScript(() => { localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); window.EventSource = class { addEventListener() {} close() {} }; });
await p.goto(url + '?view=3d', { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && lb.e.city.meta, null, { timeout: 90000 });
await p.evaluate(() => {
  const e = lb.e, R = e.rig, S = e.post, U = lb.U, q = Object.getPrototypeOf(e); e.manual = true; document.querySelector('.boot')?.remove(); document.getElementById('ui').style.display = 'none'; for (const x of document.querySelectorAll('.here,.hero,.dock')) x.style.display = 'none'; lb.labels.on = false; lb.world.group.visible = false; e.city.budget = 1400e6; e.pxBudget = 1e9; R.fly = null; R.drift = 0; e.resize(); S.dof = 0; S.dofMax = 0; lb.clock.preview = 'summer';
  e.shadow = () => { e.sDirty = true; q.shadow.call(e); }; e.reflect = () => { e.rTick = 1; q.reflect.call(e); }; const pr = S.render.bind(S); let draw = false; S.render = (...a) => { U.uTrafficOn.value = 0; if (draw) pr(...a); };
  window.__light = (w) => { lb.clock.setLight(w === 'night' ? 17.7 : 14.6); for (let i = 0; i < 200; i++) e.frame(0.1, 1e6); };
  window.__go = async (s, az) => { R.snap({ x: s.x, z: s.z, dist: s.dist, tilt: s.tilt, az }); R.focusY = Math.max(0, e.city.height(s.x, s.z)); e.city.quality = 2.4; let ok = 0; for (let i = 0; i < 900 && ok < 3; i++) { e.time = 100; e.frame(0, 1e6); await new Promise((r) => setTimeout(r, 5)); ok = !e.city.pending && !e.city.stats().queue && i > 2 ? ok + 1 : 0; } draw = true; e.time = 100; e.frame(0, 1e6); draw = false; return [ok > 0, R.focusY]; };
});
let was = '', t0 = Date.now(), n = 0; for (const [s, i] of jobs.slice(a, z)) { const f = `${out}/${s.id}-${String(i).padStart(3, '0')}.jpg`; if (existsSync(f)) continue; if (was !== s.when) await p.evaluate((w) => __light(w), (was = s.when)); const [ok, y] = await p.evaluate(([s, az]) => __go(s, az), [s, s.az + (i * 360) / P.frames]); writeFileSync(f, await p.screenshot({ type: 'jpeg', quality: 94, timeout: 120000 })); if (n++ % 10 === 0 || !ok) console.log(f, ok ? '' : 'TILES MISSING', y.toFixed(1), ((Date.now() - t0) / n / 1000).toFixed(1) + 's each'); }
await b.close();
