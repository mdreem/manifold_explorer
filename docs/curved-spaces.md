# Curved spaces

Four worlds share one renderer: **The 3-sphere**, **A world inside the 3-sphere**, **Flat ground in
hyperbolic space** and **The curvature dial**. [Closed universes](closed-universes.md) build on them.

**Why.** S³, E³ and H³ are the three spaces that look the same everywhere and in every direction.
What is strange about them (seeing your own back, a ground that is flat and yet curves up) is hard
to picture from formulas, and easy to see when you can fly through it.

## How a curved space is drawn

- **Embedding, not charts.** Points of S³ are unit vectors in R⁴, points of H³ lie on a hyperboloid
  in R⁴. Moving anything is a 4×4 matrix: SO(4) in S³, a rigid motion in E³, SO(3,1) in H³
  (`src/math/`). Nothing is singular, unlike in latitude and longitude. The camera's frame has the
  columns right, up, back, position.
- **Projective model.** In camera coordinates a point q is drawn at (x/−z, y/−z). That is linear in
  q, so geodesics become straight lines and geodesic triangles become flat ones. The graphics
  card's perspective divide does the whole projection. For S³ this is the gnomonic model, for H³
  the Klein model. The idea is Weeks's ([2002](sources.md#weeks2002)); the app sets clip w = −z
  itself instead of using his projection matrices. (`src/render/curved/wgsl/s3-project.wgsl`)
- **Antipodal pass.** In S³ light runs both ways round each great circle, so everything is seen
  twice. A second pass draws −q. That gives the far images, your own back among them.
- **Geodesic depth.** The depth buffer stores the distance along the ray, from 0 to 2π, so both
  passes share it.
- **Light.** In S³ the light of a lamp spreads over spheres of area 4πR² sin² d (d in units of R).
  Its brightness goes as 1/sin² d and comes to a focus again at the antipode. A lamp lights the side of a
  surface that faces it, and both sides of a leaf. Only in the empty 3-sphere does it light both sides of
  everything, since its light also comes the long way round, over the distance 2π − d, with the same sin² d.
- **Far out in H³** coordinates grow like cosh d, and 32 bits are too few for differences of their squares
  from about d = 6.4 on. There the shader takes points and normals as they come from the mesh, and measures
  distances as ln(cosh d + sinh d) (`src/render/curved/far.gpu.test.ts`).
- **One shader, three spaces.** The curvature K ∈ {+1, 0, −1} switches the distance, the normals and
  the falloff of light.

## The 3-sphere

Fly among regular polytopes (8, 16, 24, 120 and 600 cells), Hopf fibres, a Clifford torus with a
torus knot, dust, or towards a lamp at your antipode. The polytopes are the natural "solids" of S³,
and the Hopf fibres show great circles that never meet and are all linked.

"Export view for gr_raytracer" (add `?dev` to the address) writes the scene in gr_raytracer's
stereographic chart, with the command to render it there.

## A world inside the 3-sphere

People walk on the inner wall of a sphere of radius ρ around a point c, with gravity away from c.
Below ρ = πR/2 the ground is a bowl. At πR/2 it is a great sphere and looks flat. Above that it is
the outside of a planet of radius πR − ρ around −c. One slider shows that bowl, plane and planet are
the same thing.

- **Walking is a rotation about c.** A place on the wall is a point u of a 2-sphere, at
  cos(ρ/R)·c + sin(ρ/R)·u. Moving and turning happen there, with the heading carried by parallel
  transport. Distances along the wall are scaled by sin(ρ/R). (`src/ground/sphere-wall.ts`)
- **Gravity is a knob.** An S³ that does not change has no gravity of its own, so "down" is chosen.
  Jumps are arcs in the local frame, which is accurate because people are small compared with R.
- **Daylight.** The sun at c is equally far from the whole wall. Its power is scaled by sin²(ρ/R), so
  that the light stays the same when you move the slider.
- **Crowd.** Walkers wander, keep clear of each other and of you, and push apart when they touch, in
  steps of at most 1/60 s that cover each frame exactly.

## Flat ground in hyperbolic space

A _horosphere_ has the geometry of a flat plane, but H³ bends it. From inside the horoball it rises
all round like a bowl that never closes. From outside it falls away like a planet without an end.

