import { storage } from "./storage";

/**
 * Every value the app keeps in this browser, in one typed repository: callers never see a
 * storage key. Keys live under one namespace; this is layout version 1 (the keys the app has
 * always used), so returning visitors keep what they have seen and done.
 */
const NS = "manifold-explorer.";

export interface Flag {
  get(): boolean;
  set(on: boolean): void;
}

function flag(key: string): Flag {
  return {
    get: () => storage.get(NS + key) === "1",
    set: (on) => storage.set(NS + key, on ? "1" : "0"),
  };
}

export const prefs = {
  /** The app was opened in this browser before. */
  visited: flag("visited"),
  /** The controls legend is hidden (H). */
  hideHelp: flag("hideHelp"),
  /** The frame-rate overlay is on. */
  showFps: flag("showFps"),
  /** The intro card of this world was seen. */
  seen: (caseId: string): Flag => flag(`seen.${caseId}`),
  /** This challenge of this world was done. */
  done: (caseId: string, challengeId: string): Flag => flag(`done.${caseId}.${challengeId}`),
  /** The viewer's settings, as JSON; parse and validate with `readSettings`. */
  settings: {
    get: (): unknown => {
      const raw = storage.get(NS + "settings");
      if (!raw) return undefined;
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return undefined;
      }
    },
    set: (value: object): void => storage.set(NS + "settings", JSON.stringify(value)),
  },
};
