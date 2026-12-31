import { boostOf } from "../observer-boost";
import { type ThurstonSim, ballOf } from "./sim";

/** Numbers in the shader's uniforms. */
export const UNIFORMS = 44;
/** A ray has hit when it is this near to a surface. */
const HIT = 0.002;

/** Writes the shader's uniforms (`Params` in src/thurston/wgsl/march.wgsl) for a picture this large. */
export function writeUniforms(
  d: Float32Array,
  sim: ThurstonSim,
  width: number,
  height: number,
): void {
  const { k, lattice } = sim;
  const { basis, inv } = lattice;
  const boost = boostOf(k);
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  d.set([...sim.position, k.geom === "nil" ? 0 : 1], 0);
  sim.axes.forEach((a, i) => d.set([...a, 0], 4 + 4 * i));
  d.set([(fy * height) / width, fy, 2 / (fy * height), sim.time], 16);
  d.set([...basis[0], ...basis[1]], 20);
  d.set([...inv[0], ...inv[1]], 24);
  d.set([lattice.height, ballOf(k), k.arm, k.arms ? 1 : 0], 28);
  d.set([k.steps, k.maxStep, k.fog, HIT], 32);
  d.set([k.exposure, k.tint ? 1 : 0, boost?.doppler ? 1 : 0, 0], 36);
  d.set([...(boost?.u ?? [0, 0, 0]), boost?.gamma ?? 1], 40);
}
