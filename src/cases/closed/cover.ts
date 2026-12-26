import { type Mat4, identity, multiply, transformVec } from "../../math/mat4";
import type { LightBoost } from "../../math/boost";
import type { Space } from "../../math/space";
import { vec4 } from "../../math/vec4";
import { type Copy, type Quotient, copies } from "./quotients";

/** What a camera sees: everything within `distance` (model units) inside its field of view. */
export interface Sight {
  /** World to camera. */
  readonly view: Mat4;
  readonly distance: number;
  /** Vertical field of view in radians, and width over height. */
  readonly fovY: number;
  readonly aspect: number;
  /** The motion of an observer flying past the camera, who sees more of what is behind it. */
  readonly boost?: LightBoost;
}

/** Radius ↦ size of |xyz| of a point that far from the camera: d in E³, sinh d in H³. */
function sizeAt(space: Space, d: number): number {
  return space.curvature < 0 ? Math.sinh(d) : d;
}

/**
 * Whether a ball of this radius around a point given in camera coordinates may be in sight, in E³
 * or H³. The planes bounding the view pass through the camera, so in both models they are
 * n · xyz = 0, and n · xyz is the distance d from the plane in E³ and sinh d in H³.
 *
 * A moving observer sees the ball elsewhere and in another size, but still as a round disc, since
 * aberration maps circles on the sky to circles. The disc round the unit vector n with half-angle
 * α, sin α = side / |v|, is the 4-vector (cos α, n), perpendicular to the light along its edge, and
 * it transforms like that light. Multiplied by |v| this gives v' = v + u (u·v / (γ + 1) + √(v² −
 * side²)), and the disc lies outside a plane with the unit normal m when m · v' > side: the test
 * at rest, for a point that has been moved.
 */
export function sightTest(
  space: Space,
  sight: Omit<Sight, "view">,
  radius: number,
): (x: number, y: number, z: number) => boolean {
  const v = sight.fovY / 2;
  const h = Math.atan(Math.tan(v) * sight.aspect);
  const [ch, sh, cv, sv] = [Math.cos(h), Math.sin(h), Math.cos(v), Math.sin(v)];
  const far = (sizeAt(space, sight.distance + radius) + 1e-9) ** 2;
  const side = sizeAt(space, radius) + 1e-9;
  const inFrame = (x: number, y: number, z: number): boolean =>
    Math.abs(x) * ch + z * sh <= side && Math.abs(y) * cv + z * sv <= side;
  if (!sight.boost) return (x, y, z) => x * x + y * y + z * z <= far && inFrame(x, y, z);
  const {
    u: [ux, uy, uz],
    gamma,
  } = sight.boost;
  return (x, y, z) => {
    const rr = x * x + y * y + z * z;
    if (rr > far) return false;
    // The camera is inside the ball.
    if (rr <= side * side) return true;
    const along = ux * x + uy * y + uz * z;
    const edge = Math.sqrt(rr - side * side);
    // Seen so large that it covers more than half of the sky.
    if (gamma * edge + along <= 0) return true;
    const s = along / (gamma + 1) + edge;
    return inFrame(x + s * ux, y + s * uy, z + s * uz);
  };
}

interface Cell {
  readonly g: Mat4;
  /** The cells beyond each face, found when first needed. */
  readonly next: (Cell | undefined)[];
  /** The last walk that came here. */
  visit: number;
}

/** Cells to remember before starting afresh. */
const MAX_CELLS = 60_000;

const ORIGIN = vec4(0, 0, 0, 1);

/**
 * The copies of the domain that a camera sees. What is drawn depends only on where the camera is
 * in the cover, not on which cell counts as the first one, so nothing changes when the camera
 * is carried through a glued wall.
 *
 * The cells form a graph, neighbours sharing a face (the Cayley graph of the group), built as the
 * camera needs it. A walk from the camera's cell finds every centre in sight without leaving a
 * slightly wider sight: on the straight line from a centre to the camera, each point is nearest
 * to the centre of its own cell (they are Dirichlet domains), so the cells the line crosses
 * have centres no farther from the camera, and within a circumradius of the line.
 */
export class Cover {
  private readonly cells = new Map<string, Cell>();
  private visits = 0;
  private readonly all?: readonly Copy[];
  /** Walls a straight line crosses per model unit of its length, on average. */
  readonly wallsPerUnit: number;

  constructor(private readonly q: Quotient) {
    const { space } = q;
    const finite = q.order !== undefined;
    const sample = copies(q, finite ? Infinity : 2.5 * q.circumradius);
    if (finite) this.all = sample;
    let walls = 0,
      length = 0;
    for (const c of sample) {
      walls += c.walls;
      length += space.distanceFromOrigin(transformVec(c.g, ORIGIN));
    }
    this.wallsPerUnit = length > 0 ? walls / length : 0;
  }

  private cell(g: Mat4): Cell {
    // No element but 1 fixes the centre of the domain, so the centre names the cell.
    const key = `${Math.round(g[12] * 1e4)},${Math.round(g[13] * 1e4)},${Math.round(g[14] * 1e4)}`;
    let c = this.cells.get(key);
    if (!c) {
      c = { g, next: new Array<Cell | undefined>(this.q.faces.length), visit: 0 };
      this.cells.set(key, c);
    }
    return c;
  }

  private beyond(c: Cell, face: number): Cell {
    // Beyond the face lies g·P⁻¹·D, and P⁻¹ is the pairing of the face it is glued to.
    return (c.next[face] ??= this.cell(
      multiply(c.g, this.q.space.inverse(this.q.faces[face].pairing)),
    ));
  }

  /**
   * The copies with something within `radius` of their centre in sight, as view · g. In S³ it is
   * all of them: the group is finite and light comes round from everywhere.
   */
  inSight(sight: Sight, radius: number): Mat4[] {
    const { view } = sight;
    if (this.all) return this.all.map((c) => multiply(view, c.g));
    if (this.cells.size > MAX_CELLS) this.cells.clear();
    const { faces, circumradius, space } = this.q;
    const drawn = sightTest(space, sight, radius);
    // As far as `drawn`, but wider to the sides by a circumradius.
    const walked = sightTest(
      space,
      { ...sight, distance: sight.distance - circumradius },
      radius + circumradius,
    );
    // The cell's centre in camera coordinates: view · g · origin.
    const at = ({ g }: Cell, r: number): number =>
      view[r] * g[12] + view[r + 4] * g[13] + view[r + 8] * g[14] + view[r + 12] * g[15];
    const size = (c: Cell): number => Math.hypot(at(c, 0), at(c, 1), at(c, 2));

    // The camera's own cell: downhill from the first to the one with the nearest centre.
    let home = this.cell(identity());
    for (let best = size(home), f = 0; f < faces.length; f++) {
      const n = this.beyond(home, f);
      const s = size(n);
      if (s < best - 1e-9) {
        home = n;
        best = s;
        f = -1;
      }
    }

    const visit = ++this.visits;
    home.visit = visit;
    const queue = [home];
    const out: Mat4[] = [];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i];
      if (drawn(at(c, 0), at(c, 1), at(c, 2))) out.push(multiply(view, c.g));
      for (let f = 0; f < faces.length; f++) {
        const n = this.beyond(c, f);
        if (n.visit === visit) continue;
        n.visit = visit;
        if (walked(at(n, 0), at(n, 1), at(n, 2))) queue.push(n);
      }
    }
    return out;
  }
}
