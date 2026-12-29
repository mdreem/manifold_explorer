import { RayPass } from "../../render/ray-pass";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { PARAMS_LENGTH } from "../../pair/params";
import { viewShader } from "../../pair/shaders";
import { drawPairDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { PairSim } from "./sim";

/** Draws what the camera sees, one ray per pixel. */
export class PairView implements View<PairSim> {
  private readonly pass = new RayPass("pair", viewShader, PARAMS_LENGTH, undefined, true);

  init(context: CaseContext): Promise<void> {
    return this.pass.init(context);
  }

  render(sim: PairSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    this.pass.render(encoder, target, (d) => writeUniforms(d, sim, target.width, target.height));
  }

  diagram(sim: PairSim, d: DiagramContext): void {
    drawPairDiagram(d, sim);
  }

  dispose(): void {
    this.pass.dispose();
  }
}
