# Manifold Explorer

Fly and walk through curved spaces in real time, in the browser: the 3-sphere, closed universes,
black holes, a pair of them, a neutron star, a wormhole, a warp drive, a gravitational wave, Gödel's universe, Nil and Sol, and a city near light speed. TypeScript + WebGPU.

**[Open the app](https://dreevich.dev/manifold_explorer/)** · [Using the app](docs/using-the-app.md) ·
[Documentation](docs/README.md) · [Articles](docs/articles/README.md)

[![Four worlds: a floor that is a Klein bottle, a black hole with its disc, a city at 0.9 c, and the Seifert–Weber space](docs/images/overview.jpg)](https://dreevich.dev/manifold_explorer/)

It needs a browser with WebGPU: current Chrome or Edge, Safari 26+, or Firefox 141+ on Windows.

> **Developed fully agentically.** Claude writes the code, the tests and the documentation, using
> [Claude Code](https://claude.com/claude-code). [Marc](https://github.com/mdreem) sets the direction
> and reviews the results.

## Worlds

| World                                                                                      | What you see                                                                          | How it works                                                           |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [The 3-sphere](https://dreevich.dev/manifold_explorer/#case=s3-flight)                     | Fly straight on and come back from behind, in a finite space with no edge             | [Curved spaces](docs/curved-spaces.md#the-3-sphere)                    |
| [A world inside the 3-sphere](https://dreevich.dev/manifold_explorer/#case=s3-world)       | Walk with a crowd on ground that turns from a bowl into a plane into a planet         | [Curved spaces](docs/curved-spaces.md#a-world-inside-the-3-sphere)     |
| [Flat ground in hyperbolic space](https://dreevich.dev/manifold_explorer/#case=horosphere) | Ground that is flat underfoot, yet rises all round like a bowl that never closes      | [Curved spaces](docs/curved-spaces.md#flat-ground-in-hyperbolic-space) |
| [The curvature dial](https://dreevich.dev/manifold_explorer/#case=curvature)               | One grid that bends from hyperbolic through flat to spherical space                   | [Curved spaces](docs/curved-spaces.md#the-curvature-dial)              |
| [Closed universes](https://dreevich.dev/manifold_explorer/#case=closed)                    | Fly through a wall and come back in through another; every figure is you              | [Closed universes](docs/closed-universes.md)                           |
| [The endless floor](https://dreevich.dev/manifold_explorer/#case=torus-floor)              | Walk off one edge and come back at the other, on a Klein bottle even mirrored         | [Closed universes](docs/closed-universes.md#the-endless-floor)         |
| [Black hole](https://dreevich.dev/manifold_explorer/#case=black-hole)                      | Orbit or fall into a black hole, or visit a compact star, with every light ray bent   | [Black hole](docs/black-hole.md)                                       |
| [Two black holes](https://dreevich.dev/manifold_explorer/#case=two-black-holes)            | Two shadows with thinner ones beside them, without end: chaotic light, exactly traced | [Two black holes](docs/two-black-holes.md)                             |
| [Neutron star](https://dreevich.dev/manifold_explorer/#case=neutron-star)                  | See the far side of a star from the front, orbit it at half light speed, or land      | [Neutron star](docs/neutron-star.md)                                   |
| [Wormhole](https://dreevich.dev/manifold_explorer/#case=wormhole)                          | Fly through a throat into a second universe and look back                             | [Wormhole](docs/wormhole.md)                                           |
| [Warp drive](https://dreevich.dev/manifold_explorer/#case=warp)                            | Ride in a bubble of space faster than light, or watch it fly past after it is gone    | [Warp drive](docs/warp-drive.md)                                       |
| [Gravitational wave](https://dreevich.dev/manifold_explorer/#case=waves)                   | Hover near two black holes that merge, and watch their wave sway the stars            | [Gravitational wave](docs/gravitational-wave.md)                       |
| [Noisy space](https://dreevich.dev/manifold_explorer/#case=noise)                          | Turn up random dips and bumps of gravity, from as weak as they really are to chaos    | [Noisy space](docs/noisy-space.md)                                     |
| [Gödel's universe](https://dreevich.dev/manifold_explorer/#case=godel)                     | See yourself all round the horizon, and meet someone who is back before they left     | [Gödel's universe](docs/godel.md)                                      |
| [Twisted spaces](https://dreevich.dev/manifold_explorer/#case=thurston)                    | Nil and Sol, which look different in different directions                             | [Twisted spaces](docs/twisted-spaces.md)                               |
| [Relativistic city](https://dreevich.dev/manifold_explorer/#case=city)                     | A city where light is slow: streets bend and colours shift as you speed up            | [Near light speed](docs/near-light-speed.md)                           |

The documentation says for each world why it was built, what is exact and what is estimated, how it
was checked, and which [sources](docs/sources.md) it rests on. The separate ray tracer
[gr_raytracer](https://github.com/mdreem/gr_raytracer) is the reference it is compared with.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit and property tests, and shader tests if there is a GPU driver
npm run build      # static site in dist/
```

[Development](docs/development.md) covers the checks, the developer tools and the deploy.
[Architecture](docs/architecture.md) says how the program is put together, and why.

## Licence

The code is under the [MIT licence](LICENSE). Some assets come from other projects and keep their own
licences: the [people](public/people/LICENSE.md) (Microsoft Rocketbox), the
[leaves and bark](public/scenery/LICENSE.md) (EZ-Tree) and the [planet maps](public/planet/LICENSE.md)
(NASA, three-globe). The [real stars](public/stars/LICENSE.md) (Credit: ESA) are
**not for commercial use** (CC BY-NC 3.0 IGO). The full list is under [Assets](docs/sources.md#assets).
