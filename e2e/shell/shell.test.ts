/**
 * Characterization tests of the shell: they write down what the app does in each of these visits and
 * compare it with the records in `records/`. A record says what happened, not what is right. After
 * a change that is meant, look through the difference and accept it with `npm run test:shell -- -u`.
 */
import { chromium, type Browser } from "playwright";
import { createServer, type Plugin, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, it } from "vitest";
import { Viewer } from "./viewer";

let server: ViteDevServer;
let browser: Browser;
let url: string;

/** The app's own page, with the stand-in worlds instead of the real ones. */
const standIns: Plugin = {
  name: "stand-ins",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace("./src/main.ts", "./e2e/shell/page.ts"),
  },
};

beforeAll(async () => {
  server = await createServer({
    plugins: [standIns],
    server: { port: 0, hmr: false, watch: null, forwardConsole: false },
    logLevel: "error",
  });
  await server.listen();
  url = server.resolvedUrls!.local[0];
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

type Options = Parameters<typeof Viewer.open>[3];
/** One visit, from the opened page to the record. */
function visit(
  name: string,
  hash: string,
  steps: (v: Viewer) => Promise<unknown>,
  options?: Options,
): void {
  it.concurrent(name, async ({ expect }) => {
    const v = await Viewer.open(browser, url, hash, options);
    await steps(v);
    const file = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await expect(await v.leave()).toMatchFileSnapshot(`records/${file}.txt`);
  });
}

describe("opening", () => {
  visit(
    "first visit drifts behind the gallery until a key is pressed",
    "",
    async (v) => {
      await v.wait(1);
      await v.press("Escape");
      await v.wait(1);
      await v.hold("w");
      await v.wait(1);
    },
    { returning: false },
  );
  visit(
    "first visit that picks a world",
    "",
    async (v) => {
      await v.click("gallery", "Beta");
      await v.click("about", "Start exploring");
      await v.press("i");
      await v.press("i");
    },
    { returning: false },
  );
  visit(
    "first visit with a link starts in its world",
    "#case=beta&size=4",
    async (v) => {
      await v.wait(1);
    },
    { returning: false },
  );
  visit("returning visitor without a link", "", async (v) => {
    await v.wait(1);
  });
  visit("link with knobs, map and view", "#case=alpha&size=4&map=1&at=p1_12.5", async (v) => {
    await v.press("l");
  });
  visit("link with a view that is refused", "#case=alpha&at=p1_nonsense", async (v) => {
    await v.wait(5);
  });
  visit("link to a world that does not exist", "#case=nowhere&size=3", async (v) => {
    await v.wait(1);
  });
  visit("link to a world that does not start", "#case=broken", async (v) => {
    await v.wait(1);
  });
  visit("developer mode", "#case=gamma", async (v) => void (await v.wait(1)), { dev: true });
});

describe("changing the world", () => {
  visit("gallery tiles and the way back", "#case=alpha", async (v) => {
    await v.hold("w");
    await v.press("g");
    await v.click("gallery", "Beta large");
    await v.press("g");
    await v.click("gallery", "Alpha");
    await v.back();
    await v.back();
  });
  visit("tiles of the world that is open", "#case=alpha", async (v) => {
    await v.hold("w");
    await v.press("g");
    await v.click("gallery", "Alpha");
    await v.press("g");
    await v.click("gallery", "Alpha busy");
    await v.click("panel", "Standard");
  });
  visit("a later choice wins", "#case=alpha", async (v) => {
    await v.world("hold", "beta");
    await v.press("g");
    await v.click("gallery", "Beta");
    await v.hold("w");
    await v.follow("#case=gamma");
    await v.world("release", "beta");
  });
  visit("a view of the open world stops a load", "#case=alpha", async (v) => {
    await v.world("hold", "beta");
    await v.press("g");
    await v.click("gallery", "Beta");
    await v.press("g");
    await v.click("gallery", "Alpha");
    await v.world("release", "beta");
  });
  visit("a world that does not start leaves the old one", "#case=alpha&size=3", async (v) => {
    await v.press("g");
    await v.click("gallery", "Broken");
    await v.hold("w");
  });
  visit("links followed inside a world", "#case=alpha", async (v) => {
    await v.follow("#case=alpha&size=7&map=1");
    await v.follow("#case=alpha&size=7&at=p1_20");
    await v.follow("#case=alpha&at=p9_20");
    await v.follow("#case=beta&at=p1_3");
  });
  visit(
    "unseen world introduces itself",
    "#case=alpha",
    async (v) => {
      await v.press("g");
      await v.click("gallery", "Beta");
      await v.press("Escape");
      await v.press("g");
      await v.click("gallery", "Alpha");
    },
    { returning: ["alpha"] },
  );
});

describe("tours", () => {
  const start = async (v: Viewer): Promise<void> => {
    await v.press("g");
    await v.click("gallery", "First tour");
  };
  visit("tour from start to end and back", "#case=beta&size=4", async (v) => {
    await v.hold("w");
    await start(v);
    await v.wait(3);
    await v.wait(3);
    await v.wait(1);
    await v.world("achieve", "alpha", "far");
    await v.wait(2);
    await v.click("tour", "Back to where I was");
  });
  visit("tour followed by the next", "#case=beta", async (v) => {
    await start(v);
    await v.click("tour", "Next ›");
    await v.click("tour", "Next ›");
    await v.click("tour", "‹ Back");
    await v.click("tour", "Next ›");
    await v.click("tour", "Next ›");
    await v.click("tour", "Next tour: Second tour");
    await v.click("tour", "Next ›");
    await v.click("tour", "Back to where I was");
  });
  visit("a tour asks, waits, and remembers the answer", "#case=beta", async (v) => {
    await v.press("g");
    await v.click("gallery", "Asking tour");
    await v.wait(30);
    await v.click("tour", "That");
    await v.wait(1);
    await v.click("tour", "Next ›");
    await v.click("tour", "Explore this world");
  });
  visit("a closer look holds a tour and its world", "#case=alpha", async (v) => {
    await v.press("g");
    await v.click("gallery", "Second tour");
    await v.click("tour", "Closer look: Beta");
    await v.wait(20);
    await v.click("tour", "Closer look: Beta");
    await v.wait(2);
    await v.wait(3);
  });
  visit("moving takes over from a closer look", "#case=alpha", async (v) => {
    await v.press("g");
    await v.click("gallery", "Second tour");
    await v.click("tour", "Closer look: Beta");
    await v.hold("w");
    await v.wait(1);
  });
  visit("tour explored at its end", "#case=alpha", async (v) => {
    await v.press("g");
    await v.click("gallery", "Second tour");
    await v.click("tour", "Next ›");
    await v.click("tour", "Explore this world");
    await v.wait(1);
  });
  visit("moving takes over from a tour", "#case=alpha", async (v) => {
    await start(v);
    await v.hold("ArrowLeft", 0.2);
    await v.hold("w");
    await v.wait(4);
  });
  for (const [key, name] of [
    ["r", "restart"],
    ["b", "benchmark"],
    ["g", "gallery"],
  ])
    visit(`${name} takes over from a tour`, "#case=alpha", async (v) => {
      await start(v);
      await v.press(key);
      await v.wait(1);
    });
  visit("tour handed over by its button", "#case=alpha", async (v) => {
    await start(v);
    await v.click("tour", "I'll take over");
  });
  visit("card pauses a tour", "#case=alpha", async (v) => {
    await start(v);
    await v.press("i");
    await v.wait(5);
    await v.press("Escape");
    await v.wait(0.5);
    await v.press("m");
    await v.press("h");
    await v.click("panel", "Large");
  });
  visit("link ends a tour", "#case=alpha", async (v) => {
    await start(v);
    await v.follow("#case=alpha&size=2");
    await v.wait(1);
  });
  visit("tour of a world that does not start", "#case=alpha", async (v) => {
    await v.press("g");
    await v.click("gallery", "Broken tour");
    await v.wait(1);
  });
  visit("tour ends a comparison", "#case=alpha&vs=case%3Dbeta", async (v) => {
    await start(v);
    await v.click("tour", "I'll take over");
  });
  visit("comparing ends a tour", "#case=alpha", async (v) => {
    await start(v);
    await v.press("v");
    await v.click("gallery", "Beta");
  });
  visit(
    "first visit that takes the tour",
    "",
    async (v) => {
      await v.click("gallery", "▶ Start here: First tour · 1 min");
      await v.wait(1);
      await v.click("tour", "I'll take over");
      await v.wait(1);
    },
    { returning: false },
  );
  visit("milestones of a tour are no challenges", "#case=alpha", async (v) => {
    await start(v);
    await v.world("achieve", "alpha", "back");
    await v.click("tour", "I'll take over");
    await v.world("achieve", "alpha", "back");
    await v.world("achieve", "alpha", "back");
  });
});

describe("comparing", () => {
  visit("second world beside the first", "#case=alpha&size=3", async (v) => {
    await v.press("v");
    await v.click("gallery", "Beta large");
    await v.hold("w");
    await v.press("m");
    await v.press("l");
    await v.click("panes", "Swap sides: the panel then sets this world");
    await v.click("panel", "Small");
    await v.wait(1);
    await v.press("r");
    await v.press("v");
    await v.hold("w");
  });
  visit(
    "comparison from a link",
    "#case=alpha&at=p1_2&vs=case%3Dbeta%26size%3D4%26at%3Dp1_5",
    async (v) => {
      await v.follow("#case=alpha&vs=case%3Dbeta%26size%3D6%26at%3Dp1_1");
      await v.follow("#case=alpha&vs=case%3Dbeta%26at%3Dp9_1");
      await v.follow("#case=alpha&vs=case%3Dgamma");
      await v.follow("#case=alpha");
    },
  );
  visit("first world changed while comparing", "#case=alpha&vs=case%3Dbeta", async (v) => {
    await v.press("g");
    await v.click("gallery", "Gamma");
    await v.press("r");
    await v.press("l");
    await v.click("panes", "Back to one world");
  });
  visit("comparison closed while it loads", "#case=alpha", async (v) => {
    await v.world("hold", "beta");
    await v.press("v");
    await v.click("gallery", "Beta");
    await v.follow("#case=alpha&size=2");
    await v.world("release", "beta");
  });
  visit("no swap while a world loads", "#case=alpha&vs=case%3Dbeta", async (v) => {
    await v.world("hold", "gamma");
    await v.press("g");
    await v.click("gallery", "Gamma");
    await v.click("panes", "Swap sides: the panel then sets this world");
    await v.world("release", "gamma");
    await v.click("panes", "Swap sides: the panel then sets this world");
  });
  visit("second world that does not start", "#case=alpha", async (v) => {
    await v.press("v");
    await v.click("gallery", "Broken");
  });
  visit("events and challenges of both worlds", "#case=alpha&vs=case%3Dbeta", async (v) => {
    await v.world("event", "alpha", "Something happened");
    await v.world("event", "beta", "Something else");
    await v.world("achieve", "beta", "deep");
    await v.world("achieve", "alpha", "far");
    await v.wait(3);
    await v.wait(3);
    await v.wait(3);
    await v.wait(5);
  });
});

describe("after a deploy", () => {
  const pick = (v: Viewer, title: string) =>
    v.reloads(
      `pick "${title}"`,
      (title) => {
        const all = [...document.querySelectorAll<HTMLElement>("#gallery button")];
        all.find((b) => b.querySelector(".tile-title")?.textContent === title)!.click();
      },
      title,
    );
  visit("a new version is loaded to open a view", "#case=alpha&size=3", async (v) => {
    await v.hold("w");
    await v.deploy();
    await v.press("g");
    await pick(v, "Beta large");
    await v.back();
  });
  visit("a new version is loaded to start a tour", "#case=beta&size=4", async (v) => {
    await v.deploy();
    await v.press("g");
    await pick(v, "First tour");
    await v.wait(1);
  });
  visit("a new version is loaded to compare", "#case=alpha", async (v) => {
    await v.deploy();
    await v.press("v");
    await pick(v, "Beta large");
  });
  visit("a new version is loaded to follow a link", "#case=alpha", async (v) => {
    await v.deploy();
    await v.reloads("follow a link", (hash) => void (location.hash = hash), "#case=beta&at=p1_3");
  });
  visit("offline the old world stays", "#case=alpha", async (v) => {
    await v.deploy(false);
    await v.press("g");
    await v.click("gallery", "Beta");
    await v.hold("w");
  });
});

describe("in a world", () => {
  visit("knobs reach the world and the address", "#case=alpha", async (v) => {
    await v.click("panel", "Small");
    await v.click("panel", "Large");
    await v.wait(1);
    await v.click("panel", "Burst");
    await v.run("pick the busy scene", () => {
      const s = document.querySelector<HTMLSelectElement>("#panel select")!;
      s.value = "1";
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await v.wait(1);
  });
  visit("link that waits is written when the page is left", "#case=alpha", async (v) => {
    await v.click("panel", "Small");
    await v.click("panel", "Large");
    await v.run("leave the page", () => void window.dispatchEvent(new Event("pagehide")));
  });
  visit("map on and off", "#case=alpha", async (v) => {
    await v.press("m");
    await v.press("m");
    await v.press("g");
    await v.click("gallery", "Beta");
    await v.press("m");
    await v.press("g");
    await v.click("gallery", "Gamma");
    await v.press("m");
  });
  visit(
    "map opens only on request on a phone",
    "#case=beta",
    async (v) => {
      await v.press("m");
    },
    { size: { width: 390, height: 800 } },
  );
  visit("dialogs one at a time", "#case=alpha", async (v) => {
    const leaveTheButton = () =>
      v.run("click the text of the card", () => {
        (document.activeElement as HTMLElement).blur();
      });
    // The card's button has the focus: G, I and H act from there, other letters do nothing.
    await v.press("i");
    await v.press("g");
    await leaveTheButton();
    await v.press("m");
    await v.press("v");
    await v.press("i");
    await v.press("i");
    await leaveTheButton();
    await v.press("g");
    await v.press("i");
    await v.press("Escape");
    await v.press("v");
    await v.press("Escape");
    await v.click("commands", "About");
    await v.click("commands", "Worlds");
    await v.press("Escape");
    await v.run("click the objective", () => document.getElementById("objective")!.click());
    await v.hold("w");
  });
  visit("card and gallery closed by the key that opened them", "#case=alpha", async (v) => {
    await v.press("i");
    await v.hold("w");
    await v.press("r");
    await v.press("h");
    await v.press("i");
    await v.press("i");
    await v.press("g");
    await v.press("i");
    await v.press("g");
  });
  visit("benchmark view until you move", "#case=alpha", async (v) => {
    await v.press("b");
    await v.wait(1);
    await v.click("fps", "Copy performance data");
    await v.hold("w");
    await v.press("b");
    await v.press("g");
    await v.click("gallery", "Beta");
  });
  visit(
    "benchmark view with the frame rate always on",
    "#case=alpha",
    async (v) => {
      await v.press("b");
      await v.hold("w");
    },
    { dev: true },
  );
  visit(
    "benchmark view during the first drift",
    "",
    async (v) => {
      await v.click("panel", "Benchmark view (B)");
      await v.press("Escape");
      await v.press("Escape");
      await v.wait(1);
    },
    { returning: false },
  );
  visit(
    "performance of a comparison",
    "#case=alpha&vs=case%3Dbeta",
    async (v) => {
      await v.wait(1);
      await v.click("fps", "Copy performance data");
    },
    { dev: true },
  );
  visit("restart", "#case=alpha", async (v) => {
    await v.hold("w");
    await v.press("r");
    await v.follow("#case=gamma");
    await v.press("r");
  });
  visit("world that can not be drawn says so once", "#case=alpha", async (v) => {
    await v.world("drawError", "alpha", "no paint");
    await v.wait(9);
    await v.wait(1);
    await v.click("commands", "Worlds");
    await v.click("gallery", "Beta");
    await v.world("drawError", "beta", "no brush");
  });
  visit("nothing moves after the graphics card is gone", "#case=alpha", async (v) => {
    await v.run("lose the graphics card", () => window.shell.stop());
    await v.hold("w");
  });
  visit("legend folds", "#case=alpha", async (v) => {
    await v.press("h");
    await v.press("h");
    await v.hold("w", 4);
  });
});
