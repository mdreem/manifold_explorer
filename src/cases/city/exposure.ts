import type { LightBoost } from "../../math/boost";
import { SHIFT_MAX, SHIFT_MIN, luminance, shiftOf } from "../../relativity/spectrum";
import type { CityKnobs } from "./knobs";

/**
 * Brightness of a white wall in light shifted by D, at rest 1, with what it gives off by its own
 * warmth; steps of 2 % in D are enough. As in the shader, shifts end where its table does, and
 * without `beaming` all light is as bright as the wall's sunlight was at rest.
 */
const whites = new Map<number, readonly [sun: number, heatPerSun: number]>();
function whiteAt(D: number, { heat, beaming }: CityKnobs): number {
  const step = Math.round(50 * Math.log(Math.min(SHIFT_MAX, Math.max(SHIFT_MIN, D))));
  let w = whites.get(step);
  if (!w) {
    const { columns, logWhite } = shiftOf(Math.exp(step / 50));
    const sun = Math.exp(logWhite);
    whites.set(step, (w = [sun, Math.max(0, luminance(columns[6]))]));
  }
  return (beaming ? w[0] : 1) * (1 + (heat ? w[1] : 0));
}

/** What the light is multiplied by before it reaches the screen. */
export function exposureOf(k: CityKnobs, boost: LightBoost, fovY: number, aspect: number): number {
  let adapted = 1;
  if (k.adapt && k.doppler && (k.beaming || k.heat) && boost.gamma > 1) {
    // Average brightness of a white wall over the picture, as the eye would take it in.
    const [ty, tx] = [Math.tan(fovY / 2), Math.tan(fovY / 2) * aspect];
    const [ux, uy, uz] = boost.u;
    let sum = 0;
    const n = 6;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [x, y] = [tx * ((2 * i + 1) / n - 1), ty * ((2 * j + 1) / n - 1)];
        const along = (ux * x + uy * y - uz) / Math.hypot(x, y, 1);
        const D = k.aberration ? 1 / (boost.gamma - along) : boost.gamma + along;
        sum += whiteAt(D, k) / (n * n);
      }
    // Eyes adapt to glare readily, but only so far to the dark.
    adapted = 1 / Math.max(sum, 1 / 30);
  }
  return adapted * 2 ** k.exposure;
}
