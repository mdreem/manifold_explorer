# Scenery and people

**What.** Trees, houses, meadows, city buildings, vehicles and walkers.

**Why.** Curved space is easier to judge by things whose size and shape you know. Almost all of it is
made by programs: that keeps the download small, gives each tree its own shape, and lets meshes be cut
finely enough to bend with the space.

## People

Eleven avatars from **Microsoft Rocketbox** with recorded walks (`scripts/people/build_people.py`).

- The walk follows the distance covered and not the time, so feet do not slide.
- A figure bends its joints in flat space first and is then laid into the curved one with the
  exponential map.
- There are several levels of detail, chosen by apparent size. In S³ someone near your antipode looks large,
  and is drawn in full.

The "simple" figure is gr_raytracer's character, cut from about 148,000 triangles to 5,000 and split into
stiff parts (`scripts/character/build_character.py`).

## Trees

`src/scenery/tree.ts` grows them when a world opens.

- **Broad-leaved trees** use _space colonization_: points in the crown pull the nearest twig towards
  them and vanish once reached. **Spruces** follow a rule of whorls.
- **Thickness** comes from the tips down by the _pipe model_, rᵉ = Σ rᵢᵉ.
- **Leaves** are cards with a photographed twig. Far trees keep a shrinking share of them, always the
  same ones, enlarged to cover the same area (_stochastic simplification_). So a tree keeps its shape
  as you come closer.

## Houses, city and vehicles

A small _shape grammar_ builds houses: house → blocks → walls → bays → window or door
(`src/scenery/house.ts`). City buildings follow a similar one (`src/city/building.ts`). What stands on a
block of the city follows from the block's number alone, so the city has no end and nothing is stored
(`src/city/plan.ts`).

Walls, roofs, streets and paint are pictures made from noise by `scripts/scenery/build_materials.py` and
`scripts/city/build_materials.py`. No photographs are in them.

## Ground

The meadow is a sum of waves with a few lengths (`src/ground/relief.ts`). A closed ground only takes waves
that fit it, and on the Klein bottle each comes with its mirror image, so the bumps meet at the seam.
On a sphere the mesh is a _cube sphere_, which has no poles, and pictures are projected along three axes
(_triplanar mapping_). Grass and earth meet by _height blending_.

Walkers follow the smooth ground. Only bodies, trees and camera are lifted onto the bumps, so the geometry
of walking stays exact.

## Exact and estimated

| What                             |                   | Note                                                                                 |
| -------------------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| Shapes of trees, houses, streets | **Choice**        | Plausible, not measured or copied from real ones.                                    |
| Laying things into curved space  | **Approximation** | Good for things much smaller than the curvature radius.                              |
| Shadows under trees and houses   | **Approximation** | Outside the city they are baked for a sun straight overhead.                         |
| Behaviour of the crowd           | **Choice**        | Outside the city people keep clear of each other, but walk through houses and trees. |

## Sources

[Runions et al. 2007](sources.md#runions2007), [Shinozaki et al. 1964](sources.md#shinozaki1964),
[Cook et al. 2007](sources.md#cook2007), [Müller et al. 2006](sources.md#muller2006) (houses), and the [assets](sources.md#assets).
