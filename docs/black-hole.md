# Black hole and compact star

**What.** You fly a ship near a black hole, with or without spin, or near a compact star. There is a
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

One full-screen shader follows each pixel's ray back from the ship (`src/bh/wgsl/kerr.wgsl` and the files it includes). A ray ends
on the horizon (black), on the star, on the disc, or in the sky. There are three tracers, because each
symmetry saves work:

| Tracer                 | Used for                             | What it does                                                                                                                                                               |
| ---------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Binet's orbit equation | no spin, and the star                | Every ray stays in one plane, so u = 1/r follows u″ = −u + 3u² against the angle.                                                                                          |
| Mino time              | spin, from outside the horizon       | Energy, angular momentum and _Carter's constant_ stay the same along a ray. In _Mino time_ the distance and the height angle then move independently, as in two pendulums. |
| Hamilton's equations   | inside the horizon, or just above it | The general case, in three dimensions.                                                                                                                                     |

All take RK4 steps. Their sizes were tuned with a benchmark against the same shader with tiny steps
(`bench/README.md`). Inside the horizon the constants of motion decide first which rays can have got
in at all, because one long step at the horizon used to throw some of them onto the sky. The knob "Step size"
scales the steps of all three.

Close to a fast hole, and inside the horizon, light can have _negative energy_ as counted from far away: a rocket
would have to do more work than the light carries to bring it out. No such light comes from the sky. But gas down
there can send it to you, so those rays are followed as far as the gas reaches.

### The disc

