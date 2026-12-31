# Warp drive

**What.** Alcubierre's warp bubble: a patch of flat space that is carried along at up to ten times the
speed of light, with a ship at rest inside. Ride along, float beside the track while it flies past, or wait where it
arrives and stops.

**Why.** The bubble itself is invisible. You see only what it does to the light that passes through it,
and that is odd enough: light from behind that never arrives, things that come into sight only once they
are past, and a second, dark image of the bubble that runs backwards.

## How it works

- **Space is a river** (`src/warp/geometry.ts`). ds² = −dt² + (dx − v f(r) dt)² + dy² + dz². At every
  moment space is flat, and all clocks that drift with it agree. Only the drift is special: space moves at v f(r),
  so at v inside the bubble (f = 1) and not at all far away (f = 0). Light swims at the speed of light
  against the water, and the water carries it. Nothing overtakes light in its own patch of
  water, though the patch itself may move at any speed.
- **From the bubble, nothing changes.** With X = x − v t the river stands still in its bed and runs backwards at
  v (1 − f). So what you see depends only on where you are in the bubble's frame, and not on when. Things
  beside the track are looked up at the place where they were when their light left.
- **Light keeps a number**: E = |q| + v (1 − f) q_x, with q its frequency and direction. This gives the
  colour from both ends of a ray, without following it. On board, light from straight ahead
  arrives with 1 + v times its frequency, light from exactly sideways is unchanged, and light from behind has 1 − v.
  From v = 1 on, that is nothing: stars within arccos(1/v) of straight behind never reach the ship. At
  2 c this cone is 60° wide on each side. There is no hole in the picture, because aberration spreads the other stars over
  the rear. But their light is so red and faint there that the middle looks black.
- **Each pixel follows its ray back** (`src/warp/wgsl/trace.wgsl`), but only through the wall, with
  steps that suit its thickness. Outside, rays are straight, so stars, beacons and grid are found
  by formula.
- **A horizon** lies, on the line of flight, where the river runs at the speed of light. Elsewhere on that sphere light can still cross, but
  nobody can stand still beyond it. Rays that lead back to it hang there and redden without
  end. They are drawn black. On board it also limits how far out you can go: beyond, no engine keeps up.

- **Where it arrives,** v changes with time (`src/warp/arrival.ts`). Alcubierre's metric allows any course, so the rays follow the same
  equations with the speed that the bubble had at each moment. E is no longer kept, so the colour comes from following the
  ray. Once v = 0, space is flat everywhere and nothing is left of the bubble.

### Things to look for

- **From outside, faster than light:** nothing warns you. The bubble is past before you see it. Then you see the bubble twice. One
  image flies on with the ship in it. The other, small and dark, goes back to where the bubble came from:
  it is light that met the front wall on the way to you, and the oldest arrives last. At first a dark band joins the two.
  The ship is only in the first, because its own light can not get out ahead of the bubble.
- **Where it arrives** ("A ship arrives"): at 2 c the ship has stopped long before you see it. Then three things happen.
  1. _A blue flash._ While the bubble outruns light, all light that goes forward piles up in the front wall: light of the ship, and light that
     the bubble overtook. The wall shifts it to the blue, exponentially more the longer it is held. When the bubble falls below light speed,
     all of it is let go at once. McMonigal et al. found the same, and that it would be deadly for whoever waits there.
  2. _The ship grows out of the flash_ and settles, at first bluer than it is. The bent grid around it straightens out as space comes to rest.
  3. _A dark image goes back_ the way it came and shrinks. It is the last part of the trip in reverse, without the ship.

  It starts with the ship 30 away, so that the map shows it come and stop while the picture still shows nothing. That would take long,
  so time runs four times faster until 2.5 s before the first sight, and the status line says so.

  Slower than light there is no flash and no second image: you see the ship come and stop.

- **The image that goes back is hard to see**, and that is right. It is a dark spot with a bent rim that sends out no
  light. In front of the grid, beacons or many stars it shows as a hole, and in front of black sky as nothing. It also shrinks as it
  goes. "Show the wall" paints both images. The starting view "There twice, and going back" looks
  down on the grid with the wall painted, and shows them part.
- **The map** for those outside is at rest with the track. It shows where the bubble really is now (white), even while nobody can see it, and dashed the two places where it is
  seen. These are about right: light is taken to go straight on through the wall (`imagesOf`).
- **Alongside:** nobody can keep up beside a bubble faster than light, and slower than light someone who did would see
  their own aberration on top. So this view is a film from a row of cameras at rest along the track, each taking one picture
  as its turn comes. Each picture is exactly what the view from outside shows at that place, so
  switching between the two keeps the moment. The camera is so far behind the bubble that the ship is seen straight sideways, and there its light has its own colour at any speed (`placeAbreast`). For the view of
  one observer who keeps up below light speed, set "Observer boost" along the flight to the same speed.
