import { describe, expect, it } from "vitest";
import { criticalImpact } from "./testing/kerr-edge";
import { delay, holesAt, medium, pull, trace } from "./medium";
import {
  FINAL_MASS,
  FIRST,
  LAST,
  hole,
  isotropic,
  massLeft,
  orbitAngle,
  radiatedBy,
  separation,
  timeAtTurns,
  turnsLeft,
  united,
  wavePhase,
  waveSize,
} from "./merger";
import { type Strain, type Vec3, largestShift, memory, polar, shift, strain } from "./wave";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3) => v.map((x) => x / Math.hypot(...v)) as Vec3;

describe("the merger", () => {
  it("has its strongest wave at 0, as strong as simulations find", () => {
    // 0.393 in simulations of two equal holes without spin.
    expect(waveSize(0)).toBeCloseTo(0.394, 2);
    for (const t of [-20, -3, 3, 20]) expect(waveSize(t)).toBeLessThan(waveSize(0));
  });

  it("starts as Einstein's formula for slow holes says, to within a tenth", () => {
    // h22 = 8 √(π/5) η (Mω)^(2/3), with η = 1/4.
    const rate = (orbitAngle(-599) - orbitAngle(-601)) / 2;
    const slow = 2 * Math.sqrt(Math.PI / 5) * rate ** (2 / 3);
    expect(Math.abs(waveSize(-600) / slow - 1)).toBeLessThan(0.1);
    // Kepler's third law, in Schwarzschild's r.
    const r = separation(-600) + 1 + 0.25 / separation(-600);
    expect(Math.abs(rate ** 2 * r ** 3 - 1)).toBeLessThan(0.05);
  });

  it("rings down at the remnant's own tone", () => {
    // The slowest mode of a hole with spin 0.687 has M ω = 0.527 (fit of Berti, Cardoso & Will 2006).
    const tone = 1.5251 - 1.1568 * (1 - 0.686732) ** 0.1292;
    const rate = 2 * (wavePhase(61) - wavePhase(59)) * 0.5;
    expect(Math.abs((rate * FINAL_MASS) / tone - 1)).toBeLessThan(0.01);
  });

  it("carries away as much energy as the wave has", () => {
    // Below what simulations find, 4.8 %: the run starts late, and only the strongest mode is counted.
    const lost = radiatedBy(LAST) / (8 * Math.PI);
    expect(lost).toBeGreaterThan(0.032);
    expect(lost).toBeLessThan(1 - FINAL_MASS);
    expect(massLeft(LAST)).toBeCloseTo(FINAL_MASS, 12);
    // At its strongest 1.02·10⁻³ in simulations (Healy & Lousto 2017, arXiv:1610.09713, table IV).
    let peak = 0;
    for (let t = -30; t < 30; t++) peak = Math.max(peak, massLeft(t - 0.5) - massLeft(t + 0.5));
    expect(peak / 1.021e-3).toBeGreaterThan(0.97);
    expect(peak / 1.021e-3).toBeLessThan(1.03);
    // Before the run went what binds the pair: x/8 (1 − (9 + ν) x / 12), x = Ω^⅔, for ν = ¼ (Blanchet 2014).
    const x = (wavePhase(FIRST + 1) - wavePhase(FIRST)) ** (2 / 3);
    const bound = (x / 8) * (1 - (37 / 48) * x);
    expect(Math.abs(1 - massLeft(FIRST) - bound)).toBeLessThan(1e-3);
  });

  it("brings the two together without a jump", () => {
    for (let t = FIRST; t < 60; t += 0.25) {
      const step = separation(t) - separation(t + 0.25);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.08);
      expect(united(t + 0.25)).toBeGreaterThanOrEqual(united(t));
    }
    expect(separation(40)).toBeLessThan(1e-3);
    expect(united(40)).toBeCloseTo(1, 5);
  });

  it("never lets a hole go faster than light", () => {
    for (let t = FIRST; t < LAST; t += 1) expect(Math.hypot(...hole(t).v)).toBeLessThan(0.3);
  });

  it("finds the time for a number of turns", () => {
    for (const n of [0, 0.5, 1, 3]) expect(turnsLeft(timeAtTurns(n))).toBeCloseTo(n, 4);
  });
});

