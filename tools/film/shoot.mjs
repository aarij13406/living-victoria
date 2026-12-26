// node shoot.mjs <shot|all> [--stills t,t,...] : draws one shot of the film frame by frame on a virtual clock
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
const { chromium } = createRequire((process.env.REPO ?? '/home/claude/living-victoria') + '/package.json')('playwright');
import { SHOTS, helpers } from './shots.mjs';
const name = process.argv[2], stills = process.argv[3] === '--stills' ? process.argv[4].split(',').map(Number) : null, FPS = 30, OUT = process.env.OUT ?? 'out', URLB = process.env.FILM_URL ?? 'http://localhost:8800/';
mkdirSync(OUT, { recursive: true }); const s = SHOTS[name]; if (!s) throw new Error('no shot ' + name);
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--font-render-hinting=none', '--disable-lcd-text'] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 })).newPage(); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.addInitScript(() => {
  sessionStorage.setItem('lb.force', '1'); localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"');
  const pn = performance.now.bind(performance), dn = Date.now.bind(Date), st = setTimeout.bind(window), ct = clearTimeout.bind(window); window.__v = null; window.__tq = []; let id = 1e9;
  performance.now = () => (__v ? __v.p : pn()); Date.now = () => (__v ? __v.d : dn());
  window.setTimeout = (f, ms = 0, ...a) => { if (!__v || typeof f !== 'function') return st(f, ms, ...a); __tq.push({ id: ++id, at: __v.p + ms, f: () => f(...a) }); return id; };
  window.clearTimeout = (i) => { if (i > 1e9) __tq = __tq.filter((x) => x.id !== i); else ct(i); }; window.__wait = (ms) => new Promise((r) => st(r, ms));
  window.EventSource = class { constructor() { window.__es = this; this.h = {}; st(async () => { window.__msgs = await (await fetch('/api/film')).json(); const s = __msgs.findIndex((m) => m[1] === 's'); window.__rt0 = __msgs[s][0]; this.fire(__msgs[s]); window.__msgs = __msgs.slice(s + 1); }, 10); } addEventListener(k, f) { this.h[k] = f; } fire(m) { this.h[m[1]]?.({ data: m[2] }); } close() {} };
});
await p.goto(URLB + '?view=3d&full=1', { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && window.__msgs && window.lb.live.entities.size > 100, null, { timeout: 240000 });
await p.evaluate(async () => { const e = lb.e; e.manual = true; e.city.budget = 700e6; await __wait(200); window.__v = { p: performance.now(), d: __rt0 }; lb.live.skew = 0; clearInterval(lb.live.dog); document.querySelector('.boot')?.remove(); document.querySelector('.card')?.remove(); e.rig.drift = 0; e.rig.fly = null; lb.app.welcome = () => {}; window.__p0 = __v.p; });
await p.evaluate(helpers); await p.evaluate(() => document.fonts.ready);
const run = (f, ...a) => p.evaluate(f, ...a);
// start where the shot starts, let the traffic get going without drawing it, and load the tiles for the whole path
await run(`window.__shot=(${s.f});window.__setup=(${s.setup ?? '()=>{}'})`); await run(async () => { await __setup(); });
await run((w) => { const e = lb.e, P = e.post, r = P.render, sh = e.shadow, rf = e.reflect; P.render = e.shadow = e.reflect = () => {}; for (let i = 0; i < w * 10; i++) __step(100); P.render = r; delete e.shadow; delete e.reflect; }, s.warm ?? 30);
for (const k of s.load ?? [0, 0.5, 1]) for (let i = 0; i < 240; i++) { const pend = await run((q) => { lb.e.rig.snap(__path ? __path(q) : lb.e.rig.pose); const P = lb.e.post, r = P.render; if (window.__i++ % 8) P.render = () => {}; lb.e.frame(0.03, __v.p); P.render = r; return lb.e.city.pending + lb.e.city.stats().queue; }, k); await p.waitForTimeout(40); if (i > 20 && !pend) break; if (i === 239) console.log('tiles pending', k, pend); }
await run(() => { window.__tt0 = __v.p; }); const n = Math.round(s.len * FPS), t0 = Date.now();
const enc = stills ? null : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '' + FPS, '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-vf', 'scale=1920:1080:out_range=tv', `${OUT}/${name}.part.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
// the picture can wait for ever when nothing on the page has changed since the last one, so something always does
const grab = async (i) => { for (let k = 0; ; k++) { await run((v) => { let n = document.getElementById('nudge'); if (!n) { n = document.createElement('i'); n.id = 'nudge'; n.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;background:#14181d;z-index:1'; document.body.append(n); } n.style.transform = `translateX(${v % 2}px)`; }, i + k); try { return await p.screenshot({ type: 'jpeg', quality: 93, timeout: k < 3 ? 25000 : 90000 }); } catch (e) { console.log(name, 'frame', i, 'try', k, String(e).slice(0, 60)); if (k > 5) throw e; } } };
const want = stills?.map((t) => Math.min(n - 1, Math.round(t * FPS)));
for (let i = 0; i < n; i++) {
  const draw = !want || want.includes(i), near = !want || want.some((w) => w >= i && w - i < 3);
  await run(({ t, dt, near }) => { const P = lb.e.post, r = P.render, e = lb.e; if (!near) P.render = e.shadow = e.reflect = () => {}; __shot(t); __cursor(t); __step(dt); __anim(dt); P.render = r; delete e.shadow; delete e.reflect; }, { t: i / FPS, dt: 1000 / FPS, near });
  if (!draw) continue; const j = await grab(i);
  if (want) { writeFileSync(`${OUT}/${name}-${(i / FPS).toFixed(1)}.jpg`, j); console.log(name, (i / FPS).toFixed(1)); } else { if (!enc.stdin.write(j)) await new Promise((r) => enc.stdin.once('drain', r)); if (i % 30 === 0) console.log(name, i, '/', n, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
}
if (enc) { enc.stdin.end(); const c = await new Promise((r) => enc.on('close', r)); if (c) throw new Error('ffmpeg ' + c); renameSync(`${OUT}/${name}.part.mp4`, `${OUT}/${name}.mp4`); }
await b.close();
