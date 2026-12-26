# The rest frame

**What does a car look like that passes at 80 % of the speed of light?**

Most books answer: it is squashed. At 0.8 c moving things are shorter by the factor 0.6, so a car of 4 m is 2.4 m long. That is
true, and yet nobody would ever see it like that.

## Measuring is not seeing

"The car is 2.4 m long" means: somebody notes where its front and its rear are _at the same moment_. A photograph does
something else. It collects light that _arrives_ at the same moment. Light from the far parts of the car is on its way for longer, so it must have set
out earlier, when the car was somewhere else.

At everyday speeds that makes no difference. At 0.8 c the car moves 0.8 m while light crosses 1 m, and each corner of the car is shown at
its own moment.

## The idea

To draw that, one could work through contraction, delayed light, clocks that disagree and turning wheels one after the
other. Each has its own formula, and it is easy to count something twice.

There is a better way. Go to where the car stands still.

![A box on board, in the city, and as seen](figures/rest-frame.svg)

1. **On board** nothing is strange. The car has its full 4 m and does not move. It is _your camera_ that races past. Find where the camera is, on
   board, when it takes the picture. Light from a point x of the car has to travel the distance from x to the camera, so it
   set out earlier by exactly that distance divided by c. That is all.
2. **Carry each departure over to the city**, place and moment together, with the Lorentz transformation. It is one matrix.

Contraction, delay and the disagreement of clocks are now all in the picture, and nobody had to put them there. They
can not contradict each other, because they were never separate things.

This is the _principle of relativity_ used as a tool: the laws are the same for everybody who moves evenly, so choose the
person for whom the problem is easy.

## What comes out

**A car that passes looks turned, not squashed.** In the third drawing you see its rear although it is
right beside you. The light from the far rear corner started early, and the car has since moved out of its way. For a thing that is small,
far away and seen at right angles to its path, it is exactly the view of a thing at rest turned by an angle φ with sin φ = v/c, which is 53° at 0.8 c. Penrose and Terrell found this in
1959, more than 50 years after the theory of relativity.

![The same car: contraction alone, and as seen](images/car.jpg)

Both pictures show the same white car at about the same place, at 0.8 c and with the colour shift left out. On the left light delay is switched off: a short car.
On the right is what a camera records.

→ See it: [as seen](https://dreevich.dev/manifold_explorer/#case=city&traffic=0.8&density=1&doppler=0&at=p1_38_1.65_16_-0.9_0_0_45) and
[contraction only](https://dreevich.dev/manifold_explorer/#case=city&traffic=0.8&density=1&doppler=0&delay=0&at=p1_38_1.65_16_-0.9_0_0_42).

**A car that comes straight at you looks longer.** Its rear is shown at an earlier moment than its front, when it was
further back. That outweighs the contraction. Along the line of sight the length is multiplied by √((1 + v/c)/(1 − v/c)), which is 3 at 0.8 c. The car of
4 m seems 12 m long when it comes, and 1.3 m when it leaves.

**You see it where it was.** The dashed box in the drawing is where the car is by then.

## How the program uses it

`src/relativity/wgsl/motion.wgsl` does these two steps for each corner of each car and walker. The approach pays off most for things that
move _within_ themselves:

- **Wheels** turn about a fixed axle on board. In the city's frame a rolling wheel is an ellipse whose spokes bunch up, and nobody
  would like to write that down.
- **Shadows.** A car's shadow on the road is a fixed spot on board, once the direction of the sun is carried over too.
- **Colour.** The Doppler shift comes from the same change of frame, so it always fits the shape.

It works exactly only for things that move evenly, since something that brakes has no single rest frame. This is why the cars in the city never brake and ride
a green wave instead. The legs of walkers do speed up and slow down. For them each point is taken to move evenly for the short
time that matters.

## Is this the right design?

Yes. All effects come from one place, so there is a single thing to get right and to test. The checkboxes for the
single effects turn that around: they have to take apart what belongs together, and what they show is
not a possible world. That is fine for learning, and it is why they are extras on top of the full calculation and not its building blocks.

## Look up next

- **Relativity of simultaneity**: people who move differently disagree about what happens "now". All the rest follows from it.
- **Spacetime diagram**: draw time upwards, and the whole article fits into one drawing.
- **Retarded position**: the same thinking gives the field of a fast electron, and so the light of an X-ray source.
- **Aberration**: what happens if _you_ are the one who moves. See [the next article](aberration.md).

## Sources

[Penrose 1959](../sources.md#penrose1959) and [Terrell 1959](../sources.md#terrell1959) for the turned look,
[Weiskopf 2001](../sources.md#weiskopf2001) for drawing it. The lengths and the drawing were worked out here. More about the world is in
[Near light speed](../near-light-speed.md).
