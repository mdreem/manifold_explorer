# Noisy space

**What.** A ball of space with random dips and bumps of gravity, in front of the Earth, a wall in the sun or the open sky. Sliders
set how deep the lumps are, how large, and how much fine structure lies on top.

**Why.** Real space is lumpy, and astronomers map its dark matter by the way it bends light. That effect is tiny. Here you can
turn it up until it is plain to see, and on until nothing can be recognised.

## How it works

- **The metric** is ds² = −e^(2Φ) dt² + e^(−2Φ) (dx² + dy² + dz²) with a random Φ (`src/noise/field.ts`). For small Φ this is
  what general relativity says of matter that hardly moves, and Φ is Newton's potential.
- **The noise** is a _Gaussian random field_: 323 plane waves of nearly the same length, with random heights and phases. They fit
  into a cube that repeats. The slope and the value of Φ at 64³ points of it are worked out once and go into a 3D texture, so a step along a ray needs a
  single lookup. The cube is turned against the axes, so that nobody sees it repeat.
- **Fine structure** is the same cube once more, 3.5 times smaller and turned another way.
- **Space as a lens.** Nothing changes with time, so light runs as in glass with refractive index e^(−2Φ). Along its way only its
  direction t changes: t′ = −2 (∇Φ − t (t·∇Φ)) (`src/noise/geometry.ts`).
- **Each ray in steps** (`src/noise/wgsl/trace.wgsl`): half a step straight on, a turn, the other half. One lookup per step gives
  second order. That beats methods of higher order here, because between the points of the texture the slope itself is only
  approximate. A ray takes 20 to 50 steps, with fine structure 50 to 150, and more where it wanders about in strong noise. Outside the ball it is a straight line.
- **Fewer rays than pixels.** Where the picture is smooth, most rays are filled in from their neighbours, and nothing is traced again while the
  view holds still. This is the pass of the [two black holes](two-black-holes.md), which both worlds now share.
- **Light on the wall** (`src/noise/wgsl/wall.wgsl`). A net of a million parallel rays goes from the sun through the noise. Each mesh
  is drawn where it lands, brighter the smaller it has become, and where the net folds over, its layers add up. The folds are the
  _caustics_. This is done once after each change.
- **Galaxies** have a size, so they are stretched into arcs. Light that is bent keeps the brightness of a surface. Only its size changes.

### Things to look for

- **Dips magnify, bumps shrink.** Compare the map (blue and orange) with the picture.
- **More images** come and go in pairs, and one of the two is mirrored.
- **Branches.** On the map with the wall, sunlight does not spread evenly. It gathers into bright strands.
- **How weak the real thing is.** In the view "As weak as it really is", go from "Real" to "Flat".

## Exact and estimated

| What                                    |                   | Note                                                                                                                                                                                                |
| --------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Light in this metric                    | **Exact**         | The way of the light is not simplified for small angles.                                                                                                                                            |
| The metric for weak noise               | **Approximation** | Leaves out what is of the order Φ², and all motion of the matter. Up to about 10⁻³ nobody could see the difference.                                                                                 |
| The metric for strong noise             | **Choice**        | It is a what-if. Einstein's equations then ask for pressures of the order (∇Φ)² that no known matter has.                                                                                           |
| The bumps                               | **Choice**        | In empty surroundings they take negative mass. In the real universe a bump is only a place with less matter than average.                                                                           |
| Depth of "Real"                         | **Estimate**      | 10⁻⁵ c², the depth of clusters of galaxies. Between them it is less. Also, the real universe has thousands of times longer ways behind the lumps, which makes their effect easier to see than here. |
| Lumps of one size                       | **Choice**        | Real matter has lumps of all sizes.                                                                                                                                                                 |
| A ball with a soft edge                 | **Choice**        | So that there is something to look at from outside, and an end to each ray.                                                                                                                         |
| Slope between the points of the texture | **Approximation** | 2 % off (root mean square).                                                                                                                                                                         |
| Rays that go round and round            | **Approximation** | Given up after 400 steps and drawn black. Only in very strong noise.                                                                                                                                |
| Colour                                  | **Exact**         | Light arrives e^(−Φ) times bluer. Changes in brightness are toned down as in the other worlds.                                                                                                      |
| Earth, wall, galaxies                   | **Choice**        | The Earth is evenly lit and as large as a lump. The galaxies are made up.                                                                                                                           |

