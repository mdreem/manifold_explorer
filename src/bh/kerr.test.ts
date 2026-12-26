import { describe, expect, it } from "vitest";
import {
  type State,
  circularVelocity,
  derivatives,
  field,
  hamiltonian,
  horizon,
  isco,
  lower,
  metric,
  pageThorneFlux,
  photonOrbit,
  radius,
  rk4,
  shipTetrad,
  sphericalVelocity,
  tetrad,
  dot,
  staticVelocity,
  unitMomentum,
  velocity,
} from "./kerr";

function photon(a: number, x: number, b: number): State {
  // A photon far out at (x, b, 0) heading along −x: p_μ = g_μν k^ν with k null.
  const g = metric(a, x, b, 0);
  // Solve g(k, k) = 0 for k^t with k = (kt, −1, 0, 0).
  const A = g[0],
    B = 2 * g[1] * -1,
    C = g[5];
  const kt = (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
  const k = Float64Array.of(
    Math.abs(kt) === kt ? kt : (-B - Math.sqrt(B * B - 4 * A * C)) / (2 * A),
    -1,
    0,
    0,
  );
  const p = lower(g, k);
  return Float64Array.of(0, x, b, 0, p[0], p[1], p[2], p[3]);
}

/** Integrates a photon until it escapes far out or falls in; true if captured. */
function captured(a: number, b: number): boolean {
  let s = photon(a, 400, b);
  for (let i = 0; i < 40000; i++) {
    const r = field(a, s[1], s[2], s[3]).r;
    if (r < horizon(a) * 1.01) return true;
    if (r > 500) return false;
    s = rk4(a, s, Math.min(0.02 * r * r, 0.05 * r, 2));
  }
  throw new Error("undecided");
}

describe("Kerr–Schild geodesics", () => {
  it("r solves the defining quartic", () => {
    for (const [a, x, y, z] of [
      [0, 3, 4, 0],
      [0.9, 1, -2, 3],
      [0.5, 0.1, 0.2, -4],
    ]) {
      const r = radius(a, x, y, z);
      expect(x * x + y * y + z * z).toBeCloseTo(r * r + a * a * (1 - (z * z) / (r * r)), 10);
    }
  });

  it("analytic forces match finite differences of the Hamiltonian", () => {
    const a = 0.7;
    const s = Float64Array.of(0, 2.3, -1.7, 1.1, -1.2, 0.3, 0.8, -0.4);
    const out = new Float64Array(8);
    derivatives(a, s, out);
    for (let i = 1; i < 8; i++) {
      const h = 1e-6;
      const sp = Float64Array.from(s),
        sm = Float64Array.from(s);
      sp[i] += h;
      sm[i] -= h;
      const dH = (hamiltonian(a, sp) - hamiltonian(a, sm)) / (2 * h);
      // dp_μ/dλ = −∂H/∂x^μ, dx^μ/dλ = ∂H/∂p_μ
      if (i < 4) expect(out[4 + i]).toBeCloseTo(-dH, 6);
      else expect(out[i - 4]).toBeCloseTo(dH, 6);
    }
  });

  it("keeps light null along the way", () => {
    const a = 0.9;
    let s = photon(a, 30, 5);
    for (let i = 0; i < 2000; i++) {
      const r = field(a, s[1], s[2], s[3]).r;
      if (r > 60 || r < horizon(a) * 1.01) break;
      s = rk4(a, s, Math.min(0.02 * r * r, 0.05 * r));
    }
    expect(Math.abs(hamiltonian(a, s))).toBeLessThan(1e-6);
  });

  it("Schwarzschild: the shadow edge is at b = √27 M", () => {
    const bc = Math.sqrt(27);
    expect(captured(0, bc - 0.02)).toBe(true);
    expect(captured(0, bc + 0.02)).toBe(false);
  });

  it("Kerr: the shadow is shifted, prograde rays get closer", () => {
    // Equatorial critical impact parameters for a = 0.9: prograde ≈ 2.9, retrograde ≈ 6.9 (M).
    // A photon at +y moving −x has angular momentum +z: prograde.
    expect(captured(0.9, 3.0)).toBe(false);
    expect(captured(0.9, 2.7)).toBe(true);
    expect(captured(0.9, -6.7)).toBe(true);
    expect(captured(0.9, -7.1)).toBe(false);
  });

  it("ISCO and photon orbit radii", () => {
    expect(isco(0)).toBeCloseTo(6, 10);
    expect(isco(1)).toBeCloseTo(1, 6);
    expect(isco(-1)).toBeCloseTo(9, 6);
    expect(photonOrbit(0)).toBeCloseTo(3, 10);
    expect(photonOrbit(1)).toBeCloseTo(1, 6);
    expect(horizon(0)).toBe(2);
  });

  it("a prograde circular orbit stays circular", () => {
    for (const a of [0, 0.6]) {
      const x0 = 8;
      const r0 = radius(a, x0, 0, 0);
      const u = circularVelocity(a, x0, 0);
      const g = metric(a, x0, 0, 0);
      const p = lower(g, u);
      let s = Float64Array.of(0, x0, 0, 0, p[0], p[1], p[2], p[3]);
      expect(hamiltonian(a, s)).toBeCloseTo(-0.5, 10);
      let maxDev = 0;
      for (let i = 0; i < 4000; i++) {
        s = rk4(a, s, 0.05);
        maxDev = Math.max(maxDev, Math.abs(field(a, s[1], s[2], s[3]).r - r0));
      }
      expect(maxDev).toBeLessThan(1e-4);
    }
  });

  it("sphericalVelocity agrees with the equatorial circular orbit", () => {
    for (const a of [0, 0.6, 0.9]) {
      const u = sphericalVelocity(a, [8, 0, 0], [0, 1, 0])!;
      const ref = circularVelocity(a, 8, 0);
      for (let i = 0; i < 4; i++) expect(u[i]).toBeCloseTo(ref[i], 7);
    }
  });

  it("sphericalVelocity keeps r off the equator, in any direction, with spin", () => {
    // The start pose of the black-hole world (82° from the axis), and steeper ones; heading along
    // the equator, over the poles and against the spin.
    for (const a of [0.6, 0.9, 0.998])
      for (const incl of [82, 45, 10])
        for (const heading of [0, 60, 90, 180]) {
          const th = (incl * Math.PI) / 180;
          const pos = [8 * Math.sin(th), 0, 8 * Math.cos(th)];
          const h = (heading * Math.PI) / 180;
          // East is +y here; north is the direction of decreasing polar angle.
          const north = [-Math.cos(th), 0, Math.sin(th)];
          const dir = [Math.sin(h) * north[0], Math.cos(h), Math.sin(h) * north[2]];
          const u = sphericalVelocity(a, pos, dir)!;
          expect(u).not.toBeNull();
          const g = metric(a, pos[0], pos[1], pos[2]);
          const p = lower(g, u);
          let s = Float64Array.of(0, pos[0], pos[1], pos[2], p[0], p[1], p[2], p[3]);
          expect(hamiltonian(a, s)).toBeCloseTo(-0.5, 10);
          const r0 = radius(a, pos[0], pos[1], pos[2]);
          let maxDev = 0;
          for (let i = 0; i < 4000; i++) {
            s = rk4(a, s, 0.05);
            maxDev = Math.max(maxDev, Math.abs(radius(a, s[1], s[2], s[3]) - r0));
          }
          expect(maxDev).toBeLessThan(1e-3);
        }
  });

  it("sphericalVelocity finds no orbit inside the light orbit", () => {
    expect(sphericalVelocity(0, [2.5, 0, 0], [0, 1, 0])).toBeNull();
    expect(sphericalVelocity(0, [3.5, 0, 0], [0, 1, 0])).not.toBeNull();
    // With spin the light orbit is closer in going with the spin than against it.
    expect(sphericalVelocity(0.9, [2.5, 0, 0], [0, 1, 0])).not.toBeNull();
    expect(sphericalVelocity(0.9, [2.5, 0, 0], [0, -1, 0])).toBeNull();
  });

  it("the tetrad is orthonormal", () => {
    const a = 0.8;
    const u = staticVelocity(a, 4, 3, 10);
    const pos2 = [0, 4, 3, 10];
    const e = tetrad(a, pos2, u, [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    const g = metric(a, 4, 3, 10);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        expect(dot(g, e[i], e[j])).toBeCloseTo(i === j ? (i === 0 ? -1 : 1) : 0, 10);
  });

  it("Page–Thorne flux is the integral of the law, for any spin", () => {
    // Energy, angular momentum and angular velocity of circular orbits, and the flux
    // F = −Ω′ / (r (E − ΩL)²) ∫ (E − ΩL) L′ dr from the ISCO outwards.
    for (const a of [0, 0.5, 0.9, 0.998]) {
      const norm = (r: number) => Math.sqrt(1 - 3 / r + (2 * a) / r ** 1.5);
      const E = (r: number) => (1 - 2 / r + a / r ** 1.5) / norm(r);
      const L = (r: number) =>
        (Math.sqrt(r) * (1 - (2 * a) / r ** 1.5 + (a * a) / (r * r))) / norm(r);
      const omega = (r: number) => 1 / (r ** 1.5 + a);
      const slope = (f: (r: number) => number, r: number) =>
        (f(r * (1 + 1e-5)) - f(r * (1 - 1e-5))) / (2e-5 * r);
      const r0 = isco(a);
      for (const r of [1.2 * r0, 3 * r0, 20 * r0]) {
        const n = 4000;
        const h = (r - r0) / n;
        let sum = 0;
        for (let i = 0; i < n; i++) {
          const x = r0 + (i + 0.5) * h;
          sum += (E(x) - omega(x) * L(x)) * slope(L, x) * h;
        }
        const flux = (-slope(omega, r) * sum) / (r * (E(r) - omega(r) * L(r)) ** 2);
        expect(pageThorneFlux(a, r) / flux).toBeCloseTo(1, 3);
      }
    }
  });

  it("Page–Thorne flux vanishes at the ISCO and peaks a few radii out", () => {
    expect(pageThorneFlux(0, 6)).toBe(0);
    let best = 0,
      at = 0;
    for (let r = 6.01; r < 40; r += 0.01) {
      const f = pageThorneFlux(0, r);
      if (f > best) [best, at] = [f, r];
    }
    expect(at).toBeGreaterThan(9);
    expect(at).toBeLessThan(10.5);
    for (const a of [0.5, 0.99]) expect(pageThorneFlux(a, isco(a) + 1)).toBeGreaterThan(0);
  });
});

describe("observerSpeed", () => {
  it("is 0 for the static observer and matches the boost against it", async () => {
    const { boostFrame } = await import("../math/boost");
    const { observerSpeed } = await import("./kerr");
    const a = 0.7;
    const pos = [0, 9, 2, -3];
    const u = staticVelocity(a, pos[1], pos[2], pos[3]);
    expect(observerSpeed(a, pos, u).beta).toBeCloseTo(0, 9);
    const e = tetrad(a, pos, u, [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    const moved = boostFrame(e, [0.2, 0.9, -0.4], 0.8);
    const s = observerSpeed(a, pos, moved[0]);
    expect(s.reference).toBe("static");
    expect(s.beta).toBeCloseTo(0.8, 9);
  });

  it("uses the time-slice observer inside the horizon and gives 0 for it", async () => {
    const { observerSpeed } = await import("./kerr");
    const pos = [0, 1.2, 0, 0]; // Schwarzschild, r = 1.2 M < 2 M
    const f = 2 / 1.2;
    // n^μ = g^μν n_ν with n_ν = (−α, 0, 0, 0), α = (1 + f)^(−½): n = α (1 + f, −f l).
    const al = 1 / Math.sqrt(1 + f);
    const n = [al * (1 + f), -al * f, 0, 0];
    expect(dot(metric(0, 1.2, 0, 0), n, n)).toBeCloseTo(-1, 9);
    const s = observerSpeed(0, pos, n);
    expect(s.reference).toBe("slice");
    expect(s.beta).toBeCloseTo(0, 6);
  });
});

describe("shipTetrad", () => {
  // Forward = −back = +x, sideways past the hole.
  const hints = [
    [0, -1, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ];
  /** The angle between the ship's forward axis and the way the hover frame moves past it. */
  const offCourse = (make: typeof tetrad, gamma: number): number => {
    const pos = [0, 0, 30, 4];
    const g = metric(0, pos[1], pos[2], pos[3]);
    const rest = staticVelocity(0, pos[1], pos[2], pos[3]);
    const [, , , back] = tetrad(0, pos, rest, hints);
    const u = rest.map((c, i) => gamma * c - Math.sqrt(gamma * gamma - 1) * back[i]);
    const e = make(0, pos, u, hints);
    // In the ship's frame, the hover frame recedes backwards.
    const past = [1, 2, 3].map((i) => dot(g, rest, e[i]));
    return Math.acos(past[2] / Math.hypot(...past));
  };

  it("keeps looking where the ship is going at any speed", () => {
    for (const gamma of [1.5, 7, 50, 1000]) expect(offCourse(shipTetrad, gamma)).toBeLessThan(0.08);
    // What it replaces swings far off.
    expect(offCourse(tetrad, 50)).toBeGreaterThan(1);
  });

  it("is orthonormal, also inside the horizon of a spinning hole", () => {
    for (const [a, x, y, z, px] of [
      [0, 0, 30, 4, 3],
      [0.9, 1.2, 0.3, 0.4, -2],
      [0.5, 4, -3, 1, 20],
    ]) {
      const s = unitMomentum(a, Float64Array.of(0, x, y, z, 0, px, 0.3, -0.2));
      const e = shipTetrad(a, s, velocity(a, s), hints);
      const g = metric(a, x, y, z);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++)
          expect(dot(g, e[i], e[j])).toBeCloseTo(i !== j ? 0 : i === 0 ? -1 : 1, 8);
    }
  });
});
