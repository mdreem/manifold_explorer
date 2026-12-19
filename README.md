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

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit and property tests
npm run build      # static site in dist/
```

Needs a browser with WebGPU: current Chrome or Edge, Safari 26+, Firefox 141+ on Windows.

**Controls:** click the view to capture the mouse (Esc releases it). W/S forward and back, A/D
strafe, Space/C up and down, Q/E roll, mouse or arrow keys to look, Shift to boost, B for the
benchmark view. In S³ world: W/S/A/D walk, mouse turns, Space jumps, F takes off and drops
you back to the ground. A gamepad works too (sticks, bumpers roll, triggers up/down, A boosts). Every
knob value is stored in the URL, so a link reproduces a view's settings.

## Layout

```
src/shell/          thin shared shell: WebGPU device, frame loop, case switcher, input,
                    knob panel (Tweakpane) + URL state, fps/GPU-time overlay, WGSL includes
src/math/           pure, tested math: vec4/mat4/quaternions, S³ and H³ (points, tangents,
                    isometries, exp/log, distance, Gram–Schmidt), gr_raytracer's chart
src/render/curved/  projective rasterizer for constant-curvature spaces (direct + antipodal
                    pass, geodesic depth, instancing) and mesh builders on S³
src/cases/<name>/   one folder per case: its own simulation, camera, scenes and knobs
```

Each case implements `knobs`, `init(gpu)`, `update(dt, input, knobs)`, `render(encoder, target)`
and `dispose()`. Code is shared only where sharing costs nothing at runtime.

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
- **Even daylight.** The sun at c lights every point of the wall from distance ρ; its power is
  scaled by sin²ρ so the brightness stays the same when ρ changes.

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
