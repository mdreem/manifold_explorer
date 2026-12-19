/** Input for one frame, already mapped from devices to actions. */
export interface InputFrame {
  /** Translation intent in -1..1: right, up, forward. */
  readonly move: readonly [number, number, number];
  /** Rotation for this frame in radians: yaw (right positive), pitch (up positive), roll. */
  readonly look: readonly [number, number, number];
  readonly boost: boolean;
  /** KeyboardEvent.code values pressed down during this frame. */
  readonly pressed: ReadonlySet<string>;
  readonly pointerLocked: boolean;
}

const MOUSE_RADIANS_PER_PIXEL = 0.0025;
const KEY_LOOK_RADIANS_PER_SECOND = 1.6;
const PAD_LOOK_RADIANS_PER_SECOND = 2.2;
const DEADZONE = 0.15;

function dead(v: number): number {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

/** Keyboard, mouse with pointer lock, and gamepad, merged into one InputFrame per frame. */
export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  private mouseDx = 0;
  private mouseDy = 0;
  private locked = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    canvas.addEventListener("click", this.onClick);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("mousemove", this.onMouseMove);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement) return;
    if (!this.held.has(e.code)) this.pressed.add(e.code);
    this.held.add(e.code);
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private onBlur = (): void => {
    this.held.clear();
  };
  private onClick = (): void => {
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

  private axis(neg: string[], pos: string[]): number {
    const n = neg.some((c) => this.held.has(c)) ? 1 : 0;
    const p = pos.some((c) => this.held.has(c)) ? 1 : 0;
    return p - n;
  }

  /** Collects and resets this frame's input. */
  poll(dt: number): InputFrame {
    let right = this.axis(["KeyA"], ["KeyD"]);
    let up = this.axis(["KeyC", "ControlLeft"], ["Space"]);
    let forward = this.axis(["KeyS"], ["KeyW"]);
    const keyLook = KEY_LOOK_RADIANS_PER_SECOND * dt;
    let yaw =
      this.mouseDx * MOUSE_RADIANS_PER_PIXEL + this.axis(["ArrowLeft"], ["ArrowRight"]) * keyLook;
    let pitch =
      -this.mouseDy * MOUSE_RADIANS_PER_PIXEL + this.axis(["ArrowDown"], ["ArrowUp"]) * keyLook;
    let roll = this.axis(["KeyQ"], ["KeyE"]) * keyLook;
    let boost = this.held.has("ShiftLeft") || this.held.has("ShiftRight");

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
      pressed: new Set(this.pressed),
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
    this.canvas.removeEventListener("click", this.onClick);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    document.removeEventListener("mousemove", this.onMouseMove);
  }
}