describe("the wave", () => {
  const at: Vec3 = [20, 30, 25];

  it("is that of two masses that go round each other", () => {
    // h_ij = 2 Ï_ij / r, across the way: Einstein's quadrupole formula, for the wave's own phase.
    const t = -500;
    const angle = 2 * wavePhase(t);
    const across = polar(at);
    // Ï for unit size: along the line of the pair it is most negative.
    const second = (a: Vec3, b: Vec3) =>
      -Math.cos(angle) * (a[0] * b[0] - a[1] * b[1]) -
      Math.sin(angle) * (a[0] * b[1] + a[1] * b[0]);
    const { theta, phi } = across;
    const plus = (second(theta, theta) - second(phi, phi)) / 2;
    const cross = second(theta, phi);
    const [p, c] = strain(t, at, false);
    expect(p / plus).toBeCloseTo(c / cross, 6);
    expect(p / plus).toBeGreaterThan(0);
  });

  it("stretches space by a quarter of M/r at most, seen from above", () => {
    const above = strain(0, [0, 0, 100]);
    expect(Math.hypot(...above) * 100).toBeCloseTo(0.2488, 3);
    // Seen from the side there is only one direction of stretching, half as strong.
    const [plus, cross] = strain(0, [100, 0, 0], false);
    expect(Math.abs(cross)).toBeLessThan(1e-12);
    expect(Math.abs(plus) * 100).toBeLessThan(0.125);
  });

  it("leaves space stretched for good, except over the poles", () => {
    expect(memory(LAST, 1)).toBe(0);
    // A quarter to a fifth of the wave itself, seen from the side.
    expect(memory(LAST, 0) / 0.1244).toBeGreaterThan(0.18);
    expect(memory(LAST, 0) / 0.1244).toBeLessThan(0.25);
    const [plus] = strain(LAST + 300, [100, 0, 0]);
    expect(plus * 100).toBeCloseTo(memory(LAST, 0), 6);
  });
});

describe("the stars' shift", () => {
  const basis = polar([20, 30, 25]);
  const h: Strain = [0.002, -0.001];
  const directions = Array.from({ length: 200 }, (_, i): Vec3 => {
    const z = 1 - (2 * (i + 0.5)) / 200;
    const s = Math.sqrt(1 - z * z);
    return [s * Math.cos(2.4 * i), s * Math.sin(2.4 * i), z];
  });

  it("is across the line of sight, and no larger than half the stretching", () => {
    for (const n of directions) {
      const d = shift(n, basis, h);
      expect(dot(d, n)).toBeCloseTo(0, 12);
      expect(Math.hypot(...d)).toBeLessThanOrEqual(largestShift(h) * (1 + 1e-9));
    }
  });

  it("is ½ h sin θ, at an angle θ from the holes", () => {
    for (const n of directions) {
      const sin = Math.sqrt(1 - dot(n, basis.p) ** 2);
      expect(Math.hypot(...shift(n, basis, h))).toBeCloseTo(largestShift(h) * sin, 12);
    }
  });

  it("vanishes at the holes and straight behind you", () => {
    const away = basis.p.map((x) => -x) as Vec3;
    expect(Math.hypot(...shift(basis.p, basis, h))).toBeLessThan(1e-12);
    expect(Math.hypot(...shift(away, basis, h))).toBeLessThan(1e-9);
  });
});

