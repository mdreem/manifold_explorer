import type { About, ControlSet } from "./controls";
import type { InputFrame } from "./input";

/** One control in a case's knob panel. The panel and the URL state are generated from these. */
export type KnobDef = KnobBase & KnobKind;

interface KnobBase {
  /** Optional collapsed folder in the panel, e.g. "Scene details". */
  readonly folder?: string;
  /** The folder is open at the start and whenever it comes back into view; its first knob decides. */
  readonly open?: boolean;
  /** Shown only when this returns true for the current values (e.g. only for one scene). */
  readonly visible?: (values: KnobValues) => boolean;
  /** A developer tool (export, test settings): shown in the collapsed "Developer" folder. */
  readonly dev?: boolean;
  /** One plain-language sentence, shown under the row while it is hovered or focused. */
  readonly hint?: string;
  /**
   * The name and hint for the current values, for a knob that means something else in another
   * mode. It stays one knob with one key, so links keep working. Used in place of `label` and `hint`.
   */
  readonly naming?: (values: KnobValues) => { readonly label: string; readonly hint: string };
  /** The case's headline knob: highlighted at the top of the panel. */
  readonly primary?: boolean;
  /**
   * Shown at the top level next to the primary knob. Other knobs without a folder go into
   * "Advanced", so the primary knob stands out.
   */
  readonly basic?: boolean;
  /** Number knobs: named values shown as buttons under the slider ("Bowl · Flat · Planet"). */
  readonly marks?: readonly { label: string; value: number }[];
}

type KnobKind =
  | {
      kind: "number";
      key: string;
      label: string;
      min: number;
      max: number;
      step?: number;
      default: number;
    }
  | { kind: "boolean"; key: string; label: string; default: boolean }
  | {
      kind: "select";
      key: string;
      label: string;
      /** Display label -> stored value. */
      options: Record<string, string>;
      default: string;
      /**
       * Knob values that suit each option, applied when the user picks it in the panel (not
       * when a link sets it), so every scene starts from useful settings.
       */
      presets?: Record<string, KnobValues>;
    }
  | { kind: "color"; key: string; label: string; default: string }
  | { kind: "button"; key: string; label: string };

export type KnobValue = number | boolean | string;
export type KnobValues = Record<string, KnobValue>;

/** The WebGPU objects a case needs. Owned by the shell; cases must not destroy them. */
export interface Gpu {
  readonly device: GPUDevice;
  readonly format: GPUTextureFormat;
  readonly sampleCount: number;
  readonly depthFormat: GPUTextureFormat;
}

/**
 * Where to draw this frame. `colorView` is multisampled; resolve into `resolveView`. Full-screen
 * ray tracers, with one ray per pixel, may draw single-sampled straight into `resolveView`.
 */
export interface RenderTarget {
  readonly colorView: GPUTextureView;
  readonly resolveView: GPUTextureView;
  readonly depthView: GPUTextureView;
  readonly width: number;
  readonly height: number;
  /** Put this on the frame's main render pass; it feeds the GPU time in the fps overlay. */
  readonly timestampWrites?: GPURenderPassTimestampWrites;
  readonly feedback?: FrameFeedback;
}

/** For a world that adapts how finely it draws to how long that takes. */
export interface FrameFeedback {
  /** Calls back a few frames later with this frame's GPU time (ms). Missing if it is not measured. */
  readonly gpuTime?: (then: (ms: number) => void) => void;
  /**
   * Says what share of the rays was followed in places that need one for each pixel, for the
   * performance report.
   */
  readonly drawnAt: (share: number) => void;
}

/** A Canvas2D inset in CSS pixels; the context is already scaled by the device pixel ratio. */
export interface DiagramContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  /** Width over height of the world's picture, for maps that show how much of the world is in it. */
  readonly aspect: number;
}

/** What the shell hands a case at `init`, instead of ambient singletons (dependency injection). */
export interface CaseContext {
  readonly gpu: Gpu;
  /** The viewer's settings; read them live, they can change while the case runs. */
  readonly settings: { readonly reduceMotion: boolean };
}

