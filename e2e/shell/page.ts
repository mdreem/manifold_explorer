/**
 * The page under test: the real shell in the real page, with small stand-in worlds and a graphics
 * card that does nothing. `window.shell` lets a test hold up loads, cause events and read what the
 * viewer would see; everything that the shell does to a world or to the address goes into its log.
 */
import { App } from "../../src/shell/app";
import type { Case, CaseEntry, KnobDef, KnobValues, StartView, Tour } from "../../src/shell/case";
import { FLY, WALK } from "../../src/shell/controls";
import type { GpuSurface } from "../../src/shell/gpu";
import type { InputFrame } from "../../src/shell/input";

const log: string[] = [];

/** Stands in for any object of the graphics card: every property and every call gives another. */
function anything(): never {
  const known: Record<PropertyKey, unknown> = {
    limits: { maxTextureDimension2D: 8192 },
    popErrorScope: () => Promise.resolve(null),
    // Not a promise.
    then: undefined,
  };
  return new Proxy(() => {}, {
    get: (_, key) => (key in known ? known[key] : anything()),
    apply: () => anything(),
  }) as never;
}

const picture = (width: number, height: number) => ({
  colorView: anything(),
  resolveView: anything(),
  depthView: anything(),
  width,
  height,
});
const gpu = {
  device: anything(),
  format: "bgra8unorm",
  sampleCount: 4,
  depthFormat: "depth32float",
  adapter: { info: { vendor: "none" } },
  timer: { available: false, ms: NaN, share: 1, start: () => ({}), resolve() {}, collect() {} },
  acquire: (scale: number) => picture(800 * scale, 600 * scale),
  acquireCanvas: () => ({ view: anything(), width: 800, height: 600 }),
} as unknown as GpuSurface;

const SIZE: KnobDef = {
  kind: "number",
  key: "size",
  label: "Size",
  min: 0,
  max: 10,
  default: 1,
  primary: true,
  marks: [
    { label: "Small", value: 2 },
    { label: "Large", value: 8 },
  ],
};
const SCENE: KnobDef = {
  kind: "select",
  key: "scene",
  label: "Scene",
  options: { Plain: "plain", Busy: "busy" },
  default: "plain",
  presets: { busy: { size: 5 } },
};
const BURST: KnobDef = { kind: "button", key: "burst", label: "Burst" };

/** What the test asks a world for in its next frame. */
interface Requests {
  events: string[];
  achieved: string[];
  drawError?: string;
}
const requests = new Map<string, Requests>();
const requestsOf = (id: string): Requests => {
  let r = requests.get(id);
  if (!r) requests.set(id, (r = { events: [], achieved: [] }));
  return r;
};

/** A world that is one number: where you are on a line. */
class Line implements Case {
  readonly knobs: readonly KnobDef[];
  readonly about;
  private x = 0;
  private drive = "";
  private knobsSeen = "";
  readonly number: number;
  private static made = 0;

  constructor(
    private readonly id: string,
    title: string,
    knobs: readonly KnobDef[],
    private readonly mode: "fly" | "walk" = "fly",
    private readonly fails = false,
  ) {
    this.knobs = knobs;
    this.about = { title: `About ${title}`, summary: "A line.", tryThis: [] };
    this.number = ++Line.made;
  }
  protected say(what: string): void {
    log.push(`${this.id}#${this.number} ${what}`);
  }
  controls() {
    return this.mode === "walk" ? WALK : FLY;
  }
  async init(): Promise<void> {
    this.say("init");
    if (this.fails) throw new Error("it is broken");
  }
  update(dt: number, input: InputFrame, knobs: KnobValues): void {
    const seen = JSON.stringify(knobs, (_, v) =>
      typeof v === "number" ? Number(v.toFixed(1)) : v,
    );
    if (seen !== this.knobsSeen) this.say(`knobs ${seen}`);
    this.knobsSeen = seen;
    const keys = [...input.actions].join(" ");
    if (keys) this.say(`keys ${keys}`);
    // The speed of turning, which is the same for frames of any length.
    const look = dt ? input.look.map((v) => Number((v / dt).toFixed(2))) : [0, 0, 0];
    const drive = `move ${input.move} look ${look}${input.boost ? " boost" : ""}`;
    if (dt && drive !== this.drive) {
      this.say(drive);
      this.drive = drive;
    }
    this.x += input.move[2] * dt;
  }
  render(): void {
    const { drawError } = requestsOf(this.id);
    if (drawError) throw new Error(drawError);
  }
  status(): string {
    return `at ${this.x.toFixed(1)}`;
  }
  events(): string[] {
    return requestsOf(this.id).events.splice(0);
  }
  achieved(): string[] {
    return requestsOf(this.id).achieved.splice(0);
  }
  onButton(key: string): void {
    this.say(`button ${key}`);
  }
  dispose(): void {
    this.say("dispose");
  }
  protected set place(x: number) {
    this.x = x;
  }
  protected get place(): number {
    return this.x;
  }
}

