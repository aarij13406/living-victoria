// Draws the city once, in full quality, as a sharp picture map for computers without a graphics card.
//   node tools/still/render.mjs <out> <url> <part>/<parts> [day|night] [level] [max]
// Every piece is seen from the same direction by a camera so far away that neighbouring pieces fit together.
import { chromium } from 'playwright'; import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const [out = 'still', url = 'http://localhost:8800/', part = '0/1', when = 'day', only = '', max = '1e9'] = process.argv.slice(2), [pi, pn] = part.split('/').map(Number);
const plan = JSON.parse(readFileSync(new URL('./plan.json', import.meta.url), 'utf8')), { az, tilt, size: SZ, margin: MG } = plan; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const W = SZ + 2 * MG, p = await b.newPage({ viewport: { width: W, height: W } }); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.addInitScript(() => { sessionStorage.setItem('lb.force', '1'); localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); window.EventSource = class { addEventListener() {} close() {} }; });
await p.goto(url + '?view=3d&full=1', { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && lb.e.city.meta, null, { timeout: 240000 });
await p.evaluate(({ az, tilt, when, W }) => {
  const e = lb.e, R = e.rig, P = e.post, U = lb.U, proto = Object.getPrototypeOf(e); e.manual = true; document.querySelector('.boot')?.remove(); document.getElementById('ui').style.display = 'none'; lb.labels.on = false; lb.world.group.visible = false;
  e.city.budget = 1200e6; e.pxBudget = 1e9; R.fly = null; R.drift = 0; R.cam.fov = 1; R.h = () => 0; e.resize(); P.dof = 0; P.dofMax = 0;
  P.mGrade.fragmentShader = P.mGrade.fragmentShader.replace(/\*\.36;/, '*0.;').replace('(n-.5)*.009', '0.'); P.mGrade.needsUpdate = true;
  lb.clock.preview = 'summer'; lb.clock.setLight(when === 'night' ? 19.5 : 14.6); const K = Math.tan(Math.PI / 360) / Math.tan(Math.PI / 18), near = (f) => () => { const d = R.pose.dist; R.pose.dist = d * K; e.sDirty = true; f.call(e); R.pose.dist = d; };
  e.shadow = near(proto.shadow); e.reflect = near(function () { this.rTick = 1; proto.reflect.call(this); });
  const pr = P.render.bind(P); window.__draw = false; P.render = (...a) => { U.uFogDen.value = 0; U.uHaze.value = 0; U.uTrafficOn.value = 0; if (__draw) pr(...a); };
  window.__go = async (x, z, mpp) => { e.city.quality = mpp < 1 ? 1.6 : mpp < 2 ? 2.2 : 3.6;  R.snap({ x, z, dist: (W * mpp) / (2 * Math.tan(Math.PI / 360)), az, tilt }); R.focusY = 0; __draw = false; let ok = 0; for (let i = 0; i < 900 && ok < 3; i++) { e.time = 100; e.frame(0, 1e6); await new Promise((r) => setTimeout(r, 6)); ok = !e.city.pending && !e.city.stats().queue && i > 3 ? ok + 1 : 0; } __draw = true; e.time = 100; e.frame(0, 1e6); __draw = false; return ok > 0; };
  // let the light settle, then stop the clock
  R.snap({ x: 0, z: 0, dist: 40000, az, tilt }); for (let i = 0; i < 200; i++) e.frame(0.1, 1e6);
}, { az, tilt, when, W });
const a = (az * Math.PI) / 180, s = Math.sin((tilt * Math.PI) / 180); let n = 0, t0 = Date.now();
for (const l of plan.levels) { if (only && l.id !== only) continue; const S = SZ * l.mpp;
  for (const [k, [i, j]] of l.chunks.entries()) { if (k % pn !== pi || n >= +max) continue; const f = `${out}/${when}-${l.id}-${i}_${j}.png`; if (existsSync(f)) continue; n++;
    const u = (i + 0.5) * S, v = ((j + 0.5) * S) / s, ok = await p.evaluate(([x, z, m]) => __go(x, z, m), [Math.cos(a) * u + Math.sin(a) * v, Math.sin(a) * u - Math.cos(a) * v, l.mpp]);
    writeFileSync(f, await p.screenshot({ type: 'png', clip: { x: MG, y: MG, width: SZ, height: SZ }, timeout: 120000 })); if (n % 5 === 1 || !ok) console.log(f, ok ? '' : 'TILES MISSING', ((Date.now() - t0) / n / 1000).toFixed(1) + 's each'); } }
await b.close();
