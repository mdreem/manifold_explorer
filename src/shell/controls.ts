import type { Action } from "./bindings";
import type { Credit } from "./credits";

/** How the player is moving right now; shown as a chip above the controls legend. */
export type Mode = "fly" | "walk" | "ship" | "ride";

export const MODE_LABEL: Record<Mode, string> = {
  fly: "Flying",
  walk: "Walking",
  ship: "Ship",
  ride: "Riding",
};

/** One row of the legend: key caps for these actions (or the pointer), and what they do. */
export interface ControlLine {
  readonly actions?: readonly Action[];
  /** Mouse look, with the arrow keys as a fallback. */
  readonly pointer?: boolean;
  readonly label: string;
}

/** What a case declares about its controls; the shell renders it and adds the global keys. */
export interface ControlSet {
  readonly mode: Mode;
  readonly lines: readonly ControlLine[];
}

/** Text of a case's intro card and "About this world" panel. */
export interface About {
  readonly title: string;
  /** Two to four sentences: where you are and why it is interesting. */
  readonly summary: string;
  /** Short things to try, each a sentence. */
  readonly tryThis: readonly string[];
  /** Third-party work shown in this world. */
  readonly credits?: readonly Credit[];
}

const MOVE: readonly Action[] = ["forward", "left", "back", "right"];

export const FLY_LINES: readonly ControlLine[] = [
  { actions: MOVE, label: "fly" },
  { actions: ["up", "down"], label: "up / down" },
  { pointer: true, label: "look" },
  { actions: ["rollLeft", "rollRight"], label: "roll" },
  { actions: ["boost"], label: "faster" },
];

export const WALK_LINES: readonly ControlLine[] = [
  { actions: MOVE, label: "walk" },
  { pointer: true, label: "turn and look" },
  { actions: ["up"], label: "jump" },
  { actions: ["boost"], label: "run" },
];

/** Walking without gravity, where nothing but you brings you down again. */
export const FLOAT_LINES: readonly ControlLine[] = WALK_LINES.map((l) =>
  l.actions?.includes("up") ? { actions: ["up", "down"], label: "float up / down" } : l,
);

/** A ship that coasts, where the keys fire its engine. */
export const THRUSTERS: ControlSet = {
  mode: "ship",
  lines: [
    { actions: MOVE, label: "fire thrusters" },
    { actions: ["up", "down"], label: "thrust up / down" },
    ...FLY_LINES.slice(2, 4),
    { actions: ["boost"], label: "more thrust" },
  ],
};
export const FLY: ControlSet = { mode: "fly", lines: FLY_LINES };
export const WALK: ControlSet = { mode: "walk", lines: WALK_LINES };
