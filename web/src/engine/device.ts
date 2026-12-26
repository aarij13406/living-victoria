import { SOFT, SWIFT } from './swift.ts';
export type Tier = 'lite' | 'mini' | 'low' | 'medium' | 'high';
export const TIERS: Tier[] = ['lite', 'mini', 'low', 'medium', 'high'];
export interface Settings {
  /** cap on canvas pixels per CSS pixel */ dpr: number;
  /** internal render budget in pixels; above it the scene renders smaller and is sharpened up to the display */ maxPx: number;
  minScale: number; ao: boolean; refl: boolean; samples: number; shadow: number; city: number; budget: number; drops: number; dof: number;
}
/** What each tier spends. Light, palette and motion are the same everywhere; density, reach and resolution change. */
export const SETTINGS: Record<Tier, Settings> = {
  high: { dpr: 2, maxPx: 4.2e6, minScale: 0.72, ao: true, refl: true, samples: 4, shadow: 4096, city: 1, budget: 640e6, drops: 9000, dof: 1 },
  medium: { dpr: 2, maxPx: 3.0e6, minScale: 0.7, ao: true, refl: true, samples: 4, shadow: 2048, city: 0.72, budget: 320e6, drops: 6000, dof: 1 },
  low: { dpr: 1.5, maxPx: 2.1e6, minScale: 0.65, ao: false, refl: false, samples: 2, shadow: 2048, city: 0.5, budget: 160e6, drops: 3500, dof: 0.8 },
  mini: { dpr: 1.5, maxPx: 1.5e6, minScale: 0.55, ao: false, refl: false, samples: 0, shadow: 1024, city: 0.36, budget: 80e6, drops: 1800, dof: 0 },
  // no graphics card: the processor draws, so everything that can go, goes
  lite: { dpr: 1, maxPx: 1.1e6, minScale: 0.6, ao: false, refl: false, samples: 0, shadow: 1024, city: 0.3, budget: 60e6, drops: 500, dof: 0 },
};
// the light renderer on real graphics hardware has room for full sharpness and smooth edges
if (SWIFT && !SOFT) for (const t of ['mini', 'low', 'medium', 'high'] as Tier[]) Object.assign(SETTINGS[t], { ao: false, refl: false, dof: 0 }, t === 'mini' ? { samples: 2, maxPx: 1.8e6 } : t === 'low' ? { samples: 4, maxPx: 2.6e6 } : { samples: 4, maxPx: 3.7e6, shadow: 2048 });
export const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
/** A starting guess only; the frame loop corrects it within seconds. */
export function guessTier(gpu: string): Tier | 'software' {
  const g = gpu.toLowerCase(), mem = (navigator as any).deviceMemory ?? 8, cores = navigator.hardwareConcurrency ?? 4;
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(g)) return 'software';
  if (isPhone()) return /adreno \(tm\) (7[3-9]|8)|apple gpu|immortalis|xclipse/.test(g) && mem >= 6 ? 'low' : 'mini';
  if (/rtx|gtx|radeon (rx|pro)|geforce|quadro|\barc\b.*[ab]\d{3}|apple m\d/.test(g)) return /mx\d{3}|gt \d{3}|gtx (7|9)\d0m/.test(g) ? 'medium' : 'high';
  if (/intel.*(hd graphics|uhd)|mali|adreno|videocore/.test(g) || cores <= 4 || mem <= 4) return 'low';
  return 'medium'; // Iris Xe, integrated Radeon, masked strings
}
