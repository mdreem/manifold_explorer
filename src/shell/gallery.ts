import { openModal } from "./modal";
import { prefs } from "./prefs";
import type { CaseEntry, StartView, Tour } from "./case";
import { catalogue, type CatalogueWorld } from "./catalogue";
import { readingTime } from "./tour-run";
import { BLUE_MARBLE, EZ_TREE, HIPPARCOS, ROCKETBOX, creditLine } from "./credits";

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

/** Opens a world, with the knobs and pose of a starting view if there are any. */
type PickWorld = (caseId: string, params: Record<string, string>) => void;

/** What a tile shows. */
interface TileFace {
  thumb: string;
  title: string;
  blurb: string;
  badge?: string;
}

function tile(className: string, face: TileFace, onClick: () => void): HTMLButtonElement {
  const b = el("button", `tile ${className}`);
  const img = el("img");
  img.src = `${import.meta.env.BASE_URL}thumbs/${face.thumb}.jpg`;
  img.alt = "";
  img.loading = "lazy";
  const text = el("span", "tile-text");
  const blurb = el("span", "tile-blurb", face.blurb);
  // A small tile cuts a long text off.
  blurb.title = face.blurb;
  text.append(el("span", "tile-title", face.title), blurb);
  b.append(img, text);
  if (face.badge) b.append(el("span", "badge", face.badge));
  b.addEventListener("click", onClick);
  return b;
}

/** The dots on a world's tile: how many of its challenges are done. */
function challengeDots(entry: CaseEntry): HTMLElement | undefined {
  const goals = entry.challenges ?? [];
  if (!goals.length) return undefined;
  const done = goals.filter((g) => prefs.done(entry.id, g.id).get()).length;
  const ticks = el("span", done === goals.length ? "ticks all" : "ticks");
  ticks.textContent = "●".repeat(done) + "○".repeat(goals.length - done);
  ticks.title = `${done} of ${goals.length} challenges done`;
  ticks.setAttribute("aria-label", ticks.title);
  return ticks;
}

/** A world's large tile, with its starting views beside it. `current` is the open world. */
function worldBlock(
  { entry, views }: CatalogueWorld,
  choose: PickWorld,
  current: string | false,
): HTMLElement {
  const block = el("div", "world");
  block.setAttribute("role", "group");
  block.setAttribute("aria-label", entry.title);
  const face = { ...entry, thumb: entry.id, badge: entry.mode === "fly" ? "Fly" : "Walk" };
  const main = tile("world-tile", face, () => choose(entry.id, {}));
  const dots = challengeDots(entry);
  if (dots) main.append(dots);
  if (entry.id === current) main.classList.add("current");
  block.append(main);
  if (views.length) {
    const list = el("div", "world-views");
    for (const v of views) {
      const small = { ...v, thumb: v.thumb ?? entry.id };
      list.append(tile("view-tile", small, () => choose(entry.id, v.params)));
    }
    block.append(list);
  }
  return block;
}

/**
 * The world picker: a section per class of worlds, with subheadings in the larger ones, and in it
 * a block per world, which is a large tile with the world's starting views as small tiles beside
 * it. A starting view opens its world with a notable scene, space or camera pose already
 * selected. Guided tours stand above in one row.
 */
export class Gallery {
  /** Gives the page behind the open gallery back. */
  private release?: () => void;

