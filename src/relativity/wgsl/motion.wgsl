// Things that move evenly at the velocity v (units of c, camera axes), and may move in themselves:
// swing their legs, turn their wheels. An observer sees every point of them where it was when its
// light set out; see src/relativity/worldline.ts.
//
// All of it is worked out on board, in the frame in which the thing as a whole is at rest: there it
// has its own full length, and its clock τ (metres of light travel, 0 when the light that shows the
// thing's origin set out) runs its machinery. Going back to the city's frame then contracts it,
// and shows its front and its back at different times.

// What of this is to be shown; without it, motion is as people used to think of it.
struct Laws {
  delay: bool,       // light takes its time; else everything is seen where it is now
  contraction: bool, // what moves is shorter; else it is as long as at rest
};

struct Aboard {
  v: vec3f,
  gamma: f32,
  how: Laws,
  // Where the camera is when it takes the picture, seen from the thing's origin.
  camera: vec3f,
};

// The camera's place for a thing whose origin was at o when the light that shows it set out. That
// light needed as long as it is far, on board too, so the time of the picture is |camera|.
// Without the delay, o is where the thing is now, and `camera` still gives the way its light goes.
fn aboard(o: vec3f, v: vec3f, how: Laws) -> Aboard {
  let g = 1.0 / sqrt(1.0 - dot(v, v));
  return Aboard(v, g, how, -o - v * (g * g / (g + 1.0) * dot(v, o) + g * length(o)));
}

// Where a point x of the thing as it was built is on board. If it is not to be contracted, it is
// made longer there by as much as that will shorten it.
fn as_built(a: Aboard, x: vec3f) -> vec3f {
  if (a.how.contraction) {
    return x;
  }
  return x + a.v * (a.gamma * a.gamma / (a.gamma + 1.0) * dot(a.v, x));
}

// A direction or place seen on board, at the time τ there, in the city's frame.
fn ashore(a: Aboard, x: vec3f, tau: f32) -> vec3f {
  return x + a.v * (a.gamma * a.gamma / (a.gamma + 1.0) * dot(a.v, x) + a.gamma * tau);
}

// When the light of a point x on board has to set out to be in the picture. Written so that far
// things do not lose their small differences to rounding.
// Without the delay it is the time on board that is now in the city.
fn sets_out(a: Aboard, x: vec3f) -> f32 {
  if (!a.how.delay) {
    return -dot(a.v, x);
  }
  return (2.0 * dot(a.camera, x) - dot(x, x)) / (length(a.camera) + length(a.camera - x));
}

// The same for a point that is at x at the time tau and moves at w: one step of Newton's method,
// which finds the time exactly if it moves evenly.
fn sets_out_moving(a: Aboard, x: vec3f, w: vec3f, tau: f32) -> f32 {
  let n = select(-a.v, normalize(a.camera - x), a.how.delay);
  return tau - (tau - sets_out(a, x)) / (1.0 - dot(n, w));
}

// Doppler factor of the light that leaves the point x on board, which moves there at w, for a
// camera at rest in the city.
fn sent_shift(a: Aboard, x: vec3f, w: vec3f) -> f32 {
  let n = normalize(a.camera - x);
  return a.gamma * (1.0 + dot(a.v, n)) * sqrt(1.0 - dot(w, w)) / (1.0 - dot(w, n));
}

// Light from far away in the direction `source`, for someone who moves at v: the direction it comes
// from for them, and the factor by which its frequency is higher.
fn received(source: vec3f, v: vec3f) -> vec4f {
  let g = 1.0 / sqrt(1.0 - dot(v, v));
  let along = dot(v, source);
  let shift = g * (1.0 + along);
  return vec4f((source + v * (g * g / (g + 1.0) * along + g)) / shift, shift);
}

// The velocity, through the city, of a point that moves at w on board of a thing that moves at v,
// as seen from the point itself.
fn composed(v: vec3f, w: vec3f) -> vec3f {
  let g = 1.0 / sqrt(1.0 - dot(w, w));
  return (v / g + w * (g / (g + 1.0) * dot(v, w) + 1.0)) / (1.0 + dot(v, w));
}

// All that light from everywhere needs to know of a surface with normal n (on board) that moves at
// v: v·n and v².
fn motion_past(n: vec3f, v: vec3f) -> vec2f {
  return vec2f(dot(v, n), dot(v, v));
}

