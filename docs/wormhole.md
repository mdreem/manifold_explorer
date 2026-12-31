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
- **Two ways to fly.** "Look around" moves you at a set speed that has no effect on the picture. "Fly for
  real" (`src/wormhole/flight.ts`) gives the ship an engine:
  - _Thrust_ is a constant proper acceleration a, the push that you feel in your seat. After the ship's own
    time τ that makes β = tanh(aτ/c), ever closer to 1 and never there. Without thrust the ship coasts.
  - The camera is the frame of the moving ship, so aberration, Doppler shift and beaming follow from
    its speed. The view boost is hidden, because it would contradict that speed.
  - A push across the flight also turns the ship a little against the stars (_Thomas precession_). It comes
    out by itself: each push is a boost on board, and two boosts along different lines make a boost and a rotation.
  - "Speed of time" sets how much time passes on the ship's clock per second. At γ = 7 the ship gets
    seven units further for each unit of its own time, so slow motion helps.
- **Ready-made flights** (`src/cases/wormhole/flights.ts`). The views under "Start from" and the tour "Five flights
  through a wormhole" coast with the engine off, so the aim decides everything: b = r sin α, how far beside the
  centre the ship would pass. Below ρ it gets through, above it is flung back, and near ρ it circles the throat first.
  At b = ρ it would circle for ever, an _unstable orbit_: the smallest error grows with every turn. Nothing pulls on
  the ship, so its way is the same at any speed. In a long throat each ring that you see is
  the whole other universe again, by light that went half a turn further round.
- **A long throat** has flights and a tour of its own, "Down a long wormhole". In the straight part of the _Dneg_ shape r
  is constant, so space there is a row of equal spheres: S² × R, one of Thurston's eight geometries. Ship and light wind
  round it evenly, by the angle L·tan α/ρ over a length L, which is why a long throat turns a small slant into many turns.
  If you are in line with the planet, on its side or on exactly the opposite one, the light that goes round comes from all sides
  at once and makes an _Einstein ring_, and further rings for each further turn. On its side you also see the planet itself in the middle.
- **The planet** (`src/wormhole/wgsl/planet.wgsl`) is the Earth from NASA maps: colour, height, water,
  clouds and city lights. Close up, noise adds detail finer than the maps. The air scatters sunlight
  once, more in blue than in red, which makes the blue rim and the red line at sunset.

## Exact and estimated

| What                            |                   | Note                                                                                                                   |
| ------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Light paths, throat, both skies | **Exact**         | For these shapes, to 1e-4 rad with the default steps. Coarse steps at a very sharp mouth can be off by a pixel or two. |
| That there is a wormhole at all | **Choice**        | It would need exotic matter to stay open, and none is known in such amounts.                                           |
| Real flight                     | **Exact**         | Up to the length of the steps. Coasting has no error of its own.                                                       |
| Engine stops at γ = 100         | **Choice**        | That is 0.99995 c. A real one would go on, but the picture would show nothing new.                                     |
| No gravity                      | **Choice**        | The film's authors made the same one.                                                                                  |
| Outline of the planet           | **Approximation** | Near the planet, space is replaced by a cone that touches it. Compared with a true ball in the tests.                  |
| Air                             | **Approximation** | Scattered once, only by gas, no haze. Three times as deep as the real one, so that a small planet shows it.            |
| The planet's looks              | **Estimate**      | Measured maps, but the light is that of an ordinary renderer. The clouds drift at a chosen speed.                      |
| Colours in motion               | **Approximation** | Nebula, band and planet shift as if they were light of 6500 K, even the cities' lamps. The checked sky does not shift. |
| Skies                           | **Choice**        | Random stars and a painted nebula, so that you know which side you are on.                                             |

**It looks odd, but is right:** at 0.99 c the planet stays a dot for most of the way. When it does look large
and still ahead, you have already passed it: what is 150° from straight ahead for somebody at rest there appears
at 30° for you. Once it has moved to the back of your view it is huge, but its light arrives with a 14th of its
frequency, which is heat and no longer visible. Switch "Doppler + beaming" off to see it.

## Checked

- r′, the constant b = r sin α, and the bending far away, π ρ²/4b², agree with theory. The Ellis throat lets
  through exactly the rays with b < ρ (`geometry.test.ts`).
- The shipped shaders run in Node and are compared with an integral that takes no steps,
  ∫ b dℓ / (r √(r² − b²)). For Ellis that is an elliptic integral, which was checked too
  (`exact.test.ts`, `table.gpu.test.ts`).
- Speed and distance under constant thrust agree with β = tanh(aτ) and x = (cosh(aτ) − 1)/a, a coasting ship
  keeps its angular momentum, and two pushes at a right angle turn the ship by the angle that theory gives,
  tan(θ/2) = tanh²(w/2) for two rapidities w (`flight.test.ts`).
- `flights.test.ts` flies the ready-made flights and the tour: each gets where its text says and past the planet without
  touching it, and the same aim leads the same way at 0.6 and at 0.99 c.
- Errors are given as the change of aim that would explain them (_backward error_). Near the rim a tiny
  change of aim swings a ray around the whole sky, so the error at the far end would say little.

## Sources

[James et al. 2015a](sources.md#james2015a) (both shapes, no gravity), [Ellis 1973](sources.md#ellis1973),
[James et al. 2015b](sources.md#james2015b) (stars), [Schüler 2012](sources.md#schuler2012) (sunlight through
the air), [Bruneton and Neyret 2008](sources.md#bruneton2008) (how much the air scatters),
[Igehy 1999](sources.md#igehy1999) (ray differentials), [NASA maps](sources.md#planet-maps).