/** A world that has every optional role. */
class Full extends Line {
  readonly poseVersion = 1;
  constructor(
    id: string,
    title: string,
    knobs: readonly KnobDef[],
    mode: "fly" | "walk",
    readonly mapOnStart: boolean,
  ) {
    super(id, title, knobs, mode);
  }
  diagram(): void {}
  reset(): void {
    this.say("reset");
    this.place = 0;
  }
  benchmark(): void {
    this.say("benchmark");
    this.place = 100;
  }
  getPose(): string {
    return this.place.toFixed(1);
  }
  setPose(pose: string): boolean {
    const x = Number(pose);
    this.say(`pose ${pose}`);
    if (!Number.isFinite(x)) return false;
    this.place = x;
    return true;
  }
}

/** Worlds whose code has not arrived yet; `release` lets it. */
const held = new Map<string, { arrived: Promise<void>; release: () => void }>();

const group = { title: "Lines", blurb: "" };
const entry = (
  id: string,
  title: string,
  make: () => Case,
  more: Partial<CaseEntry> = {},
): CaseEntry => ({
  id,
  title,
  group,
  blurb: "",
  mode: "fly",
  create: async () => {
    log.push(`${id} create`);
    if (shell.outdated) throw new Error("its file is gone");
    await held.get(id)?.arrived;
    return make();
  },
  ...more,
});

const cases: readonly CaseEntry[] = [
  entry("alpha", "Alpha", () => new Full("alpha", "Alpha", [SIZE, SCENE, BURST], "fly", false), {
    challenges: [
      { id: "far", text: "Go far" },
      { id: "back", text: "Come back" },
    ],
  }),
  entry("beta", "Beta", () => new Full("beta", "Beta", [SIZE], "walk", true), {
    mode: "walk",
    challenges: [{ id: "deep", text: "Go deep" }],
  }),
  entry("gamma", "Gamma", () => new Line("gamma", "Gamma", [])),
  entry("broken", "Broken", () => new Line("broken", "Broken", [], "fly", true)),
];

const views: readonly StartView[] = [
  { caseId: "alpha", title: "Alpha busy", blurb: "", params: { scene: "busy", at: "p1_7" } },
  { caseId: "beta", title: "Beta large", blurb: "", params: { size: "9", map: "0" } },
];

const tours: readonly Tour[] = [
  {
    id: "first",
    title: "First tour",
    blurb: "",
    caseId: "alpha",
    params: { size: "3" },
    steps: [
      { caption: "Go.", seconds: 1, move: [0, 0, 1] },
      { caption: "Grow.", knobs: { size: 6 }, tween: 1 },
      { caption: "Until far.", until: "far", move: [0, 0, 1], look: [0.5, 0, 0] },
      { caption: "The end." },
    ],
  },
  {
    id: "second",
    title: "Second tour",
    blurb: "",
    caseId: "beta",
    steps: [
      {
        caption: "Beta, and that is all.",
        more: { concept: "Beta", text: "The second letter.", doc: "concepts.md" },
      },
      { caption: "Really." },
    ],
  },
  {
    id: "asking",
    title: "Asking tour",
    blurb: "",
    caseId: "alpha",
    hideSpeed: true,
    yourTurn: "far",
    steps: [
      { caption: "Which?", ask: ["This", "That"] },
      { caption: "It was that.", recall: true },
      { caption: "Done." },
    ],
  },
  { id: "third", title: "Broken tour", blurb: "", caseId: "broken", steps: [{ caption: "No." }] },
];

const byId = (id: string): HTMLElement => document.getElementById(id)!;
const shown = (id: string): boolean => !byId(id).hidden;
const text = (id: string): string => (shown(id) ? (byId(id).textContent ?? "") : "");
const buttons = (id: string): string =>
  [...byId(id).querySelectorAll("button")].map((b) => b.textContent).join(" | ");