/**
 * A case is a self-contained realtime world (a vertical slice): its own simulation,
 * camera model, shaders and knobs. The shell calls exactly these methods, once per frame.
 *
 * Everything else a case can do is an optional role (capability) interface below, which the
 * shell detects with the `has…` guards: a case implements only the roles that make sense.
 */
export interface CaseCore {
  readonly knobs: readonly KnobDef[];
  /** Intro card and "About this world" text. */
  readonly about: About;
  /**
   * The controls legend for the current moment (it may change, e.g. walking -> flying).
   * The shell adds the global keys (map, reset, help, about, Esc) itself.
   */
  controls(): ControlSet;
  init(ctx: CaseContext): void | Promise<void>;
  /** `dt` is the real frame time in seconds; cases advance by it with `substeps`. */
  update(dt: number, input: InputFrame, knobs: KnobValues): void;
  render(encoder: GPUCommandEncoder, target: RenderTarget): void;
  /** A button knob was pressed. */
  onButton?(key: string): void;
  /**
   * Frees GPU objects. Called once, after `init` has ended, also when it failed or when a later
   * switch won meanwhile.
   */
  dispose(): void;
}

/** Role: "Back to start". The shell adds the panel button and the R key. */
export interface Resettable {
  reset(): void;
}

/** Role: a fixed benchmark view (B), so fps numbers are comparable. */
export interface Benchmarkable {
  benchmark(): void;
}

/** Role: a Canvas2D map inset (M). */
export interface Mapped {
  /**
   * Draws the inset: what is going on, with geodesics as circles and lines, from the case's
   * current state. Called at about 30 Hz; must be cheap.
   */
  diagram(d: DiagramContext): void;
  /** Open the map when this case starts (it explains this case better than the view). */
  readonly mapOnStart?: boolean;
}

/** The speed box at the top left: one big number, and the parts it is made of. */
export interface SpeedReadout {
  /** What the number is, e.g. "You move at". */
  readonly title: string;
  /** The number with its unit. */
  readonly value: string;
  readonly rows: readonly (readonly [label: string, value: string])[];
}

/** Role: tells the viewer what is going on. Every member is optional. */
export interface Narrating {
  /**
   * A live readout: one number with its unit and at most six words ("r = 8.3 M · free
   * fall"). Instructions belong in challenges, which the objective chip shows. Called every
   * frame; must be cheap.
   */
  status?(): string;
  /** How fast you are now. Called every frame, after `update`; must be cheap. */
  speed?(): SpeedReadout | undefined;
  /** Things that just happened ("You passed your antipode"); drained once per frame. */
  events?(): string[];
  /**
   * Ids of the entry's challenges (or tour milestones) reached since the last call; drained
   * once per frame.
   */
  achieved?(): string[];
  /** 0..1 progress shown as a small ring by the status line (e.g. a lap of S³). */
  progress?(): number;
  /** Where you are in something with a beginning and an end, shown as a bar with its stops. */
  course?(): Course | undefined;
}

/** The way through something that takes its time, such as a trip. Places on it are from 0 to 1. */
export interface Course {
  readonly at: number;
  readonly stops: readonly { readonly at: number; readonly label: string }[];
}

export interface Challenge {
  readonly id: string;
  readonly text: string;
}

/**
 * Role: the camera pose as a compact string for a link (a memento), and back. `setPose` is
 * called right after the first update, once the world is built, and returns false for a bad
 * string. Bump `poseVersion` when the layout changes; old links then start fresh.
 */
export interface Posable {
  readonly poseVersion: number;
  getPose(): string;
  setPose(pose: string): boolean;
}

export type Case = CaseCore & Partial<Resettable & Benchmarkable & Mapped & Posable> & Narrating;

export const isResettable = (c: Case): c is Case & Resettable => typeof c.reset === "function";
export const isBenchmarkable = (c: Case): c is Case & Benchmarkable =>
  typeof c.benchmark === "function";
export const isMapped = (c: Case): c is Case & Mapped => typeof c.diagram === "function";
export const isPosable = (c: Case): c is Case & Posable =>
  typeof c.getPose === "function" && typeof c.setPose === "function";

/** The knob key every case uses for its render-resolution scale (Quality folder). */
export const RENDER_SCALE_KEY = "renderScale";

