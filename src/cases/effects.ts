import type { KnobDef, KnobValues } from "../shell/case";

/**
 * A checkbox for one part of the physics, on by default: switching it off shows what it does. They
 * share an open folder in every world that has them.
 */
export function effectKnob(
  key: string,
  label: string,
  hint: string,
  visible?: (values: KnobValues) => boolean,
): KnobDef {
  return {
    kind: "boolean",
    key,
    label,
    hint,
    visible,
    folder: "Effects",
    open: true,
    default: true,
  };
}
