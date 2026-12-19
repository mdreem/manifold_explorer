/** Frame-rate overlay: average fps and frame time over half-second windows. */
export class FpsOverlay {
  private frames = 0;
  private elapsed = 0;
  private worst = 0;

  constructor(private readonly el: HTMLElement) {}

  tick(dt: number, extra = ""): void {
    this.frames++;
    this.elapsed += dt;
    this.worst = Math.max(this.worst, dt);
    if (this.elapsed < 0.5) return;
    const fps = this.frames / this.elapsed;
    const ms = (1000 * this.elapsed) / this.frames;
    this.el.textContent = `${fps.toFixed(0)} fps · ${ms.toFixed(1)} ms (worst ${(1000 * this.worst).toFixed(1)})${extra ? " · " + extra : ""}`;
    this.frames = 0;
    this.elapsed = 0;
    this.worst = 0;
  }
}
