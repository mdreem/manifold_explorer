/**
 * Advances a simulation by exactly `dt` (capped at `maxDt`, e.g. after a stalled tab) in equal
 * substeps of at most `maxH`. The state always matches the frame's time, so motion stays smooth
 * whatever the display's rate and however frame times vary.
 *
 * This is the one timing scheme of the app. A fixed-step accumulator (constant h, the remainder
 * carried over) was used before; without blending the last two states it showed frames with no
 * step and frames with two, which is judder. It would only be worth its blending for a simulation
 * that must be reproducible bit for bit, or that is unstable unless h is constant. None here is:
 * every step function takes any h up to its `maxH`, and must stay that way (scale rates by h,
 * decays by exp(−rate·h), random kicks by √h).
 */
export function substeps(dt: number, maxH: number, tick: (h: number) => void, maxDt = 0.25): void {
  const t = Math.min(Math.max(dt, 0), maxDt);
  const n = Math.ceil(t / maxH - 1e-9);
  for (let i = 0; i < n; i++) tick(t / n);
}
