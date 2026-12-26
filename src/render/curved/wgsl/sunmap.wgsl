// Shadows of the sun. A shadow map holds, for every spot of level ground, the height of whatever
// takes the sun from it first: things are pushed along the sunlight down to the ground, and the
// highest one stays. Level ground is then at one height all over the map, and never shades itself.

struct SunMap {
  // From camera coordinates to metres east, up and south of the camera or the middle of the map.
  east: vec4f,
  up: vec4f,
  south: vec4f,
  slope: vec4f, // how far sunlight goes east and south per metre up; 1 / greatest height; nothing
};

// The spot on the ground (x, z) that is behind p in the sunlight, and how high p is (y).
fn on_map(m: SunMap, p: vec3f) -> vec3f {
  let q = vec4f(p, 1.0);
  let height = dot(m.up, q);
  return vec3f(dot(m.east, q) - m.slope.x * height, height, dot(m.south, q) - m.slope.y * height);
}

// A thing that moves casts its shadow in its own frame, along the light as it comes in there: the
// sun stands elsewhere for it. On board, the shadow of its point x is a fixed spot on the ground,
// like a stain that it drags along, and is seen like any other point of it. This is where x has to
// be, for one who takes everything to be at rest, for its shadow to fall on that spot. `sun` is
// the way to the sun in the city's frame, `here` on board.
fn casts_at(a: Aboard, origin: vec3f, x: vec3f, here: vec3f, sun: vec3f, up: vec3f) -> vec3f {
  let height = dot(up, x);
  let spot = x - here * (height / dot(here, up));
  return origin + ashore(a, spot, sets_out(a, spot)) + sun * (height / dot(sun, up));
}

// When the light passed x on board that is now missing in the shadow you see.
fn blocks_when(a: Aboard, x: vec3f, here: vec3f, up: vec3f) -> f32 {
  let way = dot(up, x) / dot(here, up);
  return sets_out(a, x - here * way) - way;
}
