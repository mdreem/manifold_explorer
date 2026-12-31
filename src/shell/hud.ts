import { Input } from "./input";
import { openModal } from "./modal";
import { prefs } from "./prefs";
import { capsFor, keyLabel } from "./bindings";
import { type About, type ControlLine, type ControlSet, MODE_LABEL } from "./controls";
import type { Challenge, Course, SpeedReadout } from "./case";
import { creditLine } from "./credits";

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

/** A bar filled up to where you are, with the stops of the way marked and named below it. */
function courseBar({ stops }: Course, along: string): HTMLElement {
  const bar = el("div", "course");
  bar.setAttribute("aria-hidden", "true");
  const fill = el("div", "course-fill");
  fill.style.width = along;
  bar.append(fill);
  for (const { at, label } of stops) {
    const stop = el("div", "course-stop", label);
    stop.style.left = `${100 * at}%`;
    bar.append(stop);
  }
  return bar;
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
      speed: HTMLElement;
      objective: HTMLElement;
    },
    private readonly onStart: () => void,
  ) {
    ui.objective.addEventListener("click", () => {
      ui.objective.blur();
      this.onObjective();
    });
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

  private statusKey = "";
  /** The case's live readout at the bottom of the view, with a progress ring or a bar if it has one. */
  setStatus(text: string, progress?: number, course?: Course): void {
    const p = progress === undefined ? -1 : Math.round(Math.min(1, Math.max(0, progress)) * 50);
    const along = course && `${(100 * Math.min(1, Math.max(0, course.at))).toFixed(1)}%`;
    const key = `${p}|${along}|${text}`;
    if (key === this.statusKey) return;
    this.statusKey = key;
    const s = this.ui.status;
    s.replaceChildren();
    if (p >= 0) {
      // A 14 px ring filled to the progress, drawn with one stroke-dasharray.
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("class", "ring");
      svg.setAttribute("aria-hidden", "true");
      const c = 2 * Math.PI * 6;
      for (const [cls, dash] of [
        ["ring-track", `${c} 0`],
        ["ring-fill", `${(c * p) / 50} ${c}`],
      ]) {
        const circle = document.createElementNS(NS, "circle");
        circle.setAttribute("cx", "8");
        circle.setAttribute("cy", "8");
        circle.setAttribute("r", "6");
        circle.setAttribute("class", cls);
        circle.setAttribute("stroke-dasharray", dash);
        svg.append(circle);
      }
      s.append(svg);
    }
    s.append(text);
    if (course && along) s.append(courseBar(course, along));
    s.classList.toggle("on-course", course !== undefined);
    s.hidden = text === "";
  }

  private speedKey = "";
  /** The speed box: a title, one big number, and the parts it is made of. */
  setSpeed(readout?: SpeedReadout): void {
    const key = JSON.stringify(readout) ?? "";
    if (key === this.speedKey) return;
    this.speedKey = key;
    const box = this.ui.speed;
    box.hidden = !readout;
    if (!readout) return;
    const rows = el("dl", "speed-rows");
    for (const [label, value] of readout.rows)
      rows.append(el("dt", undefined, label), el("dd", undefined, value));
    box.replaceChildren(
      el("div", "speed-title", readout.title),
      el("div", "speed-value", readout.value),
      ...(readout.rows.length ? [rows] : []),
    );
  }

  private objectiveKey = "";
  /** Called when the objective chip is clicked (opens the About card). */
  onObjective: () => void = () => {};

  /** The first open challenge of this world, as a chip above the status line. */
  setObjective(caseId: string, challenges: readonly Challenge[]): void {
    const open = challenges.find((c) => !prefs.done(caseId, c.id).get());
    const text = !challenges.length
      ? ""
      : open
        ? `○ ${open.text}`
        : `✓ All ${challenges.length} challenges done`;
    if (text === this.objectiveKey) return;
    this.objectiveKey = text;
    const o = this.ui.objective;
    o.textContent = text;
    o.title = "Challenges: open the About card";
    o.classList.toggle("done", !open);
    o.hidden = text === "";
  }

  /** H or the Controls button: open or fold the legend, and remember the choice. */
  toggleHelp(): void {
    this.chosen = true;
    this.setCollapsed(!this.collapsed);
    prefs.hideHelp.set(this.collapsed);
  }

  /** Gives the page behind the open card back. */
  private release?: () => void;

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
    if (about.credits?.length) box.append(creditLine(about.credits));
    card.append(box);
    card.hidden = false;
    // Clicking outside the box closes the card too.
    card.onclick = (e) => {
      if (e.target === card) this.closeAbout(caseId);
    };
    this.release?.();
    this.release = openModal(card, () => this.closeAbout(caseId));
    start.focus();
  }

  closeAbout(caseId?: string): void {
    if (caseId) prefs.seen(caseId).set(true);
    this.ui.about.hidden = true;
    this.release?.();
    this.release = undefined;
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
  private queue: { text: string; seconds: number }[] = [];
  private showing?: string;

  /**
   * Shows a short notice. Notices queue rather than replace each other, so a challenge
   * completed at the same moment as an event is not lost; an identical one is dropped.
   */
  notify(text: string, seconds = 6): void {
    if (text === this.showing || this.queue.some((q) => q.text === text)) return;
    this.queue.push({ text, seconds });
    if (this.showing === undefined) this.next();
  }

  private next(): void {
    const n = this.ui.notice;
    const item = this.queue.shift();
    clearTimeout(this.noticeTimer);
    if (!item) {
      this.showing = undefined;
      n.hidden = true;
      return;
    }
    this.showing = item.text;
    // Shown first: a screen reader only reads changes in what is there.
    n.hidden = false;
    n.textContent = item.text;
    // With more waiting, each gets a shorter turn.
    const secs = this.queue.length ? Math.min(item.seconds, 3) : item.seconds;
    this.noticeTimer = window.setTimeout(() => this.next(), secs * 1000);
  }
}