/**
 * A class of worlds: a section of the gallery, and what its worlds have in common. One with a
 * `parent` is a subclass, a part of its parent's section.
 */
export interface WorldClass {
  readonly title: string;
  /** One plain-language line with the title. */
  readonly blurb: string;
  readonly parent?: WorldClass;
}

export interface CaseEntry {
  readonly id: string;
  readonly title: string;
  /** Its class or subclass, e.g. "Closed universes". Worlds of one class name the same object. */
  readonly group: WorldClass;
  /** One plain-language line for the gallery tile. */
  readonly blurb: string;
  /** How you move there, shown as a badge. */
  readonly mode: "fly" | "walk";
  /** Loads the case's code (code-split) and makes an instance. */
  readonly create: () => Promise<Case>;
  /** Developer-only case (e.g. the test pattern): listed only with `?dev` in the URL. */
  readonly dev?: boolean;
  /**
   * Small goals, listed in the About card, the objective chip and the gallery (which knows
   * only entries, not loaded cases). The case reports each id through `achieved()`.
   */
  readonly challenges?: readonly Challenge[];
}

export function knobDefaults(knobs: readonly KnobDef[]): KnobValues {
  const values: KnobValues = {};
  for (const k of knobs) if (k.kind !== "button") values[k.key] = k.default;
  return values;
}

/**
 * A starting view: a world with some knobs set and perhaps a camera pose, i.e. a link with a
 * name and a picture. Shown as a gallery tile and as a button in its world's panel.
 */
export interface StartView {
  readonly caseId: string;
  readonly title: string;
  readonly blurb: string;
  /** Knob values and shell params (`at`: a tagged pose) as in a link: key -> value. */
  readonly params: Record<string, string>;
  /** Its own picture in public/thumbs/ (without .jpg); defaults to the world's. */
  readonly thumb?: string;
}

/** The idea behind a step, folded away under its name until the viewer asks for it. */
export interface TourDetail {
  /** What to look up: the button's name, e.g. "Geodesic". */
  readonly concept: string;
  readonly text: string;
  /** Where docs/ says more: a page, perhaps with a heading, e.g. "concepts.md#space". */
  readonly doc?: string;
}

/** One step of a guided tour: a caption, and what the autopilot does meanwhile. */
export interface TourStep {
  readonly caption: string;
  /** A closer look. While it is open, the tour and its world hold still. */
  readonly more?: TourDetail;
  /** Answers to the caption's question, as buttons. The tour waits until the viewer picks one. */
  readonly ask?: readonly string[];
  /** Reminds the viewer of the answer that they picked before. */
  readonly recall?: boolean;
  /**
   * A cut, as in a film: the step begins at this pose (tagged, as `at` in a link). Its knobs
   * change at once then, without a glide.
   */
  readonly at?: string;
  /**
   * How long the autopilot drives (seconds). Without `until`, the step lasts this long or
   * as long as the caption takes to read, whichever is longer.
   */
  readonly seconds?: number;
  /**
   * A milestone the world reports (a challenge id such as "antipode"): the autopilot drives
   * until it happens, so the caption that follows is true. `seconds` is then a time limit.
   */
  readonly until?: string;
  /** Knob values for this step; numbers glide there over `tween` seconds (the morph). */
  readonly knobs?: KnobValues;
  readonly tween?: number;
  /** Autopilot move input (right, up, forward in −1..1). */
  readonly move?: readonly [number, number, number];
  /** Autopilot turn rates in radians per second (yaw, pitch, roll). */
  readonly look?: readonly [number, number, number];
  readonly boost?: boolean;
}

/** A guided tour: a world with some settings, then a scripted sequence of steps. */
export interface Tour {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly caseId: string;
  readonly params?: Record<string, string>;
  readonly steps: readonly TourStep[];
  /** The numbers in the speed box would only distract from this tour. */
  readonly hideSpeed?: boolean;
  /** The challenge (its id) that the end card offers first. */
  readonly yourTurn?: string;
  /** Its picture in public/thumbs/ (without .jpg): a moment from the tour. */
  readonly thumb?: string;
}
