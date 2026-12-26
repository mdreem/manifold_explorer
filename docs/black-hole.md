# Black hole and compact star

**What.** You fly a ship near a black hole, with or without spin, or near a compact star. There is a thin
glowing disc and a sky full of stars, and gravity bends every light ray.

**Why.** Pictures of black holes are usually films that took hours to compute. Here you can move, and
so learn what the picture is made of: why the far side of the disc stands above the hole, why one side
is brighter, what changes with the spin, and what you see after falling in.

Lengths are in units of M, the hole's mass times G/c². Without spin the horizon is at 2 M.

## How it works

### The spacetime

`src/bh/kerr.ts` uses **Kerr–Schild coordinates**, g = η + f · l⊗l. They pass through the horizon
without trouble, turn into Schwarzschild's at zero spin, and are easy to invert. The equations are
Hamilton's, with forces worked out by hand.

### The light

One full-screen shader follows each pixel's ray back from the ship (`src/bh/wgsl/kerr.wgsl`). A ray ends
on the horizon (black), on the star, on the disc, or in the sky. There are three tracers, because each
symmetry saves work:

| Tracer                 | Used for                             | What it does                                                                                                                                                               |
| ---------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Binet's orbit equation | no spin, and the star                | Every ray stays in one plane, so u = 1/r follows u″ = −u + 3u² against the angle.                                                                                          |
| Mino time              | spin, from outside the horizon       | Energy, angular momentum and _Carter's constant_ stay the same along a ray. In _Mino time_ the distance and the height angle then move independently, as in two pendulums. |
| Hamilton's equations   | inside the horizon, or just above it | The general case, in three dimensions.                                                                                                                                     |

All take RK4 steps. Their sizes were tuned with a benchmark against the same shader with tiny steps
(`bench/README.md`). Inside the horizon the constants of motion decide first which rays can have got
in at all, because one long step at the horizon used to throw some of them onto the sky.

### The disc

- It is thin, lies in the equatorial plane, goes round with the spin on circular orbits, and ends at
  the innermost stable one (ISCO).
- **Temperature** follows Page and Thorne: the flux that a steady disc has to give off, given what the
  orbits lose in energy and angular momentum. The slider sets the peak.
- **Shift.** The gas's motion and gravity change the frequency of its light by g. The light of a black
  body at T arrives as that of a black body at g·T. One table over temperature therefore gives colour and
  brightness together, beaming included.
- **Limb darkening.** Light that leaves straight up comes from deeper, hotter gas than light that
  leaves at a grazing angle: ½ + ¾ cos θ, with θ measured by the gas itself.

### The stars

A star is a point, so its image stays a dot however much gravity stretches the sky around it. It only gets
brighter. The shader compares the directions of neighbouring rays (_ray differentials_) to find by how
much (`src/render/wgsl/stars.wgsl`).

### The ship

Its path is worked out on the CPU in 64 bits with the same equations, hovering or in free fall with
thrusters. The camera is the ship's own frame of three axes and a clock (a _tetrad_), so aberration
from its motion comes out by itself.

"Circular orbit here" puts the ship on the orbit that keeps its distance and heads to the ship's right.
In the equatorial plane, or without spin, that is a circle. Off the equator of a spinning hole no circle
exists: the orbit stays on its sphere while its plane turns (a _spherical_ orbit,
[Wilkins 1972](sources.md#wilkins1972)). The speed is found numerically as the one at which the distance
neither grows nor shrinks (`sphericalVelocity` in `src/bh/kerr.ts`). Inside the light orbit there is no
such speed, and the button says so.

### Switching the effects off

The "Effects" folder has a checkbox for each part of the physics, all on at the start.

| Checkbox (name in links)                | Without it                                                                                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Light bending (`bending`)               | Rays are straight lines in Kerr–Schild coordinates: a flat ring round a black ball of the horizon's size. Light still gains and loses energy, so colours still shift. |
| Doppler + gravitational shift (`shift`) | Every source shows its own colours and brightness.                                                                                                                    |
| Brightness change (`beaming`)           | Colours shift, brightness stays. For the stars this is worked out as if all had 6500 K (**approximation**).                                                           |
| Limb darkening (`discLimb`)             | The disc sends out the same light in all directions.                                                                                                                  |

"Straight" depends on the coordinates, so the picture without bending is an illustration and not a
measurement. The difference between the two is still a fair impression of what gravity does.

## Exact and estimated

| What                                    |                   | Note                                                                                                                                                          |
| --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacetime, light paths, shadow, shifts  | **Exact**         | Up to the integrator's steps. The benchmark found mean errors below 1 of 255.                                                                                 |
| Run of temperature across the disc      | **Exact**         | For a thin, steady disc without a push from inside the ISCO.                                                                                                  |
| Limb darkening                          | **Approximation** | The law for a grey atmosphere that scatters.                                                                                                                  |
| Peak temperature                        | **Choice**        | 9000 K at the start (slider: 2000 to 30,000 K), so that the colours are visible. Discs around real stellar black holes reach about 10⁷ K and shine in X-rays. |
| Dark gap inside the ISCO                | **Choice**        | The gas falling in there is left out.                                                                                                                         |
| Light of the disc that falls back on it | Left out          | For a fast spin it acts much like a higher accretion rate ([Li et al. 2005](sources.md#li2005)).                                                              |
| Harder spectrum than a black body       | Left out          | Hot discs look 1.5 to 1.9 times hotter than they are (same paper).                                                                                            |
| Stars                                   | **Choice**        | Random, not a catalogue. Their brightening is capped at 20 times.                                                                                             |
| Smallest radius of the star             | **Exact**         | 9/4 M, Buchdahl's limit for a star of ordinary fluid. Its chequered surface is a choice.                                                                      |
| What is seen through the past horizon   | **Choice**        | Black. The coordinates do not reach it, and a hole that formed from a star has none.                                                                          |

## Checked

- The shadow's edge without spin is at an impact parameter of √27 M. With spin it is lopsided. ISCO radii
  and circular orbits come out right (`src/bh/kerr.test.ts`).
- Orbits from the orbit button keep their distance to a thousandth of M over 200 M of proper time, for
  spins up to 0.998, 10° to 82° from the axis and four headings (same file).
- The disc's flux agrees with a direct numerical integration of Page and Thorne's law, for spins of 0,
  0.5, 0.9 and 0.998 (same file).
- The Mino tracer was compared with fine steps of the general equations: at worst about 0.4 mrad off at
  the shader's step size ([PR 69](https://github.com/mdreem/manifold_explorer/pull/69)).
- The two fast tracers find the angle for limb darkening by different formulas, and give the same picture
  near zero spin. The general tracer was not compared
  ([PR 94](https://github.com/mdreem/manifold_explorer/pull/94)).
- **Not done:** a comparison pixel by pixel with a picture from gr_raytracer.

## Sources

[Visser 2007](sources.md#visser2007) (metric), [Carter 1968](sources.md#carter1968) and
[Mino 2003](sources.md#mino2003) (separation), [Bardeen, Press and Teukolsky 1972](sources.md#bardeen1972)
(orbits), [Page and Thorne 1974](sources.md#page1974) (disc), [Li et al. 2005](sources.md#li2005) (limb
darkening), [James et al. 2015b](sources.md#james2015b) (stars), [Wyman et al. 2013](sources.md#wyman2013)
(colour), [Buchdahl 1959](sources.md#buchdahl1959) (star), [gr_raytracer](sources.md#gr_raytracer)
(conventions).
