import type { KnobDef } from "../shell/case";

/** Realistic or simple people, for every world that has some. */
export const PEOPLE_KNOB = {
  kind: "select",
  key: "people",
  basic: true,
  hint: "Realistic: Microsoft Rocketbox people with recorded walks, you among them. Simple: the plain figures.",
  label: "People",
  options: { Realistic: "realistic", Simple: "simple" },
  default: "realistic",
} as const satisfies KnobDef;
