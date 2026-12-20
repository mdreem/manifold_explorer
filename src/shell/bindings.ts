/**
 * The input action map: every key the app reacts to, by the action it triggers. Input reads
 * keys through this table, and the on-screen legend is generated from it, so the two never
 * disagree. Keys are physical positions (KeyboardEvent.code): on AZERTY, "forward" is Z.
 */
export const BINDINGS = {
  forward: ["KeyW"],
  back: ["KeyS"],
  left: ["KeyA"],
  right: ["KeyD"],
  up: ["Space"],
  down: ["KeyC"],
  rollLeft: ["KeyQ"],
  rollRight: ["KeyE"],
  lookLeft: ["ArrowLeft"],
  lookRight: ["ArrowRight"],
  lookUp: ["ArrowUp"],
  lookDown: ["ArrowDown"],
  boost: ["ShiftLeft", "ShiftRight"],
  toggleFly: ["KeyF"],
  map: ["KeyM"],
  benchmark: ["KeyB"],
  reset: ["KeyR"],
  hideHelp: ["KeyH"],
  about: ["KeyI"],
  copyLink: ["KeyL"],
  gallery: ["KeyG"],
  compare: ["KeyV"],
} as const satisfies Record<string, readonly string[]>;

export type Action = keyof typeof BINDINGS;

/** One-shot actions: reported once in the frame their key goes down. */
export const TRIGGERS = [
  "toggleFly",
  "map",
  "benchmark",
  "reset",
  "hideHelp",
  "about",
  "copyLink",
  "gallery",
  "compare",
] as const satisfies readonly Action[];
export type Trigger = (typeof TRIGGERS)[number];

/** Actions bound to a key code (several actions can share one key, e.g. Space). */
export function actionsFor(code: string): Action[] {
  return (Object.keys(BINDINGS) as Action[]).filter((a) =>
    (BINDINGS[a] as readonly string[]).includes(code),
  );
}

const SPECIAL: Record<string, string> = {
  Space: "Space",
  ShiftLeft: "Shift",
  ShiftRight: "Shift",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Escape: "Esc",
};

/** Optional layout map (navigator.keyboard.getLayoutMap(), Chromium only): code -> letter. */
let layout: Map<string, string> | undefined;

interface KeyboardWithLayout {
  getLayoutMap?: () => Promise<Map<string, string>>;
}

/** Loads the user's keyboard layout, so the legend shows Z instead of W on AZERTY. */
export async function loadKeyboardLayout(): Promise<boolean> {
  const kb = (navigator as Navigator & { keyboard?: KeyboardWithLayout }).keyboard;
  if (!kb?.getLayoutMap) return false;
  try {
    layout = await kb.getLayoutMap();
    return true;
  } catch {
    return false;
  }
}

/** The label printed on a key cap for a KeyboardEvent.code. */
export function keyLabel(code: string): string {
  if (SPECIAL[code]) return SPECIAL[code];
  const fromLayout = layout?.get(code);
  if (fromLayout) return fromLayout.toUpperCase();
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

/** Key caps for a list of actions, without repeats (Shift appears once for both sides). */
export function capsFor(actions: readonly Action[]): string[] {
  const caps: string[] = [];
  for (const a of actions) {
    const label = keyLabel(BINDINGS[a][0]);
    if (!caps.includes(label)) caps.push(label);
  }
  return caps;
}
