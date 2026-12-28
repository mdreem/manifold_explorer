// Light past the holes, followed back in time: src/waves/medium.ts with the gradients worked out.

const MAX_STEPS = 220;
// Light this slow, against far away, is on its way into a hole.
const DARK = 0.03;
const SHELL_FROM = 10.0;

struct Seen {
  origin: vec3f,    // where the light came from; zero: from a hole
  frequency: f32, // at the camera, over what it was far away
};

struct Ray {
  x: vec3f,
  q: vec3f, // points back along the ray; as long as ω n
};

// Schwarzschild's r* for an isotropic radius.
fn delay(rho: f32) -> f32 {
  let w = 1.0 + 0.5 / rho;
  let r = rho * w * w;
  return select(0.0, r + 2.0 * log(max(0.5 * r - 1.0, 1e-3)), r > 2.6);
}

struct Change {
  ray: Ray,
  slow: f32,  // 1/n
};

fn change(y: Ray, hole: Row) -> Change {
  let at = vec3f(hole.place.xy, 0.0);
  let v = vec3f(hole.place.zw, 0.0);
  let da = y.x - at;
  let db = y.x + at;
  let ra = 1.0 / dot(da, da);
  let rb = 1.0 / dot(db, db);
  let m = 0.25 * hole.state.x;
  let a = m * sqrt(ra);
  let b = m * sqrt(rb);
  let u = a + b;
  let ga = -a * ra * da;
  let gb = -b * rb * db;
  let w = 1.0 / (1.0 + u);
  let w3 = w * w * w;
  let c = max(1.0 - u, 0.0) * w3;
  let gc = (2.0 * u - 4.0) * w3 * w * (ga + gb);

  let share = (a - b) / u;
  let turn = hole.state.y * P.turning.x / (dot(y.x, y.x) + P.turning.y);
  let swirl = turn * vec3f(-y.x.y, y.x.x, 0.0);
  let flow = share * v + swirl;
  let vq = dot(v, y.q);
  let sq = dot(swirl, y.q);
  let carried = share * vq + sq;
  let gf = vq * 2.0 * (b * ga - a * gb) / (u * u)
    + turn * vec3f(y.q.y, -y.q.x, 0.0)
    - (2.0 * sq / (dot(y.x, y.x) + P.turning.y)) * y.x;

  let size = length(y.q);
  let drag = 1.0 - c * c;
  let dx = y.q * (c / size) - drag * flow;
  let dq = drag * gf - (size + 2.0 * c * carried) * gc;
  return Change(Ray(dx, dq), c);
}

fn ahead(y: Ray, k: Ray, h: f32) -> Ray {
  return Ray(y.x + h * k.x, y.q + h * k.q);
}

// The holes at time t, with the mass that is felt here.
fn holes_at(t: f32, mass: f32) -> Row {
  var r = row_at(t);
  r.state.x = mass;
  return r;
}

// Where light that arrives from direction d came from.
fn trace(d: vec3f) -> Seen {
  if (P.turning.z < 0.5) {
    return Seen(d, 1.0);
  }
  var y = Ray(P.eye.xyz, d);
  var t = P.eye.w;
  var mass = row_at(t - delay(length(y.x))).state.x;
  for (var i = 0; i < MAX_STEPS; i++) {
    let r = length(y.x);
    // The mass that light feels falls when the wave that carries it away has passed. In that shell light
    // turns a little (`kink` in medium.ts).
    let felt = row_at(t - delay(r)).state.x;
    let along = dot(y.x, y.q) / dot(y.q, y.q);
    y.q -= (felt - mass) * length(y.q) / (r * max(r, SHELL_FROM)) * (y.x - along * y.q);
    mass = felt;
    let hole = holes_at(t, mass);
    let k1 = change(y, hole);
    if (k1.slow < DARK) {
      return Seen(vec3f(0.0), 0.0);
    }
    let size = length(y.q);
    let cosine = dot(y.x, y.q) / (r * size);
    if (r > P.quality.z && cosine > 0.0) {
      // The rest of the way in one go: a weak field bends by 2M (1 − cos) / b.
      let way = y.q / size;
      let off = y.x - r * cosine * way;
      let start = way - off * (2.0 * mass / (r * r * (1.0 + cosine)));
      return Seen(normalize(start), P.quality.w / (size * k1.slow));
    }
    let at = vec3f(hole.place.xy, 0.0);
    let near = min(distance(y.x, at), distance(y.x, -at));
    let h = P.quality.x * near / max(k1.slow, 0.05);
    let then = t - h * P.table.w;
    let half = holes_at(0.5 * (t + then), mass);
    let k2 = change(ahead(y, k1.ray, 0.5 * h), half).ray;
    let k3 = change(ahead(y, k2, 0.5 * h), half).ray;
    let k4 = change(ahead(y, k3, h), holes_at(then, mass)).ray;
    y = Ray(
      y.x + (h / 6.0) * (k1.ray.x + 2.0 * k2.x + 2.0 * k3.x + k4.x),
      y.q + (h / 6.0) * (k1.ray.q + 2.0 * k2.q + 2.0 * k3.q + k4.q),
    );
    t = then;
  }
  return Seen(vec3f(0.0), 0.0);
}
