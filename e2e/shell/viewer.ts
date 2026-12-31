import type { Browser, Page } from "playwright";

const SIZE = { width: 1100, height: 800 };
/** Long enough for a load, which waits for a frame. */
const MOMENT = 100;

/**
 * Somebody at the page, who writes down what changes after each thing they do. The clock of the
 * page stands still except in `wait`, so the same steps always give the same record.
 */
export class Viewer {
  private readonly lines: string[] = [];
  private seen: Record<string, string> = {};

  private constructor(private readonly page: Page) {}

  /** Opens the page. `returning`: has been here before, and has seen these worlds' cards. */
  static async open(
    browser: Browser,
    url: string,
    hash = "",
    { returning = ["alpha", "beta", "gamma"] as string[] | false, size = SIZE, dev = false } = {},
  ): Promise<Viewer> {
    const page = await browser.newPage({ viewport: size });
    const viewer = new Viewer(page);
    page.on("pageerror", (e) => viewer.lines.push(`  exception: ${e.message}`));
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    if (returning) {
      const keys = ["visited", ...returning.map((id) => `seen.${id}`)];
      await page.addInitScript((keys) => {
        for (const k of keys) localStorage.setItem(`manifold-explorer.${k}`, "1");
      }, keys);
    }
    await page.goto(`${url}${dev ? "?dev" : ""}${hash}`);
    await page.waitForFunction(() => window.shell !== undefined, undefined, { polling: 20 });
    // Frames come at multiples of 16 ms since the page was opened, which took a while.
    const age = await page.evaluate(() => performance.now());
    await page.clock.runFor(1000 - (Math.round(age) % 1000));
    await page.evaluate(() => window.shell.begin());
    await viewer.did(`open ${hash || "without a link"}`);
    return viewer;
  }

  /** Notes what changed since the last step, after `ms` of the page's time. */
  private async did(what: string, ms = MOMENT): Promise<this> {
    await this.page.clock.runFor(ms);
    const { log, now } = await this.page.evaluate(() => ({
      log: window.shell.drain(),
      now: window.shell.see(),
    }));
    this.lines.push(`> ${what}`, ...log.map((l) => `  · ${l}`));
    for (const [part, value] of Object.entries(now))
      if (value !== (this.seen[part] ?? "")) this.lines.push(`  ${part}: ${value || "—"}`);
    this.seen = now;
    return this;
  }

  wait(seconds: number): Promise<this> {
    return this.did(`wait ${seconds} s`, 1000 * seconds);
  }

  async press(key: string): Promise<this> {
    await this.page.keyboard.press(key);
    return this.did(`press ${key}`);
  }

  async hold(key: string, seconds = 0.5): Promise<this> {
    await this.page.keyboard.down(key);
    await this.page.clock.runFor(1000 * seconds);
    await this.page.keyboard.up(key);
    return this.did(`hold ${key} for ${seconds} s`);
  }

  /** Clicks the button with this text or label inside the element `#within`. */
  async click(within: string, name: string): Promise<this> {
    const found = await this.page.evaluate(
      ([within, name]) => {
        const all = [...document.querySelectorAll<HTMLElement>(`#${within} button`)];
        const label = (b: HTMLElement) =>
          b.querySelector(".tile-title")?.textContent ?? b.ariaLabel ?? b.textContent ?? "";
        const button = all.find((b) => label(b) === name) ?? all.find((b) => b.innerText === name);
        button?.click();
        return button ? "" : all.map(label).join(" | ");
      },
      [within, name],
    );
    if (found) throw new Error(`no button "${name}" in #${within}, only: ${found}`);
    return this.did(`click "${name}" in ${within}`);
  }

  /** The site is deployed anew while the page is open. `reachable`: the page can find that out. */
  async deploy(reachable = true): Promise<this> {
    await this.page.route("**/*", (route) => {
      if (route.request().resourceType() !== "fetch") return route.fallback();
      if (!reachable) return route.abort();
      const body = '<script type="module" src="./new.js"></script>';
      return route.fulfill({ contentType: "text/html", body });
    });
    await this.page.evaluate(() => void (window.shell.outdated = true));
    return this.did(`(deploy${reachable ? "" : ", then offline"})`);
  }

  /** Does something that makes the page reload itself, and starts the app again. */
  async reloads(what: string, inPage: (arg: string) => void, arg: string): Promise<this> {
    const loaded = this.page.waitForEvent("load");
    await this.page.evaluate(inPage, arg);
    await loaded;
    await this.page.waitForFunction(() => window.shell !== undefined, undefined, { polling: 20 });
    await this.page.evaluate(() => window.shell.begin());
    this.seen = {};
    return this.did(`${what}: the page reloads`);
  }

  /** Follows a link inside the running page. */
  async follow(hash: string): Promise<this> {
    await this.page.evaluate(goAndHear, hash);
    return this.did(`follow ${hash}`);
  }

  async back(): Promise<this> {
    await this.page.evaluate(goAndHear, undefined);
    return this.did("browser's Back");
  }

  /** Something that happens in a world, or to its loading. */
  async world(
    does: "hold" | "release" | "event" | "achieve" | "drawError",
    id: string,
    what = "",
  ): Promise<this> {
    await this.page.evaluate(([does, id, what]) => window.shell[does](id, what), [
      does,
      id,
      what,
    ] as const);
    return this.did(`(${id}: ${does}${what && ` "${what}"`})`);
  }

  async run(what: string, inPage: () => void): Promise<this> {
    await this.page.evaluate(inPage);
    return this.did(what);
  }

  /** Ends the visit and gives the record of it. */
  async leave(): Promise<string> {
    await this.page.close();
    return this.lines.join("\n") + "\n";
  }
}

/**
 * Runs in the page: goes to a link, or back without one, and waits until the page has heard of it.
 * The browser tells it in its own time, which the page's clock does not rule.
 */
function goAndHear(hash: string | undefined): Promise<void> {
  return new Promise((heard) => {
    window.addEventListener("hashchange", () => heard(), { once: true });
    if (hash === undefined) history.back();
    else location.hash = hash;
  });
}
