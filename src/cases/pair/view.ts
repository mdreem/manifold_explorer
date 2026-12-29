import { type Edges, SparseRayPass } from "../../render/sparse-ray-pass";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { PARAMS_LENGTH } from "../../pair/params";
import { viewShader } from "../../pair/shaders";
import { drawPairDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { PairSim } from "./sim";

const EDGES: Record<PairSim["k"]["smooth"], Edges> = {
  "0": "never",
  still: "still",
  always: "always",
};

/** Draws what the camera sees. */
export class PairView implements View<PairSim> {
  private readonly pass = new SparseRayPass("pair", viewShader, PARAMS_LENGTH);

  init(context: CaseContext): Promise<void> {
    return this.pass.init(context);
  }

  render(sim: PairSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    this.pass.render(encoder, target, { edges: EDGES[sim.k.smooth] }, (d, width, height) =>
      writeUniforms(d, sim, width, height),
    );
  }

  diagram(sim: PairSim, d: DiagramContext): void {
    drawPairDiagram(d, sim);
  }

  dispose(): void {
    this.pass.dispose();
  }
}
