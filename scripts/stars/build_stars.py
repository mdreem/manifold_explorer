"""Builds public/stars/hipparcos.bin, the stars of the Hipparcos catalogue.

Usage: npm pack d3-celestial@0.7.35, unpack it, then
       pip install numpy; python -I scripts/stars/build_stars.py <unpacked package>

Six bytes per star, little-endian, brightest first (src/render/real-stars.ts reads them):
  u16  right ascension (J2000), 0 to 360° in 65536 steps
  i16  declination, −90° to 90° in 65534 steps
  u8   magnitude V, from −2 in steps of 1/16
  u8   colour index B−V, from −0.5 in steps of 1/64; the few beyond 3.48 are cut there
"""

import json
import sys
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public" / "stars" / "hipparcos.bin"
# For the 1 % of stars without a measured colour: about the middle of all the others.
NO_COLOUR = 0.6


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1]) / "data" / "stars.14.json"
    stars = json.loads(source.read_text())["features"]
    at = np.array([s["geometry"]["coordinates"] for s in stars], dtype=np.float64)
    mag = np.array([s["properties"]["mag"] for s in stars], dtype=np.float64)
    colour = np.array([float(s["properties"]["bv"] or NO_COLOUR) for s in stars])

    rows = np.empty(
        len(stars), dtype=[("ra", "<u2"), ("dec", "<i2"), ("mag", "u1"), ("colour", "u1")]
    )
    rows["ra"] = np.round(at[:, 0] / 360 * 65536).astype(np.int64) % 65536
    rows["dec"] = np.round(at[:, 1] / 90 * 32767)
    rows["mag"] = np.clip(np.round((mag + 2) * 16), 0, 255)
    rows["colour"] = np.clip(np.round((colour + 0.5) * 64), 0, 255)
    rows = rows[np.argsort(mag, kind="stable")]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(rows.tobytes())
    print(f"{len(rows)} stars, {OUT.stat().st_size} bytes, median colour {np.median(colour):.2f}")


if __name__ == "__main__":
    main()
