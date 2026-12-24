import type { P3 } from "../render/curved/textured-mesh";

/**
 * Bumps as a sum of plane waves, evaluated at chart points of a ground (metres; see terrain.ts).
 * Closed grounds only admit the waves that fit them: a wave must have the same height at all
 * points that are glued together, or the ground would tear at the seam.
 */
export interface Wave {
  /** Wave vector (radians per metre) and phase. */
  readonly k: P3;
  readonly phase: number;
}

/** A height at each chart point; adds `scale` times its gradient there to `gradient`. */
export type Field = (p: P3, gradient?: Float64Array, scale?: number) => number;

/** The sum of waves of equal size, scaled to a standard deviation of about 1. */
export function field(waves: readonly Wave[]): Field {
  const size = Math.sqrt(2 / waves.length);
  // Worlds are rebuilt while a slider moves, so this runs millions of times a second.
  const w = new Float64Array(waves.flatMap(({ k, phase }) => [...k, phase]));
  return (p, gradient, scale = 1) => {
    let sum = 0;
    for (let i = 0; i < w.length; i += 4) {
      const a = w[i] * p[0] + w[i + 1] * p[1] + w[i + 2] * p[2] + w[i + 3];
      sum += Math.cos(a);
      if (!gradient) continue;
      const s = -scale * size * Math.sin(a);
      gradient[0] += s * w[i];
      gradient[1] += s * w[i + 1];
      gradient[2] += s * w[i + 2];
    }
    return size * sum;
  };
}

/** Wavelengths (m), from the shortest to the longest. */
export type Band = readonly [number, number];

/** Waves in all directions of R³. A sphere cuts bumps of about these lengths out of them. */
export function spaceWaves([from, to]: Band, count: number, rnd: () => number): Wave[] {
  return Array.from({ length: count }, () => {
    const k = (2 * Math.PI) / (from + (to - from) * rnd());
    const z = 2 * rnd() - 1;
    const a = 2 * Math.PI * rnd();
    const s = Math.sqrt(1 - z * z);
    return { k: [k * s * Math.cos(a), k * s * Math.sin(a), k * z], phase: 2 * Math.PI * rnd() };
  });
}

/**
 * Waves on the (x, z) plane that repeat with the square lattice of side L. If the ground is a
 * Klein bottle, glued by (x, z) → (−x, z + L), every wave comes with its mirror image, so that
 * the gluing swaps the two and leaves the sum alone.
 */
export function latticeWaves(
  L: number,
  [from, to]: Band,
  count: number,
  rnd: () => number,
  mirrored = false,
): Wave[] {
  // Along z the mirrored lattice only repeats after two steps, so half steps are allowed there.
  const stepZ = mirrored ? 0.5 : 1;
  const all: (readonly [number, number])[] = [];
  const n = Math.ceil(L / from);
  for (let i = -n; i <= n; i++)
    for (let j = 0; j <= n; j += stepZ) {
      if (j === 0 && i <= 0) continue;
      // Unchanging along x with an odd half step: such a wave and its mirror image cancel.
      if (i === 0 && !Number.isInteger(j)) continue;
      all.push([i, j]);
    }
  const length = ([i, j]: readonly [number, number]) => L / Math.hypot(i, j);
  let fitting = all.filter((m) => length(m) >= from && length(m) <= to);
  // A small ground may have no wave in the band; then its longest ones have to do.
  if (fitting.length === 0) {
    const longest = Math.max(...all.map(length));
    fitting = all.filter((m) => length(m) > 0.99 * longest);
  }
  const picked: (readonly [number, number])[] = [];
  while (picked.length < count && fitting.length > 0)
    picked.push(...fitting.splice(Math.floor(rnd() * fitting.length), 1));
  return picked.flatMap(([i, j]) => {
    const [kx, kz] = [(2 * Math.PI * i) / L, (2 * Math.PI * j) / L];
    const wave: Wave = { k: [kx, 0, kz], phase: 2 * Math.PI * rnd() };
    if (!mirrored) return [wave];
    return [wave, { k: [-kx, 0, kz], phase: wave.phase + kz * L }];
  });
}
