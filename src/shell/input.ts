import { settings } from "./settings";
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
const TOUCH_RADIANS_PER_PIXEL = 0.005;
/** Pixels from the stick's centre for full speed. */
const STICK_RADIUS = 60;
const KEY_LOOK_RADIANS_PER_SECOND = 1.6;
const PAD_LOOK_RADIANS_PER_SECOND = 2.2;
const DEADZONE = 0.15;

const triggersFor = (code: string): Trigger[] =>
  actionsFor(code).filter((a): a is Trigger => (TRIGGERS as readonly string[]).includes(a));
const isTrigger = (code: string): boolean => triggersFor(code).length > 0;

/**
 * What a key press on a page control means. Text fields keep every key. Dropdowns and buttons
 * keep Space, Enter, Tab and the arrows (to work them from the keyboard), but letters go to
 * the view: after picking a world, W flies instead of jumping to the entry starting with W.
 */
export function keyTargetKind(
  target: { tag: string; editable?: boolean; inPanel?: boolean; inOverlay?: boolean } | null,
  code: string,
): "view" | "ui" | "steal" {
  if (!target) return "view";
  const tag = target.tag.toUpperCase();
  if (target.editable || tag === "INPUT" || tag === "TEXTAREA") return "ui";
  // The gallery and the About card own their keys (Tab, Enter, arrows), and nobody flies from
  // there. One-shot keys do go on: `arbitrate` lets only those through that fit the open dialog.
  if (target.inOverlay) return isTrigger(code) ? "view" : "ui";
  if (tag !== "SELECT" && tag !== "BUTTON" && !target.inPanel) return "view";
  return code.startsWith("Key") ? "steal" : "ui";
}

