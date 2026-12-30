import { type Case, isMapped } from "./case";

/** Phone-sized screens: the map opens as a sheet, only on request. */
export const narrow = (): boolean => window.innerWidth < 700;

/** Whether a world opens with its map: as the case asks, except on phones. */
export const mapOnStart = (c: Case): boolean => isMapped(c) && (c.mapOnStart ?? false) && !narrow();

/** The map over the view: whether it is wanted, its size, and drawing it. */
export class MapInset {
  private on = false;
  /** Seconds since it was drawn. */
  private age = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const resize = (): void => {
      const large = canvas.classList.toggle("large");
      canvas.setAttribute("aria-pressed", String(large));
    };
    canvas.addEventListener("click", resize);
    canvas.addEventListener("keydown", (e) => {
      if (e.key === "Enter") resize();
    });
  }

  /** The viewer wants the map, also in a world that has none. */
  get wanted(): boolean {
    return this.on;
  }

  toggle(): void {
    this.show(!this.on);
  }

  /** For a world just opened: as its link says (`map`), or else as the world does by itself. */
  startWith(instance: Case, map: string | null = null): void {
    this.show(map ? map === "1" : mapOnStart(instance));
  }

  private show(on: boolean): void {
    this.on = on;
    this.age = 1;
  }

  /**
   * Draws the map again at about 30 Hz while it is on and the world has one. `aspect` is the width over
   * height of the world's picture.
   */
  draw(instance: Case, dt: number, aspect: number): void {
    const el = this.canvas;
    const show = this.on && isMapped(instance);
    el.hidden = !show;
    if (!show) return;
    this.age += dt;
    if (this.age < 1 / 30) return;
    this.age = 0;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth,
      h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    instance.diagram({ ctx, width: w, height: h, aspect });
  }
}
