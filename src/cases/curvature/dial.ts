/** Curvature radius (m) at the ends of the dial, |κ| = 1. */
const RADIUS_AT_ONE = 4;

/** Curvature K (1/m²) for a dial value κ in −1..1: K = κ / RADIUS_AT_ONE². */
export function curvatureOf(kappa: number): number {
  return kappa / (RADIUS_AT_ONE * RADIUS_AT_ONE);
}
