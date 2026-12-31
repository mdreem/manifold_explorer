# Neutron star

**What.** A star with the mass of two suns and the size of a city, which turns 346 times per second. Hover above
it, go round it in a free orbit, or fly down to the ground.

**Why.** Nothing denser lets light get away. It bends its own light so far that you see most of
its far side from the front. That is also how its size is known: a hot spot that goes round the back is gone
for a much shorter time than half a turn. From the start view that is 14 % of each turn for one spot and 24 % for the other, never both at once.

## How it works

- **The star is a real one.** Radius, mass, turning speed and both hot spots are those measured for the pulsar
  PSR J0740+6620: 12.49 km, 2.07 suns, 346.5 turns per second. Only the clock is slowed down, by 10,000 times at the start.
- **Each ray stays in one plane** (`src/neutron/wgsl/trace.wgsl`), since gravity outside a round star looks the
  same in all directions. With u = GM/(c² r) its path obeys u″ = 3u² − u. Without the 3u² it is a straight line.
- **Whether a ray meets the star is known before it is followed.** The number b = L/E stays constant along the ray, and it
  fixes how close the ray comes. Only the place where it lands takes steps.
- **Light takes time.** Each point of the ground is drawn where it was when its light left. From the edge of the star it takes
  93 µs longer than from the middle, seen from the start. In that time the star turns by 12°.
- **Colour comes from both ends of the ray** (`shift.wgsl`), again by constants of motion. Light on its way up
  loses energy. The side that turns towards you gains some, since the ground there moves at up to 13 % of light speed.
- **In an orbit you move.** The orbit's speed goes through the same change of frame as the view boost, so stars ahead bunch up and turn
  bluer. While you hover you are at rest, held by an engine that pushes with billions of g.

### Things to look for

- **How much of it is in sight:** 81 % from the start, 93 % from far away, and half with "Light bending" off.
- **The horizon, from 25 m up:** 7.0° of the ground away instead of 3.6°, because light bends down over it. Heights are differences of the
  coordinate r. A ruler held upright on the ground would show 1.4 times as much.
- **The orbit at 18 km** from the centre goes at half the speed of light. It is the lowest stable one.
- **A star that is too small.** Below about 10 km you see all of its surface at once, and what lies opposite begins to repeat at
  the edge. Below 9.2 km light can go round it as often as it likes, and all of the surface repeats without end.

## Exact and estimated

| What                           |                   | Note                                                                                                                                                                                                                                                                                 |
| ------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Light paths, delay, shifts     | **Exact**         | For a round star that does not drag space along.                                                                                                                                                                                                                                     |
| A round star, no frame drag    | **Approximation** | The real one is 1.8 % flatter at the poles (formula of [AlGendy and Morsink 2014](sources.md#algendy2014)), and dragging changes the colour at its edge by about 0.3 %. With the turning speed at its highest the star would be about 8 % flatter, and a light, large one much more. |
| Size, mass, speed, spots       | **Estimate**      | Salmi et al. Size and mass are the medians of their samples, the spots those of the one sample that fits best, which has 11.24 km and 2.005 suns. The radius is uncertain by about 1 km, and other places for the spots fit nearly as well. Round spots are part of their model.     |
| Ground between the spots       | **Estimate**      | 280,000 K. It was not measured for this star. The value is taken from another pulsar, PSR J0437−4715.                                                                                                                                                                                |
| Light from the ground          | **Approximation** | A black body, equally bright from every side. A real atmosphere of hydrogen would beam it.                                                                                                                                                                                           |
| Colours in the X-ray camera    | **Choice**        | Frequencies are divided by 200. The stars in the sky are shown in visible light all the same.                                                                                                                                                                                        |
| Net or map on the ground       | **Choice**        | An aid. A real star has no such marks. "None" takes them away. Nemiroff used a map of the Earth.                                                                                                                                                                                     |
| Slow motion                    | **Choice**        | At 346 turns per second you would see a blur.                                                                                                                                                                                                                                        |
| That you can be there          | **Choice**        | The push, the tides and the X-rays would each kill you.                                                                                                                                                                                                                              |
| Radius below 3 GM/c²           | **Choice**        | **Beyond reality.** 9.2 km at 2.07 suns. By what is known about dense matter, no star is smaller. The slider goes there because Nemiroff showed it and light does its oddest things there.                                                                                           |
| Haze where stars lie too close | **Approximation** | Near the star's edge the sky is squeezed so much that single stars merge.                                                                                                                                                                                                            |

## Checked

- How far light is bent, against the table in Beloborodov. Three values differ by up to 0.0023 in cos ψ. A second calculation in
  another language agrees with this app and not with the table, so the test allows for that (`star.test.ts`).
- Far from the star: Newton's gravity, Kepler's orbits, and a bend of 4/b with its next term, 15π/4b².
- The shipped shader runs in Node against rays followed in double precision (`trace.gpu.test.ts`), for stars of
  different size, from near and far.
- With a software graphics driver a pixel takes about a third of the time of one of the black hole. Frame times on a real
  graphics card were not measured.

## Is this the right design?

Yes. The black hole already has a compact star, and it was tempting to extend that. But its shader carries a disc, jets and spin
through every pixel, while here everything happens on the ground. So the star is a slice of its own: laws in
`src/neutron`, the world in `src/cases/neutron-star`. The price is a second copy of the path equation, one line long.

For a star of fixed size, a table of landing places over b would be faster still. It would have to be made again
whenever you move or change a slider, and is not needed at this speed.

## Sources

[Nemiroff 1993](sources.md#nemiroff1993) (the trip, and the Earth as a neutron star),
[Salmi et al. 2024](sources.md#salmi2024) (the measured star), [Beloborodov 2002](sources.md#beloborodov2002) (numbers for the bending),
[González-Caniulef et al. 2019](sources.md#gonzalez2019) (temperature of the ground),
[Rezzolla and Ecker 2025](sources.md#rezzolla2025) (how small a star can be),
[Hessels et al. 2006](sources.md#hessels2006) (the fastest pulsar).
