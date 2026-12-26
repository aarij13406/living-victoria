import type { Tier } from './device.ts';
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
