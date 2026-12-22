import { type Shape, radius } from "../geometry";

/**
 * Where a ray ends, without stepping along it. The impact parameter b = r sin α is conserved, so
 *
 *   dφ/dℓ = ± b / (r √(r² − b²)),
 *
 * and the sky angle is an integral over ℓ. It shares only r(ℓ) with the ray tracers (the shader
 * and `trace`), which integrate the differential equations with RK4 instead.
 */
export function exactSky(s: Shape, l0: number, alpha: number): { side: number; angle: number } {
  const r0 = radius(s, l0)[0];
  const b = r0 * Math.sin(alpha);
  const heading = Math.cos(alpha) >= 0 ? 1 : -1;
  const from = Math.abs(l0);
  // Both shapes are symmetric about the throat, so only |ℓ| matters below.
  const away = l0 === 0 || heading === Math.sign(l0);
  // r² − b², from r − r0: exact also where the ray starts almost sideways.
  const cos2 = (r0 * Math.cos(alpha)) ** 2;
  const gap = (r: number) => (r - r0) * (r + r0) + cos2;
  if (away) return { side: heading, angle: sweep(s, b, from, Infinity, gap) };
  if (b < s.rho) {
    // Through the throat, and out on the other side.
    const inward = sweep(s, b, 0, from, gap);
    return { side: heading, angle: inward + sweep(s, b, 0, Infinity, gap) };
  }
  // Turns back where r = b.
  const lt = turningPoint(s, b, from);
  const near = (r: number) => (r - b) * (r + b);
  const inward = sweep(s, b, lt, from, near);
  return { side: -heading, angle: 2 * inward + sweep(s, b, from, Infinity, gap) };
}

/** Where r(ℓ) = b, between the throat and `from`, by bisection. */
function turningPoint(s: Shape, b: number, from: number): number {
  let lo = 0;
  let hi = from;
  for (let i = 0; i < 200 && hi > lo; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    if (radius(s, mid)[0] < b) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** ∫ b dℓ / (r √(r² − b²)) from `lo` ≥ 0 to `hi`; `gap` gives r² − b². */
function sweep(s: Shape, b: number, lo: number, hi: number, gap: (r: number) => number): number {
  const f = (l: number) => {
    const r = radius(s, l)[0];
    const g = gap(r);
    // Rounding can close the gap within 1e-16 of a turning point: an interval of no weight.
    return g > 0 ? b / (r * Math.sqrt(g)) : 0;
  };
  // Split where Dneg's cylinder ends (r is not smooth there), and where the tail starts.
  const tail = Math.max(lo, 10 * (s.rho + s.a + s.m)) + 1;
  const cuts = [lo, s.a, tail].filter((c) => c >= lo && c < hi);
  let sum = 0;
  for (let i = 0; i < cuts.length; i++) {
    const p = cuts[i];
    const q = cuts[i + 1] ?? hi;
    if (q === p) continue;
    if (q === Infinity) {
      // ℓ = 1/w: the integrand falls off as 1/ℓ², so this is finite down to w = 0.
      sum += integrate((w) => f(1 / w) / (w * w), 0, 1 / p);
    } else {
      // ℓ = p + t²: takes out the 1/√ at a turning point.
      sum += integrate((t) => 2 * t * f(p + t * t), 0, Math.sqrt(q - p));
    }
  }
  return sum;
}

// Nodes and weights of the 15-point Kronrod rule and the 7-point Gauss rule inside it.
const NODES = [
  0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993945,
  0.5860872354676911, 0.4058451513773972, 0.2077849550078985, 0,
];
const KRONROD = [
  0.0229353220105292, 0.0630920926299786, 0.1047900103222502, 0.1406532597159259,
  0.1690047266392679, 0.1903505780647854, 0.2044329400752989, 0.2094821410847278,
];
const GAUSS = [
  0, 0.1294849661688697, 0, 0.2797053914892767, 0, 0.3818300505051189, 0, 0.4179591836734694,
];

/** ∫ f over [a, b], halving intervals until the two rules agree to `tol`. */
export function integrate(
  f: (x: number) => number,
  a: number,
  b: number,
  tol = 1e-11,
  depth = 30,
): number {
  const c = (a + b) / 2;
  const h = (b - a) / 2;
  let k = 0;
  let g = 0;
  for (let i = 0; i < 8; i++) {
    const y = i === 7 ? f(c) : f(c - h * NODES[i]) + f(c + h * NODES[i]);
    k += KRONROD[i] * y;
    g += GAUSS[i] * y;
  }
  k *= h;
  g *= h;
  // The rules' difference overestimates the error of the finer one by orders of magnitude.
  if (depth === 0 || Math.abs(k - g) <= Math.max(tol, 1e-9 * Math.abs(k))) return k;
  return integrate(f, a, c, tol, depth - 1) + integrate(f, c, b, tol, depth - 1);
}
