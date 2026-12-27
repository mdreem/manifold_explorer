// ---- Knots in the jets ----
// Bright patches of the wall that go with the plasma (src/bh/knots.ts). Light needs time to get here,
// and the plasma is nearly as fast as light. That is why the time along the ray is needed (time.wgsl),
// and why knots coming towards you seem faster than light.

// As in src/bh/knots.ts, and the half-lengths after which a knot is too faint to see.
const KNOT_UNEVEN: f32 = 0.3;
const KNOT_END: f32 = 4.5;
// Knots looked for on either side, at most. With the longest and most frequent ones that leaves out 1 % of the light.
const KNOTS_MOST: f32 = 40.0;

// How bright the knots are that belong to plasma of this age (time against the camera's, less its time
// on the way) and angle, 1 in the middle of one. Half-lengths and half-widths are standard deviations.
fn knots_at(age: f32, angle: f32, lower_jet: bool) -> f32 {
  let every = P.knots.y;
  let beat = (P.proj.w + age) / every;
  let count = i32(arrayLength(&knot_list));
  // Only the few that can reach here: a knot comes at most KNOT_UNEVEN early or late.
  let near = KNOT_UNEVEN + KNOT_END * P.knots.z / every;
  let first = i32(ceil(beat - min(near, KNOTS_MOST)));
  let last = i32(floor(beat + min(near, KNOTS_MOST)));
  var sum = 0.0;
  for (var n = first; n <= last; n++) {
    let both = knot_list[((n % count) + count) % count];
    let knot = select(both.xy, both.zw, lower_jet);
    let late = (beat - f32(n) - knot.x) * every / P.knots.z;
    let round = (1.0 - cos(angle - knot.y)) / (P.knots.w * P.knots.w);
    sum += exp(-0.5 * late * late - round);
  }
  return sum;
}
