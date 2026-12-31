import type {
  Benchmarkable,
  Case,
  CaseContext,
  DiagramContext,
  KnobDef,
  KnobValues,
  Narrating,
  Posable,
  RenderTarget,
  Resettable,
} from "./case";
import type { About, ControlSet } from "./controls";
import type { InputFrame } from "./input";

/**
 * A world in two parts. The simulation decides everything that happens and knows nothing about
 * the graphics card, so tests run it directly. The view puts the simulation's state on the
 * screen and changes nothing in it.
 */

/** What happens in a world. It may use neither the GPU, the page, the clock nor real chance. */
export interface Simulation<K extends KnobValues>
  extends Partial<Resettable & Benchmarkable & Posable>, Narrating {
  /** The knob values of the last update, and the defaults before the first. */
  readonly k: K;
  controls(): ControlSet;
  /** `k` is this update's own: it does not change afterwards. */
  update(dt: number, input: InputFrame, k: K): void;
  /** A button knob was pressed. */
  onButton?(key: string): void;
}

/** Draws a simulation, which it only reads. */
export interface View<S> {
  init(ctx: CaseContext): void | Promise<void>;
  render(sim: S, encoder: GPUCommandEncoder, target: RenderTarget): void;
  /** The map, see `Mapped`. */
  diagram?(sim: S, d: DiagramContext): void;
  /** Challenges that depend on what is in the picture, see `Narrating`. */
  achieved?(): string[];
  dispose(): void;
}

export interface WorldParts<K extends KnobValues, S extends Simulation<K>> {
  readonly knobs: readonly KnobDef[];
  readonly about: About;
  readonly sim: S;
  readonly view: View<NoInfer<S>>;
  readonly mapOnStart?: boolean;
}

/** Joins the two parts to the one object that the shell runs, with the roles that they have. */
export function splitWorld<K extends KnobValues, S extends Simulation<K>>({
  knobs,
  about,
  sim,
  view,
  mapOnStart,
}: WorldParts<K, S>): Case {
  let updated = false;
  const world: Case = {
    knobs,
    about,
    mapOnStart,
    controls: () => sim.controls(),
    init: (ctx) => view.init(ctx),
    update: (dt, input, values) => {
      // The shell makes the values from the definitions that K is derived from. It changes them in
      // place, so the simulation gets a copy: it may keep it to see what has changed since.
      sim.update(dt, input, { ...values } as K);
      updated = true;
    },
    render: (encoder, target) => {
      if (updated) view.render(sim, encoder, target);
    },
    achieved: () => [...(sim.achieved?.() ?? []), ...(view.achieved?.() ?? [])],
    dispose: () => view.dispose(),
  };
  // The shell sees which roles a world has by the methods that are there.
  if (sim.onButton) world.onButton = (key) => sim.onButton!(key);
  if (sim.reset) world.reset = () => sim.reset!();
  if (sim.benchmark) world.benchmark = () => sim.benchmark!();
  if (sim.status) world.status = () => sim.status!();
  if (sim.speed) world.speed = () => sim.speed!();
  if (sim.events) world.events = () => sim.events!();
  if (sim.progress) world.progress = () => sim.progress!();
  if (sim.course) world.course = () => sim.course!();
  if (view.diagram) world.diagram = (d) => view.diagram!(sim, d);
  if (sim.getPose && sim.setPose) {
    const version = sim.poseVersion ?? 1;
    Object.assign(world, { poseVersion: version });
    world.getPose = () => sim.getPose!();
    world.setPose = (pose) => sim.setPose!(pose);
  }
  return world;
}
