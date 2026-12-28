// Where a straight piece of a ray meets a person made by src/people/traced.ts. The shader that includes
// this declares `people: array<vec4u>`, all of them one after another.

struct PersonHit {
  s: f32,        // how far along the piece, 0 to 1, or 2 for a miss
  uv: vec2f,
  normal: vec3f,
};

// The box's nearest and furthest place along o + s d.
fn through_box(low: vec3f, high: vec3f, o: vec3f, inv: vec3f) -> vec2f {
  let a = (low - o) * inv;
  let b = (high - o) * inv;
  let near = min(a, b);
  let far = max(a, b);
  return vec2f(max(max(near.x, near.y), near.z), min(min(far.x, far.y), far.z));
}

// The piece from a to b, in metres right, up and back of the feet. `start` is where the person begins, in
// words, and `walk` and `idle` are places in their clips (frames ≥ 0). `standing` picks the second.
fn meet_person(start: u32, frame: f32, standing: bool, a: vec3f, b: vec3f) -> PersonHit {
  var best = PersonHit(2.0, vec2f(0.0), vec3f(0.0, 1.0, 0.0));
  let first = start / 4u;
  let head = people[first];
  let more = people[first + 1u];
  let f = u32(max(frame, 0.0));
  let pose = select(f % max(more.y, 1u), more.y + f % max(more.z, 1u), standing);
  let triangles = first + head.x / 4u;
  let vertices = first + head.y / 4u + pose * head.w * 2u;
  let boxes = first + head.z / 4u + pose * more.x * 2u;

  let d = b - a;
  let inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  var stack: array<u32, 24>;
  var top = 0;
  var box = 0u;
  var corner = vec3u(0u);
  var at = vec2f(0.0);
  for (var i = 0; i < 400; i++) {
    let low = people[boxes + 2u * box];
    let high = people[boxes + 2u * box + 1u];
    let s = through_box(bitcast<vec3f>(low.xyz), bitcast<vec3f>(high.xyz), a, inv);
    var next = false;
    if (s.y >= max(s.x, 0.0) && s.x < min(best.s, 1.0)) {
      if (high.w == 0u) {
        stack[top] = low.w;
        top++;
        box += 1u;
        next = true;
      } else {
        for (var t = low.w; t < low.w + high.w; t++) {
          let c = people[triangles + t].xyz;
          let p0 = bitcast<vec3f>(people[vertices + 2u * c.x].xyz);
          let e1 = bitcast<vec3f>(people[vertices + 2u * c.y].xyz) - p0;
          let e2 = bitcast<vec3f>(people[vertices + 2u * c.z].xyz) - p0;
          // Möller and Trumbore's test.
          let h = cross(d, e2);
          let det = dot(e1, h);
          if (abs(det) < 1e-12) {
            continue;
          }
          let o = a - p0;
          let u = dot(o, h) / det;
          let q = cross(o, e1);
          let v = dot(d, q) / det;
          let along = dot(e2, q) / det;
          if (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && along >= 0.0 && along < min(best.s, 1.0)) {
            best.s = along;
            corner = c;
            at = vec2f(u, v);
          }
        }
      }
    }
    if (!next) {
      if (top == 0) {
        break;
      }
      top--;
      box = stack[top];
    }
  }
  if (best.s <= 1.0) {
    let w = vec3f(1.0 - at.x - at.y, at.x, at.y);
    for (var k = 0u; k < 3u; k++) {
      let v = vertices + 2u * corner[k];
      best.uv += w[k] * unpack2x16unorm(people[v].w);
    }
    let n = w.x * bitcast<vec3f>(people[vertices + 2u * corner.x + 1u].xyz)
      + w.y * bitcast<vec3f>(people[vertices + 2u * corner.y + 1u].xyz)
      + w.z * bitcast<vec3f>(people[vertices + 2u * corner.z + 1u].xyz);
    best.normal = normalize(n);
    // Clothes are thin: both sides count.
    if (dot(best.normal, d) > 0.0) {
      best.normal = -best.normal;
    }
  }
  return best;
}