  constructor(
    private readonly root: HTMLElement,
    private readonly cases: readonly CaseEntry[],
    private readonly views: readonly StartView[],
    private readonly onPick: PickWorld,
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
    pick?: { title: string; onPick: PickWorld },
  ): void {
    // The gallery needs the mouse.
    if (document.pointerLockElement) document.exitPointerLock();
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
    const bar = el("div", "gallery-bar");
    bar.append(head);
    box.append(bar);

    let hero: HTMLButtonElement | undefined;
    if (this.tours.length && !pick) {
      hero = this.heroButton(this.tours[0]);
      const intro = el("div", "gallery-hero");
      intro.append(
        el(
          "p",
          undefined,
          "Fly and walk through curved and closed spaces, the shapes a universe could have, " +
            "drawn in real time with the light paths they imply.",
        ),
        hero,
      );
      box.append(intro, this.tourRow());
    }

    const choose: PickWorld = (caseId, params) => {
      const isView = Object.keys(params).length > 0;
      this.close(pick !== undefined || caseId !== currentId || isView);
      (pick?.onPick ?? this.onPick)(caseId, params);
    };
    const sections = catalogue(this.cases, this.views, dev).map(({ group, parts }) => {
      const section = el("section", "gallery-class");
      section.setAttribute("aria-label", group.title);
      section.append(el("h3", undefined, group.title), el("p", "class-blurb", group.blurb));
      for (const { subclass, worlds } of parts) {
        if (subclass) {
          const h = el("h4", undefined, subclass.title);
          h.append(el("span", "subclass-blurb", subclass.blurb));
          section.append(h);
        }
        for (const w of worlds) section.append(worldBlock(w, choose, !pick && currentId));
      }
      return { title: group.title, section };
    });
    box.append(...sections.map((s) => s.section));
    const { nav, follow } = this.jumpBar(sections, bar);
    bar.append(nav);
    this.root.onscroll = follow;
    if (!pick) box.append(creditLine([ROCKETBOX, EZ_TREE, BLUE_MARBLE, HIPPARCOS]));
    this.root.replaceChildren(box);
    this.root.hidden = false;
    this.release?.();
    this.release = openModal(this.root, () => this.close());
    this.root.scrollTop = 0;
    follow();
    const focus = welcome
      ? hero
      : (box.querySelector<HTMLButtonElement>(".tile.current") ??
        hero ??
        box.querySelector<HTMLButtonElement>(".tile"));
    focus?.focus({
      preventScroll: true,
    });
  }

  /** One recommended place to start. */
  private heroButton(start: Tour): HTMLButtonElement {
    const go = el("button", "hero-start", `▶ Start here: ${start.title} · ${tourLength(start)}`);
    go.addEventListener("click", () => this.startTour(start));
    return go;
  }

  private startTour(tour: Tour): void {
    this.close(true);
    this.onTour(tour);
  }

  /** The tours in one row that scrolls sideways, or all of them at once. */
  private tourRow(): HTMLElement {
    const section = el("section", "gallery-tours");
    section.setAttribute("aria-label", "Guided tours");
    const row = el("div", "tour-row");
    for (const t of this.tours) {
      const face = { ...t, thumb: t.thumb ?? t.caseId, badge: `▶ ${tourLength(t)}` };
      const b = tile("tour", face, () => this.startTour(t));
      const world = this.cases.find((c) => c.id === t.caseId);
      if (world) {
        b.querySelector(".tile-title")?.after(el("span", "tile-world", `World: ${world.title}`));
      }
      row.append(b);
    }
    const all = el("button", "tours-all");
    const show = (open: boolean): void => {
      row.classList.toggle("open", open);
      all.setAttribute("aria-expanded", String(open));
      all.textContent = open ? "Show fewer" : `Show all ${this.tours.length}`;
    };
    show(false);
    all.addEventListener("click", () => show(!row.classList.contains("open")));
    const head = el("div", "tours-head");
    head.append(el("h3", undefined, "Guided tours"), all);
    section.append(head, row);
    return section;
  }

  /**
   * A button per class that scrolls to its section. They are not links, because the address after
   * the # holds the open world. `follow` marks the class that is in view.
   */
  private jumpBar(
    sections: readonly { title: string; section: HTMLElement }[],
    bar: HTMLElement,
  ): { nav: HTMLElement; follow: () => void } {
    const nav = el("nav", "gallery-jump");
    nav.setAttribute("aria-label", "Classes of worlds");
    const buttons = sections.map(({ title, section }) => {
      const b = el("button", undefined, title);
      b.addEventListener("click", () => {
        section.style.scrollMarginTop = `${bar.offsetHeight + 12}px`;
        section.scrollIntoView();
        follow();
      });
      return b;
    });
    nav.append(...buttons);
    let marked = -1;
    const follow = (): void => {
      const line = bar.getBoundingClientRect().bottom + 40;
      const atEnd =
        this.root.scrollTop > 0 &&
        this.root.scrollTop + this.root.clientHeight >= this.root.scrollHeight - 2;
      const now = atEnd
        ? sections.length - 1
        : sections.filter((s) => s.section.getBoundingClientRect().top <= line).length - 1;
      if (now === marked) return;
      buttons[marked]?.removeAttribute("aria-current");
      marked = now;
      const b = buttons[now];
      if (!b) return;
      b.setAttribute("aria-current", "true");
      // On a phone the bar itself scrolls sideways.
      nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2;
    };
    return { nav, follow };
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
