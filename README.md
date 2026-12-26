# Manifold Explorer

Realtime worlds in curved spaces, in the browser. TypeScript + WebGPU, deployed as a static
site on GitHub Pages. Plan and milestones: [tracking issue #10](https://github.com/mdreem/manifold_explorer/issues/10).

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

The fourth case is **Black hole / compact star**, and the fifth is **Wormhole**: a traversable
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
[How the city works](#how-the-city-works).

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
src/render/curved/  projective rasterizer for S³, E³ and H³ (direct + antipodal pass in S³,
                    geodesic depth, instancing) and mesh builders
src/character/      the gr_raytracer character, decimated and split into rigid parts
src/people/         realistic people (Microsoft Rocketbox): loading, and the walk by distance
src/scenery/        generated trees and houses: growth, house grammar, looks, placing
src/bh/             Kerr–Schild geodesics (CPU f64 and WGSL), black-body colours
src/wormhole/       wormhole geometry, ship transport, and the ray-table shaders
src/thurston/       Nil and Sol as Lie groups: geodesic flow, parallel transport, lattices
src/ground/         walking on a ground in any space: the Ground interface, the crowd,
                    planes and horospheres (frame · slide), closed up by lattices; bumpy terrain
src/relativity/     special relativity for the city: spectra of shifted light, retarded positions,
                    adding velocities, and their WGSL
src/city/           the city: plan of the blocks, buildings, streets, vehicles, traffic, lights
src/cases/<name>/   one folder per case: its own simulation, camera, scenes and knobs
```

Each case implements `knobs`, `about`, `controls()`, `init(gpu)`, `update(dt, input, knobs)`,
`render(encoder, target)` and `dispose()`, and optionally `diagram`, `status`, `speed`, `events` and
`getPose`/`setPose`. Cases are loaded on first use (one chunk each). Rendering is shared only
where sharing costs nothing at runtime; interaction (bindings, legend, flight controller) is
shared everywhere, so every world handles the same way.

## How S³ is drawn

- **Embedding, not charts.** Points of S³ are unit vectors in R⁴; every transform (object
  placement, camera) is an SO(4) matrix. The camera frame has columns (right, up, back, position).
- **Projective (gnomonic) model.** In camera coordinates a point q is drawn at (x/−z, y/−z).
  That is linear in q, so great circles become straight lines and geodesic triangles become
  flat triangles: the GPU's perspective divide does the projection (after J. Weeks,
  "Real-time rendering in curved spaces", 2002).
- **Antipodal pass.** Light runs both ways round each great circle, so everything is seen
  twice. A second pass draws −q, which gives the far images, including your own trail and
  ship when you have flown round.
- **Geodesic depth.** The depth buffer stores distance along the ray, χ/2π, χ ∈ [0, 2π), so
  both passes share one depth buffer.
- **Light in S³.** A lamp's light spreads over spheres of area 4πR²·sin²(d), so brightness
  goes as 1/sin²(d) and refocuses at the lamp's antipode (the "Antipodal lamp" scene).

## How the S³ world works

- **Walking is a rotation about c.** A place on the wall is a point u of the unit 2-sphere, at
  cos ρ·c + sin ρ·u in S³. Moving and turning happen on that 2-sphere (with the heading carried
  by parallel transport), and the S³ frame is rebuilt from (u, heading, height) each frame.
  Distances along the wall are scaled by sin ρ, the wall's own radius.
- **Gravity is a knob.** A static S³ has no gravity; "down" is chosen as away from c, and jumps
  are ballistic arcs in the local frame, which is accurate because people are small compared to R.
- **Crowd.** Agents live on the same 2-sphere: wander (a random-walk turn rate), steer away from
  neighbours and the player, and push apart on contact. Fixed 60 Hz steps, separate from rendering.
- **Character.** gr_raytracer's character (~148k triangles, no rig) is decimated to ~5k and split
  into body, arms and legs by `scripts/character/build_character.py`; walking swings the limbs.
- **People.** You and the crowd are eleven [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
  avatars (MIT licence, see `public/people/LICENSE.md`) with recorded walks, converted by
  `scripts/people/build_people.py`; the People knob switches back to the simple figures. The
  other worlds with people (horosphere, torus floor, closed universes) share them. Each
  walk is baked into one matrix per bone and frame, and the vertex shader blends them
  (`src/render/curved/skinned.ts`), so a walker costs the CPU one matrix and a clip time. The
  figure bends in flat space first and is then laid into the curved one with the exponential
  map. The clip follows the distance walked, not the time, so the feet stay planted. Your
  avatar, whom nobody else looks like, also has a standing clip, and the first-person camera
  rides on its head bone. Each figure has three levels of detail, chosen by apparent size
  (1/sin d in S³), so someone near your antipode, who looks large, is drawn in full.
- **Trees and houses.** Both are generated in the browser when a world opens (`src/scenery/`), so
  the only download is one picture file. Broad-leaved trees grow by _space colonization_
  ([Runions, Lane and Prusinkiewicz 2007](http://algorithmicbotany.org/papers/colonization.egwnp2007.html)):
  points scattered through the crown pull the nearest twig towards them and vanish once reached.
  Spruces follow a rule of whorls instead. Branches get their thickness from the tips down by the
  _pipe model_, rᵉ = Σ rᵢᵉ, and thin ones carry cards with a photographed twig. Houses come from a
  small _shape grammar_: house → blocks → walls → bays → window, door or blank. Like the people,
  they are laid into the curved space vertex by vertex with the exponential map, so large walls
  are cut into cells under a metre. All share one texture array and come in levels of detail by
  apparent size (`src/render/curved/textured.ts`). Far trees keep a shrinking share of their leaf
  cards, always the same ones, which grow to cover the same area (_stochastic pruning_, Cook et al.
  2007), so a tree does not change shape as you walk up to it. The "Trees and houses" knob switches back to the
  simple cones and boxes; the horosphere and the torus floor have the same scenery. Leaf and bark
  photos are from [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT licence, see
  `public/scenery/LICENSE.md`); the house materials are painted by
  `scripts/scenery/build_materials.py`.
- **Ground.** The meadow (`src/ground/terrain.ts`) lies on the smooth sphere as a _height map_: a sum
  of plane waves in R³, cut by the sphere. Walking still follows the smooth surface, and only the
  bodies, trees and camera are lifted, so the geometry stays exact. The closed grounds take only
  waves that fit their lattice; on the Klein bottle each wave comes with its mirror image, so the
  gluing swaps the two and the bumps meet at the seam. The mesh is a _cube sphere_, which has no
  poles, and its pictures are projected along three axes (_triplanar mapping_), as a sphere has no
  flat coordinates. Grass and earth meet by _height blending_: blades and stones stick out of each
  other instead of fading. Tufts of grass stand up near the camera. The shadows under trees and
  houses are baked into the vertices, which fits a sun straight overhead. The "Ground" knob
  switches back to the smooth surface with its grid, and "Bumps" sets the height.
- **Even daylight.** The sun at c lights every point of the wall from distance ρ; its power is
  scaled by sin²ρ so the brightness stays the same when ρ changes.

The fourth case is **Black hole / compact star**: a ship near a Schwarzschild or Kerr black
hole, or a compact star, with a thin accretion disc and a starry sky, all bent by gravity.

## How the black hole is drawn

- **Kerr–Schild coordinates** (`src/bh/kerr.ts`). g = η + f·l⊗l is regular across the horizon,
  is Schwarzschild at a = 0, and has a simple inverse, so Hamilton's equations for light fit in
  a few lines. The forces are derived by hand and checked against finite differences.
- **One geodesic per pixel** (`src/bh/wgsl/kerr.wgsl`). A full-screen fragment shader traces
  each pixel's ray back from the ship in f32 with RK4, steps growing with r. A ray ends at the
  horizon (black), on a star's surface, on the disc, or far out on the sky.
- **Disc.** Thin, in the equatorial plane, on prograde Kepler orbits, with the Page–Thorne
  temperature profile. The light's frequency shift g = 1/(p·u) combines gravitational redshift
  and Doppler; black-body light of temperature T arrives as black-body light of g·T, so one
  colour table covers every shift, and beaming (g⁴) comes with it.
- **Ship.** Its worldline is integrated on the CPU in f64 with the same equations: hovering as
  a static observer, or in free fall with thrusters. The camera is its orthonormal tetrad, so
  aberration from its motion is included.
- **Checks.** The tests find the Schwarzschild shadow edge at impact parameter √27 M, the
  asymmetric Kerr shadow, the ISCO radii, and a circular orbit that stays circular.

## How walking works in any space

- **Ground** (`src/ground/ground.ts`). The crowd, the player and the characters only see an
  interface: a body frame for a pose, walk, turn, where another walker is (nearest image in a
  closed space), and a random place. S³ world's sphere wall, the horosphere and the flat floor
  implement it.
- **Pose = frame on the ground.** On a homogeneous ground a walker's pose is its frame
  (right, up, back, position) plus a height. Walking is frame ← frame · slide(forward, right),
  where slide is an isometry of the whole space that keeps the ground and moves along it: a
  translation in E³, a parabolic in H³, a rotation about the centre in S³. It moves along a
  surface geodesic, so the heading is parallel-transported. After each step the frame is
  settled back onto the surface (the Busemann function gives the height above a horosphere)
  and wrapped into the domain.
- **Horosphere.** For the ideal point ξ = e_w ± e_y, the parabolic is T = I + N + N²/2 with
  N p = ξ⟨v, p⟩ − v⟨ξ, p⟩. A lamp at ξ lights every point of the horosphere equally (the
  shader takes a lamp at infinity).
- **Closed floors.** The floor is perpendicular to the axis the gluings twist about, so
  gravity survives every crossing. A mirror crossing makes the walker's frame left-handed:
  settling keeps that handedness instead of flipping it back, so the view does not jump. The
  sun must be fixed by the gluings too: straight overhead in the half-turn space, and with no
  part along the mirrored axis for the Klein bottle.
- **Plates, arrows and letters** (`src/cases/ground-walk/plates.ts`). The red and blue arrows are
  the domain's _fundamental polygon_: edges with equal arrows are the same edge. Each edge is
  drawn once per domain and the gluings place the copies, so the arrows of a Klein bottle turn
  round from row to row without the code knowing why. The F has no symmetry, so every way of
  placing a copy looks different. Copies far away use meshes with fewer triangles.

## How the wormhole is drawn

- **Geometry** (`src/wormhole/geometry.ts`). ds² = −dt² + dℓ² + r(ℓ)² dΩ², with proper distance
  ℓ running from one universe through the throat (ℓ = 0) to the other. Two shapes: Ellis,
  r² = ρ² + ℓ², and the "Dneg" wormhole built for _Interstellar_ (James, von Tunzelmann, Franklin
  and Thorne 2015), a cylinder of length 2a flaring out like the outside of a mass M.
- **No gravity.** There is no g_tt potential, so the ship at rest is in free fall and light and
  ship follow the same spatial geodesics. The ship moves by parallel transport: its position
  turns by dφ, and its frame by dψ = (1 − r′) sin α / r per unit length, about the same axis.
- **A table, not a ray per pixel.** Every ray stays in the plane through the centre, the camera
  and its direction, and where it ends depends on one number, its angle α to the radial
  direction. Each frame, a compute pass traces one ray per entry of a table over α (2048 by
  default); the full-screen pass looks each pixel's α up and rotates the result into place. The
  cost no longer grows with the resolution.
- **The planet** (`src/wormhole/wgsl/planet.wgsl`) is the Earth, from NASA maps in
  `public/planet`: colour, height, water, clouds and lights at night. Noise adds detail finer than
  the maps from close up, faded out before it is smaller than a pixel. The air scatters sunlight
  once (Rayleigh), and its height is three times the real one, so that a small planet shows it.
- **Checks.** The tests verify r′ against finite differences, the conserved impact parameter
  b = r sin α, that the Ellis throat lets through exactly the rays with b < ρ, the weak-field
  bending πρ²/4b², and that the ship's transport keeps b.
- **Checks of the shaders.** `table.gpu.test.ts` and `planet.gpu.test.ts` run the shipped WGSL in
  Node, through Dawn (the `webgpu` package), and compare it with a calculation that takes no
  steps: since b is conserved, the sky angle is an integral, ∫ b dℓ / (r √(r² − b²)). Errors are
  measured as the change in the ray's aim that would explain them (backward error), because near
  the throat's rim a tiny change of aim swings a ray all around the sky. With the default steps
  the table must be right to 1e-4 rad in the listed views, about a tenth of a pixel. The planet
  is compared with a true ball, the points within a geodesic distance R of its centre. These
  tests are skipped, with a warning, where there is no graphics driver; CI uses Mesa's software
  driver.

## How Nil and Sol are drawn

- **Lie groups** (`src/thurston/geometry.ts`). Both are 3D Lie groups with left-invariant
  metrics. Directions are stored by their components in the left-invariant orthonormal frame;
  left translations are isometries that leave those components alone.
- **Geodesic flow.** The direction's components obey T′ = −Γ(T, T), with Γ from the Koszul
  formula. In closed form that is T′ = (−T₂T₃, T₁T₃, 0) in Nil (the direction precesses about
  e3) and T′ = (−T₁T₃, T₂T₃, T₁² − T₂²) in Sol. The tests check this against Christoffel symbols
  taken numerically from the coordinate metric.
- **Ray marching** (`src/thurston/wgsl/march.wgsl`). No model makes these geodesics straight, so
  the projective rasterizer cannot help: each pixel's ray is integrated with RK4, stepping by
  half the scene's coordinate distance.
- **Closed manifolds and teleporting.** Nil is divided by the Heisenberg lattice, and Sol by a
  lattice built from the hyperbolic matrix A = (3 1 / 2 1) (a torus bundle over the circle).
  When a ray leaves the box, a lattice translation brings it back. Only its position changes,
  because the translation is a left multiplication. This is the method of Coulon, Matsumoto,
  Segerman and Trettel, "Ray-marching Thurston geometries" (2020).
- **Ship.** It moves along geodesics and carries its frame by parallel transport.

## How the closed universes work

- **Quotients.** A closed space is S³ or E³ divided by a group G of isometries. From inside it
  looks like the whole cover filled with copies of one fundamental domain, one per element of G.
  The case draws every object once per copy (instancing with the matrix g·model).
- **No pop-in** (`src/cases/closed/cover.ts`). What is drawn depends only on where the camera is in
  the cover, never on which copy counts as the first, so the picture is the same just before and
  just after a glued wall. The copies in sight are found by a walk over the Cayley graph of the
  group from the camera's cell; everything fades into the background by the view distance; and
  the dimming per wall is a smooth function of distance, exp(−c·d), with c from the average
  number of walls a line crosses per metre (by Cauchy's formula S/4V: 3/2 per side for a cube).
- **Dirichlet domains.** For the spherical spaces the domain is the set of points nearer the
  origin than any of its images. Its faces bisect the origin and its nearest images g, and the
  face towards g is glued by g⁻¹: a cube for Q8 (8 copies), a dodecahedron for I* (120 copies),
  a lens for L(p,1) (p copies). The groups are gr_raytracer's, in the same orientation.
- **Hyperbolic spaces.** The Seifert–Weber space glues opposite faces of a dodecahedron with
  72° dihedral angles after a 3/10 turn; the mirror room reflects in every face of one with
  90° angles. Their groups are infinite and grow exponentially, so the view distance is a knob,
  and only the copies inside the field of view are drawn. View × copy × model is composed in f64 on
  the CPU, since the entries of an H³ isometry grow like cosh d.
- **Wrapping.** When the camera leaves the domain through a face, the face's pairing carries it
  back in through the glued face, as gr_raytracer's `quotient.rs` does for rays.
- **One renderer, three geometries.** The projective trick works in all three spaces: the Klein
  model of H³ and the affine model of E³ also map geodesics to straight lines. The shader takes
  the curvature K ∈ {+1, 0, −1} and switches the distance, the normals and the light falloff;
  S³ alone gets the antipodal pass, and spaces whose group contains −1 skip it because the
  antipodal images are copies anyway.

## How the city works

The picture is what a camera flying through the city would take, not what a grid of clocks at
rest to it would record:

- **Where:** every vertex is put where it was when its light set out (`retarded` in
  `src/relativity/wgsl/motion.wgsl`), then in the direction from which that light reaches a
  moving camera (aberration, `project_seen`). Moving cars are also shortened by 1/γ. Together
  that makes a fast car look turned rather than squashed (Penrose and Terrell).
- **When:** your own motion and the β knob add by the relativistic sum. While you move, your
  clock runs slower than the city's, so its traffic seems to hurry. Cars drive on a green wave
  and never brake, so their paths are straight and their light can be followed back exactly.
  Traffic lights show the colour that they had when the light left.
- **Colour:** a surface seen with Doppler factor D has the spectral radiance
  D⁵ · I(Dλ) · R(Dλ), with sunlight I and the surface's reflectance R. The three numbers
  of a texture do not fix R, so it is a guess: five smooth bands (r, g, b, near infrared,
  ultraviolet) that add up to one, where the last two come from typical values for each kind
  of material, such as leaves that reflect six times as much infrared as visible light. This is
  linear, so a table over D holds it, and at rest it gives back the painted colours exactly
  (`src/relativity/spectrum.ts`). Sunlight is a 5778 K black body cut off by ozone below about
  312 nm, the sky is that times λ⁻⁴.
- **What is left out:** a fast observer has most of the city in the picture, but nearly all of
  it is behind the nearest houses. Whether a house hides something is the same for every
  observer at that place, since a boost turns light rays and never makes one pass through a wall.
  So this is worked out in the city at rest, with an occlusion horizon
  (`src/city/horizon.ts`): for every compass direction, the slope up to which houses block the
  view. What is out of the picture goes too: aberration maps circles on the sky to circles, so a
  ball round each thing can be tested exactly (`sightTest` in `src/cases/closed/cover.ts`).

How far to trust the colours: positions, brightness of a grey wall, and traffic lights
(single wavelengths) follow from physics. Paint is sound for small shifts. Beyond D ≈ 1.5 you
see surfaces by their infrared, and below D ≈ 0.7 by their ultraviolet, so there the hues are
only plausible. Left out: the shift of the sunlight that moving cars receive, water vapour
bands, cast shadows, and contraction of walking people.

## Checking against gr_raytracer

"Export view for gr_raytracer" in the panel downloads the current scene as an OBJ in
gr_raytracer's north stereographic chart, moved so the camera sits at the chart origin, plus a
TOML scene and the command line to render it. `scripts/compare_with_gr.py` resamples the
render into the app's projection and measures the overlap. For the 600-cell start view, every
pixel the app draws is also covered in gr_raytracer's render (overlap shown below; gr_raytracer's
rods are slightly wider because it antialiases and has no fog falloff at rod edges):

![600-cell: app vs gr_raytracer](docs/golden/600-cell-app-vs-gr.png)

## Deploy

`.github/workflows/deploy.yml` builds and publishes `dist/` to GitHub Pages on every push to
`master`. One-time setup: Settings → Pages → Build and deployment → Source: **GitHub Actions**.
