# The projective model

**How can a graphics card, which only draws straight lines, show a curved space?**

A graphics card knows one trick, and does it billions of times per second: it fills flat triangles with
straight edges. In a curved space the straightest lines are curves, and triangles bulge. It seems that
the card is of no use there. But for the three most even spaces there is a picture in which every
straightest line really is straight.

## The idea

Take a globe, and lay a sheet of paper on it so that they touch where you stand. Shine a light from the globe's
centre. Every point of the globe throws a shadow onto the paper.

![A sphere and a hyperboloid, projected from the centre onto a line](figures/projection.svg)

On the globe the straightest lines, the _geodesics_, are great circles. A great circle is where the globe meets a
plane through its centre. The light is in that plane too, so the shadow stays in it. And two planes, the great
circle's and the paper's, meet in a straight line.

That is the whole proof. It needs nothing but planes, so it works in any dimension. This picture of the
sphere is the _gnomonic projection_. Navigators use it, because the shortest route between two ports is a ruler line on it.

The 3-sphere S³ is the same thing with one more coordinate. A point is (x, y, z, w) with
x² + y² + z² + w² = 1. You stand at (0, 0, 0, 1), and the "paper" is a flat three-dimensional space with the
coordinates (x/w, y/w, z/w).

## Why it looks right and not distorted

A map of the world made in this way is badly distorted: far places are stretched. Yet the app's picture is not
a distorted view of S³. It is what you would see there. How can that be?

Your eye does not see distances. It sees _directions_, and which of two things is in front. A thing at the distance d
(in units of the radius of S³) in the direction n is at

(x, y, z) = sin d · n, w = cos d.

The projection changes how far away it is, from d to tan d, but not its direction n. For somebody who stands exactly
where the paper touches, all distortion runs along the line of sight, where it can not be seen.

It even gets simpler. An ordinary camera draws a point at (x/−z, y/−z), and in that fraction the division by w cancels.
So the app never does it. It gives the card (x, y) with −z as the number to divide by, and the division that
cards already do for perspective is the entire projection (`src/render/curved/wgsl/s3-project.wgsl`). One pass over S³
costs hardly more than drawing a flat room.

What does change is **size**. A thing of a given width looks about 1/sin d wide. It shrinks until d = 90°, a quarter of
the way round, and then _grows_ again. Near your antipode, the point opposite to you, a pebble fills the sky.

## The missing half, and the back of your head

The light at the centre reaches only the half of the globe that faces the paper. For the other half, use the opposite
point: −q has the same (x/−z, y/−z) as q, but lies in front when q lies behind.

This is not a trick to patch a hole. Light in S³ really runs both ways round each great circle, so everything can be
seen twice: directly, and the long way round, in the opposite direction. A second pass draws all points as −q, and
these are exactly the second images.

One of the things in space is you. Light from the back of your head goes once round and arrives from ahead.

![First person view in S³: the back of one's own head](images/back-of-head.jpg)

→ See it: [the back of your head](https://dreevich.dev/manifold_explorer/#case=s3-world&view=eye&R=15&rho=0.72&crowd=0&trees=2&houses=0&at=p1_0_0_0_1_0.7_-0.7_0_0_0.1),
or take [the flight through S³](https://dreevich.dev/manifold_explorer/#case=s3-flight) and fly straight ahead until you are back.

## Does it work for hyperbolic space?

Yes, and there it is even easier. Points of hyperbolic space H³ satisfy x² + y² + z² − w² = −1 with w > 0. That is one
half of a _hyperboloid_, the bowl on the right of the diagram. Its geodesics also lie in planes through the centre, so the same proof
holds. This picture is the _Klein model_.

- All of endless H³ fits into a ball, since tanh d never reaches 1. The ball's surface is infinitely far away.
- There is no far half. One pass is enough.
- Things look about 1/sinh d wide, so they shrink very fast. That is why distant copies in the
  [Seifert–Weber space](https://dreevich.dev/manifold_explorer/#case=closed&space=seifert-weber) are tiny.

Flat space is the case in between, with w = 1. One shader draws all three, and a number K = 1, 0 or −1 tells it which one.
[The curvature dial](https://dreevich.dev/manifold_explorer/#case=curvature) goes from one to the other.

## Where it ends

Is there such a picture for every space? No. **Beltrami's theorem** says that a space has a picture with only straight
geodesics near every point exactly if its curvature is the same everywhere and in all directions. That leaves S³, flat space
and H³, and the closed spaces made from them.

Nil and Sol curve differently in different directions, and near a black hole gravity changes from place to place. No clever
map can help there, so the app follows single rays.

## Is this the right design?

Yes. The theorem draws the line for us: **rasterize where a projective model exists, trace rays where none can.** This is not a
matter of taste, and it is the reason why there are several renderers and not one ([Architecture](../architecture.md)).

Its price is small. Depth is worked out at the corners of a triangle and filled in between, which is not quite right for large
triangles close to you. And with a [view boost](aberration.md) straight lines no longer stay straight, so long
edges have to be cut into short ones.

## Look up next

- **Homogeneous coordinates**: why graphics cards calculate with four numbers for a point in three dimensions. It is the same w.
- **Conformal models**: the other choice. The Poincaré ball keeps angles right and bends the lines.
- **Tissot's indicatrix**: small circles that show how a map distorts.

## Sources

[Weeks 2002](../sources.md#weeks2002) drew curved spaces this way in real time.
[Eastwood 2017](../sources.md#eastwood2017) states and proves Beltrami's theorem for surfaces. The rest is textbook
mathematics, worked out here and tested in `src/math/*.test.ts`.
