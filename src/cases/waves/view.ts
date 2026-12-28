import { RayPass } from "../../render/ray-pass";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { holesTable } from "../../waves/medium";
import { PARAMS_LENGTH } from "../../waves/params";
import { viewShader } from "../../waves/shaders";
import { drawWaveDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { WaveSim } from "./sim";

/** Draws what the camera sees: one ray per pixel, followed in the fragment shader. */
export class WaveView implements View<WaveSim> {
  private readonly pass = new RayPass("waves", viewShader, PARAMS_LENGTH, () => [holesTable()]);

  init(context: CaseContext): Promise<void> {
    return this.pass.init(context);
  }

  render(sim: WaveSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    this.pass.render(encoder, target, (d) => writeUniforms(d, sim, target.width, target.height));
  }

  diagram(sim: WaveSim, d: DiagramContext): void {
    drawWaveDiagram(d, sim);
  }

  dispose(): void {
    this.pass.dispose();
  }
}
