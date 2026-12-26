import type { KnobDef } from "../../shell/case";
import type { KnobsOf } from "../../shell/knobs";
import { flySpeedKnob } from "../../shell/motion";
import { STATIC_BOOST_KNOBS } from "../observer-boost";

export const CURVATURE_KNOBS = [
  {
    kind: "number",
    key: "kappa",
    primary: true,
    label: "Curvature κ",
    hint: "Below 0 hyperbolic (H³), 0 flat (E³), above 0 spherical (S³). At ±1 the curvature radius is 4 m.",
    min: -1,
    max: 1,
    step: 0.01,
    default: 0.6,
    marks: [
      { label: "H³", value: -1 },
      { label: "Flat", value: 0 },
      { label: "S³", value: 1 },
    ],
  },
  {
    kind: "select",
    key: "layout",
    basic: true,
    label: "View",
    hint: "Side by side shows the same flight in H³, E³ and S³ at the dial's strength.",
    options: { "One space": "one", "Side by side": "compare" },
    default: "one",
  },
  flySpeedKnob("Speed (m/s)", { min: 0.2, max: 6, step: 0.1, default: 1.5 }),
  {
    kind: "number",
    key: "thickness",
    label: "Rod thickness (m)",
    min: 0.02,
    max: 0.3,
    step: 0.01,
    default: 0.08,
  },
  {
    kind: "number",
    key: "fog",
    folder: "Look",
    label: "Fog (per m)",
    min: 0,
    max: 0.3,
    step: 0.005,
    default: 0.03,
  },
  { kind: "color", key: "fogColor", folder: "Look", label: "Background", default: "#05070d" },
  {
    kind: "number",
    key: "fov",
    folder: "Look",
    label: "Field of view (°)",
    min: 40,
    max: 110,
    step: 1,
    default: 75,
  },
  {
    kind: "number",
    key: "renderScale",
    folder: "Quality",
    label: "Render scale",
    min: 0.25,
    max: 1,
    step: 0.05,
    default: 1,
  },
  ...STATIC_BOOST_KNOBS,
] as const satisfies readonly KnobDef[];

export type CurvatureKnobs = KnobsOf<typeof CURVATURE_KNOBS>;
