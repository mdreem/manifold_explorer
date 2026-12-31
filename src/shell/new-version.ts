import type { Tour } from "./case";

/**
 * What the viewer chose when a page from before a deploy could not open it. Kept over the reload,
 * so that they need not choose again.
 */
export type Errand =
  | { readonly kind: "view"; readonly id: string; readonly params: string }
  | { readonly kind: "tour"; readonly id: Tour["id"] }
  | {
      readonly kind: "compare";
      readonly id: string;
      readonly params: string;
      readonly intent: "tile" | "link";
    }
  /** The address says it all. */
  | { readonly kind: "address" };

const KEY = "manifold-explorer.errand";
/** How long the site may take to answer, in ms; the viewer waits to hear why no world opens. */
const PATIENCE = 5000;

/** The page's own script. Its name holds a hash of the code, so each version has another. */
const scriptOf = (page: Document): string | null | undefined =>
  page.querySelector("script[type=module][src]")?.getAttribute("src");

/**
 * The script of the version that the site serves now, if this page runs another. A deploy replaces
 * the files of all worlds, so such a page can open only those that it has loaded already.
 */
async function newerScript(): Promise<string | undefined> {
  try {
    const signal = AbortSignal.timeout(PATIENCE);
    const reply = await fetch(location.pathname, { cache: "no-store", signal });
    if (!reply.ok) return undefined;
    const now = scriptOf(new DOMParser().parseFromString(await reply.text(), "text/html"));
    return now && now !== scriptOf(document) ? now : undefined;
  } catch {
    // Offline, or too slow: a reload would lose the world that still runs.
    return undefined;
  }
}

/** Takes the page to the new version of the site after a deploy, and the viewer's choice with it. */
export class NewVersion {
  private errand?: Errand;
  /** The script that this page was reloaded for. Not tried twice, so it can never go round. */
  private readonly tried?: string;
  private found?: string;

  constructor() {
    try {
      const kept = sessionStorage.getItem(KEY);
      sessionStorage.removeItem(KEY);
      if (kept) ({ errand: this.errand, script: this.tried } = JSON.parse(kept));
    } catch {
      // No storage: start without an errand.
    }
  }

  /** What was asked for before the reload; only once. */
  take(): Errand | undefined {
    const { errand } = this;
    this.errand = undefined;
    return errand;
  }

  /** Could a reload help after a world failed to open? */
  async isOut(): Promise<boolean> {
    this.found = await newerScript();
    return this.found !== undefined && this.found !== this.tried;
  }

  /** Reloads the page, to do `errand` there. False if it can not be kept: then nothing happens. */
  reload(errand: Errand): boolean {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ errand, script: this.found }));
    } catch {
      return false;
    }
    location.reload();
    return true;
  }
}
