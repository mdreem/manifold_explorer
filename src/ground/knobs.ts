import type { KnobDef } from "../shell/case";
import type { KnobsOf } from "../shell/knobs";

export const GROUND_KNOBS = [
  {
    kind: "select",
    key: "ground",
    basic: true,
    hint: "Meadow: bumpy ground with grass and bare earth. Smooth: the plain surface with a pattern that shows its geometry.",
    label: "Ground",
    options: { Meadow: "meadow", Smooth: "smooth" },
    default: "meadow",
  },
  {
    kind: "number",
    key: "bumps",
    basic: true,
    hint: "Height of the highest bumps in the meadow.",
    visible: (v) => v.ground !== "smooth",
    label: "Bumps (m)",
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.4,
  },
] as const satisfies readonly KnobDef[];

/** Whose eyes you see through while walking; always in sight in the panel, not under "Advanced". */
export const VIEW_KNOBS = [
  {
    kind: "select",
    key: "view",
    basic: true,
    label: "View",
    options: { "Third person": "third", "First person (eye)": "eye" },
    default: "third",
  },
  {
    kind: "number",
    key: "camDistance",
    hint: "How far behind you the third-person camera floats.",
    visible: (v) => v.view !== "eye",
    label: "Camera distance (m)",
    min: 1.5,
    max: 20,
    step: 0.5,
    default: 5,
  },
] as const satisfies readonly KnobDef[];

/** The height of the bumps that the knobs ask for (m), or undefined for the smooth ground. */
export const bumpsOf = (k: KnobsOf<typeof GROUND_KNOBS>): number | undefined =>
  k.ground === "smooth" ? undefined : k.bumps;
