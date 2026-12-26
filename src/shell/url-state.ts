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
        const v = parseNumber(raw);
        if (v !== undefined) values[d.key] = Math.min(d.max, Math.max(d.min, v));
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

/**
 * A decimal number as a link writes it (`String(number)`: 12, -0.5, 1e-7), or undefined. Stricter
 * than Number(), which reads "" and " " as 0 and takes hexadecimal: an empty `rho=` is a missing
 * value, not zero.
 */
export function parseNumber(raw: string): number | undefined {
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw)) return undefined;
  const v = Number(raw);
  return Number.isFinite(v) ? v : undefined;
}

/**
 * Hash for a case and its knob values; values equal to the default are left out. `extra`
 * holds shell state such as the map toggle and a camera pose, written after the knobs.
 */
export function encodeHash(
  caseId: string,
  defs: readonly KnobDef[],
  values: KnobValues,
  extra: Record<string, string> = {},
): string {
  const params = new URLSearchParams({ case: caseId });
  for (const d of defs) {
    if (d.kind === "button") continue;
    const v = values[d.key];
    if (v === undefined || v === d.default) continue;
    if (typeof v === "boolean") params.set(d.key, v ? "1" : "0");
    else if (typeof v === "number") params.set(d.key, String(Number(v.toPrecision(6))));
    else params.set(d.key, v);
  }
  for (const [k, v] of Object.entries(extra)) params.set(k, v);
  return "#" + params.toString();
}

/** Numbers as a short list joined by "_" (URL-safe) (6 significant digits), for poses in a link. */
export function encodeNumbers(xs: ArrayLike<number>): string {
  return Array.from(xs, (x) => String(Number(x.toPrecision(6)))).join("_");
}

/** The inverse of encodeNumbers; undefined unless there are exactly `n` finite numbers. */
export function decodeNumbers(s: string, n: number): number[] | undefined {
  const xs = s.split(/[_,]/).map(parseNumber);
  return xs.length === n && xs.every((x) => x !== undefined) ? xs : undefined;
}

/**
 * A pose in a link, tagged with the layout version of the case that wrote it: `p1_…`.
 * Knob values need no version (each is validated on its own, unknown ones are ignored), but a
 * pose is a bare list of numbers whose meaning changes with the case's code.
 */
export function encodePose(version: number, body: string): string {
  return `p${version}_${body}`;
}

/**
 * The pose body if it was written for `version`. Untagged poses (links from before tagging)
 * count as version 1. Undefined for any other version: the link then starts fresh.
 */
export function decodePose(tagged: string, version: number): string | undefined {
  const m = /^p(\d+)_(.*)$/.exec(tagged);
  if (!m) return version === 1 ? tagged : undefined;
  return Number(m[1]) === version ? m[2] : undefined;
}

/**
 * Knob values for a link or gallery tile, as if its choices were picked in the panel: the
 * presets of every select it sets apply first (in knob order), then its own values win.
 */
export function decodeKnobsWithPresets(
  params: URLSearchParams,
  defs: readonly KnobDef[],
): KnobValues {
  const explicit = decodeKnobs(params, defs);
  const values = { ...explicit };
  for (const d of defs) {
    if (d.kind === "select" && d.presets && params.has(d.key)) {
      Object.assign(values, d.presets[explicit[d.key] as string] ?? {});
    }
  }
  for (const d of defs) if (params.has(d.key) && d.key in explicit) values[d.key] = explicit[d.key];
  return values;
}

/** The URL hash is a projection of this state; nothing else is written to it. */
export interface ViewState {
  readonly caseId: string;
  readonly defs: readonly KnobDef[];
  readonly values: KnobValues;
  readonly mapOn: boolean;
  readonly mapOnStart: boolean;
  /** A tagged pose (`encodePose`), only in copied links. */
  readonly pose?: string;
  /** The second world of a side-by-side comparison: its own hash, without the `#`. */
  readonly vs?: string;
}

export function hashFor(s: ViewState): string {
  const extra: Record<string, string> = {};
  if (s.mapOn !== s.mapOnStart) extra.map = s.mapOn ? "1" : "0";
  if (s.pose) extra.at = s.pose;
  if (s.vs) extra.vs = s.vs;
  return encodeHash(s.caseId, s.defs, s.values, extra);
}