- **The front wall is a strong lens** for anybody on board who is not exactly in the middle: it can enlarge what is ahead several
  times, and without limit from some places further out. That is why the view on board starts from the exact middle, and the ship is
  drawn a little ahead of it and below.
- **A sharp wall bends light over a shorter way.** Turn σ up to see the bubble's outline.

## Exact and estimated

| What                               |                   | Note                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Light paths, delay, colour shift   | **Exact**         | For Alcubierre's shape. The shader agrees with a finer calculation to 2e-4 rad.                                                                                                                                                                                          |
| Edge of the bubble                 | **Approximation** | Beyond R + 6/σ, where f is below 1e-5, space counts as flat.                                                                                                                                                                                                             |
| Constant speed                     | **Choice**        | On board, alongside and outside, each setting is a bubble that has always gone at this speed. Moving the slider is no acceleration.                                                                                                                                      |
| How it stops                       | **Choice**        | The speed eases down to 0 over "Time to brake". It is written into the metric: nobody knows what could brake a bubble, or how. Before that it has always gone at full speed, so the flash has no upper limit. After a real trip it would be weaker the shorter the trip. |
| Strength of the flash              | **Approximation** | The screen shows it far too weak. Its peak is also shorter than one picture.                                                                                                                                                                                             |
| That there is a bubble at all      | **Choice**        | This one takes negative energy at any speed, and faster than light every bubble does. Fuchs et al. found a slower kind that does without, but it needs a heavy shell and has another shape.                                                                              |
| Beacons and grid stay in place     | **Choice**        | They are held at rest beside the track. Loose things at rest would be picked up by the bubble and carried along (Sanches et al.).                                                                                                                                        |
| You, floating outside              | **Choice**        | You also hold your place, until the river is too fast for that. Then you drift with it.                                                                                                                                                                                  |
| Size of the ship                   | **Choice**        | Off board it is drawn 2.7 times as large as on board, and in the middle, so that it can be seen.                                                                                                                                                                         |
| Brightness                         | **Choice**        | Toned down to its eighth root. "Full change in brightness" shows all of it: white ahead, black behind.                                                                                                                                                                   |
| Colours of stars, beacons and grid | **Approximation** | Shifted as black bodies.                                                                                                                                                                                                                                                 |
| No matter and no glow in the wall  | **Choice**        | A bubble faster than about a tenth of light speed in air would glow brighter than a terawatt, by the shock ahead of it (Fell and Loeb).                                                                                                                                  |

## Checked

- On board: 1 + v ahead, no change sideways, 1 − v behind, and the hidden cone, as in Clark et al.
  (`geometry.test.ts`).
- Outside, against Müller and Weiskopf: the horizon of an observer beside the track, the direction in which one point of the
  sky is seen three times at once (10.83°, 30.83° and 67.86°; the paper has 10.82°, 30.83° and
  67.85°), and three images of one ball. The ship is met by one ray only, and no ray through the image that goes back reaches it.
- The shipped shader runs in Node against rays that were followed in double precision with finer steps, from eleven places inside
  and outside (`trace.gpu.test.ts`). As for the wormhole, errors are given as the change of aim that would explain
  them. Six more places are where the bubble arrives, before, while and after it brakes, with rays followed by `traceArrival`.
- Where it arrives: until it brakes, light goes as at constant speed. The bluest light comes at the first sight of the ship, and
  nothing of it is left soon after (`arrival.test.ts`).
- With a software graphics driver a pixel takes about as long as one of the black hole. Frame times on a real graphics card were not measured.

## Is this the right design?

Yes. The bubble's laws are in `src/warp`, which draws nothing, and the world is a folder of its own like all
others. A table as for the [wormhole](wormhole.md) would also work on board, since everything is
symmetric about the line of flight. Outside, it would have to be made again for each place, and close to the horizon its
entries lie too far apart. Following rays only where space bends is simpler, and right everywhere.

Whether the bubble arrives or has always gone on is a _strategy_: two short WGSL files with the same functions, of which each shader includes
one (`motion-steady.wgsl`, `motion-arrival.wgsl`). All else is shared, and the steady bubble does not pay for what only the other needs.

## Sources

[Alcubierre 1994](sources.md#alcubierre1994) (the bubble), [Clark et al. 1999](sources.md#clark1999) (the view
on board), [Müller and Weiskopf 2011](sources.md#mueller2011) (the view from both sides, and the numbers in the
tests), [Bobrick and Martire 2021](sources.md#bobrick2021) (what a bubble needs),
[Fuchs et al. 2024](sources.md#fuchs2024) (one without negative energy),
[Sanches et al. 2026](sources.md#sanches2026) (things in the way),
[Fell and Loeb 2026](sources.md#fell2026) (what a bubble in air would look like),
[McMonigal et al. 2012](sources.md#mcmonigal2012) (what a bubble that stops lets go).
