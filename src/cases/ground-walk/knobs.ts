import { GROUND_KNOBS } from "../../ground/knobs";
import { PEOPLE_KNOB } from "../../people/knob";
import { SCENERY_KNOB } from "../../scenery/look";
import type { KnobDef } from "../../shell/case";
import type { KnobsOf } from "../../shell/knobs";
import { WALK_SPEED_KNOBS } from "../../shell/motion";
import { STATIC_BOOST_KNOBS } from "../observer-boost";

const MAX_CROWD = 120;

/** Knobs every ground world has. */
export function walkKnobs(defaults: {
  readonly fog: number;
  readonly fogColor: string;
  readonly crowd: number;
}) {
  return [
    {
      kind: "number",
      key: "g",
      hint: "Gravity. At 0 a jump never comes down.",
      label: "Gravity g (m/s²)",
      min: 0,
      max: 30,
      step: 0.1,
      default: 9.8,
    },
    {
      kind: "number",
      key: "crowd",
      basic: true,
      hint: "People in each copy of the cell.",
      label: "Crowd size (per domain)",
      min: 0,
      max: MAX_CROWD,
      step: 1,
      default: defaults.crowd,
    },
    PEOPLE_KNOB,
    SCENERY_KNOB,
    ...GROUND_KNOBS,
    ...WALK_SPEED_KNOBS,
    {
      kind: "select",
      key: "view",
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
    {
      kind: "number",
      key: "fog",
      folder: "Look",
      label: "Haze (per m)",
      min: 0,
      max: 0.1,
      step: 0.001,
      default: defaults.fog,
    },
    {
      kind: "color",
      key: "fogColor",
      folder: "Look",
      label: "Sky colour",
      default: defaults.fogColor,
    },
    {
      kind: "number",
      key: "fov",
      folder: "Look",
      label: "Field of view (°)",
      min: 40,
      max: 120,
      step: 1,
      default: 70,
    },
    {
      kind: "number",
      key: "renderScale",
      hint: "Draws fewer pixels and scales them up, for speed on slower GPUs.",
      folder: "Quality",
      label: "Render scale",
      min: 0.25,
      max: 1,
      step: 0.05,
      default: 1,
    },
    ...STATIC_BOOST_KNOBS,
  ] as const satisfies readonly KnobDef[];
}

/** The values of the knobs that every ground world has. */
export type WalkingKnobs = KnobsOf<ReturnType<typeof walkKnobs>>;
