import type { KnobDef, KnobValues } from "../shell/case";
import { lorentzFactor } from "../math/boost";

/**
 * Knobs for a boosted observer, shared by the cases that trace light from a camera tetrad
 * (black hole, wormhole). The boost only changes the camera: the ship keeps its own motion,
 * and the picture is what an observer passing through the same point at speed β would see.
 */
export function boostKnobs(directions: Record<string, string>): KnobDef[] {
  const moving = (v: KnobValues) => v.beta !== 0;
  return [
    {
      kind: "number",
      key: "beta",
      hint: "See the view of an observer flashing past your position at this fraction of light speed. Negative is the opposite direction. Light from ahead bunches up, turns blue and brightens; behind, it spreads out, reddens and fades. It adds to your ship's own motion (moving while hovering adds none).",
      folder: "Observer boost",
      label: "Speed β (c)",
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
      folder: "Observer boost",
      label: "Direction",
      options: directions,
      default: Object.values(directions)[0],
      visible: moving,
    },
  ];
}

/** A short status note for the boost, or "" at rest. */
export function boostStatus(k: KnobValues): string {
  const b = (k.beta as number) ?? 0;
  if (!b) return "";
  return ` · boosted β ${b.toFixed(2)} (γ ${lorentzFactor(b).toFixed(2)})`;
}