// An even light from all sides, falling on a surface with this motion_past(). The
// light from each direction has a shift D of its own, and most of the energy is in the light from
// ahead, whatever way the surface faces. With I_p the average of D^p over what the surface sees,
// weighted as it shines there, the irradiance rises by I_4. Both integrals have a closed form; with
// un = γ v·n, L = √(1 + un²) and a = un / L:
//   I_4 = γ L (1 + a)³ (3 − a) / 3,
//   I_5 = γ² L (1 + a)³ (2 (1 + a)(6 − 4a + a²) + (v² − a²)(3 − a)) / 12.
// Gives the shift I_5 / I_4, the average weighted by energy, and `beam` for moving_light(), such that
// shift² · beam is I_4.
fn received_around(motion: vec2f) -> vec2f {
  let v2 = motion.y;
  let g = 1.0 / sqrt(1.0 - v2);
  let un = g * motion.x;
  let l = sqrt(1.0 + un * un);
  let a = un / l;
  // 1 + a, without the difference of nearly equal numbers for a surface that faces backwards.
  let b = select(1.0 / (l * (l - un)), 1.0 + a, un >= 0.0);
  let i4 = g * l * b * b * b * (3.0 - a) / 3.0;
  let shift = 0.25 * g * (2.0 * b * (6.0 - 4.0 * a + a * a) / (3.0 - a) + v2 - a * a);
  return vec2f(shift, i4 / (shift * shift));
}

// A point of a thing, in its own frame (metres), and how it moves there (units of c).
struct Point {
  x: vec3f,
  w: vec3f,
};

// Wheels roll without slipping: seen from on board, the road runs past at the thing's own speed,
// and so does the rim. The radius of a wheel is the height of its middle. Driving towards −z, its
// top moves that way.
fn on_wheel(x: vec3f, middle: vec3f, angle: f32, speed: f32) -> Point {
  let r = x - middle;
  let c = cos(angle);
  let s = sin(angle);
  let turned = vec3f(r.x, c * r.y + s * r.z, c * r.z - s * r.y);
  let rate = speed / middle.y;
  return Point(middle + turned, rate * vec3f(0.0, turned.z, -turned.y));
}

// The same at the time when the light sets out that is in the picture, for a wheel that had turned
// by `angle` at the time 0; `turn` takes the thing's axes to those on board. The time and the angle
// depend on each other: Newton's method doubles the number of right digits in every round.
struct WheelSeen {
  at: Point,
  tau: f32,
  angle: f32,
};

fn wheel_seen(a: Aboard, x: vec3f, middle: vec3f, angle: f32, turn: mat3x3f) -> WheelSeen {
  let speed = length(a.v);
  if (!a.how.contraction) {
    // The rim of a wheel that is not contracted would outrun light, so all of it is seen at once.
    let tau = sets_out(a, as_built(a, turn * middle));
    let turned = angle + speed * tau / middle.y;
    let on = on_wheel(x, middle, turned, speed);
    return WheelSeen(Point(as_built(a, turn * on.x), turn * on.w), tau, turned);
  }
  var s = WheelSeen(Point(turn * x, vec3f(0.0)), 0.0, angle);
  // Light needs no longer from the rim than from the axle and on to there, so this is where the time
  // lies. Near the speed of light Newton's steps can lead out of it; then half of it is cut off.
  s.tau = sets_out(a, turn * vec3f(x.x, middle.yz));
  var first = s.tau - length(x.yz - middle.yz);
  var last_time = s.tau + length(x.yz - middle.yz);
  for (var i = 0; i < 8; i++) {
    let on = on_wheel(x, middle, angle + speed * s.tau / middle.y, speed);
    if (s.tau > sets_out(a, turn * on.x)) {
      last_time = s.tau;
    } else {
      first = s.tau;
    }
    let next = sets_out_moving(a, turn * on.x, turn * on.w, s.tau);
    s.tau = select(0.5 * (first + last_time), next, next >= first && next <= last_time);
  }
  s.angle = angle + speed * s.tau / middle.y;
  let last = on_wheel(x, middle, s.angle, speed);
  s.at = Point(turn * last.x, turn * last.w);
  return s;
}