There are two kinds, because holes come in two states. One that is fed fast has a thin, dense disc and
mostly no strong jets. One that is fed slowly has a thick, hot flow that you can see through, and that is
where strong jets are found ([Narayan et al. 2022](sources.md#narayan2022),
[Jacquemin-Ide et al. 2026](sources.md#jacquemin2026)). The view "Jets" uses the thick one. A thin disc next
to jets stays possible, but nature hardly shows it.

**The thin disc**

- It lies in the equatorial plane and goes round with the spin on circular orbits, down to the innermost
  stable one (ISCO). From there gas falls into the hole, see below.
- **Temperature** follows Page and Thorne: the flux that a steady disc has to give off, given what the
  orbits lose in energy and angular momentum. The slider sets the peak.
- **Shift.** The gas's motion and gravity change the frequency of its light by g. The light of a black
  body at T arrives as that of a black body at g·T. One table over temperature therefore gives colour and
  brightness together, beaming included.
- **Limb darkening.** Light that leaves straight up comes from deeper, hotter gas than light that
  leaves at a grazing angle: ½ + ¾ cos θ, with θ measured by the gas itself.

**Streaks in the thin disc** (`src/bh/streaks.ts`)

- **Why.** A real disc is turbulent, so its gas is not equally hot all the way round. The disc also turns faster further
  in (_differential rotation_), which pulls every clump of gas into a streak that trails behind.
- **Pattern.** [Lee and Gammie 2020](sources.md#lee2020) describe it by a _random field_ that goes with the gas: streaks tilted by
  20° against the circles, with sizes in proportion to the radius, fading in about an orbit. They put in the tilt by hand.
  Here clumps are born round and the disc's own turning does the rest. The mean tilt comes out at 15° to 20° by itself, which is
  also what simulations of small patches of disc find for the magnetic field, 15° to 17° ([Guan et al. 2009](sources.md#guan2009)).
- **Why streaks fade.** A fixed pattern would wind up tighter and tighter. So each clump lives for one orbit. It is strongest after
  a quarter of it, while others are born.
- **How it is made.** The field is a sum of many clumps at random places and times ([_sparse convolution_](sources.md#lewis1989)).
  For each one the shader turns the gas back to the moment when the clump was born, where it is still round. So nothing has to be
  stored or simulated, and any moment can be looked up at once.
- **Heat.** The field changes the temperature. Colour, brightness and shift follow from that as before. The mean is lowered a little so
  that the disc gives off the same heat, which goes as T⁴. The field has a limit (2.4 times its typical size), a **choice**: otherwise a
  few tiny spots would give off most of the heat at high contrast.
- **Falling gas** keeps the pattern that it had when it left the disc, and stretches it on its way.
- **Light's travel time.** Each place is seen at the moment when its light left it, as for the [knots in the jets](#the-jets). The
  far side of the disc is seen earlier than the near side.
- **Speed.** The streaks have no slider for a speed of their own: gravity fixes how fast gas goes round at each distance, and the Doppler
  shift comes from the same motion. "Speed of time" makes everything go faster at once.
- **Small streaks.** Where a clump is smaller than a pixel it would flicker. The shader compares neighbouring pixels and fades it
  into the average.

**The gas that falls in from the thin disc** (`src/bh/plunge.ts`)

- **Motion.** Below the ISCO no circle is stable. The gas keeps the energy and angular momentum that it had
  there and falls freely, so its path has a closed form ([Mummery and Balbus 2022](sources.md#mummery2022)).
  Simulations of thin discs follow it closely for slow spins, and less well at a spin of 0.9, where the way down is
  short ([Rule et al. 2026](sources.md#rule2026)).
- **Heat.** Page and Thorne's disc is cold at the ISCO, because they let nothing pull on its edge.
  Magnetic fields do pull: the falling gas hands back a little of its angular momentum, 1 % at the start.
  The work of this pull leaves the edge as light. It adds only a few percent to the light of the whole
  disc, but all of it close in, so the edge gets nearly as hot as the hottest part.
- **On the way down** the gas neither gains nor loses heat. It is stretched, which cools it, and squeezed
  flat, which heats it. The sum is a slow rise ([Mummery et al. 2024](sources.md#mummery2024), eq. A33).
- **The seam.** The disc's formula and the falling gas's each fail close to the ISCO. Joined right at it,
  they leave a dark line with a kink. Such cusps are "almost certainly unphysical": turbulence carries gas
  over the edge from some way out, and simulations change smoothly there
  ([Mummery, Mori and Balbus 2024](sources.md#mummery2024b), [Zhu et al. 2012](sources.md#zhu2012)). So
  within 20 % of the ISCO the temperature follows a smooth curve that meets both.
- **What you see.** The gas dims to black by redshift, not at an edge. So the dark middle is smaller than
  the shadow: it is the picture of the horizon itself, the _inner shadow_.
- The slider "Pull of the falling gas" at 0 brings back the dark gap of the older models.

**The thick, hot flow** (`src/bh/flow.ts`)

- **Motion.** The gas is held up by the magnetic field that it dragged in more than by going round (a
  _magnetically arrested disc_). It turns slower than a thin disc and drifts in all the way, without any
  edge at the ISCO. The app blends orbit and free fall by a formula fitted to such simulations
  ([Bhusal et al. 2026](sources.md#bhusal2026)). The formula is that of [Pu et al. 2016](sources.md#pu2016), with a share of
  free fall that grows inwards. The slider "Falling inwards" sets this share far out, from the fit (5 %) to
  the older model (50 %).
- **Density** follows from this: the same mass passes every radius.
- **Shape.** Its mean height is 0.3 of the radius outside (slider "Thickness": 0.1 to 0.5) and half of that near the hole, where the jets'
  field squeezes it. That field also keeps the gas out of the funnel round the axis.
- **Light.** Hot electrons circle round the magnetic field and give off synchrotron light. Unlike the jets'
  electrons these have a temperature, so the light dies away above a _critical frequency_, and a shift does change the
  colour. The app uses the known spectrum and tables its colour by that frequency.
- **See-through or not.** A ray adds up light at three places per step and still ends on the sky or the horizon. At each place
  the gas also absorbs, in red, green and blue apart. So it dims its own light from further back, the jets behind it and the sky.
  How strongly it absorbs depends on the same number as its colour, so both stand in one table. Where the gas is too cool for
  any visible light the ray does not look it up at all.

<a id="how-see-through-the-thick-flow-is"></a>**How see-through is it?** Gas that sends out light also absorbs it, by Kirchhoff's law. The
_optical depth_ counts how often the light would be absorbed on its way: 1 is the border between see-through and
opaque. The absorption follows from the light, with no new number. For a hole of 10 Suns fed at 10⁻⁶ of the
Eddington rate (0.1 of the infalling mass's energy turned into light), seen from 27.5 M near the equator at spin 0.94,
a test finds:

| Optical depth in green light (550 nm)      | Densest ray |
| ------------------------------------------ | ----------- |
| At the start: 30 billion K, thickness 30 % | 0.16        |
| Electrons at 15, 70 and 200 billion K      | 0.10 – 0.15 |
| Thickness 10 %                             | 0.29        |
| With twice the magnetic field              | 0.46        |
| Fed ten times as fast                      | above 3     |

A typical ray has 0.01, and 9 in 10 have less than 0.05. In red the densest ray has 0.24, in blue 0.09. So the gas is
see-through for this hole, but would not be for one that is fed ten times as fast. The electrons' temperature
matters little, because hotter ones send out more light but absorb less for the same light.

**The feeding rate.** The slider "Feeding" goes from 10⁻⁷ to 10⁻⁴ of the Eddington rate, the rate at which the light of
infalling gas would blow it away. For the thick flow it changes:

- **Density ∝ Ṁ** and **field ∝ √Ṁ**, as a field that holds the gas back grows with it. So the light grows faster than
  the feeding while the gas is see-through. Once it is opaque it only shines as its heat allows, like a black body.
- **Jets ∝ Ṁ^1.85.** Their electrons' number goes with B² ∝ Ṁ and each one's light with B^1.7. The jet's _power_ only grows
  as Ṁ.
- **Exposure.** The gas's brightness changes by a factor of thousands, so the picture is exposed for its brightest part. The line
  at the bottom gives the real brightness in green light against the Sun's surface, for a hole of 10 Suns.

What it leaves out, by the papers:

- **Cooling.** Above about 3·10⁻⁷ of the Eddington rate the gas loses its heat to its own light faster than it gains any
  ([Singh et al. 2025](sources.md#singh2025), who find 10^−5.5 with an Eddington rate ten times smaller). Then the electrons cool, and
  jets of fast-spinning holes get up to about half as efficient. The app keeps the electrons' temperature where its slider is. So the
  fast end of the slider is an extrapolation: turn the temperature down by hand.
- **The end of hot flows.** Models have no hot flow above roughly 1 % of the Eddington rate ([Yuan and Narayan 2014](sources.md#yuan2014):
  0.06 to 0.08 times the gas's viscosity number α, which is about 0.1). There a thin disc takes over, but not by the thick one getting
  thinner everywhere: it moves in from outside, with hot gas left inside. The app doesn't draw that, so the two kinds stay a choice.

**Why this model of the motion?** At a spin of 0.94 and from 1.5 to 30 M, the models were compared with a fit
to one simulation ([Chael et al. 2021](sources.md#chael2021)). The numbers are the average factors by which they are off:

| Model                                                                     | Infall | Turning |
| ------------------------------------------------------------------------- | ------ | ------- |
| Bhusal et al. 2026, a preprint (used)                                     | 1.6    | 1.3     |
| Pu et al. 2016, half orbit and half free fall                             | 5.3    | 1.15    |
| [Cárdenas-Avendaño et al. 2023](sources.md#cardenas2023), standard values | 2.2    | 1.4     |
| The same, fitted here to the yardstick                                    | 1.9    | 1.07    |

The yardstick itself holds for one spin only, and its gas comes to rest at the horizon, so it can't be used by a ship
that flies in. Part of its formula was put together anew, because the layout was lost in the text that could be read. The
used model turns too fast further out: 95 % of a circular orbit's angular momentum at 15 M, where the simulation has about 65 %.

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
  such bright edges. The number of electrons stays the same when you switch, so in all they give off less.

A jet is transparent, so a ray collects its light on the way and still ends on something else. The
plasma depends on one number only, the distance along the wall, so the CPU puts it into a table. The
shader follows how far the ray is from the wall and adds up a sheath of brightness sech² across it.
Where that distance changes evenly the sum has an exact form, a difference of tanh. So long steps can
not miss the wall, and rays that graze it stay finite.

**What it costs.** Near the wall each third of a step is cut into 4 pieces, or 8 when the jets shine out to more than 225 M and steps
are long. With 24 pieces no pixel of the view "Jets" changes by more than 1 of 255. Jets, knots and thick gas each have their own
_specialised_ version of the shader, so what is switched off is not in the program at all.

**Knots.** Bright knots move out along the jets of M87 and of quasars. [Li and Pu 2025](sources.md#li2025) model them
as patches that glow 20 to 160 times brighter than the jet and go with its plasma. Here they are patches of the wall,
as all of a jet's light comes from there (`src/bh/knots.ts`). The flow is steady, so whatever it carries is a fixed pattern in
two numbers that a piece of plasma keeps: when it passed the place where knots light up, and at which angle. A table holds how
long the plasma has taken to each radius and how far it has turned. A knot stretches by itself as the plasma speeds up.

Light takes time to arrive, and the plasma is nearly as fast as light. So the shader works out _when_ each place on a ray is seen,
and looks up the knots for that time ("slow light", [Tsunetoe et al. 2025](sources.md#tsunetoe2025)). A knot in the jet that comes at you
almost keeps up with its own light, so it seems faster than light (_superluminal motion_), and looks longer. The one that
goes away seems slow and short. In the shader the time along a ray would need tiny steps, as it grows with the square of the
distance. But most of it has an exact form, and only the smooth rest is added up.

**From far away.** The view "A jet from far away" is 3,000 M out. M87's jet keeps this shape from about 10 M to 400,000 M
([Nakamura et al. 2018](sources.md#nakamura2018)), and [Zhang et al. 2026](sources.md#zhang2026) draw a steady jet with the
same wall out to 100,000 M. The menu "Jets shine out to" goes that far. Two things differ from close by:

- **Brightness.** 1,000 M out the jet is very roughly 100 million times fainter than at its foot. Papers draw it on a
  logarithmic scale. Here "Longer exposure" multiplies the jets' light by a power of ten, as a long exposure does, and the
  foot burns out. Only the jets are brightened, not the stars or the disc.
- **Narrowness.** A jet that widens as R ∝ z^0.6 looks ever thinner from the hole: at 100,000 M its half-angle is about 1°. So rays take
  smaller steps the closer they are to the axis, down to the jet's own width. A ray may also follow the wall for a
  long way while the light changes. So each piece takes the light at the middle of its sech² sum, not at its nearest point.

### The stars

A star is a point, so its image stays a dot however much gravity stretches the sky around it. It only gets
brighter. The shader compares the directions of neighbouring rays (_ray differentials_) to find by how
much. The knob "Sky" chooses between two skies.

**Real stars** (`src/render/real-stars.ts`, `src/render/wgsl/real-stars.wgsl`), the default

- **Data.** Position, brightness and colour of the 118,216 stars of the [Hipparcos catalogue](sources.md#hipparcos1997), as
  seen from Earth. Nothing is added: there is no Milky Way, except where the catalogue's own stars crowd.
  The file's licence allows only non-commercial use ([terms](../public/stars/LICENSE.md)).
- **Which way.** The hole's spin axis points to the celestial north pole, close to Polaris. The start looks towards Orion.
- **Light.** The colour index B−V gives a temperature ([Ballesteros 2012](sources.md#ballesteros2012)), so shift and beaming follow
  from the black-body table, as for the disc. The light of a star follows its magnitude: 5 more is 100 times
  fainter. The scale is set so that stars of magnitude 6.5, the faintest that a good eye sees, just show at the start.
- **Finding them.** A pixel can't go through 118,000 stars. A _spatial index_ cuts the sky into cells that each list their own
  stars, so a pixel looks at a handful. There are three grids, with fine cells for the many faint stars and wide ones for the few bright
  ones. Every face of the cube of cells repeats a rim of its neighbours, so no star is cut at an edge.
- **Crowds.** Where the sky is squeezed so much that a pixel covers many cells, the stars merge into their mean light. The faint ones
  do so first.
- **Boosts.** At 0.9 c a star like the Sun straight ahead looks 1.0 magnitude brighter and a red one of 3500 K 3.2, because their
  infrared light moves into view. A hot star of 10,000 K gets 0.2 _fainter_: its light was mostly blue already, and what a boost adds
  is shared with the smaller patch of sky that it is squeezed into. So stars show that are up to about magnitude 9.7 at rest. The
  catalogue has all stars down to between 7.3 and 9, depending on the place in the sky, and only a selection below that. **What is
  missing** ahead of a fast ship are therefore mostly faint red stars.

**Invented stars** (`src/render/wgsl/stars.wgsl`)

- Places, colours and brightness come from random numbers, with a band like the Milky Way. This sky is denser and shows the lensing more
  clearly. The other worlds with stars use it.

### The ship

Its path is worked out on the CPU in 64 bits with the same equations, hovering or in free fall with
thrusters. The camera is the ship's own frame of three axes and a clock (a _tetrad_), so aberration
from its motion comes out by itself.

The thrusters give a constant proper acceleration a. In flat space that would mean β = tanh(aτ/c) after the
ship's own time τ: ever closer to 1, and never there.

**Another hole under the ship.** When you change the spin or the centre, the ship keeps its place and looks where
it looked. A hovering ship hovers on. A falling one keeps its speed and heading as measured by an observer at rest in the
Kerr–Schild time slices, who exists everywhere, and gets the momentum that belongs to them round the new hole
(`sameVelocity` in `src/bh/kerr.ts`). So dragging the slider there and back changes nothing. If the ship can not hover at
its place, it is lifted just far enough. Only a falling ship that would be inside the star or the inner horizon starts anew.

**How close the ship hovers.** It lets go a little before the _static limit_, where 2r³/(r⁴ + a²z²) = 1: at 2.17 M instead of 2 M without spin. Up to that
limit an engine could keep a ship at rest, with a push that grows without end. Below it space itself is dragged round, and
only a ship that goes round with the hole could still keep its distance, down to the horizon.

"Circular orbit here" puts the ship on the orbit that keeps its distance and heads to the ship's right.
In the equatorial plane, or without spin, that is a circle. Off the equator of a spinning hole no circle
exists: the orbit stays on its sphere while its plane turns (a _spherical_ orbit,
[Wilkins 1972](sources.md#wilkins1972)). The speed is found numerically as the one at which the distance
neither grows nor shrinks (`sphericalVelocity` in `src/bh/kerr.ts`). Inside the light orbit there is no
such speed, and the button says so.

### The map

The map shows the plane of you, the hole and your view, or of your orbit while you fall. On it, 25 rays go across the middle
of the picture, along the plane as well as they can. Each is followed back to where its light comes from: the sky, the disc, the star, or nowhere
(dark). `src/bh/ray-path.ts` does this on the CPU with Hamilton's equations, and ends rays by the same rules as the shader. A test
compares it with the Mino-time tracer. With spin, rays leave the plane. Then the map shows them from above.

Close to the hole this explains the view best: in "Just above the horizon" you look straight away from the hole, and still
rays at the picture's edge bend back round it to the disc behind you.

### Switching the effects off

The "Effects" folder has a checkbox for each part of the physics, all on at the start.

| Checkbox (name in links)                | Without it                                                                                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Light bending (`bending`)               | Rays are straight lines in Kerr–Schild coordinates: a flat ring round a black ball of the horizon's size. Light still gains and loses energy, so colours still shift. |
| Doppler + gravitational shift (`shift`) | Every source shows its own colours and brightness.                                                                                                                    |
| Brightness change (`beaming`)           | Colours shift, brightness stays. For the invented stars this is worked out as if all had 6500 K (**approximation**).                                                  |
| Limb darkening (`discLimb`)             | The disc sends out the same light in all directions.                                                                                                                  |
| Streaks in the disc (`discStreaks`)     | The disc's average, the same all the way round.                                                                                                                       |

"Straight" depends on the coordinates, so the picture without bending is an illustration and not a
measurement. The difference between the two is still a fair impression of what gravity does.

## Exact and estimated

| What                                              |                   | Note                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacetime, light paths, shadow, shifts            | **Exact**         | Up to the integrator's steps. The benchmark found mean errors below 1 of 255.                                                                                                                                                                                                                                                                                                               |
| Run of temperature across the thin disc           | **Exact**         | For a thin, steady disc with the given pull at its edge, from 1.2 ISCO radii out.                                                                                                                                                                                                                                                                                                           |
| Real stars: place and brightness                  | **Exact**         | As catalogued, rounded to 20″ and 1/16 magnitude. Bending brightens a star at most 20 times, which only matters almost exactly on the ring round the hole. Double stars are one dot, and variable stars keep still.                                                                                                                                                                         |
| Real stars: colour and shift                      | **Approximation** | Each star is a black body at the temperature of its colour. Dust reddens some, which then count as cooler than they are.                                                                                                                                                                                                                                                                    |
| Real stars: distance                              | **Approximation** | All are infinitely far away, as for the other sky.                                                                                                                                                                                                                                                                                                                                          |
| Real stars: glare round bright ones               | **Choice**        | A faint disc of three times the dot's width, as eyes and lenses make it, so that bright stars look larger.                                                                                                                                                                                                                                                                                  |
| Real stars: direction of the sky                  | **Choice**        | North along the spin axis, Orion behind the hole at the start.                                                                                                                                                                                                                                                                                                                              |
| Limb darkening                                    | **Approximation** | The law for a grey atmosphere that scatters.                                                                                                                                                                                                                                                                                                                                                |
| Streaks: how the gas carries and stretches them   | **Exact**         | For the orbits and the free fall of this model, with the light's travel time. That the gas takes no new clumps along below 0.8 ISCO radii is an estimate.                                                                                                                                                                                                                                   |
| Streaks: shape and tilt                           | **Approximation** | Round clumps that are sheared, 1 orbit long. Only their statistics mean something, not the single streak. "Round" is meant in ln r and angle, without the bending of space.                                                                                                                                                                                                                 |
| Streaks: contrast                                 | **Estimate**      | 0.15 as a power of ten at the start. Simulations give 0.1 to 0.2, quasars have been explained with 0.35 to 0.5 ([Dexter and Agol 2011](sources.md#dexter2011)).                                                                                                                                                                                                                             |
| Streaks: size                                     | **Choice**        | 10 % of the radius at the start, so that they can be seen. By the simulations of Guan et al. that belongs to a disc about 0.3 to 0.5 radii thick. One of 0.1 would have clumps of 2 to 4 %, thinner ones even smaller.                                                                                                                                                                      |
| Peak temperature                                  | **Choice**        | 9000 K at the start (slider: 2000 to 30,000 K), so that the colours are visible. Discs around real stellar black holes reach about 10⁷ K and shine in X-rays.                                                                                                                                                                                                                               |
| Gas falling from the ISCO: motion                 | **Approximation** | Free fall. Simulations agree best for slow spins; at a spin of 0.9 the gas is not yet that fast before it is swallowed.                                                                                                                                                                                                                                                                     |
| Gas falling from the ISCO: heat                   | **Approximation** | No heat gained or lost, pressure from radiation. Simulations find some extra heating.                                                                                                                                                                                                                                                                                                       |
| Temperature within 20 % of the ISCO               | **Estimate**      | A smooth curve between disc and falling gas. That it is smooth comes from simulations, the 20 % does not.                                                                                                                                                                                                                                                                                   |
| Pull on the disc's edge                           | **Estimate**      | 1 % of the angular momentum. Models fitted to simulations use about that, some simulations find up to 20 %. It grows with the spin, which is left out.                                                                                                                                                                                                                                      |
| Falling gas is opaque                             | **Choice**        | True for a hole fed at about a tenth of the Eddington rate or more.                                                                                                                                                                                                                                                                                                                         |
| Thick flow: motion                                | **Approximation** | On average within a factor of 1.8 (infall) and 1.6 (turning) of the simulations, by the paper's own account. It is a preprint. The same at every height.                                                                                                                                                                                                                                    |
| Thick flow: height                                | **Estimate**      | Simulations give 0.11 to 0.17 at 3 M, and find it even beyond about 15 M and half as much further in. The outer 0.3 is a typical value.                                                                                                                                                                                                                                                     |
| Thick flow: heat and field of the gas             | **Estimate**      | Temperature ∝ r^−0.84, field² ∝ density / r, as in models of the Milky Way's centre. 30 billion K at 5 M at the start.                                                                                                                                                                                                                                                                      |
| Thick flow in visible light                       | **Choice**        | Stands for a hole of about 10 Suns that is fed very slowly, with 300,000 gauss at 5 M. The flow round M87's hole glows in radio waves instead.                                                                                                                                                                                                                                              |
| Thick flow: light absorbed on the way             | **Exact**         | For this model's gas, by Kirchhoff's law. Red, green and blue stand for 610, 550 and 465 nm each. See [above](#how-see-through-the-thick-flow-is).                                                                                                                                                                                                                                          |
| Thick flow: density and field against the feeding | **Approximation** | As long as the gas doesn't cool by its own light, below about 3·10⁻⁷ of the Eddington rate ([Singh et al. 2025](sources.md#singh2025)).                                                                                                                                                                                                                                                     |
| Thick flow: exposure                              | **Choice**        | The brightest gas always looks equally bright, times the slider "Disc brightness". Stars and sky are not dimmed with it.                                                                                                                                                                                                                                                                    |
| Thick flow: clumps and flicker                    | Left out          | Simulated flows are ragged and change all the time. This is their average.                                                                                                                                                                                                                                                                                                                  |
| Light of the disc that falls back on it           | Left out          | For a fast spin it acts much like a higher accretion rate ([Li et al. 2005](sources.md#li2005)).                                                                                                                                                                                                                                                                                            |
| Harder spectrum than a black body                 | Left out          | Hot discs look 1.5 to 1.9 times hotter than they are (same paper).                                                                                                                                                                                                                                                                                                                          |
| Jets: field and rate of turning                   | **Approximation** | Within about 10 % of the full solution of a field without weight ([Tchekhovskoy et al. 2008](sources.md#tchekhovskoy2008)).                                                                                                                                                                                                                                                                 |
| Jets: speed                                       | **Approximation** | The ceiling is an estimate. With it the speed at 100 M is that of simulated jets, about 2.3 at a spin of 0.9 ([Nakamura et al. 2018](sources.md#nakamura2018)).                                                                                                                                                                                                                             |
| Jets: brightness along the wall                   | **Estimate**      | Electrons ∝ b² ([Broderick and Loeb 2009](sources.md#broderick2009)), fewer below 10 M where the jet still fills up, times r^−0.5. The last is fitted: with the top speed at its start value, M87's jet seen from 17° then falls off as z^−1.8, as observed over some hundred M. It stays between −1.5 and −2 from 30 M to 100,000 M. The jet fades out at 150 M, or further out if chosen. |
| Jets: how knots move and stretch                  | **Exact**         | For the plasma of this model, with the light's travel time. Numerically to within 3 % of white.                                                                                                                                                                                                                                                                                             |
| Jets: brightness and width of knots               | **Estimate**      | 20 times the jet's at the start and 0.13 of its radius, as in a model of M87 about 1,000 M out ([Li and Pu 2025](sources.md#li2025)). That the width is the same share nearer the hole is assumed.                                                                                                                                                                                          |
| Jets: how often knots come, where, how long       | **Choice**        | Every 60 M on average, at random angles, 8 M long, lit from 1.1 to 2 stagnation radii on. What sets this is unknown. The paper's knots are 100 to 600 M long and shine for up to about 200 M of time, so here they don't fade by themselves.                                                                                                                                                |
| Jets: brightness against the spin                 | **Estimate**      | A fixed share of the jet's power, which grows about as the square of the horizon's rate ([Tchekhovskoy et al. 2010](sources.md#tchekhovskoy2010)).                                                                                                                                                                                                                                          |
| Jets next to a thin disc                          | **Choice**        | Thin discs mostly come without strong jets ([Jacquemin-Ide et al. 2026](sources.md#jacquemin2026)).                                                                                                                                                                                                                                                                                         |
| Jets: longer exposure                             | **Choice**        | Free, for the jets alone. In the view from far away 10^6.7.                                                                                                                                                                                                                                                                                                                                 |
| Brightness of jets against either disc            | **Choice**        | Free.                                                                                                                                                                                                                                                                                                                                                                                       |
| Jets and thick flow inside the horizon            | Left out          | They end at the horizon. The gas falling from a thin disc is drawn on down to 1 M.                                                                                                                                                                                                                                                                                                          |
| Stars                                             | **Choice**        | Random, not a catalogue. Their brightening is capped at 20 times.                                                                                                                                                                                                                                                                                                                           |
| Smallest radius of the star                       | **Exact**         | 9/4 M, Buchdahl's limit for a star of ordinary fluid. Its chequered surface is a choice.                                                                                                                                                                                                                                                                                                    |
| What is seen through the past horizon             | **Choice**        | Black. The coordinates do not reach it, and a hole that formed from a star has none.                                                                                                                                                                                                                                                                                                        |

## Checked

- The shadow's edge without spin is at an impact parameter of √27 M. With spin it is lopsided. ISCO radii
  and circular orbits come out right (`src/bh/kerr.test.ts`).
- Orbits from the orbit button keep their distance to a thousandth of M over 200 M of proper time, for
  spins up to 0.998, 10° to 82° from the axis and four headings (same file).
- The disc's flux agrees with a direct numerical integration of Page and Thorne's law, for spins of 0,
  0.5, 0.9 and 0.998 (same file).
- The Mino tracer was compared with fine steps of the general equations: at worst about 0.4 mrad off at
  the shader's step size ([PR 69](https://github.com/mdreem/manifold_explorer/pull/69)).
- After each step the Mino tracer moves distance and speed the shortest way back to the values that the constants allow. Correcting
  the speed alone blew up tiny errors where a ray turns round, which showed as arcs in the starry sky. Over a fan of rays that turn at
  all distances, the shader's long steps now differ from fine ones by less than 0.2 mrad, a third of a pixel; before it was 2 mrad.
- The two fast tracers find the angle for limb darkening by different formulas, and give the same picture
  near zero spin. The general tracer was not compared
  ([PR 94](https://github.com/mdreem/manifold_explorer/pull/94)).
- The jets' field is regular on the horizon, the plasma's velocity has length −1 and is at right angles to
  the field, and its energy in the turning frame stays the same (`src/bh/jet.test.ts`).
- The jets' light in the shader agrees with a brute-force sum over tiny steps on the CPU, without the
  table and the constants of motion: at worst 1.5 % of white from outside, and 3 % with the general
  tracer (`src/cases/black-hole/jets.gpu.test.ts`). Knots too, against their
  exact places and times, also from 3,000 M and 30,000 M: at worst 3 % of white, and 6 % for single rays of the general tracer. Without light bending there is
  no such comparison, only a check that the picture is nearly the same from 60 M.
- Knots follow the plasma's velocity (`src/bh/knots.test.ts`).
- The falling gas has a velocity of length −1, keeps its two constants, and obeys the equations of motion
  through the horizon. The light added by the pull carries exactly the work that the pull does
  (`src/bh/plunge.test.ts`).
- The thick flow is slower than light at every height for spins up to 0.998 and crosses the horizon smoothly.
  The spectrum agrees with a direct integration (`src/bh/flow.test.ts`).
- What the thick flow absorbs agrees with a separate calculation from Planck's full law, from 10⁻⁷ to 10⁻⁴ of the Eddington rate: the share of the
  sky's light that gets through is at worst 3 % off (`src/cases/black-hole/gas.gpu.test.ts`).
- Both discs in the shader agree with a brute-force trace on the CPU, for every tracer that draws them and from inside
  the horizon: at worst 2 % of white for the thin one and 3 % for the thick one
  (`src/cases/black-hole/gas.gpu.test.ts`). Not compared: either without light bending.
- The thick flow's optical depth stays below 1 (`src/cases/black-hole/opacity.test.ts`).
- Dragging the spin there and back in 400 steps leaves a falling ship's place and momentum the same to nine digits, also inside the
  horizon (`src/cases/black-hole/sim.test.ts`).
- **Not done:** a comparison pixel by pixel with a picture from gr_raytracer.

## Sources

[Visser 2007](sources.md#visser2007) (metric), [Carter 1968](sources.md#carter1968) and
[Mino 2003](sources.md#mino2003) (separation), [Gelles et al. 2025](sources.md#gelles2025) (jets), [Zhang et al. 2026](sources.md#zhang2026) (jets far out),
[Li and Pu 2025](sources.md#li2025) and [Tsunetoe et al. 2025](sources.md#tsunetoe2025) (knots), [Bardeen, Press and Teukolsky 1972](sources.md#bardeen1972)
(orbits), [Page and Thorne 1974](sources.md#page1974) (disc), [Li et al. 2005](sources.md#li2005) (limb
darkening), [Agol and Krolik 2000](sources.md#agol2000), [Mummery and Balbus 2023](sources.md#mummery2023) and
[Mummery et al. 2024](sources.md#mummery2024) (pull and falling gas), [Bhusal et al. 2026](sources.md#bhusal2026),
[Pu et al. 2016](sources.md#pu2016), [Yuan et al. 2003](sources.md#yuan2003), [Broderick et al. 2011](sources.md#broderick2011),
[Mahadevan et al. 1996](sources.md#mahadevan1996) and [Dexter 2016](sources.md#dexter2016) (thick flow),
[Blandford and Znajek 1977](sources.md#blandford1977) and [Znajek 1977](sources.md#znajek1977) (what drives the jets), [Hipparcos](sources.md#hipparcos1997) and [Ballesteros 2012](sources.md#ballesteros2012) (real stars), [James et al. 2015b](sources.md#james2015b) (stars), [Wyman et al. 2013](sources.md#wyman2013)
(colour), [Buchdahl 1959](sources.md#buchdahl1959) (star), [gr_raytracer](sources.md#gr_raytracer)
(conventions).
