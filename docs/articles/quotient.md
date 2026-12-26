# The quotient

**How can space be finite and have no edge?**

"If space ends somewhere, what is behind the end?" The question sounds as if it proved that space must go on forever.
It does not. A space can be finite and have no end at all.

## The idea

You know it from old computer games: leave the screen on the right and you come back on the left. Nothing
happens at the border. It is not a wall, only the place where whoever drew the map had to cut.

![A path in a glued square, and the same path in the plane of copies](figures/quotient.svg)

On the left is all there is: one square whose opposite edges are the _same_ edge. This is a _flat torus_. The blue path leaves
it three times and never notices.

On the right is the same path, unrolled. Whenever it crosses an edge, lay down another copy of the square instead of jumping back. The path becomes one
straight line in an endless plane full of copies.

Both pictures describe the same world. The left one says what **exists**, the right one what you **see**, since light also
goes straight on through the edges. Look ahead, and your gaze crosses the room, comes back in behind you, and
meets your own back.

![Four closed worlds](images/copies.jpg)

→ See it: [a crowd of you](https://dreevich.dev/manifold_explorer/#case=closed&space=three-torus&lattice=0) (there is only one person),
or [your own back](https://dreevich.dev/manifold_explorer/#case=torus-floor&size=8&view=eye&crowd=0&fog=0), 8 m ahead of you.

## The word "quotient"

The steps from one copy to the next form a _group_ G: do two of them, and you have another one; each can be undone.
For the flat torus in three dimensions, they are the shifts by whole room lengths along x, y and z.

Now call two points of the big space "the same" if a step in G leads from one to the other. What remains is the small space. It is
written E³/G, "E³ divided by G", and is called a quotient. The remainders of a division are the same idea: on
a clock 14 is the same as 2, because the shift by 12 does not count. A clock face is the line divided by the shifts by 12.

A group gives a smooth space only if none of its steps except "do nothing" leaves a point where it is. A mirror does: it
keeps every point of its own surface. Dividing by mirrors gives an _orbifold_, such as the app's
[mirror room](https://dreevich.dev/manifold_explorer/#case=closed&space=right-angled).

## Other groups, other worlds

The curvature and the gluing are separate choices. You can not feel the gluing where you stand. You find it only by
going round, or by looking far enough.

- **Turn while gluing.** In the half-turn space the next copy along one axis is turned round by 180°.
- **Mirror while gluing.** On the [Klein-bottle floor](https://dreevich.dev/manifold_explorer/#case=torus-floor&space=mirror-flip) you come
  back as your mirror image, with your heart on the right. No sign marks the place where it happened, because there is no such place.
- **Start from S³.** Then the number of copies is finite. The
  [Poincaré dodecahedral space](https://dreevich.dev/manifold_explorer/#case=closed&space=poincare) fills S³ with exactly 120 rooms.
- **Start from H³.** A regular dodecahedron can not fill flat space, because its edges have the wrong angle. In H³ large
  dodecahedra have sharper edges. At just the right size five of them fit round an edge, and opposite faces can
  be glued: the [Seifert–Weber space](https://dreevich.dev/manifold_explorer/#case=closed&space=seifert-weber).

## How the program uses it

Each object is drawn once per copy, with the matrix (step of G) · (place of the object). Three questions remain.

**Which room?** The natural one is the set of all points that are nearer to you than to any copy of you, the
_Dirichlet domain_. Its walls lie half-way between you and your nearest copies.

**What happens at the wall?** When the camera leaves the room, the gluing carries it back in. The picture must not change at that moment, so
which copies are drawn may depend only on where the camera is, never on which room counts as the first. An
earlier version counted from the room's centre, and distant copies popped in at every wall.

**How many copies?** In flat space their number grows like the volume of a ball, d³. In H³ that volume is
π(sinh 2d − 2d), which soon grows like e^(2d). From d = 4 to d = 5 a flat ball doubles, and a hyperbolic one becomes 7.4 times as large. That
is why the view distance is a knob there.

## Does our universe do this?

Nobody knows. General relativity says how space curves, but not how it is glued. If the universe were small enough, the
oldest light, the microwave background, would show the same pattern along pairs of circles in the
sky, because we would see the same places from two sides.

No such circles were found. The shortest way round the universe _through us_ must therefore be longer than 98.5 % of the diameter
of the sphere from which that light comes. But in a space that turns while gluing, the shortest way round may be shorter somewhere
else, and pass us by. Such worlds are still possible.

## Is this the right design?

Yes. The group is data, a list of faces with their gluings, and everything else follows from it: copies, walls, the way back
in. A new closed space needs a new list and no new renderer. The [projective model](projective-model.md) draws all
of them, because a copy of a straight line is still straight.

## Look up next

- **Universal cover**: the proper name of the endless picture on the right.
- **Fundamental group**: the group G, seen from inside, as the different ways to walk round and come back.
- **Geometrization**: every closed three-dimensional space can be cut into pieces that have one of only eight
  geometries. [Nil and Sol](https://dreevich.dev/manifold_explorer/#case=thurston) are two of them.

## Sources

[Cornish, Spergel and Starkman 1998](../sources.md#cornish1998) for the circles in the sky and the volume in H³,
[Petersen et al. 2022](../sources.md#petersen2022) for the limits, [gr_raytracer](../sources.md#gr_raytracer) for the groups in the
app. Details of the worlds are in [Closed universes](../closed-universes.md).
