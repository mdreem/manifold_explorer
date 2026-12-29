# How Manifold Explorer works, and where it comes from

For every world, these pages say what was built, why it was built that way, how it works, what in
it is exact and what is estimated, how it was checked, and which sources it rests on.

| Page                                        | What is in it                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [Using the app](using-the-app.md)           | Gallery, tours, controls, links, and the two kinds of speed                                                  |
| [Development](development.md)               | Commands, developer tools, deploy                                                                            |
| [Architecture](architecture.md)             | How the program is put together, whether that is the right style, and the decisions behind it                |
| [Curved spaces](curved-spaces.md)           | The 3-sphere, the world inside it, flat ground in hyperbolic space, the curvature dial, walking in any space |
| [Closed universes](closed-universes.md)     | Glued spaces, the endless floor                                                                              |
| [Twisted spaces](twisted-spaces.md)         | Nil and Sol                                                                                                  |
| [Black hole](black-hole.md)                 | Light and ships near a Schwarzschild or Kerr hole or a compact star, the disc, the stars                     |
| [Two black holes](two-black-holes.md)       | Chaotic light between two charged holes that hold still                                                      |
| [Neutron star](neutron-star.md)             | A measured pulsar whose gravity brings its far side into view                                                |
| [Wormhole](wormhole.md)                     | The throat between two universes, the planet beyond                                                          |
| [Warp drive](warp-drive.md)                 | A bubble of space that outruns light, from on board and from outside                                         |
| [Noisy space](noisy-space.md)               | Space with a random potential: what lumpy matter does to light, and far beyond                               |
| [Gödel's universe](godel.md)                | All matter turns, light goes in circles, and a walk leads into the past                                      |
| [Gravitational wave](gravitational-wave.md) | Two black holes merge, and their wave sways the stars                                                        |
| [Near light speed](near-light-speed.md)     | The relativistic city, and the view boost in all worlds                                                      |
| [Scenery and people](scenery-and-people.md) | Trees, houses, ground, city buildings and walkers                                                            |
| [Sources](sources.md)                       | Every paper, data set and asset, what it is used for, whether it was read, and its licence                   |
| [Articles](articles/README.md)              | Five ideas explained from the beginning, with diagrams and links into the app                                |
| [Concepts](concepts.md)                     | The ideas behind the worlds in a sentence or two each, and where to see them                                 |

## How to read "exact" and "estimated"

Each page has a table with these words:

- **Exact**: follows from the equations. Only rounding and the size of the steps or triangles limit it.
- **Approximation**: the right law, simplified in a known way.
- **Estimate**: a number that somebody chose because it is typical. It could be measured, but was not.
- **Choice**: not physics, but a decision about what to show.

Figures under "Checked" come from the tests in this repository, or from the pull request that is
named. Frame times are left out where nobody measured them on a real graphics card.

## Keeping this true

These pages are part of the code. A pull request that changes what a world shows, a constant, a
source or an asset also changes the page about it. A new source goes into [Sources](sources.md)
with a note on whether it was read or only found. The [articles](articles/README.md) link to views of the app and quote
numbers from it, so check them too when a view or a law changes.