function describeTarget(t: EventTarget | null): Parameters<typeof keyTargetKind>[0] {
  if (!(t instanceof Element)) return null;
  return {
    tag: t.tagName,
    editable: t instanceof HTMLElement && t.isContentEditable,
    inPanel: t.closest("#panel") !== null,
    inOverlay: t.closest("#gallery,#about") !== null,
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
  /** Touch: a virtual stick (left half of the screen) and drag-to-look (right half). */
  private stick?: { id: number; x0: number; y0: number; x: number; y: number; el: HTMLElement };
  private lookTouch?: { id: number; x: number; y: number };
  private touchDx = 0;
  private touchDy = 0;
  private touchUp = 0;
  private touchButtons?: HTMLElement;
  private flightButton?: HTMLButtonElement;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onBlur);
    canvas.addEventListener("click", this.onClick);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("mousemove", this.onMouseMove);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    if (matchMedia("(pointer: coarse)").matches) this.showTouchButtons();
  }

  /** True on a touch-first device: there is no keyboard or mouse to rely on. */
  static get touchFirst(): boolean {
    return matchMedia("(pointer: coarse)").matches;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== "touch") return;
    e.preventDefault();
    this.showTouchButtons();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety (moves outside the canvas keep counting); carry on without it.
    }
    if (e.clientX < window.innerWidth / 2 && !this.stick) {
      const el = document.createElement("div");
      el.className = "touch-stick";
      el.style.left = `${e.clientX}px`;
      el.style.top = `${e.clientY}px`;
      document.body.append(el);
      this.stick = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
        el,
      };
    } else if (!this.lookTouch && e.clientX >= window.innerWidth / 2) {
      this.lookTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  };
  private onPointerMove = (e: PointerEvent): void => {
    if (this.stick?.id === e.pointerId) {
      this.stick.x = e.clientX;
      this.stick.y = e.clientY;
      const [dx, dy] = this.stickOffset();
      this.stick.el.style.setProperty("--dx", `${50 + 50 * dx}%`);
      this.stick.el.style.setProperty("--dy", `${50 + 50 * dy}%`);
    } else if (this.lookTouch?.id === e.pointerId) {
      this.touchDx += e.clientX - this.lookTouch.x;
      this.touchDy += e.clientY - this.lookTouch.y;
      this.lookTouch.x = e.clientX;
      this.lookTouch.y = e.clientY;
    }
  };
  private onPointerUp = (e: PointerEvent): void => {
    if (this.stick?.id === e.pointerId) {
      this.stick.el.remove();
      this.stick = undefined;
    }
    if (this.lookTouch?.id === e.pointerId) this.lookTouch = undefined;
  };

  /** Stick deflection in -1..1 (x right, y down), clamped to the stick's circle. */
  private stickOffset(): [number, number] {
    if (!this.stick) return [0, 0];
    let dx = (this.stick.x - this.stick.x0) / STICK_RADIUS;
    let dy = (this.stick.y - this.stick.y0) / STICK_RADIUS;
    const len = Math.hypot(dx, dy);
    if (len > 1) [dx, dy] = [dx / len, dy / len];
    return [dx, dy];
  }

  /** Up / down (jump) buttons for touch screens, created on first need. */
  private showTouchButtons(): void {
    if (this.touchButtons) return;
    const box = document.createElement("div");
    box.id = "touch-buttons";
    const button = (label: string, title: string, dir: number): void => {
      const b = document.createElement("button");
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.touchUp = dir;
      });
      const release = (): void => {
        if (this.touchUp === dir) this.touchUp = 0;
      };
      b.addEventListener("pointerup", release);
      b.addEventListener("pointercancel", release);
      b.addEventListener("pointerleave", release);
      box.append(b);
    };
    button("▲", "Up / jump", 1);
    button("▼", "Down", -1);
    const flight = document.createElement("button");
    flight.className = "touch-flight";
    flight.hidden = true;
    flight.addEventListener("click", () => {
      flight.blur();
      this.pressed.add("toggleFly");
    });
    box.prepend(flight);
    this.flightButton = flight;
    document.body.append(box);
    this.touchButtons = box;
  }

  /** The touch button that takes off or lands, with what it does now; none in other worlds. */
  offerFlight(label: string | undefined): void {
    const b = this.flightButton;
    if (!b) return;
    b.hidden = label === undefined;
    if (label !== undefined && b.textContent !== label) b.textContent = label;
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
      for (const t of triggersFor(e.code)) this.pressed.add(t);
    }
    this.held.add(e.code);
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private onBlur = (): void => {
    this.held.clear();
    // A finger lifted elsewhere is never reported.
    this.stick?.el.remove();
    this.stick = this.lookTouch = undefined;
    this.touchUp = 0;
  };
  /** Captures the mouse for looking around (needs a user gesture, e.g. a button click). */
  requestLock(): void {
    if (!this.locked) void this.canvas.requestPointerLock?.();
  }

  private onClick = (): void => {
    // Clicking the view hands the keyboard back to it, away from a focused panel control.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (!this.locked && !Input.touchFirst) void this.canvas.requestPointerLock?.();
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
    const sens = settings.lookSensitivity;
    const flipY = settings.invertY ? -1 : 1;
    let yaw =
      this.mouseDx * MOUSE_RADIANS_PER_PIXEL * sens + this.axis("lookLeft", "lookRight") * keyLook;
    let pitch =
      -this.mouseDy * MOUSE_RADIANS_PER_PIXEL * sens * flipY +
      this.axis("lookDown", "lookUp") * keyLook;
    let roll = this.axis("rollLeft", "rollRight") * keyLook;
    let boost = this.down("boost");
    const [sx, sy] = this.stickOffset();
    right += sx;
    forward -= sy;
    up += this.touchUp;
    yaw += this.touchDx * TOUCH_RADIANS_PER_PIXEL * sens;
    pitch -= this.touchDy * TOUCH_RADIANS_PER_PIXEL * sens * flipY;
    this.touchDx = 0;
    this.touchDy = 0;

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
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.stick?.el.remove();
    this.touchButtons?.remove();
  }
}
