// The entry points of src/render/sparse-ray-pass.ts, in the order in which they run.
//
// The world that includes this has its uniforms in `P`, with these two among them:
//   proj: vec4f    fx, fy and the angle of a pixel (rad)
//   more: vec4f    the picture's width and height in pixels, a ray of its own for every pixel (1/0),
//                  how coarse it may be (sparse/coarse)
// It also has a vertex shader `vs` with its output `VsOut`, and
//   trace_ray(ndc) -> vec4f                 follows the ray through a point of the screen. In w is a whole number
//                                           for what it ends on, and before that a unit vector for where on it.
//   LOST                                    that number for a ray that was given up
//   has_direction(what) -> bool             whether there is such a vector, or nothing more to tell
//   aim(ndc) -> vec3f, frequency_of(aim)    the ray's start, and the light's frequency there
//   colour(ray, prints, frequency) -> vec3f

// The middle of a pixel of the picture, which may lie outside it, on the screen from -1 to 1.
fn middle_of(at: vec2i) -> vec2f {
  let size = P.more.xy;
  return ((vec2f(at) + 0.5) / size * 2.0 - 1.0) * vec2f(1.0, -1.0);
}

#include "sparse/fill"
#include "sparse/edges"
#include "sparse/coarse"

@fragment
fn sparse_fs(in: VsOut) -> @location(0) vec4f {
  return trace_ray(middle_of((vec2i(in.clip.xy) - 1) * SPARSE));
}

// Only for the levels that borrow rays from pixels beside them.
@fragment
fn some_fs(in: VsOut) -> @location(0) vec4f {
  let at = chosen(vec2i(in.clip.xy));
  let guess = filled(at);
  if (guess.sure) {
    return guess.ray;
  }
  return trace_ray(middle_of(at));
}

@fragment
fn fill_fs(in: VsOut) -> @location(0) vec4f {
  let at = vec2i(in.clip.xy);
  if (P.more.z < 0.5) {
    let guess = filled(at);
    if (guess.sure) {
      return guess.ray;
    }
    if (level() > 0) {
      return borrowed(at);
    }
  }
  return trace_ray(middle_of(at));
}

struct Count {
  groups: atomic<u32>,
  one: u32,
  another: u32,
  pixels: atomic<u32>,
};

@group(0) @binding(4) var<storage, read_write> list: array<u32>;
@group(0) @binding(5) var<storage, read_write> count: Count;
// The colours of the pixels at edges. Alpha is 0 where there is none.
@group(0) @binding(6) var fine: texture_storage_2d<rgba16float, write>;

const GROUP = 64u;

@compute @workgroup_size(8, 8)
fn list_cs(@builtin(global_invocation_id) id: vec3u) {
  let at = vec2i(id.xy);
  if (any(id.xy >= textureDimensions(rays))) {
    return;
  }
  // Until the next step has its colour.
  textureStore(fine, at, vec4f(0.0));
  if (!is_edge(at, textureLoad(rays, at, 0))) {
    return;
  }
  let n = atomicAdd(&count.pixels, 1u);
  // With more edges than there is room for, the rest keep their single ray.
  if (n >= arrayLength(&list)) {
    return;
  }
  list[n] = id.x | (id.y << 16u);
  if (n % GROUP == 0u) {
    atomicAdd(&count.groups, 1u);
  }
}

@group(0) @binding(7) var<storage, read> listed: array<u32>;
@group(0) @binding(8) var<storage, read> counted: array<u32, 4>;

@compute @workgroup_size(GROUP)
fn edges_cs(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(counted[3], arrayLength(&listed))) {
    return;
  }
  let at = vec2i(vec2u(listed[id.x] & 0xffffu, listed[id.x] >> 16u));
  textureStore(fine, at, vec4f(several(middle_of(at), textureLoad(rays, at, 0)), 1.0));
}

@group(0) @binding(9) var smooth_edges: texture_2d<f32>;
// Whether they are to be used.
override SMOOTH = false;

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let at = vec2i(in.clip.xy);
  let ray = textureLoad(rays, at, 0);
  let frequency = frequency_of(aim(middle_of(at)));
  // Taken here, where every pixel passes.
  var prints = footprint(ray.xyz, ray.w, P.proj.z / frequency);
  if (level() > 0) {
    prints = mat2x3f(spread(at, ray, prints[0], vec2i(1, 0)), spread(at, ray, prints[1], vec2i(0, 1)));
  }
  var c = vec4f(0.0);
  if (SMOOTH) {
    c = textureLoad(smooth_edges, at, 0);
  }
  if (c.a == 0.0) {
    c = vec4f(colour(ray, prints, frequency), 1.0);
  }
  return vec4f(pow(c.rgb, vec3f(1.0 / 2.2)), 1.0);
}
