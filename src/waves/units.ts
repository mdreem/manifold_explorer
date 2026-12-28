/** The Sun's mass as a length, G M/c² (km), and as a time, G M/c³ (s). */
const SUN_KM = 1.476625;
const SUN_SECONDS = 4.925491e-6;
/** Distance of the Earth from the Sun (km). */
const AU_KM = 1.495978707e8;

/** One unit of length in Earth–Sun distances, and one of time in seconds, for this many suns. */
export const unitLength = (suns: number): number => (suns * SUN_KM) / AU_KM;
export const unitSeconds = (suns: number): number => suns * SUN_SECONDS;

/** Radians to minutes of arc. */
export const ARCMIN = (180 * 60) / Math.PI;
