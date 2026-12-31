import { RayPass } from "../../render/ray-pass";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { PARAMS_LENGTH } from "../../warp/params";
import { arrivalShader, viewShader } from "../../warp/shaders";
import { drawWarpDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { WarpSim } from "./sim";

/** Draws what the camera sees, one ray per pixel. */
export class WarpView implements View<WarpSim> {
  private readonly pass = new RayPass("warp", viewShader, PARAMS_LENGTH);

  private readonly arrival = new RayPass("warp arrival", arrivalShader, PARAMS_LENGTH);

  async init(context: CaseContext): Promise<void> {
    await Promise.all([this.pass.init(context), this.arrival.init(context)]);
  }

  render(sim: WarpSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    const pass = sim.k.seat === "ahead" ? this.arrival : this.pass;
    pass.render(encoder, target, (d) => writeUniforms(d, sim, target.width, target.height));
  }

  diagram(sim: WarpSim, d: DiagramContext): void {
    drawWarpDiagram(d, sim);
  }

  dispose(): void {
    this.pass.dispose();
    this.arrival.dispose();
  }
}
