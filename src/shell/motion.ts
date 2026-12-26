import type { KnobDef } from "./case";
import type { InputFrame } from "./input";
import type { NumberKnob } from "./knobs";

/**
 * Motion shared by every case, so flying and walking feel the same everywhere. The geometry
 * stays in each case (how a frame moves along a geodesic differs per space); only the
 * controller is shared: how input becomes velocity and rotation.
 */

/** Shift multiplies speed by this while flying, and by RUN_BOOST while walking. */
export const FLY_BOOST = 4;
export const RUN_BOOST = 3;

/** Velocity eases towards its target with this rate (1/s): about 0.17 s to get there. */
const EASE_RATE = 6;

/** One fixed step of easing `velocity` (right, up, forward in m/s) towards `target`. */
export function easeVelocity(velocity: number[], target: readonly number[], h: number): void {
  const a = 1 - Math.exp(-EASE_RATE * h);
  for (let i = 0; i < 3; i++) velocity[i] += (target[i] - velocity[i]) * a;
}

/** The target velocity for this frame's move input, with Shift's boost. */
export function flyTarget(input: InputFrame, speed: number): number[] {
  const top = speed * (input.boost ? FLY_BOOST : 1);
  return input.move.map((m) => m * top);
}

export type Vec3 = [number, number, number];
/** A camera's axes in a 3D chart: right, up, back. */
export type Axes = [Vec3, Vec3, Vec3];

export const dot3 = (u: Vec3, v: Vec3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
export const cross3 = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
export const norm3 = (u: Vec3): Vec3 => {
  const l = Math.hypot(u[0], u[1], u[2]) || 1;
  return [u[0] / l, u[1] / l, u[2] / l];
};

/** Rotates the pair (u, v) by angle t in their plane. */
function rotatePair(u: Vec3, v: Vec3, t: number): [Vec3, Vec3] {
  const c = Math.cos(t),
    s = Math.sin(t);
  return [
    [c * u[0] + s * v[0], c * u[1] + s * v[1], c * u[2] + s * v[2]],
    [c * v[0] - s * u[0], c * v[1] - s * u[1], c * v[2] - s * u[2]],
  ];
}

/**
 * Yaw, pitch and roll applied to a camera's own axes (the same convention as the S³ cases'
 * applyLook), then Gram–Schmidt against drift, keeping right = up × back.
 */
export function lookAxes(axes: Axes, look: InputFrame["look"]): Axes {
  const [yaw, pitch, roll] = look;
  let [r, u, b] = axes;
  if (yaw) [b, r] = rotatePair(b, r, -yaw);
  if (pitch) [b, u] = rotatePair(b, u, -pitch);
  // Right is rebuilt from up and back below, so only up needs the roll.
  if (roll) u = rotatePair(u, r, roll)[0];
  return orthonormalAxes(u, b);
}

/** Orthonormal axes from an up and a back direction (back wins). */
export function orthonormalAxes(up: Vec3, back: Vec3): Axes {
  const b = norm3(back);
  const d = dot3(up, b);
  const u = norm3([up[0] - d * b[0], up[1] - d * b[1], up[2] - d * b[2]]);
  return [cross3(u, b), u, b];
}

/**
 * The axes that an up and a back direction from outside (a link) describe, or undefined if they
 * describe none: a direction without length, or the two along each other. Parsing, not repairing:
 * `orthonormalAxes` would return axes of length 0 for these, and a view of nothing.
 */
export function parseAxes(up: ArrayLike<number>, back: ArrayLike<number>): Axes | undefined {
  const [u, b] = [up, back].map((v) => [v[0], v[1], v[2]] as Vec3);
  if (![...u, ...b].every(Number.isFinite)) return undefined;
  const [lu, lb] = [Math.hypot(...u), Math.hypot(...b)];
  if (!(lu > 1e-6) || !(lb > 1e-6)) return undefined;
  // The sine of the angle between them: a link's rounding is 1e-6, a real pose has 1.
  const across = Math.hypot(...cross3(u, b)) / (lu * lb);
  if (!(across > 1e-3)) return undefined;
  return orthonormalAxes(u, b);
}

/** World direction of a velocity given in the axes' frame (right, up, forward). */
export function inAxes(axes: Axes, v: readonly number[]): Vec3 {
  const [r, u, b] = axes;
  return [0, 1, 2].map((i) => v[0] * r[i] + v[1] * u[i] - v[2] * b[i]) as Vec3;
}

interface SpeedRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly default: number;
}

/** The flying-speed knob of a world, at the top of its panel. */
export function flySpeedKnob(label: string, range: SpeedRange, hint = ""): NumberKnob<"speed"> {
  return {
    kind: "number",
    key: "speed",
    basic: true,
    label,
    hint: `How fast W, A, S and D move you. Holding Shift goes ${FLY_BOOST} times faster than this, also at the slider's end.${hint && ` ${hint}`}`,
    ...range,
  };
}

/** The speed knobs of the walking worlds, the same in all of them. */
export const WALK_SPEED_KNOBS = [
  {
    kind: "number",
    key: "walkSpeed",
    basic: true,
    label: "Walk speed (m/s)",
    hint: `How fast you walk. Holding Shift runs ${RUN_BOOST} times faster than this.`,
    min: 0.3,
    max: 5,
    step: 0.1,
    default: 1.4,
  },
  {
    kind: "number",
    key: "flySpeed",
    basic: true,
    label: "Flying speed (m/s)",
    hint: `How fast you fly after taking off with F. Holding Shift flies ${FLY_BOOST} times faster than this.`,
    min: 1,
    max: 30,
    step: 0.5,
    default: 6,
  },
] as const satisfies readonly KnobDef[];
