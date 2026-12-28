// The wave of src/waves/wave.ts and the space round the holes of src/waves/medium.ts, where the equations
// are explained. Lengths and times are in units of the pair's mass at the start.

struct Params {
  eye: vec4f,     // the camera's place, and the time at which the light that it sees now would pass the holes
  right: vec4f,   // the camera's axes; fx
  up: vec4f,      // fy
  back: vec4f,    // angle of a pixel (rad)
  theta: vec4f,   // directions across the wave's way; stretching along theta, h₊
  phi: vec4f,     // the same turned by 45°, h×
  table: vec4f,   // the holes' table: its first time, one over its step, its last row; time is running (1/0)
  quality: vec4f, // step scale, exposure, how far a ray is followed, the camera's own 1/ψ²
  turning: vec4f, // the remnant's spin: J / 2M, core², bending of light on (1/0), colour shifts on (1/0)
  scope: vec4f,   // telescope: middle (NDC), radius (of half the picture's height), tangent of half its field
  scope_right: vec4f, // its axes; how many places of the trail are in use
  scope_up: vec4f,    // length of the scale bar over the radius
  scope_back: vec4f,  // angle of a pixel in it (rad)
  // Earlier moments: the strain, and how much further than now the holes' pull moved the stars (rad).
  trail: array<vec4f, 64>,
};

struct Row {
  place: vec4f, // one hole's x, y and its velocity; the other is opposite
  state: vec4f, // mass left, how far the two have become one
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(2) var<storage, read> rows: array<Row>;

fn row_at(t: f32) -> Row {
  let x = clamp((t - P.table.x) * P.table.y, 0.0, P.table.z);
  let i = u32(min(x, P.table.z - 1.0));
  let f = x - f32(i);
  let a = rows[i];
  let b = rows[i + 1u];
  return Row(mix(a.place, b.place, f), mix(a.state, b.state, f));
}

// By how much a star in direction n is seen shifted while the strain here is h.
fn wave_shift(n: vec3f, h: vec2f) -> vec3f {
  let p = normalize(P.eye.xyz);
  let a = dot(n, P.theta.xyz);
  let b = dot(n, P.phi.xyz);
  let along = h.x * (a * a - b * b) + 2.0 * h.y * a * b;
  let hn = (h.x * a + h.y * b) * P.theta.xyz + (h.y * a - h.x * b) * P.phi.xyz;
  return (n + p) * (along / (2.0 * max(1.0 + dot(p, n), 1e-5))) - 0.5 * hn;
}
