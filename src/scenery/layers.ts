/** Layers of public/scenery/materials.webp, top to bottom; scripts/scenery/build_materials.py paints them. */
export const LAYERS = [
  "oakLeaves",
  "ashLeaves",
  "birchLeaves",
  "spruceLeaves",
  "oakBark",
  "ashBark",
  "birchBark",
  "spruceBark",
  "brick",
  "plaster",
  "planks",
  "tiles",
  "slate",
  "stone",
  "rock",
  "earth",
  "timber",
  "window",
  "door",
  "tuft",
  "grass",
] as const;

export type LayerName = (typeof LAYERS)[number];

export const layer = (name: LayerName): number => LAYERS.indexOf(name);
