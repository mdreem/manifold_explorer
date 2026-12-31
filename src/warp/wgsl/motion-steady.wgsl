// A bubble that has always gone at the same speed.

// Its speed when a ray that has travelled back for `age` was under way, and how far back it was then.
fn speed(age: f32) -> f32 {
  return P.bubble.x;
}

fn behind(age: f32) -> f32 {
  return P.bubble.x * age;
}

// How long the ray goes straight on from here, or 0 if it has to be followed in steps.
fn straight(y: Ray, r: f32, age: f32) -> f32 {
  if (r < P.bubble.w) {
    return 0.0;
  }
  return until_entry(y);
}

fn wall_strength(v: f32) -> f32 {
  return 1.0;
}

// No other ship is there.
fn meet_host(w: vec3f, u: vec3f, reach: f32) -> f32 {
  return -1.0;
}

fn host_place(w: vec3f) -> vec3f {
  return w;
}
