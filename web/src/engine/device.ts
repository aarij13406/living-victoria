import { SOFT, SWIFT } from './swift.ts';
export { guessTier, isPhone } from './gpu.ts';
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
if (SOFT) SETTINGS.lite.maxPx = 2.1e6; // the processor's time goes into shapes more than pixels: full size costs it little
if (SWIFT && !SOFT) for (const t of ['mini', 'low', 'medium', 'high'] as Tier[]) Object.assign(SETTINGS[t], { ao: false, refl: false, dof: 0 }, t === 'mini' ? { samples: 2, maxPx: 1.8e6 } : t === 'low' ? { samples: 4, maxPx: 2.6e6, city: 0.4 } : { samples: 4, maxPx: 3.7e6, shadow: 2048, city: 0.48 });
