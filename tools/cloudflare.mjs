// Gets the city ready for Cloudflare's free plan:  CITY=<id> npm run build:cf   then   npx wrangler deploy
// Writes cf/*.gen.ts (the feeds, sources and rules, which a Worker cannot look up in folders) and dist-cf/ (page and tiles).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execSync } from 'node:child_process';
const id = process.env.CITY || 'boston', C = `cities/${id}`, city = JSON.parse(readFileSync(`${C}/city.json`, 'utf8')), url = (process.env.PUBLIC_URL || city.home || '').replace(/\/+$/, '');
const note = '// written by tools/cloudflare.mjs\n', tiles = join(process.env.TILES_DIR || 'web/public', 'city');
if (!existsSync(`${tiles}/meta.json`)) throw new Error(`no baked city in ${tiles}: run tools/get-city.sh`); if (!existsSync('dist/index.html')) throw new Error('run npm run build first');
execSync(`npx tsx tools/lanes.ts ${tiles}`, { stdio: 'inherit' }); // the driving lanes, from the road surfaces
writeFileSync('cf/city.gen.ts', `${note}(globalThis as any).__CITY__ = ${JSON.stringify(city)};\n`);
const dirs = [`${C}/adapters`, 'server/src/adapters'], files = dirs.map((d) => (existsSync(d) ? readdirSync(d, { recursive: true }).map(String).sort().filter((f) => f.endsWith('.ts') && !/(^|[\\/])_|\.test\.ts$/.test(f)).map((f) => join(d, f)) : [])), all = files.flat();
const reg = [], had = new Set(); for (const d of [`${C}/registry`, 'registry']) { if (!existsSync(d)) continue; const mine = readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort().flatMap((f) => JSON.parse(readFileSync(join(d, f), 'utf8'))); for (const r of mine) if (!had.has(r.id)) reg.push(r); for (const r of mine) had.add(r.id); }
const rel = (f) => JSON.stringify('../' + relative('.', f).replaceAll('\\', '/'));
writeFileSync('cf/feeds.gen.ts', `${note}import type { Adapter } from '../server/src/core/adapter.ts';\nimport type { Rule } from '../server/src/intel/engine.ts';\nimport type { SourceRecord } from '../shared/model.ts';\n${all.map((f, i) => `import f${i} from ${rel(f)};`).join('\n')}\n${existsSync(`${C}/rules.ts`) ? `import { RULES as rules } from ${rel(`${C}/rules.ts`)};` : 'const rules: Rule[] = [];'}
const seen = new Set<string>();
/** the city's own first; a feed of the same name in the engine gives way to it */
export const ADAPTERS: Adapter[] = ([${all.map((_, i) => `f${i}`).join(', ')}] as (Adapter | Adapter[])[]).flat().filter((a) => a && !seen.has(a.id) && seen.add(a.id));
export const RULES: Rule[] = rules;
export const REGISTRY = ${JSON.stringify(reg)} as unknown as SourceRecord[];\n`);
// the feeds a page may ask for through this site when it holds the live city itself: every host the feeds name, and no other
const hosts = [...new Set([...all.map((f) => readFileSync(f, 'utf8')).join('\n').matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/g)].map((m) => m[1]).concat((city.transit ?? []).flatMap((t) => [t.vehicles, t.gtfs]).filter(Boolean).map((x) => new URL(x).host)))].filter((h) => !/github|jsdelivr/.test(h)).sort();
writeFileSync('cf/known.gen.ts', `${note}export const HOSTS: string[] = ${JSON.stringify(hosts)};\nexport const REGISTRY = ${JSON.stringify(reg)} as object[];\n`);
const O = 'dist-cf'; rmSync(O, { recursive: true, force: true }); cpSync('dist', O, { recursive: true }); rmSync(`${O}/city`, { recursive: true, force: true }); cpSync(tiles, `${O}/city`, { recursive: true });
// Tiles are kept gzipped. Here they go up under their plain names, still gzipped, and the page unpacks them itself.
let n = 0; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else { if (p.endsWith('.gz')) { const q = p.slice(0, -3); if (q.endsWith('.json') && existsSync(q)) rmSync(p); else renameSync(p, q); } n++; } } }; walk(O);
// the HD map's pictures are kept for a year by browsers, so their address carries the version
if (existsSync(`${O}/city/still/v.json`)) { const f = `${O}/city/still/meta.json`; writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), v: JSON.parse(readFileSync(`${O}/city/still/v.json`, 'utf8')).v })); }
writeFileSync(`${O}/index.html`, readFileSync(`${O}/index.html`, 'utf8').replaceAll('%PUBLIC_URL%', url));
const form = city.newsletter ? new URL(city.newsletter.action).origin : "'none'", frames = ["'self'", ...(city.embed ?? [])].join(' ');
writeFileSync(`${O}/_headers`, `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; frame-ancestors ${frames}; base-uri 'none'; form-action ${form}
/assets/*
  Cache-Control: public, max-age=31536000, immutable
${['b', 'f', 'g', 'l', 'm', 't'].map((k) => `/city/${k}/*\n  Cache-Control: public, max-age=31536000, immutable`).join('\n')}
/city/still/*
  Cache-Control: public, max-age=31536000, immutable
/city/spin/*
  Cache-Control: public, max-age=31536000, immutable
/city/*.bin
  Content-Type: application/octet-stream
`);
console.log(`${O}: ${n} files, ${all.length} feed files, ${reg.length} sources, for ${url || 'any address'}`);
