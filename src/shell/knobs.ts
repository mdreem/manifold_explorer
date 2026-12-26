import type { KnobDef, KnobValue } from "./case";

/**
 * Types for the values of a world's knobs, worked out from their definitions, so that the
 * definitions stay the only place where a knob is described. A world writes them
 * `as const satisfies readonly KnobDef[]`; a misspelt or wrongly used knob is then a type error.
 */

/** A definition with this key, for functions that make knobs. */
export type NumberKnob<K extends string> = KnobDef & { readonly kind: "number"; readonly key: K };
export type BooleanKnob<K extends string> = KnobDef & { readonly kind: "boolean"; readonly key: K };
export type SelectKnob<K extends string, V extends string> = KnobDef & {
  readonly kind: "select";
  readonly key: K;
  readonly options: Readonly<Record<string, V>>;
};

type ValueOf<D> = D extends { readonly kind: "number" }
  ? number
  : D extends { readonly kind: "boolean" }
    ? boolean
    : D extends { readonly kind: "select"; readonly options: infer O }
      ? O[keyof O]
      : string;

/** The values of these knobs by key; buttons have none. */
export type KnobsOf<Defs extends readonly KnobDef[]> = {
  readonly [D in Exclude<Defs[number], { readonly kind: "button" }> as D["key"]]: ValueOf<D>;
};

/** What the knobs are set to at first. */
export function defaultsOf<Defs extends readonly KnobDef[]>(defs: Defs): KnobsOf<Defs> {
  const values: Record<string, KnobValue> = {};
  for (const d of defs) if (d.kind !== "button") values[d.key] = d.default;
  return values as KnobsOf<Defs>;
}
