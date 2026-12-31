# Near light speed: the relativistic city

**What.** An endless city of houses, parks, traffic and people in which light travels at 40 m/s (you can
change it). Walk or fly near that speed and see what a camera would record.

**Why.** Special relativity is mostly taught with clocks and rods. What you would _see_ is different,
since light takes time to arrive: a fast car looks turned rather than squashed, the street ahead
bunches up, a red light turns green. A slow light brings that to the scale of a street. The aim is
the right picture in every respect that can be computed: place, time, colour, brightness and shadow.

## How it works

### Where things are seen, and when

- **Everything that moves is solved in its own rest frame** (`src/relativity/wgsl/motion.wgsl`). There a car
  has its full length and its wheels turn about a fixed axle. For each corner of it, the shader finds
  the moment at which its light had to set out to be in the picture. Going back to the city's frame
  then gives contraction, delay and the turned look together. Walkers and wheels move on board too, so
  you see each limb as it was at its own moment.
- **Your own motion** turns the directions from which light comes (_aberration_). View boost and own speed
  add as Einstein's law says.
- **Your clock** runs slower than the city's, so its traffic seems to hurry.
- **Cars never brake.** They drive on a _green wave_, so their paths through spacetime are straight and
  their light can be traced back exactly (`src/city/traffic.ts`).

### Colour and brightness

Light seen with the Doppler factor D = ν_seen/ν_emitted has the spectral radiance

L(λ) = D⁵ · I(Dλ) · R(Dλ), with sunlight I and the surface's reflectance R.

Seen from a moving car, the sunlight is itself shifted, by D_in. Then
L(λ) = D⁵ · D_in³ · I(D_in·D·λ) · R(D·λ).

- **Sunlight** is the standard spectrum ASTM G173-03, from 280 to 4000 nm, with the gaps that ozone,
  oxygen and water vapour leave. The light of the sky is what remains of the same standard without
  the direct sun. (`scripts/relativity/build_sunlight.py`)
- **Reflectance** is not known: a picture has three numbers per spot and no spectrum. It is guessed as
  five smooth bands: red, green, blue, infrared and ultraviolet. The last two depend on the material,
  for example six times as much infrared as visible light for leaves. At rest the painted colours come
  out unchanged.
