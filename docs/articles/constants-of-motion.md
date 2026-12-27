# Constants of motion

**How do you know where a light ray ends without following it?**

A picture of a black hole asks one question per pixel: does the ray that arrives here come from the sky, from the disc, or
from nowhere, because it would have to come out of the hole? The honest way is to follow each ray backwards in small steps. Often
there is a shorter way: two numbers at the start already decide.

## The idea

Throw a ball up in the air. How high does it get? You do not need to follow it. Its energy stays the same, so you compare the
energy at the start with the energy that each height costs. Where the ball has nothing left, it turns.

Such a number that never changes along the path is a _constant of motion_. It never comes by chance. **Noether's
theorem** says: for each continuous symmetry there is one.

| Nothing changes if you …            | So this stays the same |
| ----------------------------------- | ---------------------- |
| wait a while (the hole is constant) | energy E               |
| turn everything around the axis     | angular momentum L     |

For light only the ratio b = L/E matters for the path. It is called the _impact parameter_, and has a simple meaning: far away from
the hole, b is the distance by which the ray would miss the centre if it went straight on.

## A ray meets a hill

Take a hole without spin and measure all lengths in units of its mass M. Then light obeys

(dr/dλ)² / L² = 1/b² − (1 − 2/r)/r².

Here r is the distance and λ counts along the ray. The left side is a square and can not be negative. So a ray can only be where its
level 1/b² lies above the curve (1 − 2/r)/r². That curve is a hill with its top at r = 3, where it is 1/27 high.

![Rays with different impact parameters, and the barrier](figures/rays.svg)

For a ray that comes in from far away, everything is decided:

- **b < √27 ≈ 5.196:** it passes above the top and falls in.
- **b > √27:** it meets the hill, turns round and leaves.
- **b = √27:** it creeps up to the top and circles at r = 3 for ever. The slightest change sends it in or out.

So a black hole looks larger than it is. Its horizon is at r = 2, but its shadow has the radius √27, about 5.2. The rays
near the edge have gone round before they left, so the edge shows the whole sky again and again in ever thinner rings.

![A disc with straight and with real rays; the shadow without and with spin](images/hole.jpg)

→ See it: [the disc from its edge](https://dreevich.dev/manifold_explorer/#case=black-hole&discStreaks=0&discOut=16&at=p1_0_-26_0_1.8_-0.960865_-0.0796742_0_0.00551591_0_-1_0_0.0690655_0_0.997612_-0.997612_0_0.0690655_0)
and [the same with straight rays](https://dreevich.dev/manifold_explorer/#case=black-hole&discStreaks=0&bending=0&discOut=16&at=p1_0_-26_0_1.8_-0.960865_-0.0796742_0_0.00551591_0_-1_0_0.0690655_0_0.997612_-0.997612_0_0.0690655_0).
From 26 M away, a hovering observer sees the shadow with a radius of 11.1°. The black
part is smaller than that where gas that falls in from the disc still glows in front of it.

## The third number that nobody expected

A spinning hole is not round. Only the turn around its axis is left as a symmetry, so there are two constants, E and
L. For motion in three dimensions that is one too few, and one would expect chaos: paths that can only be found by following them.

In 1968 Brandon Carter found a third constant, Q. No rotation or shift of the hole stands behind it, which is why it is called a
_hidden symmetry_. Roughly, it tells how strongly a ray swings above and below the equator.

With E, L and Q the motion comes apart into two separate ones: in and out, and up and down. Each is a ball on its own hill. They
only have to be measured with a suitable clock, called _Mino time_. The question "in or out?" again
becomes a question about a hill, whose shape now depends on L/E, Q/E² and the spin.

Light that goes round with the spin gets closer without falling in than light that goes against it. So the shadow is shifted and flattened on one
side, as the last picture shows.

→ See it: [a fast hole without its disc](https://dreevich.dev/manifold_explorer/#case=black-hole&spin=0.998&disc=0&at=p1_0_-26_0_1.8_-0.960865_-0.0796742_0_0.00551591_0_-1_0_0.0690655_0_0.997612_-0.997612_0_0.0690655_0).

## How the program uses it

- **To save work.** Without spin each ray stays in a plane, and one equation for 1/r is enough. With spin, two independent swings
  are cheaper than one tangled path in three dimensions.
- **To be right.** Inside the horizon the constants decide _first_ which rays can have got in at all. Before that, one long step at the
  horizon used to throw some black pixels onto the sky.
- **To keep errors small.** Small steps add up small mistakes. After each step the shader puts the ray back onto the values
  that E, L and Q allow.
- **For colour.** A ray keeps its E all the way. So the shift between the gas and your eye depends only on the two ends and not on the way between
  them.

Then why follow rays at all? Because the constants say _whether_ a ray gets away, but not _where_ to. That takes an integral, and
small steps are a good way to work it out on a graphics card.

## Is this the right design?

Yes: use a symmetry before you use computing power. Its price is three tracers and not one, since each symmetry
allows another shortcut. The general one stays as a fallback and as a check on the other two. A single general tracer would be simpler and slower, and that is
the right choice for a reference program such as gr_raytracer.

## Look up next

- **Effective potential**: the hill. The same drawing explains planets, atoms and the innermost stable orbit of the disc.
- **Killing vector and Killing tensor**: a symmetry of space and time written as an arrow at each point, and the more general
  thing behind Carter's constant.
- **Integrable system**: a motion with enough constants. The opposite is chaos, as with three stars.
- **Photon ring**: the thin rings at the edge of the shadow.

## Sources

[Gralla and Lupsasca 2019](../sources.md#gralla2019) for the constants, the turning points and √27,
[Carter 1968](../sources.md#carter1968) and [Mino 2003](../sources.md#mino2003) for the third constant and its clock. The equations in the program are
derived in `src/bh/mino.ts`. More about the world is in [Black hole](../black-hole.md).
