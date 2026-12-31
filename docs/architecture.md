# Architecture

## The verdict

**The style is right.** It is a _microkernel_ with _vertical slices_: a thin shell (window, input,
panel, links) and one self-contained folder per world, each with its own simulation, camera and
renderer. It suits this app because the worlds have little in common where it matters. A space
with straight light rays can be drawn by rasterizing triangles, a black hole can not. One general
engine for all of them would be as slow as the slowest.

Its weak spot is the **colour in the city**. Five broad bands stand in for a surface's reflectance.
The laws around them are exact, so this is now the largest error in the picture. Measured reflectance
curves per material would be the better design, and would fit into the same tables.

## The parts

```
shell ──► case ──► its own simulation and renderer
                     │
                     ├─ math/        S³, E³ and H³ behind one interface; boosts
                     ├─ quotient/    closed spaces: gluings, and the copies in sight
                     ├─ render/      projective rasterizer, stars, light
                     ├─ relativity/  motion and colour near light speed
                     └─ bh/ pair/ neutron/ wormhole/ warp/ waves/ noise/ godel/ thurston/ ground/ city/ scenery/ people/
```

A case declares its knobs and controls as data, and implements `init`, `update`, `render` and
`dispose` (`src/shell/case.ts`). From that the shell builds the panel, the legend, the links and the
comparison view, so a new world needs no code there. Whatever else a world can do, such as a map, a
status line or a pose for links, is an optional interface that the shell looks for (_role interfaces_).
Worlds are loaded on first use.

For a comparison, each world draws into its own offscreen picture and a small compositor
(`src/shell/compositor.ts`) puts the pictures on the screen, so worlds need no code for that either.

## The shell

`App` (`src/shell/app.ts`) runs the frame loop, opens worlds, writes the address and connects the parts
below. What a part is about it does not know itself.

| Question                                                       | Who knows                               |
| -------------------------------------------------------------- | --------------------------------------- |
| Who steers: you, a tour, the first drift, the benchmark view   | `ActivityMachine` (`activity.ts`)       |
| Which dialog is open: none, the gallery, the About card        | `Dialogs` (`dialogs.ts`)                |
| Which worlds are on screen, one or two, and how to draw them   | `Panes` (`panes.ts`)                    |
| Is a world loading, there, or failed                           | `CaseHost` (`case-host.ts`), one a pane |
| How far a tour is, if it holds still, and the way back from it | `Tours` (`tours.ts`)                    |
| What link describes the view                                   | `linkTo` (`view-link.ts`)               |
| Was the site deployed since the page was opened                | `NewVersion` (`new-version.ts`)         |

The first four are _state machines_, and independent of each other: a dialog can be open while a
tour waits and a second world loads. In a statechart (David Harel) these are _orthogonal regions_. One
machine for all of them would need a state for every combination. `activity.ts` holds its machine
as a table, from an activity and a happening to the next activity. The parts of the shell only
report what happened, and what follows from a change is written once, in `App.activityChanged`.

Each deploy renames the files of all worlds, so a page that was open before it can not load another world.
When a world fails to open, the shell therefore asks the site for its present version. If that is a new one,
the page reloads itself, comes back to the same view, and then does what the viewer had chosen.

The remaining coupling is in `App.switchTo`, which opens a world for four different reasons (`INTENTS`).
It stays in one place because the order of its steps matters: the address before the title, for one.

## The folders