- **Heat.** Everything glows at 295 to 310 K. From about 0.96 c on, that glow moves into the visible ahead of you.
  Fast cars show it much sooner: they reflect the warmth of the street, and that shifts it [twice](#light-that-moving-things-get).
- **Traffic lights** send out one wavelength each (632, 592, 512 nm), so their shift is exact.
- All of this is linear, so it is summed once into tables over D (`src/relativity/spectrum.ts`). A
  pixel only looks up its shift.
- **Eyes adapt** to the average brightness. Without that, ahead would be white and behind black.

### Shadows

A shadow map stores, for each spot on the ground, how high the thing is that shades it
(`src/render/curved/sun-shadows.ts`). What moves casts its shadow in its own frame, where the sun stands
elsewhere. Its shadow is a fixed spot on board, and so is contracted and older than the car above it.
Shade gets the colour of the sky.

### Light that moving things get

A moving surface gets light from all sides, each with a shift of its own. The average over the half of the
sky that it faces has a closed form (`received_around` in `src/relativity/wgsl/motion.wgsl`, checked by
numerical integration). A point of a wheel or a leg takes the speed of the whole and its own together, by the
relativistic addition of velocities (`composed`). So the top of a wheel gets more light than the car above it.

**A moving mirror shifts twice.** An oncoming car gets the street's light shifted by D, and sends it on shifted by D
again. At 0.8 c D is 3, so what arrives is shifted by 9: warmth of 22 °C then looks like the light of a body at 2700 K.
Seen head-on by somebody at rest, a white front is as bright as a white wall in the sun at 0.75 c, 15 times as bright at 0.8 c and 2000 times at 0.9 c.
The car's own warmth is shifted only once, and stays invisible.

**How it is summed.** On board, the warmth that matters comes from a round spot ahead. The way it fades with the
angle ψ is exp(k cos ψ), the _von Mises-Fisher distribution_, the sphere's version of the bell curve. How much of
that falls on a tilted surface has a good short formula (`heat_around` in `src/relativity/wgsl/spectral.wgsl`).

### Drawing less

A fast observer has nearly the whole city in view, but most of it is behind the first houses. Whether
a house hides something does not depend on speed, because a boost only turns light rays. So an
_occlusion horizon_ is worked out for the city at rest and holds for every speed
(`src/city/horizon.ts`).

Houses, cars and people are drawn up to the view distance, where the haze has hidden them completely, so none of them appears
or vanishes in sight. Lamps, benches and parked cars shrink away sooner, at 130 m.

### Switching the effects off

The "Effects" folder has a checkbox for each part of the physics (`src/cases/effects.ts`), all on at the start.
Taking one part away shows what it does. What is left is then **not** a possible world: the parts belong
together.

| Checkbox (name in links)           | Without it                                                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour shift (`doppler`)           | Things keep the colours and the brightness that they have at rest.                                                                                                      |
| Brightness change (`beaming`)      | Colours shift, brightness stays.                                                                                                                                        |
| Aberration (`aberration`)          | Things appear in the directions in which somebody at rest sees them, in the colours of your speed.                                                                      |
| Light delay (`delay`)              | Cars and people appear where they are now, by the city's clocks. Nobody could see that.                                                                                 |
| Length contraction (`contraction`) | Cars and people keep their length: they are made longer on board by what contraction then takes away. Each wheel is drawn at one moment, as its rim would outrun light. |
| Heat glow (`heat`)                 | Things send out no light by their own warmth, and reflect none of the street's.                                                                                         |
| Shadows (`shadows`)                | The sun reaches everything.                                                                                                                                             |

On the twins' trip there is one more, "Show what is too dark" (`dark`). It is the only one that adds something
unreal, see [below](#the-twins-trip).

With fast cars and no light delay you see contraction alone, the picture that most textbooks draw.

## The twins' trip

**What.** One twin waits under a clock, the other drives up the street and back at 0.6 c and comes home
younger: 10 seconds at home, 8.1 on the road. "Twins' trip" in the panel lets you be either of them. Two tours
show it: "The twin paradox" asks who will be younger, lets you guess, and finds the answer from both seats. "What is “now” at home?"
is for those who then ask what became of "moving clocks go slow".

**Why here.** The paradox is about clocks, and this city already shows clocks as they would be seen: late, shifted, at the pace of the
Doppler factor. With light at 10 m/s a trip fits into a street and takes seconds, and nothing has to be exaggerated.

**What helps to see it:**

- **Clocks along the street**, one for each second that light needs from home, all in agreement with home's. The traveller can
  compare their own clock with each of them on the spot, with no light delay to argue about. The one at the turn stands
  three metres before you when you stop there, so that you can read it: it is 0.35 s late.
- **A clock on the roof of the car**, for the twin who stays.
- **The map** becomes a spacetime diagram: both ways with a mark per second, the light that arrives now (yellow) and
  what is "now" for you (violet). Beside it stand your own clock, the other's as you see it, and the other's as
  you reckon it, with their paces. "The map shows" picks less: only the clocks, or the ways without "now". Or it shows what each
  twin saw: the other's clock slow, then fast, and for how long.
- **A bar at the bottom** with the start, the turn and the end, filled by your own clock. In the tour the bar of the tour takes its place.
- **Reading first**: the trip waits while the card of the world is open, and in the tours nothing moves while there is much to read.
- **Speed of time**: at 0 everything stands still, for example at the turn.

**How it works** (`src/relativity/round-trip.ts`). The way is made of stretches of even speed and of even push, straight lines and
hyperbolas in spacetime, so every question has a formula. Under a push a the rapidity η grows by a in each
second on board, and home's clocks gain (sinh η₂ − sinh η₁)/a meanwhile. Three numbers must be kept apart:

| At the time t of home, at distance x and speed v | The traveller has for home's clock                                          |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| what they **see**                                | t − x: half pace on the way out at 0.6 c, double pace on the way back       |
| what they **reckon**                             | t − v·x: always slow by γ, except at the turn, where v changes and it leaps |
| what they **find** when they are home            | t                                                                           |

What is reckoned rests on a convention: "now" is what is simultaneous for somebody who moves evenly at your present
speed. Other conventions fill the leap in differently ([Dolby and Gull 2001](sources.md#dolby2001)). What is seen, and
the ages at the end, do not depend on any.

The figures of the clocks glow like a black body at 6000 K, dimmed, because then their light can be read at any shift: a shifted
black body is a black body of another temperature.

**Why it is black behind you.** At 0.8 c the light from behind has D = 1/3, so what you would see as red (650 nm) left as
ultraviolet of 217 nm. Ozone in the air lets no sunlight below about 280 nm through, so a street in the sun
sends out nothing that you could see, however well your eyes adapt. At 0.6 c (D = 1/2) a dark red is left. Because half of the trip would be spent in the dark, the street is filled in there in
a faint grey, as a night-vision device would show it. "Show what is too dark" in the "Effects" folder switches that off.

| What                                        |                   | Note                                                                                                                          |
| ------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Both clocks, what is seen, what is reckoned | **Exact**         |                                                                                                                               |
| The push                                    | **Choice**        | 2.5 c per second. At 10 m/s that is 2.5 g. It is why the traveller ages 8.15 s and not the textbook's 8, which turns at once. |
| The car while it is pushed                  | **Approximation** | Each picture shows it as if it kept the speed that it had when its light left. It turns round on the spot.                    |
| Places of the clocks                        | **Choice**        | Home's stands 4.4 m behind the start, so it is seen half a second late even at the start.                                     |
| The grey street where it is too dark        | **Not real**      | Wherever less than 15 % of the brightness at rest arrives, the rest is filled up in grey. Nobody would see it.                |
| What clocks show after the trip             | **Choice**        | All of them stop at the time of the meeting, so that it can be read.                                                          |

## Exact and estimated

| What                                    |                   | Note                                                                                                                        |
| --------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Place, time, contraction, aberration    | **Exact**         | At the corners of the meshes. Between them edges are straight, though speed bends them.                                     |
| Limbs of walkers                        | **Approximation** | Each point is taken to move evenly for the short time that matters.                                                         |
| Doppler shift, beaming, traffic lights  | **Exact**         |                                                                                                                             |
| Sunlight                                | **Exact**         | A measured standard for a clear day. The sun stands elsewhere in the city than in the standard.                             |
| Reflectance in infrared and ultraviolet | **Estimate**      | Typical values per material. This matters most: beyond D ≈ 1.5 and below D ≈ 0.7 the hues are only plausible.               |
| Temperatures, emissivity 0.93           | **Estimate**      | Seen only above about 0.96 c, or reflected by cars from about 0.75 c on.                                                    |
| Warmth reflected by moving things       | **Approximation** | Within 12 % of the full sum for surfaces that face ahead. All around is taken to be at 22 °C, the sky near the horizon too. |
| Shade: 60 % sky, 40 % sunlit walls      | **Estimate**      | Light is not followed from wall to wall.                                                                                    |
| Brightness of the sun's disc            | **Choice**        | 300 times that of a white wall. The real one is about 46,000 times as bright; the screen shows both as white.               |
| Colour of the clear sky                 | **Approximation** | Measured spectrum with a simple haze towards the horizon.                                                                   |
| Shadows of what moves                   | **Approximation** | Exact on level ground. On walls and other cars, and for a wheel's turning within its own shadow, not.                       |
| Edges of shadows                        | **Choice**        | Equally soft everywhere. Real ones get softer with distance.                                                                |
| Light at 40 m/s                         | **Choice**        | At least 10 m/s: a swinging foot goes about four times as fast as the walker, and must stay slower than light.              |

**It looks odd, but is right:** coloured rings ahead at about 0.9 c (the gaps of water vapour), an
orange glow ahead at 0.97 c, a close fast car in several colours at once, and trees that turn pink at 0.2 to 0.3 c
(their infrared).

## Two motions at once

If you move and add a view boost along another line, the two together are not one boost but a boost and
a rotation (_Wigner's rotation_). The observer who passes you holds the camera as you do, as seen by you. Seen
from the city, that camera is turned. So what is straight ahead for you stays straight ahead, with the shifts of both
motions multiplied (`passerBy` in `src/relativity/observer.ts`). "North, along the street" is the line of the street as
it runs for you: contracted along your way.

## The view boost in every world

"Observer boost" shows what somebody would see who flies through your position at β times the speed of
light. Near the merging holes, and in the wormhole when you
fly for real, there is no such setting. In all other worlds but the black hole space may be curved but time is not, so this is plain special
relativity at the camera (`src/math/boost.ts`). The rasterizer moves each corner to where it is seen; the
ray tracers start from the moving frame.

- Painted colours are shifted as if each were the light of a body at 6500 K (**approximation**). Stars and the
  disc have temperatures of their own.
- In the rasterized worlds and in Nil and Sol the change in brightness is toned down to its eighth root
  (**choice**), as they have no exposure setting. The city, the black hole and the wormhole show all of it.

## Checked

- `round-trip.test.ts`: the traveller's age is the integral of 1/γ along the way, both clocks describe the same journey, and
  each twin sees the other's clock at the pace of the Doppler factor.
- `relativity.gpu.test.ts` runs the shaders and compares wheels, their shadows, the sunlight that they get
  and stiff bodies with a second calculation in the city's frame. The shadow of a wheel leads back to the
  point that cast it within 1 mm ([PR 95](https://github.com/mdreem/manifold_explorer/pull/95)).
- `observer.test.ts` compares aberration, shift and addition of speeds with the textbook formulas.
- `spectrum.test.ts`: the bands add up to 1, and colours at rest stay as painted.
- `horizon.test.ts`: nothing is left out that a straight line from your eye could reach.

## Sources

[Penrose 1959](sources.md#penrose1959) and [Terrell 1959](sources.md#terrell1959) (looks turned),
[Dolby and Gull 2001](sources.md#dolby2001) (what "now" means to the traveller),
[Weiskopf 2001](sources.md#weiskopf2001) (the factor D⁵, why ordinary shadow methods fail),
[ASTM G173-03](sources.md#sunlight), [Wyman et al. 2013](sources.md#wyman2013) (colour),
[Downs et al. 2001](sources.md#downs2001) (occlusion horizon), [Williams 1978](sources.md#williams1978) and
[Reeves et al. 1987](sources.md#reeves1987) (shadow maps), [Wonka et al. 2003](sources.md#wonka2003) (buildings),
[Teschner et al. 2003](sources.md#teschner2003) (seeds of the city's places). The reflectances have **no** single source:
see [Estimated numbers](sources.md#estimated-numbers).
