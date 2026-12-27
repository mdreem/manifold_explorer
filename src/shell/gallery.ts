import { openModal } from "./modal";
import { prefs } from "./prefs";
import type { CaseEntry, StartView, Tour } from "./case";
import { readingTime } from "./tour-run";
import { BLUE_MARBLE, EZ_TREE, ROCKETBOX, creditLine } from "./credits";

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

/** "1 min": how long a tour takes at reading pace. */
function tourLength(t: Tour): string {
  const secs = t.steps.reduce(
    (sum, s) => sum + Math.max(s.seconds ?? 0, readingTime(s.caption)),
    0,
  );
  return `${Math.max(1, Math.round(secs / 60))} min`;
}

/** A gallery tile, either a whole world or a starting view inside one. */
interface Tile {
  caseId: string;
  title: string;
  blurb: string;
  mode: "fly" | "walk";
  params: Record<string, string>;
  group: string;
  highlight: boolean;
  thumb?: string;
}

/**
 * The world picker: a grid of tiles with a picture, a plain-language name and a one-line
 * hook, grouped by subject, with Fly / Walk badges. Starting views open a world with a notable
 * scene, space or camera pose already selected.
 */
export class Gallery {
  /** Gives the page behind the open gallery back. */
  private release?: () => void;

  constructor(
    private readonly root: HTMLElement,
    private readonly cases: readonly CaseEntry[],
    private readonly views: readonly StartView[],
    private readonly onPick: (caseId: string, params: Record<string, string>) => void,
    private readonly tours: readonly Tour[] = [],
    private readonly onTour: (tour: Tour) => void = () => {},
    private readonly onClose: (picked: boolean) => void = () => {},
  ) {
    root.addEventListener("click", (e) => {
      if (e.target === root) this.close();
    });
  }

  /** True the very first time the app is opened in this browser (no link, no visit). */
  static firstVisit(): boolean {
    const first = !prefs.visited.get();
    prefs.visited.set(true);
    return first;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /**
   * `welcome`: a first visit, so the "Start here" button takes the focus. `pick`: the gallery
   * chooses a world for something else (the second pane of a comparison): no tours, and a
   * tile goes to `pick.onPick` instead of opening the world.
   */
  open(
    currentId: string,
    dev: boolean,
    welcome = false,
    pick?: { title: string; onPick: (caseId: string, params: Record<string, string>) => void },
  ): void {
    // The gallery needs the mouse.
    if (document.pointerLockElement) document.exitPointerLock();
    const tiles: Tile[] = [];
    for (const c of this.cases) {
      if (c.dev && !dev) continue;
      tiles.push({ ...c, caseId: c.id, params: {}, highlight: false });
      for (const h of this.views) {
        if (h.caseId === c.id) tiles.push({ ...h, mode: c.mode, group: c.group, highlight: true });
      }
    }
    const box = el("div", "gallery-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const heading = pick?.title ?? "Choose a world";
    box.setAttribute("aria-label", heading);
    const head = el("div", "gallery-head");
    head.append(el("h2", undefined, heading));
    const close = el("button", "gallery-close", "×");
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => this.close());
    head.append(close);
    box.append(head);
    let first: HTMLButtonElement | undefined;
    let heroButton: HTMLButtonElement | undefined;
    const tile = (
      thumb: string,
      title: string,
      blurb: string,
      badgeText: string,
      badgeClass = "",
    ): HTMLButtonElement => {
      const b = el("button", "tile");
      const img = el("img");
      img.src = `${import.meta.env.BASE_URL}thumbs/${thumb}.jpg`;
      img.alt = "";
      img.loading = "lazy";
      b.append(img, el("span", `badge ${badgeClass}`.trim(), badgeText));
      b.append(el("span", "tile-title", title));
      b.append(el("span", "tile-blurb", blurb));
      return b;
    };
    if (this.tours.length && !pick) {
      // What this is, and one recommended place to start.
      const start = this.tours[0];
      const hero = el("div", "gallery-hero");
      hero.append(
        el(
          "p",
          undefined,
          "Fly and walk through curved and closed spaces, the shapes a universe could have, " +
            "drawn in real time with the light paths they imply.",
        ),
      );
      const go = el("button", "hero-start", `▶ Start here: ${start.title} · ${tourLength(start)}`);
      go.addEventListener("click", () => {
        this.close(true);
        this.onTour(start);
      });
      hero.append(go);
      box.append(hero);
      heroButton = go;
      box.append(el("h3", undefined, "Guided tours"));
      const grid = el("div", "gallery-grid");
      for (const t of this.tours) {
        const b = tile(
          t.thumb ?? t.caseId,
          t.title,
          t.blurb,
          `▶ Tour · ${tourLength(t)}`,
          "tour-badge",
        );
        b.classList.add("tour");
        b.addEventListener("click", () => {
          this.close(true);
          this.onTour(t);
        });
        grid.append(b);
        first ??= b;
      }
      box.append(grid);
    }
    const groups = [...new Set(tiles.map((t) => t.group))];
    for (const g of groups) {
      box.append(el("h3", undefined, g));
      const grid = el("div", "gallery-grid");
      for (const t of tiles.filter((x) => x.group === g)) {
        const b = tile(t.thumb ?? t.caseId, t.title, t.blurb, t.mode === "fly" ? "Fly" : "Walk");
        const goals = t.highlight
          ? []
          : (this.cases.find((c) => c.id === t.caseId)?.challenges ?? []);
        if (goals.length) {
          const done = goals.filter((g) => prefs.done(t.caseId, g.id).get()).length;
          const ticks = el("span", done === goals.length ? "ticks all" : "ticks");
          ticks.textContent = "●".repeat(done) + "○".repeat(goals.length - done);
          ticks.title = `${done} of ${goals.length} challenges done`;
          ticks.setAttribute("aria-label", ticks.title);
          b.append(ticks);
        }
        if (t.caseId === currentId && !t.highlight && !pick) b.classList.add("current");
        if (t.highlight) b.classList.add("highlight");
        b.addEventListener("click", () => {
          if (pick) {
            this.close(true);
            pick.onPick(t.caseId, t.params);
            return;
          }
          this.close(t.caseId !== currentId || t.highlight);
          this.onPick(t.caseId, t.params);
        });
        grid.append(b);
        first ??= b;
      }
      box.append(grid);
    }
    if (!pick) box.append(creditLine([ROCKETBOX, EZ_TREE, BLUE_MARBLE]));
    this.root.replaceChildren(box);
    this.root.hidden = false;
    this.release?.();
    this.release = openModal(this.root, () => this.close());
    this.root.scrollTop = 0;
    const focus = welcome
      ? heroButton
      : (box.querySelector<HTMLButtonElement>(".tile.current") ?? heroButton ?? first);
    focus?.focus({
      preventScroll: true,
    });
  }

  close(picked = false): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.release?.();
    this.release = undefined;
    this.onClose(picked);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
}
