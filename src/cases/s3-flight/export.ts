import { FLOATS_PER_INSTANCE } from "../../render/curved/instances";
import { type Mat4, multiply } from "../../math/mat4";
import { FLOATS_PER_VERTEX } from "../../render/curved/mesh-data";
import type { Scene } from "./scenes";

/** Triangles closer than this (in 1 + w) to the camera's antipode are dropped: the chart is singular there. */
const ANTIPODE_MARGIN = 0.02;

/**
 * Camera coordinates to gr_raytracer's frame. Its HyperSphere camera at the chart origin looks
 * along +z with image rows running along +y, so we turn half a turn about x:
 * (x, y, z) ↦ (x, −y, −z). A proper rotation, so handedness is kept.
 */
function toChart(x: number, y: number, z: number, w: number): [number, number, number] | null {
  const d = 1 + w;
  if (d < ANTIPODE_MARGIN) return null;
  return [x / d, -y / d, -z / d];
}

/** Whole scene as one Wavefront OBJ in gr_raytracer's north stereographic chart, camera at the origin. */
export function sceneToObj(
  scene: Scene,
  view: Mat4,
): { obj: string; triangles: number; dropped: number } {
  const lines: string[] = [
    "# Manifold Explorer export: S³ scene in the north stereographic chart (units of R).",
  ];
  let base = 1;
  let triangles = 0;
  let dropped = 0;
  for (const object of scene.objects) {
    const { vertices, indices } = object.mesh;
    const nv = vertices.length / FLOATS_PER_VERTEX;
    const ni = object.instances.length / FLOATS_PER_INSTANCE;
    for (let k = 0; k < ni; k++) {
      const model = Float64Array.from(
        object.instances.subarray(k * FLOATS_PER_INSTANCE, k * FLOATS_PER_INSTANCE + 16),
      );
      const m = multiply(view, model);
      const ok: boolean[] = [];
      const chart: number[][] = [];
      for (let v = 0; v < nv; v++) {
        const o = v * FLOATS_PER_VERTEX;
        const p = [0, 1, 2, 3].map(
          (r) =>
            m[r] * vertices[o] +
            m[4 + r] * vertices[o + 1] +
            m[8 + r] * vertices[o + 2] +
            m[12 + r] * vertices[o + 3],
        );
        const u = toChart(p[0], p[1], p[2], p[3]);
        ok.push(u !== null);
        const [a, b, c] = u ?? [0, 0, 0];
        chart.push([a, b, c]);
        lines.push(`v ${a.toPrecision(9)} ${b.toPrecision(9)} ${c.toPrecision(9)}`);
        lines.push(`vt ${vertices[o + 8].toFixed(5)} ${vertices[o + 9].toFixed(5)}`);
      }
      for (let t = 0; t < indices.length; t += 3) {
        const [i0, i1, i2] = [indices[t], indices[t + 1], indices[t + 2]];
        if (!ok[i0] || !ok[i1] || !ok[i2]) {
          dropped++;
          continue;
        }
        // Skip degenerate triangles (sphere poles): gr_raytracer rejects them.
        const [p0, p1, p2] = [chart[i0], chart[i1], chart[i2]];
        const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        const cr = [
          e1[1] * e2[2] - e1[2] * e2[1],
          e1[2] * e2[0] - e1[0] * e2[2],
          e1[0] * e2[1] - e1[1] * e2[0],
        ];
        if (Math.hypot(cr[0], cr[1], cr[2]) < 1e-14) continue;
        const f = [i0, i1, i2].map((i) => `${base + i}/${base + i}`);
        lines.push(`f ${f.join(" ")}`);
        triangles++;
      }
      base += nv;
    }
  }
  return { obj: lines.join("\n") + "\n", triangles, dropped };
}

export interface ExportView {
  readonly fovY: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export function sceneToml(objName: string, view: ExportView): string {
  const fovDeg = ((view.fovY * 180) / Math.PI).toFixed(4);
  return `# Exported from Manifold Explorer (S³ flight). Render with gr_raytracer from its repository root:
#
#   gr_raytracer --width=${view.width} --height=${view.height} --fov=${fovDeg} --max-steps=2000 \\
#     --epsilon=1e-9 --camera-position=0,0,0 --config-file s3-view.toml render --filename=s3-view.png
#
# The camera sits at the chart origin with gr_raytracer's default orientation; the scene was
# moved so that this matches the app's view. Lengths are in units of R (R = ${view.radius} m in the app).
# gr_raytracer maps directions stereographically (angle = 2·atan(r)), the app gnomonically
# (angle = atan(r)): the centres agree, the edges are stretched differently.
celestial_temperature = 0.0

[celestial_texture.BlackBody]
beaming_exponent = 0.0

[geometry_type.HyperSphere]
radius = 1.0

[[objects]]

[objects.TriangleMesh]
path = "${objName}"
temperature = 0.0
flatness_tolerance = 1.0

[objects.TriangleMesh.texture.Checker]
beaming_exponent = 0.0
width = 1.0
height = 1.0
color1 = [230, 200, 120]
color2 = [230, 200, 120]
`;
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function exportForGrRaytracer(scene: Scene, view: Mat4, settings: ExportView): void {
  const { obj, triangles, dropped } = sceneToObj(scene, view);
  console.info(`Export: ${triangles} triangles, ${dropped} dropped near the antipode.`);
  download("s3-view.obj", obj);
  download("s3-view.toml", sceneToml("s3-view.obj", settings));
}
