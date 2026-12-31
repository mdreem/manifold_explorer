# Twisted spaces: Nil and Sol

**What.** Two of Thurston's eight geometries, each as a closed space: a box, glued by a lattice, with
one ball and three coloured arms that you see again and again.

**Why.** Every closed 3-manifold can be cut into pieces that carry one of eight geometries. Three of
them are the evenly curved ones in the other worlds. Nil and Sol are different in kind: they look
different in different directions, and light takes several ways to the same ball.

## How it works

- **Lie groups** (`src/thurston/geometry.ts`). Both spaces are groups, and moving about is
  multiplication from the left. Directions are stored by their components in a frame that this
  multiplication carries along, so moving something never changes its direction numbers.

  Nil: ds² = dx² + dy² + (dz − ½(x dy − y dx))². Sol: ds² = e^(2z) dx² + e^(−2z) dy² + dz².

- **How light bends.** The components T of the direction follow
  - T′ = (−T₂T₃, T₁T₃, 0) in Nil: the direction turns about the third axis,
  - T′ = (−T₁T₃, T₂T₃, T₁² − T₂²) in Sol: one axis grows while the other shrinks.
- **Ray marching** (`src/thurston/wgsl/march.wgsl`). No model of these spaces makes light rays
  straight, so triangles can not be drawn directly. Each pixel's ray is followed in small steps (RK4,
  half the distance to the scene each time).
- **Teleporting.** When a ray leaves the box, an element of the lattice puts it back. Only its place
  changes. Nil uses the Heisenberg lattice, and Sol one that is built from the matrix (3 1 / 2 1).
  So the shader only ever needs to know one box.
- **Which copy it is.** The two groups are not _abelian_: right and then up leads to another copy than up and then
  right. So counting the walls crossed does not name a copy. The shader keeps the product of all elements applied,
  in whole numbers (`wrap` in the shader). Then all rays to one ball agree on its tint.
- **Arms.** In Nil the arms point along the lattice, so long ones join those of the next copies. In Sol they do not,
  and end inside the box.
- **The ship** moves along the same geodesics and carries its frame by parallel transport.

## Exact and estimated

| What                                  |                   | Note                                                                                                                                                                                         |
| ------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Geodesics, gluing, parallel transport | **Exact**         | Up to the steps of the integrator.                                                                                                                                                           |
| Edge of the ball and the arms         | **Approximation** | They are shapes in coordinates, small compared with the space. The ball is never larger than 0.4 of the box, so that it does not stick out of it. A true ball of Nil or Sol is no ellipsoid. |
| Fog, tints of the copies              | **Choice**        | Fog shows distance, a tint tells copies apart.                                                                                                                                               |

## Checked

`src/thurston/geometry.test.ts`: the formulas above agree with Christoffel symbols taken numerically from
the metric, left multiplication keeps lengths, transport keeps the frame orthonormal, and a wrapped
point differs by an element of the lattice. `src/thurston/wrap.gpu.test.ts`: two ways to one place give the same
copy in the shader. The pictures were only looked at, not compared with
another program.

## Sources

The method (follow the flow in the moving frame, teleport at the walls) is that of
[Coulon, Matsumoto, Segerman and Trettel 2020](sources.md#coulon2020). They glue Sol by (2 1 / 1 1) and
let z run the other way, so their pictures and these are of different spaces. The metrics are in
[Scott 1983](sources.md#scott1983).
