import type { Mat4 } from "../../math/mat4";

/** One thing as the curved renderer takes it: model matrix (16), colour (3) and material (1). */
export const FLOATS_PER_INSTANCE = 20;

/** Materials of the curved renderer (see wgsl/curved.wgsl). */
export const MATERIAL_LIT = 0;
export const MATERIAL_EMISSIVE = 1;
export const MATERIAL_GRID = 2;
/** A lamp of one wavelength; its colour is then the wavelength (nm), its power and 0. */
export const MATERIAL_SPECTRAL_LINE = 3;
/**
 * A lamp with the light of a black body; its colour is then the temperature (K) as it is for the
 * city, its power, and the temperature at which it has that power.
 */
export const MATERIAL_BLACK_BODY = 4;

/** Collects instances of a mesh. */
export class InstanceWriter {
  private data: number[] = [];
  push(m: Mat4, rgb: readonly number[], material: number): void {
    for (let i = 0; i < 16; i++) this.data.push(m[i]);
    this.data.push(rgb[0], rgb[1], rgb[2], material);
  }
  get count(): number {
    return this.data.length / FLOATS_PER_INSTANCE;
  }
  build(): Float32Array {
    return new Float32Array(this.data);
  }
}