describe("light past the holes", () => {
  const D = 60;
  const eye: Vec3 = [0, -D, 0];
  /** The ray that is seen `angle` away from the holes, towards x. */
  const ray = (angle: number): Vec3 => [Math.sin(angle), Math.cos(angle), 0];

  /** The angle from the holes at which rays begin to escape, on the side of `side` (±1). */
  const edge = (t: number, side: number): number => {
    let [lo, hi] = [0, 0.3];
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (trace(t, eye, ray(side * mid), 0.1).from) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  it("is Schwarzschild's when the holes are one that does not spin", () => {
    const one = { at: [0, 0, 0] as Vec3, v: [0, 0, 0] as Vec3, united: 0 };
    for (const rho of [0.6, 1.866, 5, 50]) {
      const r = rho * (1 + 0.5 / rho) ** 2;
      expect(isotropic(r)).toBeCloseTo(rho, 9);
      // Light along the radius: dr/dt = 1 − 2/r, and dr/dρ = 1 − 1/4ρ².
      const { c } = medium([rho, 0, 0], one, 1);
      expect(c * (1 - 0.25 / rho ** 2)).toBeCloseTo(1 - 2 / r, 9);
    }
  });

  it("takes as long to arrive as `delay` says", () => {
    for (const rho of [5, 50]) {
      const slowness = (delay(rho + 0.01) - delay(rho - 0.01)) / 0.02;
      const still = { at: [0, 0, 0] as Vec3, v: [0, 0, 0] as Vec3, united: 0 };
      expect(slowness).toBeCloseTo(1 / medium([rho, 0, 0], still, 1).c, 5);
    }
  });

  it("bends light of stars beside you by (2M/r) cot(θ/2)", () => {
    // Weak field, for an eye at distance r and a star at an angle θ from the holes.
    for (const angle of [0.8, 1.5, 2.5]) {
      const { from } = trace(-300, eye, ray(angle), 0.1);
      const bent = Math.acos(dot(unit(from!), ray(angle)));
      const weak = 2 / D / Math.tan(angle / 2);
      expect(Math.abs(bent / weak - 1)).toBeLessThan(0.12);
    }
  });

  it("draws the remnant's shadow where Kerr's is, to within 4 %", () => {
    const t = LAST - 5;
    const [right, left] = [edge(t, 1), edge(t, -1)];
    // sin of the angle is b √(1 − 2M/r) / r far away.
    const r = D * (1 + FINAL_MASS / (2 * D)) ** 2;
    const seen = (b: number) =>
      Math.asin((b * FINAL_MASS * Math.sqrt(1 - (2 * FINAL_MASS) / r)) / r);
    const [along, against] = [seen(criticalImpact(1)), seen(criticalImpact(-1))];
    // The hole turns from x to y. Light seen from the right side of it comes towards the eye there, against it.
    expect(right).toBeGreaterThan(left);
    expect(Math.abs((right + left) / (along + against) - 1)).toBeLessThan(0.04);
    expect(Math.abs(right / against - 1)).toBeLessThan(0.08);
    expect(Math.abs(left / along - 1)).toBeLessThan(0.12);
  });

  it("lets stars beside you sink back when the wave has taken mass away", () => {
    const out: Vec3 = [1, 0, 0];
    const moved = (t: number) => {
      const { from } = trace(t, eye, out, 0.1);
      // Towards the holes, from where the star is seen to where it is.
      return Math.asin(from![1]);
    };
    const start = moved(-100);
    expect(pull(-100, D) / start).toBeCloseTo(1, 1);
    for (const t of [0, 20, 60, 90]) {
      const change = moved(t) - start;
      expect(Math.abs(pull(t, D) - pull(-100, D) - change)).toBeLessThan(1.5e-4);
    }
    // In the end by 2 Δm / r, more than a milliradian here.
    const fallen = pull(4000, D) - pull(-100, D);
    expect(Math.abs(fallen - (2 * (FINAL_MASS - massLeft(-100))) / D)).toBeLessThan(1.5e-4);
  });

  it("knows where the holes are", () => {
    const { at } = holesAt(-300);
    expect(2 * Math.hypot(...at)).toBeCloseTo(separation(-300), 6);
  });
});
