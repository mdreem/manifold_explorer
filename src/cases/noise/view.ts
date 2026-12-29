import { Fog } from "../../noise/fog";
import { TileTexture, WallLight } from "../../noise/gpu";
import { PARAMS_LENGTH } from "../../noise/params";
import { viewShader } from "../../noise/shaders";
import type { Goal } from "../../render/pace";
import { PlanetMaps } from "../../render/planet-maps";
import { SparseRayPass } from "../../render/sparse-ray-pass";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { NoiseMap } from "./diagram";
import { lightKey, lightStep, writeUniforms } from "./scene";
import type { NoiseSim } from "./sim";

/** What "While moving" stands for. A screen shows 60 or 120 pictures a second, one every 16.7 or 8.3 ms. */
const GOALS: Record<NoiseSim["k"]["moving"], Goal | undefined> = {
  sharp: { budget: 13, coarsest: 2 },
  fluid: { budget: 7, coarsest: 3 },
  full: undefined,
};

/** What the view has on the graphics card besides the pass. */
interface Stage {
  readonly tile: TileTexture;
  readonly wall: WallLight;
  readonly fog: Fog;
  readonly planet: PlanetMaps;
}

/** Draws what the camera sees. */
export class NoiseView implements View<NoiseSim> {
  private stage?: Stage;
  private readonly map = new NoiseMap();
  private readonly pass = new SparseRayPass("noise", viewShader, PARAMS_LENGTH, {
    tracing: [10, 11],
    colouring: [12, 13, 14],
    bound: () => {
      const { tile, wall, planet } = this.stage!;
      const [sampler, ground] = planet.entries().map((e) => e.resource);
      return { 10: tile.view, 11: tile.sampler, 12: sampler, 13: ground, 14: wall.view };
    },
  });

  async init(context: CaseContext): Promise<void> {
    const { device } = context.gpu;
    await this.pass.init(context);
    const tile = new TileTexture(device);
    try {
      const [wall, fog] = await Promise.all([
        WallLight.create(device, tile),
        Fog.create(device, tile, context.gpu.format),
      ]);
      this.stage = { tile, wall, fog, planet: new PlanetMaps(device, () => this.pass.renew()) };
    } catch (e) {
      tile.dispose();
      throw e;
    }
  }

  render(sim: NoiseSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { wall, fog, planet } = this.stage;
    const { width, height } = target;
    if (sim.k.behind === "planet") planet.load();
    if (sim.k.behind === "wall")
      wall.update(encoder, lightKey(sim.k), (d) =>
        writeUniforms(d, sim, width, height, { step: lightStep(sim.k) }),
      );
    const how = { edges: sim.k.smooth, moving: GOALS[sim.k.moving], anew: sim.k.anew };
    this.pass.render(encoder, target, how, (d, level) =>
      writeUniforms(d, sim, width, height, { level }),
    );
    if (sim.k.lumps)
      fog.render(encoder, { view: target.resolveView, width, height }, (d) =>
        writeUniforms(d, sim, width, height),
      );
  }

  diagram(sim: NoiseSim, d: DiagramContext): void {
    this.map.draw(d, sim);
  }

  dispose(): void {
    this.pass.dispose();
    this.stage?.tile.dispose();
    this.stage?.wall.dispose();
    this.stage?.fog.dispose();
    this.stage?.planet.dispose();
  }
}
