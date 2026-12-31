# Gravitational wave

**What.** Two black holes, together as heavy as a million suns, go round each other for the last time and become
one. You hover about as far away as a planet is from its star, and their gravitational wave passes you. It is shown at its true size, and
in real time unless you speed it up.

**Why.** A gravitational wave is space itself being stretched and squeezed. The waves that reach the Earth change lengths by one part in 10²¹.
From half an Earth–Sun distance it is up to half a percent, and that is enough to see stars move.

## How it works

- **The wave** (`src/waves/merger.ts`) is that of SEOBNRv4, a model of the _effective one body_ kind: it solves the motion of the
  pair as if it were one body, and is fitted to computer simulations of Einstein's equations. A script asks LIGO's own
  library for it once (`scripts/waves/build_merger.py`), and the world ships a table of 110 rows with smooth curves
  through them.
- **One table fits all.** Gravity has no scale of its own. With twice the mass everything is twice as large and takes twice as long.
  So the sliders only change what one unit of length means: 0.0099 Earth–Sun distances and 4.9 seconds for a million suns.
- **From which side you look** (`src/waves/wave.ts`) decides the shape. From above the wave turns, and is strongest. From the side it only
  swings, half as strong.
- **The wave turns starlight** (`shift`). Only the wave at the place where you are matters: what the light met on its long way cancels out.
  A star at an angle θ from the holes moves by up to ½ h sin θ, where h is how much space is stretched. So stars a quarter
  turn away move most, and behind the holes nothing moves.
- **A lasting shift.** The wave carries energy, and that energy makes gravity of its own. When the wave has passed, space stays a little
  stretched. This is the wave's _memory_. From the side it is about a fifth of the wave, and from above there is none.
- **The holes bend light** (`src/waves/medium.ts`, `wgsl/trace.wgsl`). There is no formula for space around two holes that circle each other. The
  world treats it as a glass in which light is slower near the holes: an _optical metric_. Moving glass drags light
  along, and so do moving holes. Each pixel follows its ray back through this, with the holes where they were when the
  light passed.
- **The wave takes mass with it**, a twentieth of all, most of it in the last orbits. Once it has passed you, less mass bends the light, so all
  stars sink a little towards the holes.

### What to expect

| Largest shift of a star, a million suns       | At 1 Earth–Sun distance | At 0.5 |
| --------------------------------------------- | ----------------------- | ------ |
| The strongest wave, from above                | 4.2′                    | 8.5′   |
| The same, from 60°                            | 2.8′                    | 5.6′   |
| Memory, from the side                         | 0.4′                    | 0.9′   |
| Sinking towards the holes, a quarter turn off | 2.5′                    | 5′     |

The full Moon is 30′ wide, and good eyes can tell 1′ apart. A pixel of the main picture is about 3′ to 5′, depending on your screen. So you hardly see the stars move
there, and the telescope shows the same stars enlarged. It is a window with a smaller field of view, and not an exaggeration.

### Things to look for

- **From above** (tilt 0°) stars run in circles. **From the side** (90°) they swing along a line.
- **The path of a star does not close.** It ends beside where it began: partly the memory, and more of it the lost mass. Switch "Wave" off and only
  the second is left.
- **Each hole shows the other** as a thin dark arc at its edge, bent round it.
- **The holes seem to touch before they merge.** That is their shadows. The holes themselves are smaller.

## Exact and estimated

