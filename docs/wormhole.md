# Wormhole

**What.** A throat between two universes, each with its own sky: cool and blue on
one side, warm with a red nebula on the other. You can fly through and look back. On
the other side waits a planet.

**Why.** A wormhole is a simple example of a space that is not just curved but connected in a new way.
You see all of the other universe in a ball that hangs in this one.

## How it works

- **Shape** (`src/wormhole/geometry.ts`). ds² = −dt² + dℓ² + r(ℓ)² dΩ². The distance ℓ runs from one
  universe through the throat at ℓ = 0 into the other. There are two shapes:
  - _Ellis_: r² = ρ² + ℓ².
  - _Dneg_, made for the film Interstellar: a cylinder of length 2a that flares out like the space
    around a mass M.
- **No gravity.** Clocks run at the same rate everywhere. A ship at rest stays at rest, and light and
  ship follow the same paths through space.
- **A table instead of a ray per pixel.** Every ray stays in one plane, and where it ends depends on one
  number only: its angle to the direction of the centre. Each frame a compute shader traces 2048 rays, and
  each pixel looks its angle up. The cost of tracing no longer grows with the number of pixels.
- **The ship** moves by parallel transport, so that its axes stay straight while space bends.
- **The planet** (`src/wormhole/wgsl/planet.wgsl`) is the Earth from NASA maps: colour, height, water,
  clouds and city lights. Close up, noise adds detail finer than the maps. The air scatters sunlight
  once, more in blue than in red, which makes the blue rim and the red line at sunset.

## Exact and estimated

| What                            |                   | Note                                                                                                                   |
| ------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Light paths, throat, both skies | **Exact**         | For these shapes, to 1e-4 rad with the default steps. Coarse steps at a very sharp mouth can be off by a pixel or two. |
| That there is a wormhole at all | **Choice**        | It would need exotic matter to stay open, and none is known in such amounts.                                           |
| No gravity                      | **Choice**        | The film's authors made the same one.                                                                                  |
| Outline of the planet           | **Approximation** | Near the planet, space is replaced by a cone that touches it. Compared with a true ball in the tests.                  |
| Air                             | **Approximation** | Scattered once, only by gas, no haze. Three times as deep as the real one, so that a small planet shows it.            |
| The planet's looks              | **Estimate**      | Measured maps, but the light is that of an ordinary renderer. The clouds drift at a chosen speed.                      |
| Skies                           | **Choice**        | Random stars and a painted nebula, so that you know which side you are on.                                             |

## Checked

- r′, the constant b = r sin α, and the bending far away, π ρ²/4b², agree with theory. The Ellis throat lets
  through exactly the rays with b < ρ (`geometry.test.ts`).
- The shipped shaders run in Node and are compared with an integral that takes no steps,
  ∫ b dℓ / (r √(r² − b²)). For Ellis that is an elliptic integral, which was checked too
  (`exact.test.ts`, `table.gpu.test.ts`).
- Errors are given as the change of aim that would explain them (_backward error_). Near the rim a tiny
  change of aim swings a ray around the whole sky, so the error at the far end would say little.

## Sources

[James et al. 2015a](sources.md#james2015a) (both shapes, no gravity), [Ellis 1973](sources.md#ellis1973),
[James et al. 2015b](sources.md#james2015b) (stars), [Schüler 2012](sources.md#schuler2012) (sunlight through
the air), [Bruneton and Neyret 2008](sources.md#bruneton2008) (how much the air scatters),
[Igehy 1999](sources.md#igehy1999) (ray differentials), [NASA maps](sources.md#planet-maps).
