/** Fetches and decodes tiles off the main thread. */
import { decodeTile, unpacked } from './codec.ts';
/** The height of the roof over every 2 m square of a tile, in decimetres, 0 where there is none: what a walker bumps into and a low flight clears. */
function roofs(p: Int16Array, ix: Uint16Array | Uint32Array): Int16Array {
  const N = 500, g = new Int16Array(N * N);
  for (let i = 0; i + 2 < ix.length; i += 3) {
    const a = ix[i] * 4, b = ix[i + 1] * 4, c = ix[i + 2] * 4, ax = p[a] / 32 + 250, az = p[a + 2] / 32 + 250, bx = p[b] / 32 + 250, bz = p[b + 2] / 32 + 250, cx = p[c] / 32 + 250, cz = p[c + 2] / 32 + 250, D = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(D) < 0.02) continue; const y = Math.max(p[a + 1], p[b + 1], p[c + 1]) * 0.625, x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx))), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz, cz)));
    if ((x1 - x0) * (z1 - z0) > 40000) continue;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, pz = z + 0.5, u = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / D, v = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / D; if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) { const k = z * N + x; if (y > g[k]) g[k] = y; } }
  }
  return g;
}
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;
onmessage = async (e: MessageEvent<{ id: number; url: string }>) => {
  const { id, url } = e.data;
  try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); const { head, s } = decodeTile(await unpacked(r)); if (/\/b\//.test(url)) head.roofs = roofs(s.p, s.i); let bytes = 0; const t = Object.values(s).map((a: any) => { bytes += a.byteLength; return a.buffer as ArrayBuffer; }); post({ id, head, s, bytes }, t); }
  catch (err) { post({ id, error: String(err) }); }
};
