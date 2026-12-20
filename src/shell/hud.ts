import { Input } from "./input";
import { prefs } from "./prefs";
import { capsFor, keyLabel } from "./bindings";
import { type About, type ControlLine, type ControlSet, MODE_LABEL } from "./controls";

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
  /** The legend shows only its head; the rows open with H or the Controls button. */
  private collapsed = prefs.hideHelp.get();
  /** The viewer chose the legend's state; it no longer folds by itself. */
  private chosen = false;
  private movedFor = 0;

  constructor(
    private readonly ui: {
      legend: HTMLElement;
      about: HTMLElement;
      notice: HTMLElement;
      status: HTMLElement;
    },
    private readonly onStart: () => void,
  ) {
    ui.legend.classList.toggle("collapsed", this.collapsed);
    ui.legend.addEventListener("click", () => this.toggleHelp());
  }

  get helpOpen(): boolean {
    return !this.collapsed;
  }

  /** Re-renders the legend when the case's controls or the mouse state change. */
  update(dt: number, set: ControlSet, locked: boolean, moved: boolean): void {
    this.lockedFor = locked ? this.lockedFor + dt : 0;
    // While flying with the mouse captured, the legend steps back after a few seconds.
    this.ui.legend.classList.toggle("dim", this.lockedFor > 4);
    // Once the viewer has moved for a while, they know the keys: fold to the head line.
    if (moved) this.movedFor += dt;
    if (!this.chosen && !this.collapsed && this.movedFor > 3) this.setCollapsed(true);
    const key = JSON.stringify([set, locked]);
    if (key === this.legendKey) return;
    this.legendKey = key;
    this.locked = locked;
    this.renderLegend(set);
  }

  private setCollapsed(on: boolean): void {
    this.collapsed = on;
    this.ui.legend.classList.toggle("collapsed", on);
  }

  /** Re-renders with new key labels (after the keyboard layout has loaded). */
  refreshLabels(): void {
    this.legendKey = "";
  }

  private renderLegend(set: ControlSet): void {
    const root = this.ui.legend;
    root.replaceChildren();
    const head = el("div", "legend-head");
    head.append(el("span", "chip", MODE_LABEL[set.mode]));
    head.append(el("span", "legend-more", `Controls (${keyLabel("KeyH")})`));
    head.append(
      el("span", "lock", this.locked ? "Esc releases the mouse" : "Click the view to look around"),
    );
    root.append(head);
    const lines: ControlLine[] = [...set.lines];
    const table = el("div", "legend-rows");
    const row = (keys: string[], label: string): void => {
      table.append(caps(keys), el("span", "what", label));
    };
    for (const l of lines) {
      if (l.pointer) row(["Mouse", "←↑↓→"], l.label);
      else if (l.actions) row(capsFor(l.actions), l.label);
    }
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

  /** H or the Controls button: open or fold the legend, and remember the choice. */
  toggleHelp(): void {
    this.chosen = true;
    this.setCollapsed(!this.collapsed);
    prefs.hideHelp.set(this.collapsed);
  }

  /** Shows the intro card for a case the first time it is opened (or always, if `force`). */
  showAbout(
    caseId: string,
    about: About,
    force = false,
    challenges: readonly { id: string; text: string }[] = [],
  ): void {
    if (!force && prefs.seen(caseId).get()) return;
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
        const done = prefs.done(caseId, c.id).get();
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
      ? "Tap ⓘ About at the top to see this again."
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
    if (caseId) prefs.seen(caseId).set(true);
    this.ui.about.hidden = true;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** Marks a challenge done; true if it was not done before. */
  complete(caseId: string, id: string): boolean {
    const done = prefs.done(caseId, id);
    if (done.get()) return false;
    done.set(true);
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
