import { type Vec3, orthonormalAxes } from "../../shell/motion";
import { delay, holesAt, medium, pull } from "../../waves/medium";
import { FIRST, massLeft, wavePhase } from "../../waves/merger";
import { type Past, TRAIL_LENGTH, type Telescope, packParams } from "../../waves/params";
import { ARCMIN } from "../../waves/units";
import { polar } from "../../waves/wave";
import type { WaveSim } from "./sim";

/** Length of the telescope's scale bar, in minutes of arc. */
const BAR = 10;
/** How many waves back the stars' paths go. */
const WAVES_BACK = 1.5;

/** The telescope's window: its radius, and the room below it, over half the picture's height. */
const WINDOW = 0.38;
const BELOW = 0.06;
/** Room to its right: on a wide screen the panel is there. */
const besideWindow = (aspect: number): number => Math.min(Math.max(1.3 * aspect - 1.3, 0.04), 0.8);

/** Where the telescope points: a quarter turn above the holes, as you hover there. Right, up and back. */
export function telescopeAxes(at: Vec3): Vec3[] {
  const { p, theta } = polar(at);
  // θ points away from the orbit's axis, so the telescope looks towards the axis. The holes are below.
  return orthonormalAxes(p, theta);
}

/** What moved the stars at moments of the past, the latest first, back to a wave and a half ago or to the start of the run. */
export function pastOf(sim: WaveSim): Past[] {
  const { time, k } = sim;
  const far = Math.hypot(...sim.eye);
  const now = pull(time, far);
  const rate = Math.max(wavePhase(time + 0.5) - wavePhase(time - 0.5), 0.02);
  const step = (WAVES_BACK * Math.PI) / rate / TRAIL_LENGTH;
  const out: Past[] = [];
  for (let i = 1; i <= TRAIL_LENGTH; i++) {
    const t = time - i * step;
    if (t < FIRST) break;
    out.push({ strain: sim.strainAt(t), pull: k.bending ? pull(t, far) - now : 0 });
  }
  return out;
}

function telescopeOf(sim: WaveSim, width: number, height: number): Telescope | undefined {
  const { k } = sim;
  if (!k.telescope) return undefined;
  const aspect = width / height;
  // On a narrow screen the width decides.
  const radius = Math.min(WINDOW, 0.42 * aspect);
  const half = (k.field * Math.PI) / 360;
  return {
    middle: [1 - (radius + besideWindow(aspect)) / aspect, -1 + radius + BELOW],
    radius,
    half,
    pixel: (2 * Math.tan(half)) / (radius * height),
    bar: BAR / ARCMIN,
    axes: telescopeAxes(sim.at),
    trail: k.trail ? pastOf(sim) : [],
  };
}

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(d: Float32Array, sim: WaveSim, width: number, height: number): void {
  const { k, eye, time } = sim;
  const far = Math.hypot(...eye);
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  packParams(d, {
    eye,
    time: time + delay(far),
    running: true,
    axes: sim.axes,
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    polar: polar(eye),
    strain: sim.strainAt(time),
    stepScale: k.stepScale,
    exposure: k.exposure,
    far: 1.5 * far,
    clock: 1 / (1 + medium(eye, holesAt(time), massLeft(time)).u) ** 2,
    bending: k.bending,
    colours: k.colours,
    telescope: telescopeOf(sim, width, height),
  });
}
