# Two black holes

**What.** Two black holes that stand still side by side, the light of the stars around them, and a ship that
hovers or falls.

**Why.** Around one hole, light either falls in or gets away, and the shadow has a clean edge. Around two, it can
pass from one to the other as often as it likes. The shadows get eyebrows, and the eyebrows get eyebrows.

## How it works

- **An exact pair.** Two holes at rest would normally fall together. Here each carries as much electric charge
  as a black hole can have, both of the same sign, and the charges push exactly as hard as gravity
  pulls, at any distance. Then Einstein's equations become as simple as electrostatics:
  ds² = −U⁻² dt² + U² (dx² + dy² + dz²) with U = 1 + m₁/r₁ + m₂/r₂ (Majumdar and Papapetrou, `src/pair/geometry.ts`).
- **Space as a lens.** Light runs as in glass with refractive index U². With a suitable parameter that is
  Newton's law, x″ = ½ ∇U⁴ with |x′| = U². So one light ray is one particle in a potential.
- **Each pixel follows its ray back** (`src/pair/wgsl/trace.wgsl`). The force depends on the place alone, so Nyström's
  method gets fourth order from three evaluations instead of four. Steps are a fraction of the distance to
  the nearer hole.
- **Knowing when it is over.** Close to a hole there is a distance from which light on its way in can only bend
  further in (`trapRadius`). There the ray is stopped: it is dark, and we know by which hole. For a single hole this
  distance is the light orbit. Far out, only the whole mass matters, and the rest of the way is a hyperbola whose
  end follows from the Laplace–Runge–Lenz vector.
- **Fewer rays than pixels** (`src/render/wgsl/sparse/fill.wgsl`). Away from the shadows, rays side by side end side by side. So a first
  pass follows one ray for every fourth pixel across and down. Between them the direction on the sky follows from the cubic through
  the four nearest in each direction. A pixel gets a ray of its own where the sixteen round it do not agree on where they end, or
  bend too much for a cubic. In the view at the start that is 5 % of the pixels.
- **Smooth edges** (`src/render/wgsl/sparse/edges.wgsl`). One ray says "dark" or "sky" for a whole pixel, which gives edges steps and breaks up
  shadows finer than a pixel into dots. So a pixel that is unlike one of the four beside it gets eight more rays,
  and the mean of the nine colours. "Smooth edges" under Quality says when: once the view holds still (from the start), always or never.
- **Nothing twice.** While the view holds still, its rays are kept and only the colours are drawn again.
- **Colour** needs no ray: the stars' light arrives U times bluer where a ship hovers at U.
- **The ship** may carry charge itself. With as much of it as the holes have for their mass, it floats wherever it is left.

### Things to look for

- **Eyebrows.** The dark crescent on the outer side of the left shadow belongs to the right hole: light passed the left
  hole and went into the right one. Outside it is a thinner one of the left hole, then one of the right, and so on.
  "Colour the shadows" shows which is which.
