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
 * A speed as text, in units of c. It never rounds up to 1: near light speed it shows as many
 * nines as it takes, and γ, which says more there.
 */
export function speedText(gamma: number): string {
  const g = Math.max(1, gamma);
  const beta = Math.sqrt(1 - 1 / (g * g));
  if (beta < 0.99) return `${beta.toFixed(2)} c`;
  // 1 − β ≈ 1 / 2γ², computed without cancellation.
  const digits = Math.ceil(-Math.log10(1 / (g * g * (1 + beta))));
  const cut = 10 ** digits;
  return `${(Math.floor(beta * cut) / cut).toFixed(digits)} c (γ ${g.toFixed(g < 100 ? 1 : 0)})`;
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

type Vec3 = readonly [number, number, number];

/**
 * The same boost acting on light, for pictures drawn from where things are rather than by
 * tracing rays. `u` = γβ n̂ (the spatial part of the observer's 4-velocity) and γ, in the frame
 * at rest; with u = 0 and γ = 1 everything below is the identity.
 */
export interface LightBoost {
  readonly u: Vec3;
  readonly gamma: number;
}

/** The view of a moving observer, for a renderer; `doppler` also shifts the light's colours. */
export interface ObserverBoost extends LightBoost {
  readonly doppler: boolean;
}

export function lightBoost(dir: readonly number[], beta: number): LightBoost {
  const gamma = lorentzFactor(beta);
  const s = (gamma * beta) / (Math.hypot(dir[0], dir[1], dir[2]) || 1);
  return { u: [s * dir[0], s * dir[1], s * dir[2]], gamma };
}

/**
 * Where the moving observer sees something that lies along v in the frame at rest. (|v|, v) is
 * a null vector, and this is the spatial part of its Lorentz transform:
 * v' = v + u (u·v / (γ + 1) + |v|). The ratio |v'| / |v| is the Doppler factor. The shaders do
 * the same (src/render/curved/wgsl/scene.wgsl).
 */
export function aberrate({ u, gamma }: LightBoost, v: Vec3): [number, number, number] {
  const s = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (gamma + 1) + Math.hypot(...v);
  return [v[0] + s * u[0], v[1] + s * u[1], v[2] + s * u[2]];
}

/** Doppler factor of light from something that lies along v in the frame at rest. */
export function dopplerOf({ u, gamma }: LightBoost, v: Vec3): number {
  return gamma + (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...v) || 1);
}

/** A cone of directions with its apex at the camera: the unit axis and the half-angle. */
export interface Cone {
  readonly axis: Vec3;
  readonly angle: number;
}

/**
 * The directions in the frame at rest of everything the moving observer sees within `angle` of
 * the unit vector `axis`. Aberration is a conformal map of the sky (a Möbius transformation), so
 * circles stay circles and the answer is again a cone: the circle is the 4-vector (cos θ, axis),
 * perpendicular to the light along its edge, and it transforms back like any other.
 */
export function restCone({ u, gamma }: LightBoost, { axis, angle }: Cone): Cone {
  const c = Math.cos(angle);
  const ua = u[0] * axis[0] + u[1] * axis[1] + u[2] * axis[2];
  const s = ua / (gamma + 1) - c;
  const x: Vec3 = [axis[0] + s * u[0], axis[1] + s * u[1], axis[2] + s * u[2]];
  const len = Math.hypot(...x);
  return {
    axis: [x[0] / len, x[1] / len, x[2] / len],
    angle: Math.acos(Math.max(-1, Math.min(1, (gamma * c - ua) / len))),
  };
}
