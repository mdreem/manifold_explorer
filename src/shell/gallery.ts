import { storage } from "./storage";
import type { CaseEntry, Highlight, Tour } from "./case";

const VISITED_KEY = "manifold-explorer.visited";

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

/** A gallery tile, either a whole world or a highlight inside one. */
interface Tile {
  caseId: string;
  title: string;
  blurb: string;
  mode: "fly" | "walk";
  params: Record<string, string>;
  group: string;
  highlight: boolean;
}

/**
 * The world picker: a grid of tiles with a picture, a plain-language name and a one-line
 * hook, grouped by subject, with Fly / Walk badges. Highlights open a world with a notable
 * scene or space already selected.
 */
export class Gallery {
  constructor(
    private readonly root: HTMLElement,
    private readonly cases: readonly CaseEntry[],
    private readonly highlights: readonly Highlight[],
    private readonly onPick: (caseId: string, params: Record<string, string>) => void,
    private readonly tours: readonly Tour[] = [],
    private readonly onTour: (tour: Tour) => void = () => {},
    private readonly onClose: (picked: boolean) => void = () => {},
  ) {
    root.addEventListener("click", (e) => {
      if (e.target === root) this.close();
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  /** True the very first time the app is opened in this browser (no link, no visit). */
  static firstVisit(): boolean {
    const first = storage.get(VISITED_KEY) !== "1";
    storage.set(VISITED_KEY, "1");
    return first;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(currentId: string, dev: boolean): void {
    // The gallery needs the mouse.
    if (document.pointerLockElement) document.exitPointerLock();
    const tiles: Tile[] = [];
    for (const c of this.cases) {
      if (c.dev && !dev) continue;
      tiles.push({ ...c, caseId: c.id, params: {}, highlight: false });
      for (const h of this.highlights) {
        if (h.caseId === c.id) tiles.push({ ...h, mode: c.mode, group: c.group, highlight: true });
      }
    }
    const box = el("div", "gallery-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Choose a world");
    const head = el("div", "gallery-head");
    head.append(el("h2", undefined, "Choose a world"));
    const close = el("button", "gallery-close", "×");
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => this.close());
    head.append(close);
    box.append(head);
    let first: HTMLButtonElement | undefined;
    const tile = (
      caseId: string,
      title: string,
      blurb: string,
      badgeText: string,
    ): HTMLButtonElement => {
      const b = el("button", "tile");
      const img = el("img");
      img.src = `${import.meta.env.BASE_URL}thumbs/${caseId}.jpg`;
      img.alt = "";
      img.loading = "lazy";
      b.append(img, el("span", "badge", badgeText), el("span", "tile-title", title));
      b.append(el("span", "tile-blurb", blurb));
      return b;
    };
    if (this.tours.length) {
      box.append(el("h3", undefined, "Guided tours"));
      const grid = el("div", "gallery-grid");
      for (const t of this.tours) {
        const b = tile(t.caseId, t.title, t.blurb, "Tour");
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
        const b = tile(t.caseId, t.title, t.blurb, t.mode === "fly" ? "Fly" : "Walk");
        if (t.caseId === currentId && !t.highlight) b.classList.add("current");
        if (t.highlight) b.classList.add("highlight");
        b.addEventListener("click", () => {
          this.close(t.caseId !== currentId || t.highlight);
          this.onPick(t.caseId, t.params);
        });
        grid.append(b);
        first ??= b;
      }
      box.append(grid);
    }
    this.root.replaceChildren(box);
    this.root.hidden = false;
    this.root.scrollTop = 0;
    (box.querySelector<HTMLButtonElement>(".tile.current") ?? first)?.focus({
      preventScroll: true,
    });
  }

  close(picked = false): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.onClose(picked);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
}
