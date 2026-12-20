import { type Action, BINDINGS, TRIGGERS, type Trigger, actionsFor } from "./bindings";

/** Input for one frame, already mapped from devices to actions. */
export interface InputFrame {
  /** Translation intent in -1..1: right, up, forward. */
  readonly move: readonly [number, number, number];
  /** Rotation for this frame in radians: yaw (right positive), pitch (up positive), roll. */
  readonly look: readonly [number, number, number];
  readonly boost: boolean;
  /** One-shot actions (map, reset, take off…) whose key went down during this frame. */
  readonly actions: ReadonlySet<Trigger>;
  readonly pointerLocked: boolean;
}

const MOUSE_RADIANS_PER_PIXEL = 0.0025;
const KEY_LOOK_RADIANS_PER_SECOND = 1.6;
const PAD_LOOK_RADIANS_PER_SECOND = 2.2;
const DEADZONE = 0.15;

/**
 * What a key press on a page control means. Text fields keep every key. Dropdowns and buttons
 * keep Space, Enter, Tab and the arrows (to work them from the keyboard), but letters go to
 * the view: after picking a world, W flies instead of jumping to the entry starting with W.
 */
export function keyTargetKind(
  target: { tag: string; editable?: boolean; inPanel?: boolean } | null,
  code: string,
): "view" | "ui" | "steal" {
  if (!target) return "view";
  const tag = target.tag.toUpperCase();
  if (target.editable || tag === "INPUT" || tag === "TEXTAREA") return "ui";
  if (tag !== "SELECT" && tag !== "BUTTON" && !target.inPanel) return "view";
  return code.startsWith("Key") || code.startsWith("Shift") ? "steal" : "ui";
}

function describeTarget(t: EventTarget | null): Parameters<typeof keyTargetKind>[0] {
  if (!(t instanceof Element)) return null;
  return {
    tag: t.tagName,
    editable: t instanceof HTMLElement && t.isContentEditable,
    inPanel: t.closest("#panel") !== null,
  };
}

function dead(v: number): number {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

/** Keyboard, mouse with pointer lock, and gamepad, merged into one InputFrame per frame. */
export class Input {
  private held = new Set<string>();
  private pressed = new Set<Trigger>();
  private mouseDx = 0;
  private mouseDy = 0;
  private locked = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onBlur);
    canvas.addEventListener("click", this.onClick);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("mousemove", this.onMouseMove);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    // Browser and OS shortcuts (Ctrl+W, Cmd+R…) are never game keys. On macOS a key held with
    // Cmd gets no keyup, so drop everything held rather than leave a key stuck.
    if (e.ctrlKey || e.metaKey || e.altKey) {
      this.held.clear();
      return;
    }
    const kind = keyTargetKind(describeTarget(e.target), e.code);
    if (kind === "ui") return;
    if (kind === "steal") {
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    if (!this.held.has(e.code)) {
      for (const a of actionsFor(e.code)) {
        if ((TRIGGERS as readonly string[]).includes(a)) this.pressed.add(a as Trigger);
      }
    }
    this.held.add(e.code);
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private onBlur = (): void => {
    this.held.clear();
  };
  /** Captures the mouse for looking around (needs a user gesture, e.g. a button click). */
  requestLock(): void {
    if (!this.locked) void this.canvas.requestPointerLock?.();
  }

  private onClick = (): void => {
    // Clicking the view hands the keyboard back to it, away from a focused panel control.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (!this.locked) void this.canvas.requestPointerLock?.();
  };
  private onLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
  };
  private onMouseMove = (e: MouseEvent): void => {
    if (!this.locked) return;
    this.mouseDx += e.movementX;
    this.mouseDy += e.movementY;
  };

  private down(a: Action): boolean {
    return BINDINGS[a].some((c: string) => this.held.has(c));
  }

  private axis(neg: Action, pos: Action): number {
    return (this.down(pos) ? 1 : 0) - (this.down(neg) ? 1 : 0);
  }

  /** Collects and resets this frame's input. */
  poll(dt: number): InputFrame {
    let right = this.axis("left", "right");
    let up = this.axis("down", "up");
    let forward = this.axis("back", "forward");
    const keyLook = KEY_LOOK_RADIANS_PER_SECOND * dt;
    let yaw = this.mouseDx * MOUSE_RADIANS_PER_PIXEL + this.axis("lookLeft", "lookRight") * keyLook;
    let pitch = -this.mouseDy * MOUSE_RADIANS_PER_PIXEL + this.axis("lookDown", "lookUp") * keyLook;
    let roll = this.axis("rollLeft", "rollRight") * keyLook;
    let boost = this.down("boost");

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const ax = (i: number): number => dead(pad.axes[i] ?? 0);
      const btn = (i: number): number => pad.buttons[i]?.value ?? 0;
      right += ax(0);
      forward -= ax(1);
      yaw += ax(2) * PAD_LOOK_RADIANS_PER_SECOND * dt;
      pitch -= ax(3) * PAD_LOOK_RADIANS_PER_SECOND * dt;
      up += btn(7) - btn(6);
      roll += (btn(5) - btn(4)) * KEY_LOOK_RADIANS_PER_SECOND * dt;
      boost ||= btn(0) > 0.5;
    }

    const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
    const frame: InputFrame = {
      move: [clamp(right), clamp(up), clamp(forward)],
      look: [yaw, pitch, roll],
      boost,
      actions: new Set(this.pressed),
      pointerLocked: this.locked,
    };
    this.pressed.clear();
    this.mouseDx = 0;
    this.mouseDy = 0;
    return frame;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onBlur);
    this.canvas.removeEventListener("click", this.onClick);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    document.removeEventListener("mousemove", this.onMouseMove);
  }
}
