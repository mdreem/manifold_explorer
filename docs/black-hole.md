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

### The jets

A spinning hole turns the magnetic field lines that thread it, and they fling plasma out along the spin
axis (the _Blandford–Znajek process_). Without spin there are no jets, so the "Jets" checkbox then shows
nothing. The physics is in `src/bh/jet.ts` and follows [Gelles et al. 2025](sources.md#gelles2025):

- **Shape.** Field lines are curves of constant r^¾ (1 − cos θ). Only the _wall_ glows, the line that
  leaves the horizon at the equator. It widens as a paraboloid, z ∝ R^1.6, as simulated jets do.
- **Rate of turning.** The field can only be regular on the horizon if the line turns at
  Ω_H / (1 + r₊), with Ω_H the horizon's own rate (_Znajek's condition_, solved for this field).
- **Speed.** The plasma drifts with the turning field and slides along it like a bead on a turning wire.
  From the _stagnation radius_ (4 M at a spin of 0.94) it flows out, below that it falls in. A ceiling,
  Lorentz factor 3 at the start, stands for the plasma's own weight.
- **Light.** Electrons that circle round the field give off _synchrotron light_, a power law in
  frequency, F ∝ ν^−0.7. A power law stays one under any shift, so motion makes a jet brighter or
  fainter but never bluer or redder, unlike the disc. How much is g^2.7. No light goes out along the
  field, so there is a dark spot where you look straight along it.
- **Electrons.** Those that fly mostly along the field light up the jet's edges more. The galaxy M87 has
  such bright edges.

A jet is transparent, so a ray collects its light on the way and still ends on something else. The
plasma depends on one number only, the distance along the wall, so the CPU puts it into a table. The
shader follows how far the ray is from the wall and adds up a sheath of brightness sech² across it.
Where that distance changes evenly the sum has an exact form, a difference of tanh. So long steps can
not miss the wall, and rays that graze it stay finite.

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

| What                                    |                   | Note                                                                                                                                                            |
| --------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacetime, light paths, shadow, shifts  | **Exact**         | Up to the integrator's steps. The benchmark found mean errors below 1 of 255.                                                                                   |
| Run of temperature across the disc      | **Exact**         | For a thin, steady disc without a push from inside the ISCO.                                                                                                    |
| Limb darkening                          | **Approximation** | The law for a grey atmosphere that scatters.                                                                                                                    |
| Peak temperature                        | **Choice**        | 9000 K at the start (slider: 2000 to 30,000 K), so that the colours are visible. Discs around real stellar black holes reach about 10⁷ K and shine in X-rays.   |
| Dark gap inside the ISCO                | **Choice**        | The gas falling in there is left out.                                                                                                                           |
| Light of the disc that falls back on it | Left out          | For a fast spin it acts much like a higher accretion rate ([Li et al. 2005](sources.md#li2005)).                                                                |
| Harder spectrum than a black body       | Left out          | Hot discs look 1.5 to 1.9 times hotter than they are (same paper).                                                                                              |
| Jets: field and rate of turning         | **Approximation** | Within about 10 % of the full solution of a field without weight ([Tchekhovskoy et al. 2008](sources.md#tchekhovskoy2008)).                                     |
| Jets: speed                             | **Approximation** | The ceiling is an estimate. With it the speed at 100 M is that of simulated jets, about 2.3 at a spin of 0.9 ([Nakamura et al. 2018](sources.md#nakamura2018)). |
| Jets: brightness along the wall         | **Estimate**      | Electrons ∝ b² ([Broderick and Loeb 2009](sources.md#broderick2009)), times r^1.2, fitted so that the light falls as slowly as in M87. It fades out at 150 M.   |
| Jets: brightness against the spin       | **Estimate**      | A fixed share of the jet's power, which grows about as the square of the horizon's rate ([Tchekhovskoy et al. 2010](sources.md#tchekhovskoy2010)).              |
| Jets next to this disc                  | **Choice**        | Thin discs mostly come without strong jets ([Jacquemin-Ide et al. 2026](sources.md#jacquemin2026)). Their brightness against the disc is free.                  |
| Jets inside the horizon                 | Left out          | They end at the horizon.                                                                                                                                        |
| Stars                                   | **Choice**        | Random, not a catalogue. Their brightening is capped at 20 times.                                                                                               |
| Smallest radius of the star             | **Exact**         | 9/4 M, Buchdahl's limit for a star of ordinary fluid. Its chequered surface is a choice.                                                                        |
| What is seen through the past horizon   | **Choice**        | Black. The coordinates do not reach it, and a hole that formed from a star has none.                                                                            |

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
- The jets' field is regular on the horizon, the plasma's velocity has length −1 and is at right angles to
  the field, and its energy in the turning frame stays the same (`src/bh/jet.test.ts`).
- The jets' light in the shader agrees with a brute-force sum over tiny steps on the CPU, without the
  table and the constants of motion: at worst 1.5 % of white from outside, and 3 % with the general
  tracer (`src/cases/black-hole/jets.gpu.test.ts`). Not compared: jets without light bending.
- **Not done:** a comparison pixel by pixel with a picture from gr_raytracer.

## Sources

[Visser 2007](sources.md#visser2007) (metric), [Carter 1968](sources.md#carter1968) and
[Mino 2003](sources.md#mino2003) (separation), [Gelles et al. 2025](sources.md#gelles2025) (jets), [Bardeen, Press and Teukolsky 1972](sources.md#bardeen1972)
(orbits), [Page and Thorne 1974](sources.md#page1974) (disc), [Li et al. 2005](sources.md#li2005) (limb
darkening), [James et al. 2015b](sources.md#james2015b) (stars), [Wyman et al. 2013](sources.md#wyman2013)
(colour), [Buchdahl 1959](sources.md#buchdahl1959) (star), [gr_raytracer](sources.md#gr_raytracer)
(conventions).
