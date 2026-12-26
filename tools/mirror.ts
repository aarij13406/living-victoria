// Fetches the slow feeds that turn away shared hosts, into a folder:  npx tsx tools/mirror.ts <folder> [sky]
// Wildlife each time; the satellites only with "sky", because CelesTrak asks for few downloads.
import { mkdirSync, writeFileSync } from 'node:fs';
import { inatUrls } from '../server/src/adapters/science/wildlife.ts';
import { SAT_GROUPS, satUrl } from '../server/src/adapters/science/sky.ts';
const [out = 'mirror', sky] = process.argv.slice(2); mkdirSync(out, { recursive: true }); let bad = 0;
const [a, b] = inatUrls(Date.now()), list: [string, string, (d: any) => boolean][] = [['inaturalist-animals', a, (d) => Array.isArray(d.results)], ['inaturalist-plants', b, (d) => Array.isArray(d.results)]];
if (sky) for (const g of SAT_GROUPS) list.push(['celestrak-' + g, satUrl(g), (d) => Array.isArray(d) && d.length > 0]);
for (const [name, url, ok] of list) {
  try { const r = await fetch(url, { headers: { 'user-agent': 'living-victoria (+https://github.com/aarij13406/living-victoria)' }, signal: AbortSignal.timeout(60000) }), t = await r.text(); if (!r.ok || !ok(JSON.parse(t))) throw new Error(`HTTP ${r.status}`); writeFileSync(`${out}/${name}.json`, t); console.log(name, t.length); }
  catch (e) { bad++; console.log(name, 'failed:', String(e).slice(0, 200)); }
  await new Promise((r) => setTimeout(r, 2000));
}
process.exit(bad === list.length ? 1 : 0);
