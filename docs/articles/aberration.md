# Aberration

**Why does the city shrink into a small disc ahead when you go fast?**

Here are two pictures from the same place, looking the same way, at 99 % of the speed of light. In the one on the right aberration is switched off.

![The city at 0.99 c, with and without aberration, and both again without heat glow](images/links.jpg)

→ Open them: [with aberration](https://dreevich.dev/manifold_explorer/#case=city&beta=0.99&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_31.3874),
[without](https://dreevich.dev/manifold_explorer/#case=city&beta=0.99&aberration=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_59.0464),
and the lower ones [with](https://dreevich.dev/manifold_explorer/#case=city&beta=0.99&heat=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_31.3874)
and [without](https://dreevich.dev/manifold_explorer/#case=city&beta=0.99&aberration=0&heat=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_59.0464).

The upper two hardly seem to show the same street. In fact **the whole picture 2 is inside the white spot in the middle of picture 1.**
Everything around the spot is the city beside you and behind you. The lower two prove it: they leave out the glow of warm
things, which outshines all else straight ahead, and the trees of picture 2 turn up, tiny, in the centre of picture 1.

## The idea

Stand in the rain without wind, and it falls from straight above. Start to run, and it comes at you from the front. You have
to tilt your umbrella, although the rain has not changed.

Light does the same. The faster you go, the further ahead everything seems to be. This is
_aberration_. James Bradley found it in the 1720s when a star would not stay in its place: the Earth moves round the
sun at a ten-thousandth of the speed of light, and that alone tilts starlight by up to about a two-hundredth of a degree.

## The formula

Say somebody who stands in the street sees a thing at the angle θ from straight ahead. You pass at the speed β = v/c, and see it at θ′:

cos θ′ = (cos θ + β) / (1 + β cos θ), or, which is the same, **tan(θ′/2) = tan(θ/2) / D₀** with D₀ = √((1 + β)/(1 − β)).

The second form is the one to remember. Every direction is pulled towards the front, by a single number D₀.

![Light rays at rest, at 0.9 c and at 0.99 c](figures/aberration.svg)

| Speed  | D₀   | What was beside you (90°) is now at | The top edge of the picture (37.5°) shows what is at |
| ------ | ---- | ----------------------------------- | ---------------------------------------------------- |
| 0.5 c  | 1.7  | 60°                                 | 61°                                                  |
| 0.9 c  | 4.4  | 26°                                 | 112°                                                 |
| 0.99 c | 14.1 | 8°                                  | 156°                                                 |

At 0.99 c the whole front half of the world is squeezed into a circle of 8° around the centre. The edges of the picture look almost straight
back. Yet you never turned round.

![The same view at rest, at 0.5 c, 0.9 c and 0.99 c, with colours unchanged](images/speeds.jpg)

These four pictures have the same camera, with the colour shift left out. The faster you go, the _further away_ the trees in front
seem, although you are at the same spot. The view zooms out, and the street bends round.

→ Try it: [0.5 c](https://dreevich.dev/manifold_explorer/#case=city&beta=0.5&doppler=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_31.3874),
[0.9 c](https://dreevich.dev/manifold_explorer/#case=city&beta=0.9&doppler=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_31.3874),
[0.99 c](https://dreevich.dev/manifold_explorer/#case=city&beta=0.99&doppler=0&at=p1_64.9897_1.65_-45.0434_-11.195_-0.17_0_31.3874).

## Why the colours differ as well

Speed also shifts colours. In the direction θ′ the frequency of light is multiplied by the _Doppler factor_ D = 1/(γ(1 − β cos θ′)), with γ = 1/√(1 − β²).
At 0.99 c that is 14 straight ahead, 1 at 30° from the centre, and less further out. Brightness per wavelength goes with the fifth power of D.

- **With aberration** the picture holds everything from D = 14 in the centre to D = 0.3 in the corners. So you see
  a glaring centre, coloured rings around it, and darkness beyond 30°.
- **Without aberration** the camera looks only at things ahead, where D is between 11 and 14. That is so much that even the faint warmth of the
  walls, some 300 K, becomes visible. It looks like something at 3300 to 4200 K, the orange-white of a lamp, and picture 2 is mostly that glow.

Picture 1 is what a camera would record. Picture 2 is not a possible world. It combines the colours of somebody who races past with the
directions of somebody who stands still. It is there to show how much aberration does.

(The cars differ for a plain reason: the two links were saved at different moments of the traffic.)

## The beautiful part

**Shapes stay right.** Aberration changes sizes a lot, but small shapes and all angles stay as they are. Such a map is called _conformal_. Circles stay
circles, so a ball looks round at any speed. Straight lines do not stay straight, so houses bend.

**Size and colour are tied together.** Something seen with the Doppler factor D looks D times smaller than for somebody at rest. The things that have shrunk
most are bluest, and what looks larger is redder. If you used the wavelength of the light as your ruler, the sky would have the same size for everybody.

## How the program uses it

The city is drawn by moving each corner of each triangle to where you see it (`src/math/boost.ts`). In vectors this is one line, without any
angles: v′ = v + u (u·v/(γ + 1) + |v|), where v points to the corner and u = γβ in the direction of travel. The length of v′ divided by that of v is
D, so the colour comes for free.

The black hole does it the other way round. Its rays start from a camera that moves, and aberration is in their directions from the first step.

Speed also makes more work. A fast observer has nearly the whole city in view, so more has to be drawn. But a boost
only turns rays and never bends them, so a wall that hides something at rest hides it at every speed. What is hidden is therefore
worked out once, for the city at rest.

## Is this the right design?

Yes. Aberration belongs to the camera and not to the world, so it sits at one place in each renderer and works in every space, curved or not. The
weak point is that edges are drawn straight between corners although they should bend. Meshes have to be cut fine enough, and very close
to you that can show.

## Look up next

- **Möbius transformation**: aberration is one of these maps of a sphere to itself. All changes of view, turning included, are.
- **Celestial sphere**: treat the sky as a sphere, and relativity becomes geometry on it.
- **Relativistic beaming**: the same effect makes jets from galaxies look one-sided, and one side of a black hole's disc brighter.
- **Rapidity**: D₀ = e^η. Speeds do not add up, but η does, and so the zooms multiply.

## Sources

[Minguzzi 2016](../sources.md#minguzzi2016) for the formula, the conformal map and the tie between size and shift,
[Penrose 1959](../sources.md#penrose1959) for the circles, [Weiskopf 2001](../sources.md#weiskopf2001) for the fifth power,
[Bradley](../sources.md#bradley1729) for the discovery. The numbers were worked out from the formulas with the app's 75° field of view. More about the
world is in [Near light speed](../near-light-speed.md).
