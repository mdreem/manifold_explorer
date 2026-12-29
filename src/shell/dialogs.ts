import type { CaseEntry, StartView, Tour } from "./case";
import type { Running } from "./case-host";
import { Gallery } from "./gallery";
import type { Hud } from "./hud";

/** What a choice in the gallery leads to. */
export interface DialogActions {
  /** Opens a world, with the knobs and pose of a starting view if there are any. */
  openWorld(caseId: string, params: Record<string, string>): void;
  startTour(tour: Tour): void;
}

/**
 * The two dialogs that cover the view, the gallery and the About card, and the rule that only one
 * of them is open at a time. A world that is new to the viewer introduces itself with its card.
 */
export class Dialogs {
  private readonly gallery: Gallery;

  constructor(
    root: HTMLElement,
    content: {
      readonly cases: readonly CaseEntry[];
      readonly views: readonly StartView[];
      readonly tours: readonly Tour[];
    },
    private readonly hud: Hud,
    actions: DialogActions,
    /** The world behind the dialogs. */
    private readonly behind: () => Running | undefined,
    /** Developer worlds are listed too. */
    private readonly dev: boolean,
  ) {
    this.gallery = new Gallery(
      root,
      content.cases,
      content.views,
      (id, params) => actions.openWorld(id, params),
      content.tours,
      (tour) => actions.startTour(tour),
      (picked) => {
        // Closing the first-visit gallery without picking a new world still introduces the
        // world behind it.
        if (!picked) this.introduce();
      },
    );
  }

  get open(): "gallery" | "about" | undefined {
    return this.gallery.isOpen ? "gallery" : this.hud.aboutOpen ? "about" : undefined;
  }

  toggleGallery(): void {
    if (this.gallery.isOpen) this.gallery.close();
    else this.openGallery();
  }

  /** `welcome`: the very first visit. */
  openGallery(welcome = false): void {
    const r = this.behind();
    if (!r) return;
    this.closeAbout();
    this.gallery.open(r.entry.id, this.dev, welcome);
  }

  /** Lets the viewer pick a second world to show beside the first. */
  pickSecond(onPick: (caseId: string, params: Record<string, string>) => void): void {
    const r = this.behind();
    if (!r) return;
    this.closeAbout();
    const title = `Compare ${r.entry.title} with…`;
    this.gallery.open(r.entry.id, this.dev, false, { title, onPick });
  }

  toggleAbout(): void {
    if (this.hud.aboutOpen) this.closeAbout();
    else this.showAbout();
  }

  showAbout(): void {
    this.card(true);
  }

  /** The card of a world that the viewer has not seen yet. */
  introduce(): void {
    this.card(false);
  }

  /** Closes the card, which then counts as seen. */
  closeAbout(): void {
    if (this.hud.aboutOpen) this.hud.closeAbout(this.behind()?.entry.id);
  }

  /** Puts the card away without counting it as seen: a tour begins. */
  dismissAbout(): void {
    this.hud.closeAbout();
  }

  private card(force: boolean): void {
    const r = this.behind();
    // The gallery introduces the world itself when it closes.
    if (!r || this.gallery.isOpen) return;
    this.hud.showAbout(r.entry.id, r.instance.about, force, r.entry.challenges);
  }
}
