import { type Bands, MATERIAL_BANDS } from "../relativity/spectrum";

/**
 * Layers of public/city/materials.webp, top to bottom (scripts/city/build_materials.py paints
 * them): metres per repeat of the picture, and how the material looks beyond the visible.
 */
const MATERIALS = {
  brick: [2, MATERIAL_BANDS.brick],
  plaster: [3, MATERIAL_BANDS.paint],
  ashlar: [2, MATERIAL_BANDS.mineral],
  concrete: [2, MATERIAL_BANDS.mineral],
  slate: [2, MATERIAL_BANDS.mineral],
  gravel: [4, MATERIAL_BANDS.mineral],
  asphalt: [4, { ...MATERIAL_BANDS.asphalt, ground: true }],
  paving: [2, MATERIAL_BANDS.mineral],
  sash: [1, MATERIAL_BANDS.glass],
  office: [1, MATERIAL_BANDS.glass],
  shop: [1, MATERIAL_BANDS.glass],
  entrance: [1, MATERIAL_BANDS.paint],
  wheel: [1, MATERIAL_BANDS.neutral],
  enamel: [1, MATERIAL_BANDS.paint],
  darkGlass: [1, MATERIAL_BANDS.glass],
  awning: [2, MATERIAL_BANDS.cloth],
  tailLight: [1, MATERIAL_BANDS.paint],
  iron: [1, MATERIAL_BANDS.neutral],
  lawn: [2, MATERIAL_BANDS.leaves],
} as const satisfies Record<string, readonly [number, Bands]>;

export type CityLayer = keyof typeof MATERIALS;

export const CITY_LAYERS = Object.keys(MATERIALS) as readonly CityLayer[];
export const CITY_BANDS: readonly Bands[] = Object.values(MATERIALS).map(([, bands]) => bands);
export const cityLayer = (name: CityLayer): number => CITY_LAYERS.indexOf(name);
export const metresOf = (name: CityLayer): number => MATERIALS[name][0];
