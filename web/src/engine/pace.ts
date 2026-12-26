/**
 * Keeps movement smooth. While the camera moves, the picture is drawn at whatever share of its resolution the machine can
 * keep up with; the moment it rests it is drawn in full again. The eye forgives softness in motion, never a stutter.
 * A machine that keeps up never leaves full resolution.
 */
export class Pace {
  /** share of the resting resolution (per side) that this machine can move at */ k = 1; private n = 0; private sum = 0; private skip = 0; private good = 0; private raised = 1e9; private cap = 1; private capFor = 0; private rest = 1e9;
  constructor(public target = 16.7, public min = 0.7) {}
  /** One frame took `ms`. Returns the share to draw the next one at. */
  frame(ms: number, moving: boolean): number {
    if (ms > 420) return this.k; // a tab in the background is not a slow machine
    this.rest = moving ? 0 : this.rest + ms; if (this.capFor > 0) this.capFor -= ms; else this.cap = 1; this.raised += ms;
    if (!moving) { this.n = this.sum = 0; this.skip = 1; return this.rest < 220 ? this.k : 1; }
    if (this.skip > 0) { this.skip--; return this.k; }                    // a frame that changes size, or follows a rest, says nothing
    this.sum += Math.min(ms, 400); this.n++; const avg = this.sum / this.n;
    if (avg > this.target * 1.2 && (this.n >= 4 || (this.n >= 2 && avg > this.target * 2))) {
      if (this.raised < 1500) { this.cap = Math.max(this.min, this.k * 0.92); this.capFor = 20000; }
      this.set(this.k * Math.min(0.92, Math.max(0.6, Math.sqrt(this.target / avg)))); this.good = 0;
    } else if (this.n >= 20) { this.good = avg < this.target * 1.06 ? this.good + 1 : 0; this.n = this.sum = 0; if (this.good >= 4 && this.k < this.cap) { this.set(Math.min(this.cap, this.k * 1.1)); this.good = 0; this.raised = 0; } }
    return this.k;
  }
  private set(k: number) { this.k = Math.min(1, Math.max(this.min, k)); this.n = this.sum = 0; this.skip = 2; }
}
