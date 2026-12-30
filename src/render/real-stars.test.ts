import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readStars, starDirection, starTemperature } from "./real-stars";

const DEG = Math.PI / 180;
const stars = readStars(new Uint8Array(readFileSync("public/stars/hipparcos.bin")).buffer);

/** The brightest star within half a degree. */
const near = (ra: number, dec: number) =>
  stars.find(
    (s) =>
      Math.abs(s.dec - dec * DEG) < 0.5 * DEG &&
      Math.abs(s.ra - ra * DEG) * Math.cos(dec * DEG) < 0.5 * DEG,
  );

describe("the catalogue's file", () => {
  it("holds the whole catalogue, brightest first", () => {
    expect(stars).toHaveLength(118216);
    expect(stars.every((s, i) => i === 0 || s.mag >= stars[i - 1].mag)).toBe(true);
  });

  // Right ascension, declination, magnitude and B−V as found in any star atlas.
  it.each([
    ["Sirius", 101.29, -16.72, -1.44, 0.01],
    ["Betelgeuse", 88.79, 7.41, 0.45, 1.5],
    ["Rigel", 78.63, -8.2, 0.18, -0.03],
    ["Vega", 279.23, 38.78, 0.03, 0],
    ["Polaris", 37.95, 89.26, 1.97, 0.64],
  ])("has %s in its place", (_, ra, dec, mag, bv) => {
    const star = near(ra, dec);
    expect(star?.mag).toBeCloseTo(mag, 1);
    expect(star!.temperature / starTemperature(bv)).toBeCloseTo(1, 1);
  });
});

describe("the sky", () => {
  it("is the right way round from inside: north up, east is left", () => {
    const [rigel, betelgeuse] = [near(78.63, -8.2)!, near(88.79, 7.41)!].map(starDirection);
    // Looking along +x with +z up, +y is on the left.
    expect(betelgeuse[0]).toBeGreaterThan(0.9);
    expect(betelgeuse[1]).toBeGreaterThan(rigel[1]);
    expect(betelgeuse[2]).toBeGreaterThan(rigel[2]);
    expect(starDirection(near(37.95, 89.26)!)[2]).toBeGreaterThan(0.999);
  });

  it("gives a star like the Sun about the Sun's temperature", () => {
    expect(starTemperature(0.65)).toBeGreaterThan(5600);
    expect(starTemperature(0.65)).toBeLessThan(5900);
  });
});