/** What the viewer sees, one line per part of the page. */
function see(): Record<string, string> {
  const body = document.body.classList;
  const gallery = byId("gallery").querySelector("[role=dialog]")?.getAttribute("aria-label") ?? "";
  const toolbar = [...byId("commands").querySelectorAll("button")]
    .map((b) => b.getAttribute("aria-label") + (b.ariaPressed === "true" ? "*" : ""))
    .join(" ");
  const tour = [".tour-head", "p", ".tour-more:not([hidden])", ".tour-turn"]
    .map((s) => byId("tour").querySelector(s)?.textContent)
    .filter(Boolean);
  return {
    title: document.title,
    view: byId("view").getAttribute("aria-label") ?? "",
    address: location.hash,
    loading: text("loading"),
    gallery: shown("gallery") ? gallery : "",
    about: shown("about") ? (byId("about-title").textContent ?? "") : "",
    tour: shown("tour") ? `${tour.join(" / ")} [${buttons("tour")}]` : "",
    notice: text("notice"),
    status: text("status"),
    objective: text("objective"),
    map: shown("diagram") ? "shown" : "",
    panes: shown("panes")
      ? [...byId("panes").children].map((t) => t.querySelector(".pane-title")?.textContent).join()
      : "",
    "frame rate": shown("fps") ? "shown" : "",
    panel: byId("panel").querySelector(".tp-rotv_t")?.textContent ?? "",
    toolbar,
    body: ["touring", "map-open", "stage-clear", "no-speed"]
      .filter((c) => body.contains(c))
      .join(" "),
    legend: byId("legend").classList.contains("collapsed") ? "folded" : "open",
  };
}

const shell = {
  /** The site was deployed since this page was opened: no more code of worlds can be had. */
  outdated: false,
  offline: false,
  /** Starts the app. */
  begin: (): void => {},
  see,
  /** What happened since the last call. */
  drain: (): string[] => log.splice(0),
  hold(id: string): void {
    let release = (): void => {};
    const arrived = new Promise<void>((done) => (release = done));
    held.set(id, { arrived, release });
  },
  release(id: string): void {
    held.get(id)?.release();
    held.delete(id);
  },
  event: (id: string, what: string): void => void requestsOf(id).events.push(what),
  achieve: (id: string, what: string): void => void requestsOf(id).achieved.push(what),
  drawError: (id: string, what?: string): void => void (requestsOf(id).drawError = what),
  stop: (): void => app.stop(),
};
declare global {
  interface Window {
    shell: typeof shell;
  }
}
window.shell = shell;

// The site's page, for the question which version is out. Answered at once: a real answer comes in
// its own time, which the page's clock does not rule.
window.fetch = async () => {
  if (shell.offline) throw new TypeError("offline");
  const page = shell.outdated
    ? '<script type="module" src="./new.js"></script>'
    : document.documentElement.outerHTML;
  return { ok: true, text: async () => page } as Response;
};

// The browser's side, written down instead of done where it would need a real user or screen.
for (const kind of ["pushState", "replaceState"] as const) {
  const real = history[kind].bind(history);
  history[kind] = (state, unused, url) => {
    // The browser lists the entry that is left under the title at this moment.
    log.push(kind === "pushState" ? `push ${url}, leaving "${document.title}"` : `replace ${url}`);
    real(state, unused, url);
  };
}
HTMLCanvasElement.prototype.requestPointerLock = async () => void log.push("mouse captured");
Object.defineProperty(navigator, "clipboard", {
  value: {
    writeText: async (copied: string) => {
      const what = copied.startsWith("Manifold") ? copied.match(/^(World|View): .*/gm)! : [copied];
      for (const line of what) log.push(`copied ${line.replace(/http\S+?#/, "#")}`);
    },
  },
});

let app: App;
shell.begin = () => {
  app = new App(gpu, cases, views, tours, {
    canvas: byId("view") as HTMLCanvasElement,
    panel: byId("panel"),
    fps: byId("fps"),
    legend: byId("legend"),
    about: byId("about"),
    diagram: byId("diagram") as HTMLCanvasElement,
    loading: byId("loading"),
    notice: byId("notice"),
    status: byId("status"),
    speed: byId("speed"),
    objective: byId("objective"),
    gallery: byId("gallery"),
    tour: byId("tour"),
    commands: byId("commands"),
    panes: byId("panes"),
  });
  app.start().catch((e: Error) => log.push(`start failed: ${e.message}`));
};
