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
- **Traffic lights** send out one wavelength each (632, 592, 512 nm), so their shift is exact.
- All of this is linear, so it is summed once into tables over D (`src/relativity/spectrum.ts`). A
  pixel only looks up its shift.
- **Eyes adapt** to the average brightness. Without that, ahead would be white and behind black.

### Shadows

A shadow map stores, for each spot on the ground, how high the thing is that shades it
(`src/render/curved/sun-shadows.ts`). What moves casts its shadow in its own frame, where the sun stands
elsewhere. Its shadow is a fixed spot on board, and so is contracted and older than the car above it.
Shade gets the colour of the sky.

A moving surface gets light from all sides, each with a shift of its own. The average over the half of the
sky that it faces has a closed form (`received_around` in `src/relativity/wgsl/motion.wgsl`, checked by
numerical integration).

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
| Heat glow (`heat`)                 | Things send out no light by their own warmth.                                                                                                                           |
| Shadows (`shadows`)                | The sun reaches everything.                                                                                                                                             |

With fast cars and no light delay you see contraction alone, the picture that most textbooks draw.

## Exact and estimated

| What                                    |                   | Note                                                                                                           |
| --------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| Place, time, contraction, aberration    | **Exact**         | At the corners of the meshes. Between them edges are straight, though speed bends them.                        |
| Limbs of walkers                        | **Approximation** | Each point is taken to move evenly for the short time that matters.                                            |
| Doppler shift, beaming, traffic lights  | **Exact**         |                                                                                                                |
| Sunlight                                | **Exact**         | A measured standard for a clear day. The sun stands elsewhere in the city than in the standard.                |
| Reflectance in infrared and ultraviolet | **Estimate**      | Typical values per material. This matters most: beyond D ≈ 1.5 and below D ≈ 0.7 the hues are only plausible.  |
| Temperatures, emissivity 0.93           | **Estimate**      | Seen only above about 0.96 c.                                                                                  |
| Shade: 60 % sky, 40 % sunlit walls      | **Estimate**      | Light is not followed from wall to wall.                                                                       |
| Colour of the clear sky                 | **Approximation** | Measured spectrum with a simple haze towards the horizon.                                                      |
| Shadows of what moves                   | **Approximation** | Exact on level ground. On walls and other cars, and for a wheel's turning within its own shadow, not.          |
| Edges of shadows                        | **Choice**        | Equally soft everywhere. Real ones get softer with distance.                                                   |
| Light at 40 m/s                         | **Choice**        | At least 10 m/s: a swinging foot goes about four times as fast as the walker, and must stay slower than light. |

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

- `relativity.gpu.test.ts` runs the shaders and compares wheels, their shadows, the sunlight that they get
  and stiff bodies with a second calculation in the city's frame. The shadow of a wheel leads back to the
  point that cast it within 1 mm ([PR 95](https://github.com/mdreem/manifold_explorer/pull/95)).
- `observer.test.ts` compares aberration, shift and addition of speeds with the textbook formulas.
- `spectrum.test.ts`: the bands add up to 1, and colours at rest stay as painted.
- `horizon.test.ts`: nothing is left out that a straight line from your eye could reach.

## Sources

[Penrose 1959](sources.md#penrose1959) and [Terrell 1959](sources.md#terrell1959) (looks turned),
[Weiskopf 2001](sources.md#weiskopf2001) (the factor D⁵, why ordinary shadow methods fail),
[ASTM G173-03](sources.md#sunlight), [Wyman et al. 2013](sources.md#wyman2013) (colour),
[Downs et al. 2001](sources.md#downs2001) (occlusion horizon), [Williams 1978](sources.md#williams1978) and
[Reeves et al. 1987](sources.md#reeves1987) (shadow maps), [Wonka et al. 2003](sources.md#wonka2003) (buildings),
[Teschner et al. 2003](sources.md#teschner2003) (seeds of the city's places). The reflectances have **no** single source:
see [Estimated numbers](sources.md#estimated-numbers).
