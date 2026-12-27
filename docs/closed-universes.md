# Closed universes and the endless floor

**What.** Finite spaces with no edge, made by gluing the faces of one cell. Fly through a wall and
you come in through the glued one. Every other figure that you see is you.

**Why.** A space can be finite without a boundary, and can look the same as another one nearby while
being connected differently. These worlds let you find out which one you are in by walking around.

| Space                                | Cell                        | Gluing                                                   | Copies      |
| ------------------------------------ | --------------------------- | -------------------------------------------------------- | ----------- |
| 3-torus, half-turn, mirror flip      | cube, flat                  | straight on, or with a half turn or a mirror in one pair | without end |
| S³/Q8 (quaternionic space)           | cube, spherical             | quarter turn                                             | 8           |
| S³/I\* (Poincaré dodecahedral space) | dodecahedron, spherical     | 1/10 turn                                                | 120         |
| Lens spaces L(p,1)                   | lens, spherical             | 1/p turn                                                 | p           |
| Seifert–Weber space                  | dodecahedron, 72° edges, H³ | 3/10 turn                                                | without end |
| Mirror room ({5,3,4} honeycomb)      | dodecahedron, 90° edges, H³ | each face is a mirror                                    | without end |

The mirror room is an _orbifold_ and not a manifold: a mirror does not let you through to the other
side of anything.

## How it works

- **Quotients.** A closed space is S³, E³ or H³ divided by a group G of isometries. From inside, it
  looks like the whole space filled with copies of one cell, one per element of G. Each object is
  drawn once per copy, with the matrix g · model. (`src/quotient/quotients.ts`)
- **Dirichlet domains.** In S³ the cell is the set of points nearer to the origin than to any image
  of it. Its faces lie half-way to the nearest images.
- **No jumps at the walls** (`src/quotient/cover.ts`). What is drawn depends only on where the
  camera is in the whole space, not on which copy counts as the first. A walk over the group's
  _Cayley graph_ finds the copies in sight. Everything fades out by the view distance. The dimming
  for each wall that light has crossed is a smooth function of distance, exp(−c·d), with c from the
  average number of walls per metre, counted on the straight ways to the copies near by.
- **Hyperbolic spaces fill up fast.** The number of copies grows roughly like e^(2d), so the
  view distance is a knob. Matrices are multiplied in 64 bits on the CPU, since their entries grow
  like cosh d.
- **You in the corner.** In H³ the search goes only as far as the rods need. To the sides it is wider, because a copy
  of you can be right ahead while the middle of its cell is far outside the picture. This costs about 3 ms per frame on
  the CPU.
- **Coming back in.** When the camera leaves the cell, the pairing of that face carries it back.
  Where −1 is in the group, the antipodal pass is left out, because its images are copies anyway.

## The endless floor

You walk on the floor of a flat closed universe. Overhead you see the floor of the next copy, from
below.

- The floor lies across the axis that the gluings turn about, so gravity survives every crossing.
  With the mirror flip it is a **Klein bottle**: walk far enough and you come back mirrored.
- **Gaps, arrows and letters** (`src/cases/ground-walk/plates.ts`) tell the universes apart. Edges
  with the same arrow are the same edge (the _fundamental polygon_). The letter F has no symmetry, so
  each way of placing a copy looks different: upright, upside down or mirrored.
- **First person.** Set View to First person and you look through your own eyes. The figures that
  walk exactly as you do are your own copies: from behind in the 3-torus, mirrored behind a flipped wall.
- The sun has to look the same from every copy. It is straight overhead in the half-turn space, and
  has no part along the mirrored axis in the Klein bottle.

## Exact and estimated

| What                                    |                   | Note                                                                                              |
| --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| Which copies there are, and where       | **Exact**         | Up to the view distance.                                                                          |
| Fading and dimming per wall             | **Choice**        | Real empty space would not dim. Without it, endless copies would fill the view evenly.            |
| Sun, gravity, sky colours of the floors | **Choice**        | The sky has another colour in each universe, only to tell them apart.                             |
| The view boost                          | **Approximation** | Closed spaces have a preferred frame, see below. The boost is that of an observer who flies past. |

**A note on speed.** A closed flat spacetime is no longer the same for all observers. The gluing
picks out a rest frame, and a twin who flies round the universe comes back younger without ever
firing an engine ([Barrow and Levin 2001](sources.md#barrow2001)). The app shows the view of a passing observer,
not that difference in age.

## Checked

- Copies cover the space without overlap, glued faces are inverse to each other, and only mirrors turn
  left into right (`quotients.test.ts`).
- The walk over the Cayley graph finds the same copies as a list of all of them, and both sides of a
  wall give the same picture (`cover.test.ts`).
- Pictures taken 0.1 mm before and after a wall: pixels that differ by more than 8 of 255 went from
  15.6 % to 0.1 % in the 3-torus, and from 10.2 % to 0.4 % in the Seifert–Weber space
  ([PR 80](https://github.com/mdreem/manifold_explorer/pull/80)).

## Sources

The groups and gluings, with their orientation, are those of [gr_raytracer](sources.md#gr_raytracer).
[Weber and Seifert 1933](sources.md#seifert1933) is the origin of the dodecahedral spaces.
