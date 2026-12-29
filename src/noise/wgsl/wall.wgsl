// Sunlight that has come through the noise, as it falls on the wall. A net of parallel rays is followed from the
// sun's side to the wall, and each mesh of the net is drawn where it arrives. As much light goes through a mesh there as
// at the start, so where it has become smaller it is brighter. Where the net folds over, its layers add up. Its folds are
// the caustics.
#include "noise/common"
#include "noise/trace"

// Meshes along each side of the net. As in src/noise/wall.ts.
const NET = 1024u;

@group(0) @binding(1) var<storage, read_write> landed: array<vec4f>;

@compute @workgroup_size(8, 8)
fn follow_cs(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy > vec2u(NET))) {
    return;
  }
  let size = P.behind.z;
  let from_ = (2.0 * vec2f(id.xy) / f32(NET) - 1.0) * size;
  let way = vec3f(0.0, 1.0, 0.0);
  var ray = Ray(vec3f(from_.x, -BALL - 1.0, from_.y), way, true);
  let span = crossing(ray.at, way);
  if (span.y > 0.0 && P.strength.w > 0.5) {
    ray = through(ray.at + span.x * way, way, 1000);
  }
  // Light that turns away from the wall never gets there.
  let hits = ray.out && ray.way.y > 0.02;
  let to = ray.at + ray.way * (P.behind.y - ray.at.y) / select(1.0, ray.way.y, hits);
  landed[id.y * (NET + 1u) + id.x] = vec4f(to.xz / size, select(0.0, 1.0, hits), 0.0);
}

@group(0) @binding(2) var<storage, read> net: array<vec4f>;

struct Mesh {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(flat) light: f32,
};

@vertex
fn wall_vs(@builtin(vertex_index) i: u32) -> Mesh {
  let mesh = i / 6u;
  let lower = (i % 6u) / 3u;
  let start = vec2u(mesh % NET, mesh / NET);
  var corner: array<vec2f, 3>;
  var whole = 1.0;
  for (var n = 0u; n < 3u; n++) {
    // Two triangles: 00 10 01 and 11 01 10.
    let o = vec2u(select(0u, 1u, n == 1u), select(0u, 1u, n == 2u));
    let c = start + select(o, 1u - o, lower == 1u);
    let p = net[c.y * (NET + 1u) + c.x];
    corner[n] = p.xy;
    whole *= p.z;
  }
  let a = corner[1] - corner[0];
  let b = corner[2] - corner[0];
  let area = abs(a.x * b.y - a.y * b.x);
  let before = 4.0 / f32(NET * NET);
  var o: Mesh;
  // A mesh that lost a corner is left out.
  o.clip = vec4f(select(vec2f(9.0), corner[i % 3u], whole > 0.5), 0.0, 1.0);
  // Smaller than this a mesh falls between the points of the map. On average it still gives the right light.
  o.light = min(before / max(area, 1e-12), 60.0);
  return o;
}

@fragment
fn wall_fs(in: Mesh) -> @location(0) vec4f {
  return vec4f(in.light);
}
