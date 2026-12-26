import { createServer } from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path';
const [dist, data, port = '8800'] = process.argv.slice(2), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const msgs = []; for (const l of readFileSync(join(data, 'stream.txt'), 'utf8').split('\n')) { const m = /^(\d+) (event|data): (.*)$/.exec(l); if (!m) continue; if (m[2] === 'event') msgs.push([+m[1], m[3], '']); else if (msgs.length) msgs.at(-1)[2] = m[3]; }
const snap = JSON.parse(msgs.find((m) => m[1] === 's')[2]), cams = new Map(readFileSync(join(data, 'cams.txt'), 'utf8').trim().split('\n').map((l) => [l.slice(l.indexOf(' ') + 1), l.split(' ')[0]]));
createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = u.pathname, j = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(typeof o === 'string' ? o : JSON.stringify(o)); };
  if (p === '/api/film') return j(msgs); if (p === '/api/sources') return j(readFileSync(join(data, 'sources.json'), 'utf8')); if (p === '/api/history/range') return j(readFileSync(join(data, 'range.json'), 'utf8'));
  if (p === '/api/near') { const la = +u.searchParams.get('lat'), lo = +u.searchParams.get('lon'), R = +u.searchParams.get('r'), d = (e) => e.lat == null ? 1e9 : Math.hypot((e.lat - la) * 111320, (e.lon - lo) * 73900), f = (a) => a.map((e) => ({ ...e, d: Math.round(d(e)) })).filter((e) => e.d < R).sort((a, b) => a.d - b.d).slice(0, 60); return j({ entities: f(snap.up), events: f(snap.ev) }); }
  if (p === '/api/img') { const i = cams.get(u.searchParams.get('u')), f = join(data, `cam-${i}.jpg`); if (i && existsSync(f)) { r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(readFileSync(f)); } r.writeHead(404); return r.end(); }
  if (p.startsWith('/api/')) return j([]);
  const f = join(dist, p === '/' ? 'index.html' : p); if (!f.startsWith(dist) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[extname(f)] ?? 'application/octet-stream' }); r.end(readFileSync(f));
}).listen(+port, () => console.log('film server', msgs.length, 'messages'));
