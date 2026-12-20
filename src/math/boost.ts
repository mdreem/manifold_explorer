/**
 * Lorentz boosts of an observer's orthonormal frame (tetrad), for the cases that trace light
 * through curved spacetime from a camera frame.
 *
 * A tetrad e₀ (4-velocity), e₁, e₂, e₃ (spatial axes) is orthonormal in whatever metric the
 * case uses, so a boost can be written in the tetrad alone, without the metric: an observer
 * passing through the same event with speed β along the unit spatial direction
 * n = Σ nᵢ eᵢ (nᵢ given in the frame) has
 *
 *   e₀' = γ (e₀ + β n),
 *   eᵢ' = eᵢ + nᵢ ((γ − 1) n + γ β e₀),
 *
 * which is the same frame again: orthonormal, with the axes perpendicular to n unchanged and
 * the one along n tilted towards e₀. Tracing rays from e₀' instead of e₀ gives relativistic
 * aberration and, with the energy −p·u measured against e₀', the Doppler shift, for free.
 */
export type Frame = readonly ArrayLike<number>[];

export function boostFrame(e: Frame, dir: readonly number[], beta: number): Float64Array[] {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  const out = e.map((v) => Float64Array.from(v));
  if (beta === 0 || !(len > 0)) return out;
  const b = Math.max(-0.999999, Math.min(0.999999, beta));
  const nf = [dir[0] / len, dir[1] / len, dir[2] / len];
  const g = 1 / Math.sqrt(1 - b * b);
  const dim = e[0].length;
  const n = new Float64Array(dim);
  for (let i = 0; i < 3; i++) for (let c = 0; c < dim; c++) n[c] += nf[i] * e[i + 1][c];
  for (let c = 0; c < dim; c++) out[0][c] = g * (e[0][c] + b * n[c]);
  for (let i = 0; i < 3; i++)
    for (let c = 0; c < dim; c++)
      out[i + 1][c] = e[i + 1][c] + nf[i] * ((g - 1) * n[c] + g * b * e[0][c]);
  return out;
}

/** Lorentz factor γ = 1/√(1 − β²). */
export function lorentzFactor(beta: number): number {
  return 1 / Math.sqrt(1 - beta * beta);
}

/**
 * Doppler factor D = ν_seen / ν_emitted for light reaching an observer moving at β through a
 * frame where the source is at rest, seen at angle θ' from the direction of motion (in the
 * moving observer's own view): D = 1 / (γ (1 − β cos θ')).
 */
export function dopplerFactor(beta: number, cosSeen: number): number {
  return 1 / (lorentzFactor(beta) * (1 - beta * cosSeen));
}

/**
 * Aberration: the angle θ (cosine) at which the resting frame sees a source that the moving
 * observer sees at θ': cos θ = (cos θ' − β) / (1 − β cos θ').
 */
export function restCos(beta: number, cosSeen: number): number {
  return (cosSeen - beta) / (1 - beta * cosSeen);
}
