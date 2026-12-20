import { type Trigger, capsFor } from "./bindings";

/** What the bar can show for the current world. */
export interface CommandState {
  /** The world has a map; `mapOn` says whether it is showing. */
  readonly map: boolean;
  readonly mapOn: boolean;
  /** The world can go back to its start. */
  readonly reset: boolean;
  /** The controls legend is expanded. */
  readonly helpOpen: boolean;
  /** Two worlds are showing side by side. */
  readonly comparing: boolean;
  /** A keyboard is the main input (not a touch screen). */
  readonly keyboard: boolean;
}

interface Command {
  readonly trigger: Trigger;
  readonly icon: string;
  readonly label: string;
  /** Shown only when this holds. */
  readonly when?: (s: CommandState) => boolean;
  /** A toggle: its pressed state. */
  readonly pressed?: (s: CommandState) => boolean;
}

const COMMANDS: readonly Command[] = [
  { trigger: "gallery", icon: "▦", label: "Worlds" },
  { trigger: "about", icon: "ⓘ", label: "About" },
  { trigger: "map", icon: "◎", label: "Map", when: (s) => s.map, pressed: (s) => s.mapOn },
  { trigger: "reset", icon: "↺", label: "Restart", when: (s) => s.reset },
  { trigger: "compare", icon: "◫", label: "Compare", pressed: (s) => s.comparing },
  { trigger: "copyLink", icon: "⤴", label: "Share" },
  // The keyboard legend; touch screens have no keys to list.
  {
    trigger: "hideHelp",
    icon: "?",
    label: "Controls",
    when: (s) => s.keyboard,
    pressed: (s) => s.helpOpen,
  },
];

/**
 * The one place for the app's global actions: a row of buttons at the top left, the same on
 * desktop and touch. Each button fires the same trigger as its key, so the shell's Command
 * table handles both.
 */
export class CommandBar {
  private key = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly fire: (t: Trigger) => void,
  ) {
    root.setAttribute("role", "toolbar");
    root.setAttribute("aria-label", "World actions");
  }

  update(s: CommandState): void {
    const key = JSON.stringify(s);
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren();
    for (const c of COMMANDS) {
      if (c.when && !c.when(s)) continue;
      const b = document.createElement("button");
      b.type = "button";
      const keys = capsFor([c.trigger]).join("/");
      b.title = `${c.label} (${keys})`;
      b.setAttribute("aria-label", c.label);
      if (c.pressed) b.setAttribute("aria-pressed", String(c.pressed(s)));
      const icon = document.createElement("span");
      icon.className = "cmd-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = c.icon;
      const label = document.createElement("span");
      label.className = "cmd-label";
      label.textContent = c.label;
      b.append(icon, label);
      b.addEventListener("click", () => {
        b.blur();
        this.fire(c.trigger);
      });
      this.root.append(b);
    }
  }

  /** Re-renders with new key labels (after the keyboard layout has loaded). */
  refreshLabels(): void {
    this.key = "";
  }
}
