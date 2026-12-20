import { Input } from "./input";
import { storage } from "./storage";
import { type Action, capsFor, keyLabel } from "./bindings";
import { type About, type ControlLine, type ControlSet, MODE_LABEL } from "./controls";

const HIDE_KEY = "manifold-explorer.hideHelp";
const SEEN_KEY = "manifold-explorer.seen.";
const DONE_KEY = "manifold-explorer.done.";

/** Global keys the shell adds under every case's own lines. */
export interface GlobalKeys {
  map: boolean;
  reset: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function caps(keys: readonly string[]): HTMLElement {
  const span = el("span", "caps");
  for (const k of keys) span.append(el("kbd", undefined, k));
  return span;
}

/**
 * Everything drawn over the view except the knob panel and the map: the controls legend
 * with its mode chip and mouse state, the intro / About card, and short notices.
 */
export class Hud {
  private legendKey = "";
  private locked = false;
  private lockedFor = 0;
  private hidden = storage.get(HIDE_KEY) === "1";

  constructor(
    private readonly ui: {
      legend: HTMLElement;
      about: HTMLElement;
      notice: HTMLElement;
      status: HTMLElement;
    },
    private readonly onStart: () => void,
  ) {
    ui.legend.hidden = this.hidden;
  }

  /** Re-renders the legend when the case's controls or the mouse state change. */
  update(dt: number, set: ControlSet, globals: GlobalKeys, locked: boolean): void {
    this.lockedFor = locked ? this.lockedFor + dt : 0;
    // While flying with the mouse captured, the legend steps back after a few seconds.
    this.ui.legend.classList.toggle("dim", this.lockedFor > 4);
    const key = JSON.stringify([set, globals, locked]);
    if (key === this.legendKey) return;
    this.legendKey = key;
    this.locked = locked;
    this.renderLegend(set, globals);
  }

  /** Re-renders with new key labels (after the keyboard layout has loaded). */
  refreshLabels(): void {
    this.legendKey = "";
  }

  private renderLegend(set: ControlSet, globals: GlobalKeys): void {
    const root = this.ui.legend;
    root.replaceChildren();
    const head = el("div", "legend-head");
    head.append(el("span", "chip", MODE_LABEL[set.mode]));
    head.append(
      el("span", "lock", this.locked ? "Esc releases the mouse" : "Click the view to look around"),
    );
    root.append(head);
    const lines: ControlLine[] = [...set.lines];
    const global: { actions: Action[]; label: string }[] = [];
    if (globals.map) global.push({ actions: ["map"], label: "map" });
    if (globals.reset) global.push({ actions: ["reset"], label: "back to start" });
    global.push({ actions: ["gallery"], label: "choose another world" });
    global.push({ actions: ["copyLink"], label: "copy a link to this view" });
    global.push({ actions: ["about"], label: "about this world" });
    global.push({ actions: ["hideHelp"], label: "hide this help" });
    const table = el("div", "legend-rows");
    const row = (keys: string[], label: string): void => {
      table.append(caps(keys), el("span", "what", label));
    };
    for (const l of lines) {
      if (l.pointer) row(["Mouse", "←↑↓→"], l.label);
      else if (l.actions) row(capsFor(l.actions), l.label);
    }
    table.append(el("span", "sep"), el("span", "sep"));
    for (const g of global) row(capsFor(g.actions), g.label);
    root.append(table);
  }

  private statusText = "";
  /** The case's live readout, at the bottom of the view. */
  setStatus(text: string): void {
    if (text === this.statusText) return;
    this.statusText = text;
    this.ui.status.textContent = text;
    this.ui.status.hidden = text === "";
  }

  toggleHidden(): void {
    this.hidden = !this.hidden;
    this.ui.legend.hidden = this.hidden;
    storage.set(HIDE_KEY, this.hidden ? "1" : "0");
    if (this.hidden) this.notify(`Help hidden. Press ${keyLabel("KeyH")} to bring it back.`, 3);
  }

  /** Shows the intro card for a case the first time it is opened (or always, if `force`). */
  showAbout(
    caseId: string,
    about: About,
    force = false,
    challenges: readonly { id: string; text: string }[] = [],
  ): void {
    if (!force && storage.get(SEEN_KEY + caseId) === "1") return;
    if (document.pointerLockElement) document.exitPointerLock();
    const card = this.ui.about;
    card.replaceChildren();
    const box = el("div", "about-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "about-title");
    const h = el("h2", undefined, about.title);
    h.id = "about-title";
    box.append(h, el("p", undefined, about.summary));
    if (about.tryThis.length) {
      box.append(el("h3", undefined, "Things to try"));
      const ul = el("ul");
      for (const t of about.tryThis) ul.append(el("li", undefined, t));
      box.append(ul);
    }
    if (challenges.length) {
      box.append(el("h3", undefined, "Challenges"));
      const ul = el("ul", "challenges");
      for (const c of challenges) {
        const done = storage.get(`${DONE_KEY}${caseId}.${c.id}`) === "1";
        const li = el("li", done ? "done" : undefined, c.text);
        if (done) li.setAttribute("aria-label", `Done: ${c.text}`);
        ul.append(li);
      }
      box.append(ul);
    }
    const start = el("button", "start", "Start exploring");
    start.addEventListener("click", () => {
      this.closeAbout(caseId);
      this.onStart();
    });
    const again = Input.touchFirst
      ? "Open the panel and tap “About this world” to see this again."
      : `Press ${keyLabel("KeyI")} to see this again.`;
    const foot = el("p", "about-foot", again);
    box.append(start, foot);
    card.append(box);
    card.hidden = false;
    // Clicking outside the box closes the card too.
    card.onclick = (e) => {
      if (e.target === card) this.closeAbout(caseId);
    };
    card.onkeydown = (e) => {
      if (e.key === "Escape") this.closeAbout(caseId);
    };
    start.focus();
  }

  closeAbout(caseId?: string): void {
    if (caseId) storage.set(SEEN_KEY + caseId, "1");
    this.ui.about.hidden = true;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** Marks a challenge done; true if it was not done before. */
  complete(caseId: string, id: string): boolean {
    const key = `${DONE_KEY}${caseId}.${id}`;
    if (storage.get(key) === "1") return false;
    storage.set(key, "1");
    return true;
  }

  get aboutOpen(): boolean {
    return !this.ui.about.hidden;
  }

  private noticeTimer = 0;
  /** A short message at the top of the view that fades after a few seconds. */
  notify(text: string, seconds = 6): void {
    const n = this.ui.notice;
    n.textContent = text;
    n.hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => (n.hidden = true), seconds * 1000);
  }
}