```
src/shell/          thin shared shell: WebGPU device, frame loop, case switcher and gallery,
                    input action map (keyboard, mouse, gamepad, touch), shared flight
                    controller, HUD (speed, legend, about card, status), knob panel (Tweakpane),
                    URL state, settings, fps/GPU-time overlay, WGSL includes
src/math/           pure, tested math: vec4/mat4/quaternions, S³ and H³ (points, tangents,
                    isometries, exp/log, distance, Gram–Schmidt), gr_raytracer's chart, and
                    `space.ts`, one interface over S³, E³ and H³
src/quotient/       closed spaces: how they are glued, and which copies a camera sees
src/render/         light, stars, and passes for worlds that trace rays: one ray per pixel, or fewer
src/render/curved/  projective rasterizer for S³, E³ and H³ (direct + antipodal pass in S³,
                    geodesic depth, instancing) and mesh builders
src/character/      the gr_raytracer character, decimated and split into rigid parts
src/people/         realistic people (Microsoft Rocketbox): loading, the walk by distance, and
                    the same people for worlds that trace rays
src/scenery/        generated trees and houses: growth, house grammar, looks, placing
src/bh/             Kerr–Schild geodesics (CPU f64 and WGSL), black-body colours
src/pair/           light and ships near two black holes at rest (CPU f64 and WGSL)
src/neutron/        light around a turning neutron star, and its ground (CPU f64 and WGSL)
src/wormhole/       wormhole geometry, ship transport, and the ray-table shaders
src/warp/           light around a warp bubble (CPU f64 and WGSL)
src/noise/          a random potential, light through it, and its light on a wall (CPU f64 and WGSL)
src/godel/          Gödel's universe: light by formula, a loop into the past (CPU f64 and WGSL)
src/waves/          the wave of two merging black holes, and light near them (CPU f64 and WGSL)
src/thurston/       Nil and Sol as Lie groups: geodesic flow, parallel transport, lattices
src/ground/         walking on a ground in any space: you and the crowd, the Ground interface,
                    planes and horospheres (frame · slide), closed up by lattices; bumpy terrain
src/relativity/     special relativity for the city: spectra of shifted light, motion in the rest
                    frame, adding velocities, the round trip of a twin, and their WGSL
src/city/           the city: plan of the blocks, buildings, streets, vehicles, traffic, lights
src/cases/<name>/   one folder per case: its knobs, its simulation and its view, kept apart
src/cases/tours/    the guided tours, one file per world: data only, like the starting views (views.ts)
```

## Two parts of a world

What happens in a world is kept apart from how it is drawn, so that tests can run a world without
a browser or a graphics card. `splitWorld` (`src/shell/split-world.ts`) joins the parts to the one
`Case` that the shell runs. Every world is built this way. Shown here for the city:

| File        | What it does                                                                      | May use                     |
| ----------- | --------------------------------------------------------------------------------- | --------------------------- |
| `knobs.ts`  | The knobs as data. The type of their values is derived from them.                 | —                           |
| `sim.ts`    | `CitySim`: takes a time step, the input and the knobs, and moves the world on.    | No GPU, page, clock, chance |
| `scene.ts`  | Works out from the simulation what is in the picture. Only where that takes work. | The same                    |
| `view.ts`   | `CityView`: hands the scene to the graphics card. Reads the simulation only.      | Everything                  |
| `*-case.ts` | The text about the world, and the two parts joined.                               | —                           |

A world may have more files of either kind, such as `cell.ts` for the glued cell of a closed universe
or `in-sight.ts` for the copies that the camera sees.

A simulation tells the view that something large has changed by giving out another object: the view
builds its meshes again when `sim.scene` is no longer the one it knows. Comparing two references is
enough, because such an object never changes after it was made (_immutable data_).

The simulation is an object that keeps its own state, and not a function from an old state to a new
one: whole crowds would have to be copied at every step for nothing. What makes it testable
is that the same input always gives the same result.

This is known as _functional core, imperative shell_ (Gary Bernhardt) for the whole, and _humble
object_ (Gerard Meszaros) for the view: what is hard to test is made so simple that little can go
wrong in it.

The worlds with a ground also share what happens there: `Walk` (`src/ground/walk.ts`) is you and the
crowd, walking, jumping and flying. A world gives it a `Ground`, which knows how space bends there,
and never the other way round. Building a world from such parts instead of deriving it from a common
base class is _composition over inheritance_; giving the shared part its geometry from outside is the
_strategy pattern_.

**Rules that are checked** by `npm run lint` (`eslint.config.js`): a world imports no other world,
nothing outside `src/cases` imports a world, mathematics and physics import nothing that draws, and
everything in a world but its view and map uses no page, clock or chance, and takes only types and
plain data (meshes, colours) from the drawing code. Such checks are called
_architecture fitness functions_.

## Decisions, and why

