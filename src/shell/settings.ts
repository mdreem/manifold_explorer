/**
 * The viewer's own preferences, the same in every world and kept in this browser (not in
 * links, which describe a view, not a person).
 */
export interface Settings {
  /** Multiplies mouse and touch look speed. */
  lookSensitivity: number;
  invertY: boolean;
  /** Fewer moving cameras: no head bob in first person. Defaults to the OS setting. */
  reduceMotion: boolean;
}

const KEY = "manifold-explorer.settings";

function load(): Settings {
  const defaults: Settings = {
    lookSensitivity: 1,
    invertY: false,
    reduceMotion:
      typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return defaults;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      lookSensitivity:
        typeof s.lookSensitivity === "number"
          ? Math.min(3, Math.max(0.2, s.lookSensitivity))
          : defaults.lookSensitivity,
      invertY: typeof s.invertY === "boolean" ? s.invertY : defaults.invertY,
      reduceMotion: typeof s.reduceMotion === "boolean" ? s.reduceMotion : defaults.reduceMotion,
    };
  } catch {
    return defaults;
  }
}

export const settings: Settings = load();

export function saveSettings(): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