## Checked

- The texture against the sum of its waves. The slope against differences of the potential, also where the noise fades out.
- Weak noise bends light by twice the pull of Newton's gravity, as Einstein found (within 0.2 %).
- The error falls to a quarter with half the step length, and a ray sent back returns to its start.
- The shipped shader against rays in double precision with finer steps, for five kinds of noise (`trace.gpu.test.ts`). Given as the change
  of aim that would explain it, the error is below a pixel for half of the rays and below three for 95 % in the worst of them.
- The wall gets as much light with noise as without, within 5 % (`view.gpu.test.ts`), and the picture with rays filled in is the one with a
  ray for every pixel.
- Einstein's equations for this metric were worked out with computer algebra: 8πGρ = e^(2Φ) (2∇²Φ − (∇Φ)²), and all stresses are products of two slopes.
- Speed with a software driver, at 1440 × 900, against the start of the two black holes (108 ms there, 7.3 ms on an Apple chip in a larger picture):
  without fine structure a picture takes 0.8 to 2 times as long, with it 2 to 5 times. The slowest corner of the sliders, with noise as strong, small and fine as they go, takes 33 times as long from inside.
- Speed on an Apple graphics chip at 3084 × 1658, with the strongest noise and all of its fine structure:

  | View                                              | Pictures a second | 95 % within | Longest |
  | ------------------------------------------------- | ----------------- | ----------- | ------- |
  | Holding still (rays are kept, only colours drawn) | 120               | 9.3 ms      | 9.4 ms  |
  | Flying with a short stop, everything in full      | 43                | 51 ms       | 94 ms   |

  Flying in full stutters, so the picture gets coarser while you move, see below. That was not measured on such a chip yet. With the
  software driver, half the width and height take 3.2 times less than the full picture there, and a quarter 7 times less.

- To measure it, open a view with [Draw as if moving](development.md#developer-tools-in-the-app).

## Is this the right design?

Yes. The noise is a table that both the simulation and the shader read, so the ship's clock, the map and the picture agree. As in the
other worlds, what happens is in `src/noise` and `src/cases/noise/sim.ts` and needs no graphics card to be tested.

The shared pass had to change for it. It was written for the two black holes and knew their shader. Now a world gives it a few functions,
such as `trace_ray` and `colour`, and its own textures. Having a second user showed where the line between the two runs, which would have been a
guess before (the _rule of three_, one early).

**Coarser while moving.** With "Coarser if needed" under Quality, `Pace` (`src/render/pace.ts`) looks at how long the graphics card took for the last pictures and picks
one of five sizes, from full to a quarter of the width and height, that should take 7 ms. The small picture is enlarged. A tenth of a second after you stop, the view is drawn in full, and
smooth edges follow. So a weak graphics card or a hard view costs sharpness in motion, and never the picture you look at in peace. It is one
control loop for all the sliders, where a fixed rule for each of them would have to guess. The two black holes share the pass but leave this off, since they are fast enough.

A step of fixed length for the whole picture is simple and keeps neighbouring threads of the graphics card in step. Longer steps where the noise
is smooth would pay off if lumps differed much in size.

## Look up next

- **Dynamic resolution scaling**: how games keep their pace, and why a **feedback loop** needs **hysteresis** to not flicker.
- **Temporal upsampling**: the next step, where a coarse picture takes its details from the ones before it.
- **Branched flow** and **catastrophe optics**: why folds and cusps are the only shapes that caustics on a wall keep when things move a little.
- **Convergence and shear**: how astronomers turn stretched galaxies into a map of dark matter.
- **Power spectrum**: how much noise there is at each size. "Fine structure" is a spectrum with two entries.
- **Symplectic integrators** and **Strang splitting**: the leapfrog used here, and why it stays good over long ways.
- **Gladstone–Dale and schlieren pictures**: air of uneven density does the same to light.

## Sources

[Bartelmann and Schneider 2001](sources.md#bartelmann2001) (metric, refractive index, how deep real lumps are),
[Boonserm et al. 2018](sources.md#boonserm2018) (the exponential form), [Heller et al. 2019](sources.md#heller2019) (branches).
