// Records the live city for a few minutes, as a page holds it by itself (web/src/solo): film/stream.txt and the camera pictures.
import { writeFileSync, appendFileSync } from 'node:fs'; import { chromium } from 'playwright';
const [U, seconds = '200'] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 900, height: 600 } });
await p.addInitScript(() => { window.__m = []; window.EventSource = class { constructor() { setTimeout(() => this.onerror?.(), 50); } addEventListener() {} close() {} }; const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { const { s, d, t } = e.data ?? {}; if (s || d || t) window.__m.push([Date.now(), s ? 's' : d ? 'd' : 't', JSON.stringify(s ?? d ?? t)]); }); } }; });
await p.goto(U + '/?view=map'); await p.waitForFunction(() => window.__m.length, null, { timeout: 90000 }); writeFileSync('stream.txt', '');
for (let i = 0; i < +seconds / 5; i++) { await p.waitForTimeout(5000); const M = await p.evaluate(() => window.__m.splice(0)); appendFileSync('stream.txt', M.map(([t, k, v]) => `${t} event: ${k}\n${t} data: ${v}\n`).join('')); }
await b.close();
