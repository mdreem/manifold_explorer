import { identity, multiply } from "../../math/mat4";
import type { ScaledSpace } from "../../math/space";
import { hexToRgb } from "../../render/colour";
import {
  FLOATS_PER_INSTANCE,
  MATERIAL_EMISSIVE,
  MATERIAL_LIT,
} from "../../render/curved/instances";
import type { MeshData } from "../../render/curved/mesh-data";
import { CurvedRenderer, type DrawItem, type Pane } from "../../render/curved/renderer";
import type { CaseContext, Gpu, RenderTarget } from "../../shell/case";
import { splitRects } from "../../shell/split";
import type { View } from "../../shell/split-world";
import { boostOf } from "../observer-boost";
import { CELLS, type Grid, SPACING, layOutGrid } from "./grid";
import { type CurvatureSim, LEASH } from "./sim";

const AXIS_COLOURS = [
  [0.92, 0.33, 0.27],
  [0.36, 0.8, 0.38],
  [0.33, 0.55, 0.96],
] as const;
const CENTRE = [1, 0.82, 0.3, MATERIAL_EMISSIVE] as const;
const BALL = [0.92, 0.92, 0.95, MATERIAL_LIT] as const;
/** From the centre to the farthest corner of the grid (m). */
const CORNER = Math.sqrt(3) * CELLS * SPACING;

/** What a pane has on the graphics card for one grid. */
interface Built {
  readonly key: string;
  readonly grid: Grid;
  readonly balls: DrawItem;
  readonly rods: readonly DrawItem[];
}

/** One picture of the grid in one space. */
class GridPane {
  private readonly renderer: CurvedRenderer;
  private built?: Built;
  private readonly data = new Float32Array((2 * CELLS + 1) ** 3 * FLOATS_PER_INSTANCE);

  constructor(gpu: Gpu) {
    this.renderer = new CurvedRenderer(gpu);
  }

  /** The grid for this space, built when the space or the rods have changed. */
  private build(s: ScaledSpace, thickness: number): Built {
    const key = `${s.space.curvature}|${s.unit}|${thickness}`;
    if (this.built?.key === key) return this.built;
    this.drop();
    const grid = layOutGrid(s, thickness);
    const item = (mesh: MeshData, count: number): DrawItem => ({
      mesh: this.renderer.createMesh(mesh),
      instances: this.renderer.createInstances(count),
    });
    const balls = item(grid.ball, grid.places.length);
    return (this.built = { key, grid, balls, rods: grid.rods.map((m) => item(m, 1)) });
  }

  render(
    sim: CurvatureSim,
    s: ScaledSpace,
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    pane?: Pane,
  ): void {
    const { k } = sim;
    const { space, unit } = s;
    const { grid, balls, rods } = this.build(s, k.thickness);
    const view = space.inverse(sim.frameIn(s));
    // View · place is composed in f64: in H³ the entries grow like cosh(d).
    grid.places.forEach((place, i) => {
      this.data.set(multiply(view, place), i * FLOATS_PER_INSTANCE);
      this.data.set(i === grid.centre ? CENTRE : BALL, i * FLOATS_PER_INSTANCE + 16);
    });
    balls.instances.write(this.data, grid.places.length);
    const one = new Float32Array(FLOATS_PER_INSTANCE);
    one.set(view);
    rods.forEach((rod, axis) => {
      one.set([...AXIS_COLOURS[axis], MATERIAL_LIT], 16);
      rod.instances.write(one, 1);
    });
    this.renderer.render(
      encoder,
      target,
      {
        view: identity(),
        fovY: (k.fov * Math.PI) / 180,
        radius: unit,
        time: sim.time,
        fogColor: hexToRgb(k.fogColor),
        fogDensity: k.fog,
        headlight: 0.85,
        ambient: 0.18,
        antipodal: true,
        boost: boostOf(k),
        curvature: space.curvature,
        maxDistance:
          space.curvature === 1 ? 2 * Math.PI : (CORNER + Math.max(LEASH, sim.distance)) / unit,
      },
      [balls, ...rods],
      pane,
    );
  }

  private drop(): void {
    if (!this.built) return;
    for (const { mesh, instances } of [this.built.balls, ...this.built.rods]) {
      this.renderer.destroyMesh(mesh);
      instances.destroy();
    }
    this.built = undefined;
  }

  dispose(): void {
    this.drop();
    this.renderer.dispose();
  }
}

/** Draws the grid as it looks in each of the simulation's spaces, one pane per space. */
export class CurvatureView implements View<CurvatureSim> {
  private gpu?: Gpu;
  private panes: GridPane[] = [];

  init({ gpu }: CaseContext): void {
    this.gpu = gpu;
  }

  render(sim: CurvatureSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.gpu) return;
    const { spaces } = sim;
    const n = spaces.length;
    while (this.panes.length < n) this.panes.push(new GridPane(this.gpu));
    while (this.panes.length > n) this.panes.pop()!.dispose();
    if (n === 1) {
      this.panes[0].render(sim, spaces[0], encoder, target);
      return;
    }
    // Side by side: columns on a wide screen, rows on a tall one.
    const rects = splitRects(target.width, target.height, n, 2);
    spaces.forEach((s, i) => {
      this.panes[i].render(sim, s, encoder, target, {
        viewport: [...rects[i]],
        load: i > 0,
        store: i < n - 1,
      });
    });
  }

  dispose(): void {
    for (const p of this.panes) p.dispose();
    this.panes = [];
  }
}