| What                           |                   | Note                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The wave                       | **Approximation** | SEOBNRv4. Its peak is 0.394 M/r, simulations give 0.393. Only the strongest part (ℓ = 2, m = ±2) is used. For equal holes the others are weak.                                                                                                                                                                                                                                                                                |
| Shift of the stars by the wave | **Approximation** | Exact for a flat wave far from its source. Close by, parts are missing that fall off faster than 1/r. A separate calculation at 50 M, the default place, puts them at 10 to 15 % of the largest shift for stars a quarter turn from the holes, where the telescope looks, and at 35 % for the slower wave before. For stars nearer to the holes than 45° it is about 30 %, and before the merger as much as the shift itself. |
| Memory                         | **Approximation** | Favata's formula, with the energy that this wave carries.                                                                                                                                                                                                                                                                                                                                                                     |
| Bending by the holes           | **Approximation** | Exact for one hole at rest, right far away, and right for slow holes to first order in their speed. While the two are about to merge nobody has a formula. Close to the holes the picture is then plausible, not calculated from Einstein's equations.                                                                                                                                                                        |
| The last hole's spin           | **Approximation** | 0.69 of the most that is possible (Healy and Lousto). Its shadow agrees with Kerr's within 4 % in size. Single sides are off by up to 12 %.                                                                                                                                                                                                                                                                                   |
| How two holes become one       | **Choice**        | After the peak the two centres close up smoothly, within a time that suits the wave.                                                                                                                                                                                                                                                                                                                                          |
| Loss of mass                   | **Approximation** | The energy of the ℓ = 2 wave, 3.7 % during the run. The rest of the 4.8 % went in the long time before, so the run starts with 98.8 %. It passes you like a round shell of light. The real wave is stronger along the axis.                                                                                                                                                                                                   |
| No recoil                      | **Exact**         | Two equal holes without spin are symmetric, so the last one stays where it is.                                                                                                                                                                                                                                                                                                                                                |
| You                            | **Choice**        | You hover with engines on. Without them you would fall in within about half an hour from the default place. You move without delay or colour shift, so there is no view boost here.                                                                                                                                                                                                                                           |
| Nothing nearer than 25 M       | **Choice**        | There the wave has yet to form.                                                                                                                                                                                                                                                                                                                                                                                               |
| Stars and Milky Way            | **Choice**        | Made up, like in the other worlds. The telescope shows fainter ones too.                                                                                                                                                                                                                                                                                                                                                      |

## Checked

- The peak of the wave and the tone in which the last hole rings, against simulations. The start, against Einstein's formula for slow
  holes. The energy in the wave, against the mass that is missing at the end (`physics.test.ts`).
- One hole that does not spin bends light as Schwarzschild's does. Spinning, its shadow is compared with Kerr's.
- The shader runs in Node against rays that were followed in double precision with finer steps, before, during and after the merger
  (`trace.gpu.test.ts`). At the default step size half of the rays are off by less than 4e-4 rad, which is less than a pixel, and nine of ten by less
  than 1.1e-3.
- With a software graphics driver a picture takes about as long as the black hole's. Frame times on a real graphics card were not measured.

## Is this the right design?

Yes. The laws are in `src/waves`, which draws nothing, and the world is a folder of its own like all others. It shares the
pass that traces one ray per pixel with the [warp drive](warp-drive.md) and the [two black holes](two-black-holes.md). The expensive part, the
wave, is worked out once on a computer that has the tools for it, and shipped as data (_precomputation_). A test
keeps shader and reference in step (_test oracle_).

The honest alternative for the bending is to ship a simulation of the merger and follow rays through that, as
Bohn et al. did. It would be right up to the horizons, but needs far more data than a page can load. Combi and Ressler give a more careful
formula for two holes. It needs more work for each step. How much it would change in the picture was not tested.

## Sources

[Bohé et al. 2017](sources.md#bohe2017) (the wave), [Healy and Lousto 2017](sources.md#healy2017) (the last hole),
[Favata 2010](sources.md#favata2010) (memory), [Book and Flanagan 2011](sources.md#book2011) (shift of the stars),
[Madison 2020](sources.md#madison2020) (the same for memory), [Brill and Lindquist 1963](sources.md#brill1963) (two holes at rest),
[Gordon 1923](sources.md#gordon1923) (gravity as a glass), [Bohn et al. 2015](sources.md#bohn2015) (how two merging holes look),
[Combi and Ressler 2024](sources.md#combi2024) (a formula for two holes that was not used).
