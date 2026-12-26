import { guessTier } from './engine/device.ts';
/**
 * Which city to open. With a graphics card: the 3D one. Without: the HD picture map, drawn once by the 3D engine, which is
 * sharp and moves smoothly on any computer. ?view=map and ?view=3d choose by hand.
 */
const sess = (k: string) => { try { return sessionStorage.getItem('lb.' + k); } catch { return null; } };
function flat(): boolean {
  const v = new URLSearchParams(location.search).get('view'); if (v === 'map') return true; if (v === '3d') { try { sessionStorage.setItem('lb.force', '1'); } catch { /* ignore */ } return false; } if (+(sess('lost') ?? 0) >= 2) return true;
  try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return true; const x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) ?? ''); g.getExtension('WEBGL_lose_context')?.loseContext(); return guessTier(n) === 'software'; } catch { return true; }
}
const have = async () => { try { const r = await fetch('/city/still/meta.json', { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } };
const m = flat() ? await have() : null;
if (m) (await import('./still/main.ts')).start(m); else await import('./main.ts');
export {};
