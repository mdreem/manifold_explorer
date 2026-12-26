import { type Mat4, column, multiply } from "../math/mat4";
import type { Space } from "../math/space";
import { FLOATS_PER_INSTANCE, MATERIAL_LIT } from "../render/curved/instances";
import type { CurvedRenderer, DrawItem, GpuMesh, InstanceSet } from "../render/curved/renderer";
import { agentColour } from "./appearance";
import {
  type CharacterPiece,
  type CharacterPose,
  characterPieces,
  coarsePiece,
  partTransforms,
  pieceMesh,
} from "./character";

/** From this far on (m) figures have fewer triangles, in cells this large (m). */
const COARSE = { from: 16, cell: 0.09 } as const;

/** Someone as a simple figure, seen once or once per copy of a closed space. */
export interface SimpleFigure {
  readonly pose: CharacterPose;
  /** Sets the colours of the clothes; the player has none. */
  readonly hue?: number;
  readonly places: readonly { readonly frame: Mat4; readonly brightness?: number }[];
}

interface PieceDraw {
  readonly piece: CharacterPiece;
  readonly far: boolean;
  readonly mesh: GpuMesh;
  readonly instances: InstanceSet;
}

/** Draws people as figures of a few pieces: while the realistic ones load, or instead of them. */
export class SimpleFigures {
  private readonly pieces: readonly PieceDraw[];
  private data = new Float32Array(0);

  /**
   * `coarse`: figures further away get fewer triangles. For that, their frames have to be given
   * in camera coordinates.
   */
  constructor(
    private readonly renderer: CurvedRenderer,
    private readonly space: Space,
    private readonly unit: number,
    private readonly coarse = false,
  ) {
    this.pieces = (coarse ? [false, true] : [false]).flatMap((far) =>
      characterPieces.map((piece) => ({
        piece,
        far,
        mesh: renderer.createMesh(
          pieceMesh(far ? coarsePiece(piece, COARSE.cell) : piece, unit, space),
        ),
        instances: renderer.createInstances(),
      })),
    );
  }

  get items(): readonly DrawItem[] {
    return this.pieces;
  }

  /** Sets who is drawn this frame. */
  set(figures: readonly SimpleFigure[]): void {
    const isFar = (m: Mat4): boolean =>
      this.coarse && this.space.distanceFromOrigin(column(m, 3)) * this.unit >= COARSE.from;
    const seen = figures.map(({ pose, hue, places }) => ({
      parts: partTransforms(pose, this.unit, this.space),
      hue,
      places: places.map((p) => ({ ...p, far: isFar(p.frame) })),
    }));
    const need = FLOATS_PER_INSTANCE * seen.reduce((n, f) => n + f.places.length, 0);
    if (this.data.length < need) this.data = new Float32Array(Math.ceil(1.5 * need));
    for (const { piece, far, instances } of this.pieces) {
      let i = 0;
      for (const f of seen) {
        const [r, g, b] = agentColour(piece, f.hue);
        for (const { frame, brightness = 1, far: distant } of f.places) {
          if (distant !== far) continue;
          const at = i++ * FLOATS_PER_INSTANCE;
          this.data.set(multiply(frame, f.parts[piece.part]), at);
          this.data.set([r * brightness, g * brightness, b * brightness, MATERIAL_LIT], at + 16);
        }
      }
      instances.write(this.data, i);
    }
  }

  dispose(): void {
    for (const p of this.pieces) {
      this.renderer.destroyMesh(p.mesh);
      p.instances.destroy();
    }
  }
}
