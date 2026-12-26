import { guessTier } from './engine/device.ts';
/**
 * Which city to open. With a graphics card: the 3D one. Without: the HD picture map, drawn once by the 3D engine, which is
 * sharp and moves smoothly on any computer. ?view=map and ?view=3d choose by hand.
 */
const sess = (k: string) => { try { return sessionStorage.getItem('lb.' + k); } catch { return null; } };
/** what draws: 'soft' the processor, 'light' built-in graphics or a phone, 'full' a graphics card */
function drawer(): 'soft' | 'light' | 'full' {
  try { const g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); if (!g) return 'soft'; const x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) ?? ''); g.getExtension('WEBGL_lose_context')?.loseContext(); const t = guessTier(n); return t === 'software' ? 'soft' : t === 'high' && !+(sess('lost') ?? 0) ? 'full' : 'light'; } catch { return 'soft'; }
}
const Q = new URLSearchParams(location.search), D = Q.has('full') ? 'full' : Q.has('light') ? 'light' : drawer();
(globalThis as any).lbSwift = D === 'full' ? false : D;
function flat(): boolean {
  const v = Q.get('view'); if (v === 'map') return true; if (v === '3d') { try { sessionStorage.setItem('lb.force', '1'); } catch { /* ignore */ } return false; } return D === 'soft' || +(sess('lost') ?? 0) >= 3;
}
const have = async () => { try { const r = await fetch('/city/still/meta.json', { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } };
const m = flat() ? await have() : null;
if (m) (await import('./still/main.ts')).start(m); else await import('./main.ts');
export {};
