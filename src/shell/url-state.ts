import type { KnobDef, KnobValues } from "./case";

/** Reads `#case=...&key=value...`. */
export function readHash(hash: string): URLSearchParams {
  return new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
}

/** Knob values from URL parameters, falling back to defaults for missing or invalid entries. */
export function decodeKnobs(params: URLSearchParams, defs: readonly KnobDef[]): KnobValues {
  const values: KnobValues = {};
  for (const d of defs) {
    if (d.kind === "button") continue;
    const raw = params.get(d.key);
    values[d.key] = d.default;
    if (raw === null) continue;
    switch (d.kind) {
      case "number": {
        const v = Number(raw);
        if (Number.isFinite(v)) values[d.key] = Math.min(d.max, Math.max(d.min, v));
        break;
      }
      case "boolean":
        if (raw === "1" || raw === "0") values[d.key] = raw === "1";
        break;
      case "select":
        if (Object.values(d.options).includes(raw)) values[d.key] = raw;
        break;
      case "color":
        if (/^#[0-9a-fA-F]{6}$/.test(raw)) values[d.key] = raw;
        break;
    }
  }
  return values;
}

/** Hash for a case and its knob values; values equal to the default are left out. */
export function encodeHash(caseId: string, defs: readonly KnobDef[], values: KnobValues): string {
  const params = new URLSearchParams({ case: caseId });
  for (const d of defs) {
    if (d.kind === "button") continue;
    const v = values[d.key];
    if (v === undefined || v === d.default) continue;
    if (typeof v === "boolean") params.set(d.key, v ? "1" : "0");
    else if (typeof v === "number") params.set(d.key, String(Number(v.toPrecision(6))));
    else params.set(d.key, v);
  }
  return "#" + params.toString();
}