| Decision                                                       | Why                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript and WebGPU without an engine, as a static page      | Engines assume flat space: their cameras, culling and depth would all have to be replaced. A static page needs no server. ([Plan](https://github.com/mdreem/manifold_explorer/issues/10))                                                                                                             |
| Load people and pictures once, and share them between worlds   | They are several megabytes, and every walking world shows them. They are counted by their users and freed by the last one (`src/shell/shared.ts`): a _flyweight_ with _reference counting_.                                                                                                           |
| Share drawing code only where it costs no time                 | Speed was put above reuse from the start. Interaction code is shared everywhere, so that all worlds handle the same way.                                                                                                                                                                              |
| Rasterize where light runs straight in some model of the space | S³, E³ and H³ have such a model, so graphics cards draw them at full speed.                                                                                                                                                                                                                           |
| Trace rays where there is none                                 | Black holes, one or two, also merging, neutron stars, the warp bubble, noisy space, Nil and Sol bend light in ways that no fixed picture of the space straightens. Where part of the way is straight, as outside the bubble, a formula replaces the steps. In Gödel's universe that is the whole way. |
| Use a symmetry before using computing power                    | The wormhole needs one table instead of a ray per pixel, a hole without spin needs one plane per ray, and a spinning one has a third constant of motion.                                                                                                                                              |
| Solve moving things in their own rest frame                    | There they stand still and have their full length. One change of frame then gives contraction, light delay and shadows together, so they can not disagree.                                                                                                                                            |
| Keep colour in tables over the shift                           | The spectrum is summed once at the start. A pixel only looks it up.                                                                                                                                                                                                                                   |
| Compile what is switched off out of the shader                 | WGSL `override` constants make one source into several pipelines. Neighbouring pixels run in step on a graphics card, so even an `if` that is never taken can cost registers and time.                                                                                                                |
| Double precision on the CPU for ships and matrices             | WGSL has only 32-bit floats. What builds up over time, or grows like cosh d, is worked out in 64 bits first.                                                                                                                                                                                          |
| One timing scheme: cover each frame exactly, in short steps    | `substeps` in `src/shell/substeps.ts`. Fixed steps with the remainder carried over gave frames with no step and frames with two, which is judder, unless the last two states are blended. Every step function therefore takes any step length up to its limit.                                        |
| What comes from a link is parsed, not repaired                 | `parseFrame`, `parseAxes` and `parseNumber` return a valid value or nothing, and a refused pose starts the world afresh. Repairing turned sixteen zeros into a view of nothing.                                                                                                                       |
| The address bar is written at a bounded rate                   | `UrlWriter`: browsers limit history.replaceState (Safari: 100 calls in 30 s), and a slider or a tour changes the state on every frame.                                                                                                                                                                |
| gr_raytracer as the reference                                  | It is a separate, slower program with the same metrics and conventions, so differences show mistakes.                                                                                                                                                                                                 |

## How it is checked

- **Property tests** (`fast-check`) state laws rather than examples: isometries keep distances,
  walking round a closed path comes back, copies tile the space.
- **Shader tests** (`*.gpu.test.ts`) run the shipped WGSL in Node, through Dawn, against a second
  calculation. They are skipped with a warning where there is no graphics driver. CI installs a
  software driver and fails without one.
- **A golden picture** compares the 600-cell with gr_raytracer: see
  [Curved spaces](curved-spaces.md#checked).
- **A benchmark** for the black hole measures time and error against the same shader with tiny
  steps (`bench/README.md`).

- **A smoke test** (`npm run smoke`, after `npm run build`) opens every world of the built site in a
  headless browser with a software graphics driver. It fails if a world reports an error, stays blank
  or does not move while W is held.
- **Characterization tests** of the shell (`npm run test:shell`, in `e2e/shell/`) play some fifty
  visits in a browser, with stand-in worlds and a clock that only the test moves, and compare what
  happened with the records in `e2e/shell/records/`. A record says what the app did, not what is
  right: it shows what a change to the shell changes for the viewer.

CI runs types, lint, tests, build and the browser tests on every pull request. On master the same checks
are the first job of the deploy, so nothing goes live without them.
