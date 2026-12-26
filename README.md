# Manifold Explorer

Fly and walk through curved spaces in real time, in the browser: the 3-sphere, closed universes,
black holes, a wormhole, Nil and Sol, and a city near light speed. TypeScript + WebGPU.

**[Open the app](https://dreevich.dev/manifold_explorer/)** · [Documentation](docs/README.md) ·
[Articles](docs/articles/README.md)

[![Four worlds: a floor that is a Klein bottle, a black hole with its disc, a city at 0.9 c, and the Seifert–Weber space](docs/images/overview.jpg)](https://dreevich.dev/manifold_explorer/)

It needs a browser with WebGPU (see [Run it](#run-it)) and is deployed as a static site on GitHub
Pages. Plan and milestones: [tracking issue #10](https://github.com/mdreem/manifold_explorer/issues/10).

The first case is **S³ flight**: fly through the 3-sphere among regular polytopes, Hopf
fibres, a Clifford torus with a torus knot, a dust field, or towards a lamp at your antipode.
[gr_raytracer](https://github.com/mdreem/gr_raytracer) is the ground truth it is checked against.

The second case is **S³ world**: people walk on the inner wall of a geodesic sphere of radius
ρ in S³, like on Earth, with gravity pointing away from the sphere's centre c. The ρ knob
morphs the world. Below πR/2 the ground curves up like a bowl; at πR/2 the wall is a great
sphere and looks flat to the horizon; above it the wall is the outside of a planet of radius
πR − ρ around the antipode −c. A sun at c lights the whole wall. You walk as the gr_raytracer
character among a computer-controlled crowd, and can take off (F) and fly.

The third case is **Closed universes**: finite spaces with no edge, made by gluing the faces of
one cell. The 3-torus, half-turn and mirror-flip spaces glue a cube in flat space; the
quaternionic space S³/Q8, the Poincaré dodecahedral space S³/I* and the lens spaces L(p,1) are
quotients of S³. In hyperbolic space H³ there are the Seifert–Weber space and the room of
right-angled dodecahedra with mirror walls (the {5,3,4} honeycomb). Fly through a wall and you come back in through the glued one; every other
figure you see is you.

The fourth case is **Black hole / compact star**: a ship near a Schwarzschild or Kerr black hole, or a
compact star, with a thin accretion disc and a starry sky, all bent by gravity. The fifth is **Wormhole**: a traversable
throat joining two universes, each with its own sky (cool and blue on one side, warm with a red
nebula on the other). Fly through it and look back at the universe you came from.

**The curvature dial** lays one grid of balls and rods out from a centre in a space whose
curvature you choose, from H³ (κ = −1) through flat E³ to S³ (κ = 1); "Side by side" shows the
same flight in all three at once. One family of spaces covers every curvature
(`spaceOfCurvature` in `src/math/space.ts`), and the viewer's pose is kept in a form all three
share, so the panes stay in step.

Two more walking worlds use the same crowd and characters as S³ world:

- **H³ horosphere.** A horosphere is flat underfoot, but H³ bends it. Standing inside the
  horoball, the ground rises all round like a bowl that never closes. Standing outside, it
  falls away like a small planet that never ends. A lattice of parabolic isometries closes it
  into a torus (the cusp of a hyperbolic manifold), so the crowd and the trees repeat.
- **3-torus floor.** You walk on the floor of a closed flat universe: walk off one edge and
  you come back at the other, and overhead you see the next copy's floor from below. The floor
  is cut into plates, and through the gaps you see the floors further up and down. A letter F
  under each floor shows how that copy is placed: the same way in the 3-torus, upside down in
  the half-turn space, and in mirrored rows with the mirror flip. There the floor is a Klein
  bottle, so walk far enough and you come back mirrored.

The sixth case is **Nil and Sol**, two of Thurston's eight geometries, which are not isotropic:
the space looks different along different directions. Each is shown as a closed manifold (a
box glued by a lattice), with one ball and three coloured arms that you see again and again
along different geodesics.

The seventh case is the **Relativistic city**: an endless city of houses, shops, parks, traffic
and people in flat spacetime, where light is slow (40 m/s, adjustable). See
[Near light speed](docs/near-light-speed.md).

## Speed

Every world has a movement speed at the top of its panel (Shift goes faster still). It only
says how fast you get around. How things look near light speed is a separate choice, the
**Observer boost** folder: the view of an observer flying through your position at β times the
speed of light, with aberration, Doppler shift and beaming. Where space is curved but time is
not (all worlds but the black hole), this is special relativity at the camera and the same in
every space. The rasterizer moves each vertex to where the observer sees it, and the ray tracers
start their rays from the boosted frame (`src/math/boost.ts`).

The box at the top left shows how fast you are right now. In the city and near the black hole your
own motion is real motion, so the big number is the relativistic sum of it and the view boost, with
both parts below. In the other worlds the big number is only how fast you get around, and a view
boost is listed beside it, not added.

Near the black hole, free fall adds a real velocity: the thrusters give a constant proper
acceleration, so β = tanh(aτ/c) in flat space, ever closer to 1.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit and property tests, and shader tests if there is a GPU driver
npm run build      # static site in dist/
```

Needs a browser with WebGPU: current Chrome or Edge, Safari 26+, Firefox 141+ on Windows.

**Command bar:** the buttons at the top left (Worlds, About, Map, Restart, Compare, Share,
Controls) are the global actions, the same on desktop and touch; each also has a key (G, I, M,
R, V, L, H). The
knob panel at the top right holds only the current world's knobs.

**Worlds:** G (or Worlds) opens a gallery of every world, grouped by subject, with
starting views that open a notable scene directly (the back of your own head in S³, open country
with few trees, the Klein-bottle floor, a spinning hole). A first visit without a link starts there.
Each world's panel lists its own views under Start from. A view is a link with a name
(`src/cases/views.ts`): knob values plus, if needed, a camera pose from Share.

**Compare:** V (or Compare) picks a second world from the gallery and shows the two side by
side (stacked on a tall screen). Both follow the same controls, so one flight shows how two
spaces differ; the panel sets the first, and ⇄ Swap hands it the other. Links keep both
worlds (`vs=`). Each world draws into its own offscreen picture, and a small compositor puts
the pictures on the screen, so worlds need no code for this.

**Guided tours and challenges:** the gallery starts with tours (round the 3-sphere, the
antipodal lamp, bowl/flat/planet, every figure is you, through the wormhole): an autopilot flies
while captions explain. Steps wait for what they describe (the antipode, the throat, a wall),
captions stay up long enough to read, Back and Next step through, and knob changes glide. You may
look around during a tour; moving hands the controls back. The last card suggests a challenge,
the next tour, or going back to where you were. Until the first input
the opening world drifts slowly by itself (attract mode). Every world has a few challenges
(reach your antipode, cross five walls, come back mirrored, ride an orbit…): the next open one
shows as a chip above the status line (click it for the About card), they tick off when done,
and the gallery shows each world's progress as dots.

**Touch:** drag on the left half of the screen to move, on the right half to look; ▲ and ▼ go
up and down (or jump). On narrow screens the panel starts folded under the command bar, and the map opens as a
sheet at the bottom only when asked for.

**Controls:** each world opens with a short card on what you are looking at and things to try
(I brings it back). The legend at the top left lists the keys for the current mode (flying,
walking, ship) and is generated from the action map in `src/shell/bindings.ts`, so it always
matches; it folds to one line once you have been moving for a few seconds, and H opens or folds it. Click the view to capture the mouse (Esc releases it). Flying: W/S/A/D,
Space/C up and down, Q/E roll, mouse or arrow keys to look, Shift to boost. Walking: W/S/A/D,
Space jumps, Shift runs; in every walking world F takes off and lands. M toggles a map inset that shows what
is going on (a map of the slice through you, the projection of S³ into R³, the unfolded copies of
a closed universe, or the orbital plane around the hole). R goes back to the start. A gamepad
works too (sticks, bumpers roll, triggers up/down, A boosts). The panel's Settings folder holds look sensitivity, invert
look, and reduce motion (on by default when the system asks for it: the first-person camera then
stops bobbing). Knobs have tooltips; each world's
headline knob is marked, some with quick buttons (Bowl · Flat · Planet). Every knob value and
the map state are stored in the URL; L (or "Copy link to this view") also stores where you are
and what you face, so a link reproduces the view itself. A new world is a new history entry, so
Back returns to the previous one. A line at the bottom reads out where you are (distance from
the start in S³, r in units of M near the hole, walls crossed in a closed universe), and notices
mark events such as reaching your antipode or coming back mirrored. Click the map to enlarge it.

Add `?dev` to the page URL (before the `#`) for developer tools: the frame-rate line, the test
pattern case and the gr_raytracer export. The benchmark view (B) and "Show frame rate" are
also in the panel's collapsed Developer folder. "Copy" beside the frame-rate line copies the
last five seconds' numbers (frame rate, CPU and GPU time) with the view link, resolution, GPU and
browser, ready to paste.

## Layout

```
src/shell/          thin shared shell: WebGPU device, frame loop, case switcher and gallery,
                    input action map (keyboard, mouse, gamepad, touch), shared flight
                    controller, HUD (speed, legend, about card, status), knob panel (Tweakpane),
                    URL state, settings, fps/GPU-time overlay, WGSL includes
src/math/           pure, tested math: vec4/mat4/quaternions, S³ and H³ (points, tangents,
                    isometries, exp/log, distance, Gram–Schmidt), gr_raytracer's chart, and
                    `space.ts`, one interface over S³, E³ and H³
src/quotient/       closed spaces: how they are glued, and which copies a camera sees
src/render/curved/  projective rasterizer for S³, E³ and H³ (direct + antipodal pass in S³,
                    geodesic depth, instancing) and mesh builders
src/character/      the gr_raytracer character, decimated and split into rigid parts
src/people/         realistic people (Microsoft Rocketbox): loading, and the walk by distance
src/scenery/        generated trees and houses: growth, house grammar, looks, placing
src/bh/             Kerr–Schild geodesics (CPU f64 and WGSL), black-body colours
src/wormhole/       wormhole geometry, ship transport, and the ray-table shaders
src/thurston/       Nil and Sol as Lie groups: geodesic flow, parallel transport, lattices
src/ground/         walking on a ground in any space: you and the crowd, the Ground interface,
                    planes and horospheres (frame · slide), closed up by lattices; bumpy terrain
src/relativity/     special relativity for the city: spectra of shifted light, motion in the rest
                    frame, adding velocities, and their WGSL
src/city/           the city: plan of the blocks, buildings, streets, vehicles, traffic, lights
src/cases/<name>/   one folder per case: its knobs, its simulation and its view, kept apart
```

`splitWorld` joins a simulation and a view to a case, see
[Two parts of a world](docs/architecture.md#two-parts-of-a-world). Each case implements `knobs`,
`about`, `controls()`, `init(ctx)`, `update(dt, input, knobs)`, `render(encoder, target)` and `dispose()`, and optionally `diagram`, `status`, `speed`, `events` and
`getPose`/`setPose`. Cases are loaded on first use (one chunk each). Rendering is shared only
where sharing costs nothing at runtime; interaction (bindings, legend, flight controller) is
shared everywhere, so every world handles the same way.

## How it works, and the sources

The [documentation](docs/README.md) says for every world what was built, why, how it works, what is
exact and what is estimated, how it was checked, and where it comes from.

- [Architecture](docs/architecture.md): how the program is put together, and why
- [Curved spaces](docs/curved-spaces.md), [Closed universes](docs/closed-universes.md),
  [Twisted spaces](docs/twisted-spaces.md)
- [Black hole](docs/black-hole.md), [Wormhole](docs/wormhole.md)
- [Near light speed](docs/near-light-speed.md): the relativistic city and the view boost
- [Scenery and people](docs/scenery-and-people.md)
- [Sources](docs/sources.md): papers, data, assets and their licences
- [Concepts](docs/concepts.md): the ideas in a sentence each

A change to a world also changes its page.

## Deploy

`.github/workflows/deploy.yml` builds and publishes `dist/` to GitHub Pages on every push to
`master`. One-time setup: Settings → Pages → Build and deployment → Source: **GitHub Actions**.

## Licence

The code is under the [MIT licence](LICENSE). The people, the scenery materials and the planet maps come
from other projects and keep their own licences: see [Sources](docs/sources.md) and the `LICENSE.md` files under
`public/`.
