import type { Surface } from "../../ground/frame-ground";
import type { Shadow, Terrain } from "../../ground/terrain";
import type { Mat4 } from "../../math/mat4";
import type { Sight } from "../../math/sight";
import type { Space } from "../../math/space";
import type { Vec4 } from "../../math/vec4";
import type { MeshData } from "../../render/curved/mesh-data";
import type { Planted } from "../../scenery/look";
import type { KnobDef } from "../../shell/case";
import type { WalkingKnobs } from "./knobs";

/** Things placed once per fundamental domain and drawn in every copy. */
export interface Prop {
  readonly mesh: MeshData;
  readonly models: readonly Mat4[];
  readonly colours: readonly (readonly number[])[];
  readonly material: number;
  /** Stands in for a planted thing: not drawn where the realistic scenery is. */
  readonly simple?: boolean;
  /**
   * Drawn only where it is at least `from` and less than `to` from the camera, by the size
   * of |xyz| (metres in flat space).
   */
  readonly range?: { readonly from: number; readonly to: number };
}

/** A copy of the domain in camera coordinates. */
export interface PlacedCopy {
  readonly m: Mat4;
  readonly brightness: number;
}

/** What a ground world needs from its case: geometry, copies to draw, props, light. */
export interface WorldSetup {
  readonly surface: Surface;
  /** Metres per unit of the space. */
  readonly unit: number;
  /** The copies to draw for a camera that sees `sight.view`, as view · g, with their brightness. */
  copies(sight: Omit<Sight, "distance">): readonly PlacedCopy[];
  readonly props: readonly Prop[];
  /** The bumpy ground, unless the smooth one is among the props. */
  readonly terrain?: Terrain;
  /** What darkens that ground. */
  readonly shadows: readonly Shadow[];
  /** Trees and houses, placed like the props. */
  readonly planted: readonly Planted[];
  readonly lamp?: { position: Vec4; colour: readonly [number, number, number] };
  /** Geodesic distance (units) of the far plane for someone on the ground; see farPlane(). */
  readonly maxDistance: number;
  /** Light lost per unit of distance, and the distance at which all has faded into the fog. */
  readonly dimming?: number;
  readonly endDistance?: number;
  /** Height (units) past which a body is wrapped through the domain's top or bottom. */
  readonly wrapHeight: number;
  /** Flat coordinates of a point on the ground, for the diagram, and the domain's side. */
  coords(p: Vec4): [number, number];
  readonly size: number;
  readonly diagramTitle: string;
  /** Draws on the map of the domain, below the people; `toScreen` takes flat coordinates. */
  readonly drawMap?: (
    ctx: CanvasRenderingContext2D,
    toScreen: (c: [number, number]) => [number, number],
  ) => void;
  /** The player's frame at the start (on the ground), and the pitch of the camera there. */
  readonly start: Mat4;
  readonly startPitch?: number;
}

/** What a view has to know of a ground before it knows the settings. */
export interface GroundLook {
  /** The curvature K of the space. */
  readonly curvature: Space["curvature"];
  /** How far houses reach into the ground (m), if not the usual depth. */
  readonly footing?: number;
}

/** A ground in E³ or H³, closed up by a lattice, as its knobs K describe it. */
export interface GroundWorld<K extends WalkingKnobs> extends GroundLook {
  readonly knobs: readonly KnobDef[];
  /** What the knobs are set to at first. */
  readonly defaults: K;
  /** The knobs that shape the world. When one changes, the world is made anew. */
  readonly shapedBy: readonly (keyof K)[];
  setup(k: K): WorldSetup;
}
