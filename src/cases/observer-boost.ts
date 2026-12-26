import type { KnobValues } from "../shell/case";
import type { BooleanKnob, NumberKnob, SelectKnob } from "../shell/knobs";
import { type ObserverBoost, lightBoost } from "../math/boost";
import type { V3 } from "../relativity/worldline";

const FOLDER = "Observer boost";
const moving = (v: KnobValues) => v.beta !== 0;

/**
 * Knobs for a boosted observer, shared by every world. The boost only changes the camera: the
 * ship (or walker) keeps its own motion, and the picture is what an observer passing through
 * the same point at speed β would see.
 */
export function boostKnobs<const V extends string>(
  directions: Readonly<Record<string, V>>,
  ownMotion: string,
): readonly [NumberKnob<"beta">, SelectKnob<"boostDir", V>] {
  return [
    {
      kind: "number",
      key: "beta",
      hint: `See the view of an observer flashing past your position at this fraction of light speed. Negative is the opposite direction. Light from ahead bunches up, turns blue and brightens; behind, it spreads out, reddens and fades. ${ownMotion}`,
      folder: FOLDER,
      label: "View boost β (c)",
      min: -0.99,
      max: 0.99,
      step: 0.01,
      default: 0,
      marks: [
        { label: "Rest", value: 0 },
        { label: "0.5 c", value: 0.5 },
        { label: "0.9 c", value: 0.9 },
      ],
    },
    {
      kind: "select",
      key: "boostDir",
      hint: "Direction of the boost, relative to the ship.",
      folder: FOLDER,
      label: "Direction",
      options: directions,
      default: Object.values(directions)[0],
      visible: moving,
    },
  ];
}

/** Switches the colours of a boost off, for the worlds without other shifts of light. */
export const DOPPLER_KNOB: BooleanKnob<"doppler"> = {
  kind: "boolean",
  key: "doppler",
  hint: "Colour and brightness change from your speed (Doppler shift and beaming). Off shows aberration alone.",
  folder: FOLDER,
  label: "Doppler + beaming",
  default: true,
  visible: moving,
};

/** Directions of STATIC_BOOST_KNOBS in the camera's axes (right, up, back). */
const DIRECTIONS: Record<string, V3> = {
  view: [0, 0, -1],
  right: [1, 0, 0],
  up: [0, 1, 0],
};

/**
 * The knobs for worlds where space is curved but nothing changes with time and time runs the
 * same everywhere (the spacetime is space × time). There a boost is pure special relativity at
 * the camera, whatever the space.
 */
export const STATIC_BOOST_KNOBS = [
  ...boostKnobs(
    { "Where you look": "view", "To your right": "right", Up: "up" },
    "Moving with the keys only changes where you are and adds nothing to it.",
  ),
  {
    ...DOPPLER_KNOB,
    hint: "Light from ahead turns blue and brighter, from behind red and dimmer. The real change in brightness is far too large for a screen, so it is toned down here. Off shows aberration alone.",
  },
] as const;

const directionOf = (k: KnobValues): V3 => DIRECTIONS[k.boostDir as string] ?? DIRECTIONS.view;

/** The boost set by STATIC_BOOST_KNOBS, in camera axes, or undefined at rest. */
export function boostOf(k: KnobValues): ObserverBoost | undefined {
  const beta = (k.beta as number) ?? 0;
  if (!beta) return undefined;
  return { ...lightBoost(directionOf(k), beta), doppler: k.doppler !== false };
}

/** The same boost as a velocity in units of c. */
export function boostVelocity(k: KnobValues): V3 {
  const beta = (k.beta as number) ?? 0;
  const [x, y, z] = directionOf(k);
  return [beta * x, beta * y, beta * z];
}
