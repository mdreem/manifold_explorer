/**
 * Fixed-timestep accumulator: the simulation advances in constant steps of `step` seconds,
 * independent of the display's frame rate, so it behaves the same at 30, 60 or 144 fps.
 */
export class FixedStep {
  private acc = 0;
  constructor(
    readonly step: number,
    private readonly maxSteps = 8,
  ) {}

  /** Calls `tick` as many times as fit into the elapsed time; returns the leftover fraction. */
  advance(dt: number, tick: (h: number) => void): number {
    this.acc = Math.min(this.acc + dt, this.step * this.maxSteps);
    // Count first (with a little slack for rounding), then subtract once.
    const steps = Math.floor(this.acc / this.step + 1e-9);
    for (let i = 0; i < steps; i++) tick(this.step);
    this.acc = Math.max(0, this.acc - steps * this.step);
    return this.acc / this.step;
  }
}

/**
 * Advances by exactly `dt` (capped at `maxDt`, e.g. after a stalled tab) in equal substeps of at
 * most `maxH`. Unlike FixedStep, the state always matches the frame's time, so fast motion stays
 * smooth when frame times vary; use it for integrators that take any step size (RK4).
 */
export function substeps(dt: number, maxH: number, tick: (h: number) => void, maxDt = 0.25): void {
  const t = Math.min(Math.max(dt, 0), maxDt);
  const n = Math.ceil(t / maxH - 1e-9);
  for (let i = 0; i < n; i++) tick(t / n);
}
