import { describe, expect, it } from "vitest";
import {
  derivatives,
  horizon,
  radius,
  photonOrbit,
  lower,
  metric,
  rk4,
  staticVelocity,
  tetrad,
  type State,
} from "./kerr";
import { radialPotential, toMino, traceMino, turningRadius } from "./mino";

/** A backwards ray from a static camera at x looking along spatial direction n (tetrad frame). */
function cameraRay(a: number, x: [number, number, number], n: [number, number, number]): State {
  const u = staticVelocity(a, ...x);
  const back: [number, number, number] = [x[0], x[1], x[2]].map(
    (c) => c / Math.hypot(...x),
  ) as never;
  // Up is +z, or +x for a camera on the spin axis.
  const up0: [number, number, number] = Math.abs(back[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1];
  const d = back[0] * up0[0] + back[1] * up0[1] + back[2] * up0[2];
  const up = up0.map((c, i) => c - d * back[i]);
  const ul = Math.hypot(...up);
  const upn = up.map((c) => c / ul) as [number, number, number];
  const right: [number, number, number] = [
    upn[1] * back[2] - upn[2] * back[1],
    upn[2] * back[0] - upn[0] * back[2],
    upn[0] * back[1] - upn[1] * back[0],
  ];
  const e = tetrad(a, Float64Array.of(0, ...x), u, [right, upn, back]);
  const k = [0, 1, 2, 3].map((i) => -e[0][i] + n[0] * e[1][i] + n[1] * e[2][i] + n[2] * e[3][i]);
  const p = lower(metric(a, ...x), k);
  return Float64Array.of(0, ...x, p[0], p[1], p[2], p[3]);
}

/** Reference: tiny RK4 steps in Kerr–Schild coordinates out to r = 4000, or the horizon. */
function rk4Truth(a: number, s0: State, disc: [number, number]) {
  let s = s0;
  const rh = horizon(a);
  const out = new Float64Array(8);
  for (let n = 0; n < 400000; n++) {
    derivatives(a, s, out);
    const r = radius(a, s[1], s[2], s[3]);
    if (r < rh * 1.01) return { kind: "hole" as const };
    // Inside the prograde photon orbit and falling (backwards): captured.
    if (r < Math.max(photonOrbit(a), 1.1 * rh) && s[1] * out[1] + s[2] * out[2] + s[3] * out[3] < 0)
      return { kind: "hole" as const };
    if (r > 4000 && s[1] * out[1] + s[2] * out[2] + s[3] * out[3] > 0) {
      const l = Math.hypot(out[1], out[2], out[3]);
      return { kind: "sky" as const, dir: [out[1] / l, out[2] / l, out[3] / l] };
    }
    const v = Math.hypot(out[1], out[2], out[3]);
    const h = (0.004 * r * Math.min(Math.max((r - rh) * 0.5, 0.02), 1)) / Math.max(v, 1);
    const sn = rk4(a, s, Math.max(h, 1e-4));
    if (s[3] * sn[3] <= 0 && s[3] !== sn[3]) {
      const t = s[3] / (s[3] - sn[3]);
      const xc = [0, 1, 2].map((i) => s[1 + i] + t * (sn[1 + i] - s[1 + i]));
      const rho2 = xc[0] ** 2 + xc[1] ** 2;
      const rc = Math.sqrt(Math.max(rho2 - a * a, 0));
      if (rc >= disc[0] && rc <= disc[1]) return { kind: "disc" as const, r: rc };
    }
    s = sn;
  }
  return { kind: "lost" as const };
}

describe("Kerr rays from the Carter separation", () => {
  it("have no jumps in the sky where a step ends as the ray turns round", () => {
    // The shader's steps with jets, against fine ones, over a fan of rays that turn at all radii.
    const coarse = { hAngle: 0.3, hRadial: 0.5, rhoMin: 0.015 };
    const fine = { hAngle: 0.02, hRadial: 0.03, rhoMin: 0.015 };
    let rays = 0;
    let worst = 0;
    for (let angle = 0.35; angle < 1.7; angle += 0.0025) {
      const n = [Math.sin(angle) * 0.6, Math.sin(angle) * 0.8, -Math.cos(angle)] as never;
      const s = cameraRay(0.94, [-29.1, -4.5, 3.3], n);
      const m = toMino(0.94, [s[1], s[2], s[3]], [s[4], s[5], s[6], s[7]]);
      const [c, f] = [traceMino(m, coarse), traceMino(m, fine)];
      if (c.kind !== "sky" || f.kind !== "sky") continue;
      rays++;
      worst = Math.max(worst, Math.hypot(...c.dir.map((v, i) => v - f.dir[i])));
    }
    expect(rays).toBeGreaterThan(500);
    // A pixel is about 7e-4 rad wide.
    expect(worst).toBeLessThan(2e-4);
  });

  it("start on the radial potential, (dρ/dλ)² = ρ⁴ R(1/ρ)", () => {
    const v = [0.3, 0.2, -0.93];
    const l = Math.hypot(...v);
    const s = cameraRay(0.9, [-29.7, 0, 4.2], v.map((c) => c / l) as never);
    const m = toMino(0.9, [s[1], s[2], s[3]], [s[4], s[5], s[6], s[7]]);
    expect(m.s[1] ** 2 / radialPotential(m, m.s[0])).toBeCloseTo(1, 10);
  });

  it("matches fine Kerr–Schild RK4 on the sky, the disc and the hole", () => {
    for (const a of [0.5, 0.9, 0.998]) {
      const disc: [number, number] = [4, 20];
      const x: [number, number, number] = [-29.7, 0, 4.2];
      let worst = 0;
      let n = 0;
      let mism = 0;
      let steps = 0;
      for (let i = -6; i <= 6; i++)
        for (let j = -4; j <= 4; j++) {
          const v = [i * 0.09, j * 0.09, -1];
          const l = Math.hypot(...v);
          const s = cameraRay(a, x, v.map((c) => c / l) as never);
          const truth = rk4Truth(a, s, disc);
          const m = toMino(a, [s[1], s[2], s[3]], [s[4], s[5], s[6], s[7]]);
          const got = traceMino(m, { hAngle: 0.1, hRadial: 0.1, rhoMin: 0.02, disc });
          steps += got.steps;
          if (got.kind !== truth.kind) {
            console.log(
              "mismatch",
              a,
              i,
              j,
              truth.kind,
              got.kind,
              JSON.stringify(truth),
              JSON.stringify(got),
            );
            mism++;
            continue;
          }
          if (truth.kind === "sky" && got.kind === "sky") {
            const c =
              truth.dir[0] * got.dir[0] + truth.dir[1] * got.dir[1] + truth.dir[2] * got.dir[2];
            const ang = Math.acos(Math.min(1, c));
            if (ang > 2e-3)
              console.log(
                "bad sky",
                a,
                i,
                j,
                ang.toFixed(4),
                truth.dir.map((q) => q.toFixed(3)).join(","),
                got.dir.map((q) => q.toFixed(3)).join(","),
              );
            worst = Math.max(worst, ang);
          }
          if (truth.kind === "disc" && got.kind === "disc")
            worst = Math.max(worst, Math.abs(truth.r - got.r) / truth.r);
          n++;
        }
      console.log("a", a, "rays", n, "worst", worst, "mismatches", mism, "steps", steps / n);
      expect(mism).toBe(0);
      expect(worst).toBeLessThan(2e-4);
    }
  });

  it("passes over the poles smoothly, for L near 0 of either sign", () => {
    // The static camera's rays with L = 0 lie near n_x ≈ −1.55e-3 here; these go over the pole.
    const a = 0.6;
    const x: [number, number, number] = [-29.7, 0, 4.2];
    for (const nx of [-1e-3, -1.4e-3, -1.55e-3, -1.6e-3, -2e-3]) {
      const v = [nx, 0.5, -1];
      const l = Math.hypot(...v);
      const s = cameraRay(a, x, v.map((c) => c / l) as never);
      const truth = rk4Truth(a, s, [4, 20]);
      const m = toMino(a, [s[1], s[2], s[3]], [s[4], s[5], s[6], s[7]]);
      // The shader's step limits.
      const got = traceMino(m, { hAngle: 0.3, hRadial: 0.5, rhoMin: 0.05, disc: [4, 20] });
      expect(got.kind).toBe("sky");
      expect(truth.kind).toBe("sky");
      if (got.kind !== "sky" || truth.kind !== "sky") continue;
      const c = got.dir.reduce((q, d, i) => q + d * truth.dir[i], 0);
      expect(Math.acos(Math.min(1, c))).toBeLessThan(1e-3);
      expect(got.steps).toBeLessThan(20);
    }
  });

  it("holds for a camera on and near the spin axis", () => {
    const a = 0.9;
    for (const tilt of [0, 5e-3, 2e-2]) {
      const x: [number, number, number] = [20 * tilt, 0, 20 * Math.sqrt(1 - tilt * tilt)];
      for (const [i, j] of [
        [0, 0],
        [0.2, 0.1],
        [-0.15, 0.3],
        [0.35, -0.2],
      ]) {
        const v = [i, j, -1];
        const l = Math.hypot(...v);
        const s = cameraRay(a, x, v.map((c) => c / l) as never);
        const truth = rk4Truth(a, s, [4, 20]);
        const m = toMino(a, [s[1], s[2], s[3]], [s[4], s[5], s[6], s[7]]);
        const got = traceMino(m, { hAngle: 0.3, hRadial: 0.5, rhoMin: 0.05, disc: [4, 20] });
        expect(truth.kind === "sky" || truth.kind === "disc" || truth.kind === "hole").toBe(true);
        expect(got.kind).toBe(truth.kind);
        if (got.kind === "sky" && truth.kind === "sky") {
          const c = got.dir.reduce((q, d, k) => q + d * truth.dir[k], 0);
          expect(Math.acos(Math.min(1, c))).toBeLessThan(1e-3);
        }
        if (got.kind === "disc" && truth.kind === "disc")
          expect(Math.abs(got.r - truth.r) / truth.r).toBeLessThan(1e-3);
      }
    }
  });
});

describe("turningRadius", () => {
  it("is b > √27 without spin", () => {
    const at = (b: number) => turningRadius({ a: 0, E: 1, L: b, Q: 0, s: [] }, 0.7);
    expect(at(Math.sqrt(27) - 1e-3)).toBe(0);
    expect(at(Math.sqrt(27) + 1e-3)).toBeCloseTo(3, 1);
    // Hardly any energy: back almost at the horizon.
    expect(at(100)).toBeCloseTo(2, 2);
  });

  it("finds the first zero of the radial potential outside the horizon", () => {
    for (const a of [0, 0.5, 0.9, 0.998])
      for (const L of [-9, -6, -3, 0, 1, 2, 2.5, 4, 8])
        for (const Q of [0, 1, 10, 20, 26, 30, 90]) {
          const m = { a, E: 1, L, Q, s: [] };
          let first = 0;
          for (let r = horizon(a) + 1e-6; r < 40 && !first; r += 1e-3)
            if (radialPotential(m, 1 / r) < 0) first = r;
          // Rays with E(r₊² + a²) < aL never came through the future horizon.
          if (horizon(a) ** 2 + a * a <= a * L) continue;
          const got = turningRadius(m, 0.5);
          if (first) expect(Math.abs(got - first)).toBeLessThan(2e-3);
          else expect(got).toBe(0);
        }
  });
});
