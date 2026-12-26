import type { KnobValues } from "../shell/case";
import type { BooleanKnob } from "../shell/knobs";

/**
 * A checkbox for one part of the physics, on by default: switching it off shows what it does. They
 * share an open folder in every world that has them.
 */
export function effectKnob<const K extends string>(
  key: K,
  label: string,
  hint: string,
  visible?: (values: KnobValues) => boolean,
): BooleanKnob<K> {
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
