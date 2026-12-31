# Gödel's universe

**What.** A garden in the rotating universe that Kurt Gödel found in 1949: a tiled floor, a small Earth, a column of
lanterns, and somebody who walks into their own past. You stand in it, and also see yourself.

**Why.** It obeys Einstein's equations and has no beginning, no hole and no edge, and yet it has ways that lead into the past.
In itself it is empty and the same everywhere, so there would be nothing to see. Everything in the garden is there to
make one property visible.

## How it works

- **All matter turns** against a gyroscope, everywhere alike. ds² = −(dt + √2 R x² dφ)² + dr²/(1 + x²) + r² (1 + x²) dφ² + dz²,
  with x = r/R (`src/godel/geometry.ts`). Space itself is a hyperbolic plane times a line. What is odd is the first bracket:
  clocks at rest can not be set to agree all the way round a loop. The rotation sets the one length, R = √2 c/Ω.
- **Light goes round.** The bracket acts on light as a magnetic field does on a charge. From above its paths are circles, and
  none gets further from where it started than r = R. By a ruler that is R asinh 1 = 0.88 R, 8.9 m at the first setting. This is the _edge of sight_. It is no wall: everybody has their own,
  and is in the middle of it.
- **The place is a group.** Spacetime here is SU(1,1), unrolled, times a line. Its points can be multiplied, and that moves
  all of spacetime along without changing it. So the view from anywhere is the one from the middle, for
  which light has a formula. No ray is followed in steps.
- **Rays become straight.** In the angle h that light has gone round, a level ray lies at R tan h along a line.
  Whether it meets a ball or a person is the question of a line and a disc (`src/godel/wgsl/garden.wgsl`). After each half turn it begins again,
  which gives the copies.
- **The way into the past** (`src/godel/trip.ts`). On a circle with r > R, going round against the clocks' disagreement
  gains more time than the walk takes. The loop lies at r = 2R (1.44 R by a ruler). With a speed-up at the start and a slow-down at the end it brings the
  traveller back 1.8 R/c before they leave: 6 s at the first setting. For their own clock over a minute passes.
- **People are traced too** (`src/people/traced.ts`). A person is a few thousand triangles in a tree of boxes (a _BVH_). The tree is built
  once, and for each picture of the walk only the boxes are fitted again. The same Rocketbox people walk in the other worlds.

### Things to look for

- **Turn the rotation up from 0.** The floor winds up. All tiles have the same area, whatever they look like.
- **Yourself.** The band at the horizon, red jumper above dark trousers, is your own back, πR (√2 − 1)/c ago. Every level ray that
  meets nothing comes back to where it started, from behind.
- **The Earth** has two images at each height: its front, and its far side, mirrored. At the edge of sight they merge and vanish.
- **From under the lanterns** each is a ball with rings: light that went round once, twice and more often on its way.
- **The clocks.** Two copies of the traveller stand there for 6 s. On their way out they redden, and at the edge they are gone.

## Exact and estimated

| What                                         |                   | Note                                                                                                                                                         |
| -------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Light paths, delay, edge of sight            | **Exact**         | By formula, for any place and any number of rounds.                                                                                                          |
| No colour shift between things at rest       | **Exact**         | The world is stationary, and all clocks at rest run alike.                                                                                                   |
| The traveller's way, clock and colours       | **Exact**         | Slower than light at every moment: at most 0.84 c. The shader looks the way up in 128 moments for each part in sight.                                        |
| Light is slow: 3 m per second                | **Choice**        | As in the city. Only the ratio of the garden to R matters. With real light, R = 10 m would need 6.7 million turns per second.                                |
| The traveller comes through it               | **Choice**        | Nobody would. They reach 0.84 c within 2 m. Even the gentlest loop that Natário found takes a rocket 70 billion times as heavy at the start as at the end.   |
| They do not meet or change anything          | **Choice**        | They come back 1.3 m beside themselves, and later leave as before. That is the only kind of story that fits together.                                        |
| Inside a person, rays are straight           | **Approximation** | A chord replaces the arc over less than a metre.                                                                                                             |
| One pose for the whole body                  | **Approximation** | Light from a far hand is a little older than from a near one. Only the pose ignores this. The place and speed of a walking person do not.                    |
| You have always stood where you are now      | **Approximation** | Your copies and the clocks do not show that you have just moved, and walking about has no effect on light. The [view boost](near-light-speed.md) shows that. |
| The Earth drifts, but is drawn as if at rest | **Approximation** | It moves at about a tenth of the speed of light here, at most 0.13 c.                                                                                        |
| Lamps                                        | **Choice**        | The Earth has a sun of its own, people have a soft light from above, and floor, lanterns and stars glow. Light from one lamp would itself go in circles.     |
| Stars on level sheets, floor, lanterns       | **Choice**        | They weigh nothing. Two lanterns are left out where they would stand in the way.                                                                             |
| The traveller stands like you                | **Choice**        | Only your avatar has a recording of standing still, so the traveller borrows it.                                                                             |

Our own universe does not turn like this, as far as anyone can measure: at most 5 · 10⁻¹¹ of the rate at which it expands (Saadeh et al.).

## Checked

- The formulas agree with a separate numerical solution of the light paths from the metric, to 2e-4.
- Moving everything along changes no interval, all light comes back to where it began, and none gets past R
  (`geometry.test.ts`).
- The trip is slower than light all the way, measured with the metric, and ends before it began.
- The shipped shader runs in Node and finds floor, Earth, lanterns and people where the double-precision formulas have them
  (`view.gpu.test.ts`).
- The world runs without a graphics card in `sim.test.ts`: the traveller is there twice, and their clock goes on where it
  stood.
- With a software graphics driver a picture takes as long as one of the black hole, and 1.6 times as long while the traveller walks.
  Frame times on a real graphics card were not measured.

## Is this the right design?

Yes. As for the other worlds, the laws are in a folder that draws nothing (`src/godel`), and the garden is built on them. Because
the space is a group, one formula and a change of place do what other worlds need steps or tables for: a symmetry used before
computing power. People are traced here and not drawn as triangles, because one triangle can appear many times, torn and
mirrored, and no single projection holds all of that. The code for it knows nothing about Gödel, so another
traced world can use it.

## Sources

[Gödel 1949](sources.md#goedel1949) (the universe), [Buser, Kajari and Schleich 2013](sources.md#buser2013) (its light paths and what
one would see), [Natário 2011](sources.md#natario2011) (loops into the past and their price),
[Saadeh et al. 2016](sources.md#saadeh2016) (how little our universe turns).
