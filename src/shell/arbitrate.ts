import type { Trigger } from "./bindings";
import type { InputFrame } from "./input";

/** Who may drive the camera this frame, and which keys act. */
export interface Drivers {
  /** A modal overlay owns the keyboard: "gallery" freezes the world, "about" lets moves close it. */
  readonly modal: "gallery" | "about" | undefined;
  /** The tour autopilot for this frame, if a tour runs. Calling it advances the tour. */
  readonly tour: (() => Pick<InputFrame, "move" | "look" | "boost">) | undefined;
  /** Attract mode (first visit, no input yet): a slow drift. */
  readonly attract: { walk: boolean } | undefined;
}

export interface Arbitration {
  /** The input the case gets. */
  readonly frame: InputFrame;
  /** The viewer's own movement (not the autopilot's). */
  readonly userMoved: boolean;
  /** End the tour: the viewer moved or pressed a key that takes over. */
  readonly stopTour: boolean;
  /** End attract mode: the viewer did anything. */
  readonly stopAttract: boolean;
}

const MODAL_KEYS: Record<"gallery" | "about", readonly Trigger[]> = {
  gallery: ["gallery"],
  about: ["about", "gallery", "hideHelp"],
};
/** Keys that take the controls back from a tour. */
const TAKE_OVER: readonly Trigger[] = ["reset", "benchmark", "gallery"];

const moving = (v: readonly number[]): boolean => v.some((x) => x !== 0);

/**
 * Chain of responsibility for one frame's input: the modal overlay filters first, then the
 * viewer's own input, then the tour, then attract mode. Pure, so it is unit-tested.
 *
 * Looking around does not end a tour (the autopilot steers, the viewer may look); moving does.
 */
export function arbitrate(user: InputFrame, d: Drivers, dt: number): Arbitration {
  let frame = user;
  if (d.modal === "gallery") {
    frame = {
      ...frame,
      move: [0, 0, 0],
      look: [0, 0, 0],
      actions: keep(frame.actions, MODAL_KEYS.gallery),
    };
  } else if (d.modal === "about") {
    frame = { ...frame, actions: keep(frame.actions, MODAL_KEYS.about) };
  }
  const userMoved = moving(frame.move);
  const userActive = userMoved || moving(frame.look) || frame.actions.size > 0;
  const stopTour =
    d.tour !== undefined && (userMoved || TAKE_OVER.some((t) => frame.actions.has(t)));
  const stopAttract = d.attract !== undefined && (userActive || frame.pointerLocked);
  // A dialog over the view pauses the tour; attract mode goes on, it is there to be seen behind one.
  if (d.tour && !d.modal && !stopTour) {
    const auto = d.tour();
    // The viewer's own look adds to the autopilot's.
    const look: InputFrame["look"] = [
      auto.look[0] + frame.look[0],
      auto.look[1] + frame.look[1],
      auto.look[2] + frame.look[2],
    ];
    frame = { ...frame, move: auto.move, boost: auto.boost, look };
  } else if (d.attract && !stopAttract) {
    const walk = d.attract.walk;
    frame = {
      ...frame,
      move: [0, 0, walk ? 0.5 : 0.25],
      look: [(walk ? 0.08 : 0.05) * dt, 0, 0],
    };
  }
  return { frame, userMoved, stopTour, stopAttract };
}

function keep(actions: ReadonlySet<Trigger>, allowed: readonly Trigger[]): Set<Trigger> {
  return new Set([...actions].filter((a) => allowed.includes(a)));
}
