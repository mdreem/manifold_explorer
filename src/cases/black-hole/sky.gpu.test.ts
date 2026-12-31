import { describe, expect, it } from "vitest";
import { horizon } from "../../bh/kerr";
import { toMino, traceMino } from "../../bh/mino";
import { hasGpu } from "../../testing/gpu";
import { cameraRays, onGpu, probeShader, simAt } from "./gpu-probe";

const probe = probeShader([], "seen.d");
const bare = { disc: false, jets: false };

describe.skipIf(!hasGpu)("the sky in the shipped shader", () => {
  it("stays in its place round a spinning hole that is far away", async () => {
    const r = 3000;
    // 20 M to either side of the hole.
    const fov = (2 * Math.atan(20 / r) * 180) / Math.PI;
    let [compared, worst] = [0, 0];
    for (const round of [0.7, 1.6, 4]) {
      const sim = simAt(r, 1.4, { ...bare, fov }, round);
      const seen = await onGpu(sim, probe);
      cameraRays(sim).forEach((ray, i) => {
        const [at, p] = [Array.from(ray.slice(1, 4)), Array.from(ray.slice(4))];
        const mino = toMino(sim.k.spin, at, p);
        // Light that passes the hole closer by winds round it and is sensitive to everything.
        if (Math.hypot(mino.L, Math.sqrt(Math.max(mino.Q, 0))) < 10 * Math.abs(mino.E)) return;
        const right = traceMino(mino, { hAngle: 0.02, hRadial: 0.02, rhoMin: 1e-3, maxSteps: 2e4 });
        if (right.kind !== "sky") throw new Error(right.kind);
        const off = Math.hypot(...right.dir.map((c, j) => c - seen[4 * i + j]));
        worst = Math.max(worst, off);
        compared++;
      });
    }
    expect(worst).toBeLessThan(6e-4);
    expect(compared).toBeGreaterThan(200);
  });

  it("is seen from inside a fast hole up to its edge, however often light winds round", async () => {
    // The blue rim, where light at the horizon goes round many times.
    const back = [0.95, 0.2, -0.24];
    const right = [0.245, 0, 0.97];
    const up = [0.194, -0.98, -0.049].map((x) => -x);
    for (const spin of [0.94, 0.998]) {
      const dark = async (steps: number) => {
        const k = { ...bare, spin, steps, fov: 40 };
        const seen = await onGpu(simAt(0.97 * horizon(spin), 1.4, k, 0, [right, up, back]), probe);
        return Array.from({ length: seen.length / 4 }, (_, i) =>
          Math.hypot(seen[4 * i], seen[4 * i + 1], seen[4 * i + 2]) > 0 ? "sky" : "dark",
        );
      };
      const shown = await dark(500);
      expect(new Set(shown).size).toBe(2);
      expect(shown).toEqual(await dark(20_000));
    }
  });
});