- **Only on some edges.** Seen from the side, the middle part of the outer edges is a fractal. Light that also circles about the
  line through the holes may lack the choice between them, and there edges are smooth. That needs a distance above about 1.2; closer
  together, all edges are fractal ([Daza et al. 2018](sources.md#daza2018)).
- **Three ranges of distance**, for equal masses, in units of one of them. They are about light that circles the line through the
  holes. Above √(32/27) ≈ 1.09 its only circles are one at each hole. Between 4/√27 ≈ 0.77 and 1.09 there are two more half-way
  between the holes. In the smaller one light stays even if it is disturbed, and nearby the shadow becomes wildly chaotic. Below 0.77
  only two circles half-way are left. Light that stays in a plane with both holes can go round just one of them at every distance.
- **Almost at a horizon** the whole sky shrinks to a small bright spot straight above.

## Exact and estimated

| What                          |                   | Note                                                                                                                                                                                                                          |
| ----------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Space, time and light paths   | **Exact**         | A solution of the equations of Einstein and Maxwell. Nothing is enlarged. The shader is within 2e-4 rad of aim of a finer calculation.                                                                                        |
| Holes with the largest charge | **Choice**        | Real holes have next to none, because charge pulls in its opposite. It is what lets two stand still, and has no other reason.                                                                                                 |
| No orbit, no merger           | **Choice**        | A real pair circles, sends out gravitational waves and merges. Its picture takes a simulation of the whole space. It has eyebrows as well.                                                                                    |
| Size of the shadows           | **Exact**         | For such holes: a radius of 4 M from far away. An uncharged one has 5.2 M.                                                                                                                                                    |
| Rays that circle very long    | **Approximation** | Given up after 800 steps and drawn black.                                                                                                                                                                                     |
| Rays filled in                | **Approximation** | A few hundredths of a pixel from where the followed ray would end.                                                                                                                                                            |
| Finest shadows                | **Approximation** | Finer than a pixel they are hit or missed while you move, and blend into the mean of nine rays once you hold still. A shadow that no pixel's first ray meets, nor its neighbours', is still missed. The zoom brings them out. |
| Behind the horizon            | **Choice**        | Not shown. The falling ship starts again at a twentieth of the hole's mass from it, on this map.                                                                                                                              |
| Brightness                    | **Choice**        | Changes are toned down to their eighth root, as in the warp drive. "Full change in brightness" shows all of it.                                                                                                               |
| The sky                       | **Choice**        | Made-up stars, and a glowing band that lies behind the holes at the start.                                                                                                                                                    |

Distances are those of the coordinates x, y, z. Measured with a ruler, a horizon of this kind is infinitely far away,
although a falling ship gets there in a finite time.

## Checked

- Against Shipley and Dolan: the circular light orbit for a distance of 1 (p_φ = 7.79423), and how much spin
  about the axis light can have and still reach a hole, for distances of 2, 1 and 0.5 (5.92214, 7.69421 and 7.93511;
  `geometry.test.ts`). The pictures have the shapes of their figure 19, compared by eye.
- One hole: the edge of the shadow at 4 M, and bending by 4 M/b far away.
- Laws: |x′| = U², spin about the axis, mirror symmetry, the energy of the falling ship, no ray that comes
  back from within the trap radius.
- The shipped shader against rays in double precision with finer steps, from nine places (`trace.gpu.test.ts`). Errors are given as
  the change of aim that would explain them, because in the chaotic parts no other measure makes sense.
- Smooth edges against a picture with 64 times as many rays: at most 35 % of the error is left
  (`view.gpu.test.ts`). Away from edges the picture is the same to the last bit.
- Pictures with rays filled in against ones with a ray for every pixel: in 40 random places, 24 of 10 million pixels differed by more
  than a tenth of full brightness, all of them single ones (`view.gpu.test.ts` checks one place).
- Speed on an Apple graphics chip at 3084 × 1658, per picture of the view at the start. At 120 pictures a second there are 8.3 ms:

  | Rays                                    | Time    |
  | --------------------------------------- | ------- |
  | One for every pixel                     | 7.7 ms  |
  | The same, and nine at edges             | 20.7 ms |
  | Most filled in, and nine at edges (now) | 7.3 ms  |

- Why smooth edges still wait for the view to hold still: other views have longer or more edges. Counted in steps along rays, they take
  1.2 times the work of the start with one hole behind the other, 1.7 times with the holes 1 M apart, and 5 times close
  to the frayed edges there. Without the smooth edges, all of these but the last take less than the start does with them, and the last 1.2 times as much.

## Is this the right design?

Yes. As for the warp drive, the laws are in a folder that draws nothing (`src/pair`), and the world is a folder of its own. The two
no longer share a pass: the warp drive still follows one ray per pixel (`src/render/ray-pass.ts`), which is enough where rays are cheap. The tricks of the [black hole](black-hole.md) do not carry over:
it has enough [constants of motion](articles/constants-of-motion.md) to replace most of the way by formulas, and two holes have one too
few. That is the very reason for the chaos. A table of rays as for the wormhole fails as well, since neighbouring
entries can have nothing to do with each other.

The picture takes several passes (`src/render/sparse-ray-pass.ts`), because a pixel can only see its neighbours' rays once they are all
done. That is a common pattern: find out cheaply where work is needed, then spend it there. The pixels at edges go into a list
first. A graphics card works in groups of threads that wait for their slowest member, and with a few edge pixels in each group nearly all
of them would wait.

## Look up next

- **Stream compaction**: collecting the few items that need work into a dense list, so that parallel threads stay busy.
- **Progressive refinement**: a quick picture while things move, a better one once they stop.
- **Adaptive supersampling**: more samples only where a picture changes quickly. The nine points form a turned grid, which is also
  an **n-rooks** pattern, in which no two samples share a row or a column.
- **Wada property**: three areas that all share one and the same edge. Where the shadows are fractal,
  the two of them and the sky do so.
- **Chaotic scattering** and the **Cantor set**: how a few simple choices, repeated, give a fractal.
- **Integrable systems**: when there are enough constants of motion, and what happens when one is missing.
- **BPS states**: other things whose charge balances their gravity, from string theory.

## Sources

[Shipley and Dolan 2016](sources.md#shipley2016) (the equations, the fractal, and the numbers in the tests),
[Wang, Chen and Jing 2022](sources.md#wang2022) (review of such shadows), [Bohn et al. 2015](sources.md#bohn2015) (pictures of
real pairs from simulations), [Hartle and Hawking 1972](sources.md#hartle1972) (that these are black holes),
[Hairer, Nørsett and Wanner 1993](sources.md#hairer1993) (Nyström's method).