- **Walking** multiplies the walker's frame by a _parabolic_ isometry, T = I + N + N²/2 with
  N p = ξ⟨v, p⟩ − v⟨ξ, p⟩, where ξ is the ideal point. It keeps the horosphere and moves along it.
- **Height** above it comes from the Busemann function, which also puts the walker back onto the
  surface after each step.
- **The ground repeats.** A lattice of parabolics closes it into a torus (the cusp of a hyperbolic
  manifold).
- **Flights end 8 curvature radii up.** The numbers that say where you are grow like cosh of the distance, and
  far enough out their digits no longer hold a place. A link to a flight therefore holds the way there and your
  rotation (`src/math/canonical-pose.ts`), whose numbers stay small.
- **The sun is overhead everywhere.** Inside, it is a lamp at the ideal point ξ, which lights every point of the
  horosphere equally. Outside, up is the other way, so the light runs the other way along the same geodesics: it
  comes down from the sky and meets at ξ. No single lamp could do that, but it is just as even.

## The curvature dial

One grid of balls and rods in a space whose curvature κ you choose, from H³ (−1) through E³ to S³
(1). `spaceOfCurvature` in `src/math/space.ts` covers all values. The viewer's pose is kept in a form that
all three spaces share, so that "Side by side" stays in step.

- **In S³ alone you can fly as far as you like.** Straight on leads through the antipode of the centre and
  back after 2πR.
- **In H³, in E³ and side by side, flights end 9 m from the centre** (a choice). There space goes on for ever and
  you would only lose the grid. You slide along that edge, and the status line says that you are there. If
  you turn the dial from S³ to flat while you are farther out, you are brought back to it.

## Walking in any space

The crowd, the player and the figures only see an interface (`src/ground/ground.ts`): a frame for a
pose, walk, turn, where a neighbour is, a random place. On an even ground a pose is a frame plus a
height, and walking is frame ← frame · slide(forward, right), where the slide is an isometry of
the whole space: a translation in E³, a parabolic in H³, a rotation in S³. It follows a geodesic of
the ground, so the heading is carried along correctly.

## Exact and estimated

| What                              |                   | Note                                                                                                                                   |
| --------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Shapes, sizes, both images in S³  | **Exact**         | Triangles are geodesic. Curved surfaces are made of them, so close up they have corners.                                               |
| Depth                             | **Approximation** | It is filled in between corners. Two surfaces close together can show through each other when their triangles are large.               |
| Bodies, trees and houses          | **Approximation** | Modelled in flat space, then laid into the curved one with the exponential map. For things much smaller than R that is hardly visible. |
| Gravity, daylight, haze           | **Choice**        | An unchanging S³ or H³ has none of them.                                                                                               |
| Sunlight in the S³ world          | **Choice**        | Falls off as 1/sin² of the distance, but near the sun it is held at 1.67 times that on the ground.                                     |
| Copies of the horosphere's ground | **Approximation** | They are picked around the cell you are in, so the far edge may step slightly when you change cells.                                   |
| Brightness in the view boost      | **Choice**        | See [Near light speed](near-light-speed.md#the-view-boost-in-every-world).                                                             |

## Checked

- Property tests: great circles close after 2π, isometries keep distances, exp and log undo each
  other, frames stay orthonormal over many small moves (`src/math/*.test.ts`).
- Walking all the way round the wall comes back to the start for every ρ. A closed walk on the
  horosphere comes back exactly (`sphere-wall.test.ts`, `frame-ground.test.ts`).
- The 600-cell against gr_raytracer. Of the pixels that the app draws, 0.2 % are empty in
  gr_raytracer's picture. Its rods are a little wider, because it smooths edges
  ([PR 12](https://github.com/mdreem/manifold_explorer/pull/12), compared with
  `scripts/compare_with_gr.py`):

![600-cell: app and gr_raytracer](golden/600-cell-app-vs-gr.png)

## Sources

[Weeks 2002](sources.md#weeks2002) for the drawing, [gr_raytracer](sources.md#gr_raytracer) for the
chart and the comparison. The formulas for parabolics, horospheres and polytopes are textbook
mathematics, worked out and tested here. No single source was used for them.
