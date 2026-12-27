"""Writes src/relativity/sunlight.json: measured-standard sunlight and skylight at the ground.

Source: ASTM G173-03 reference spectra (AM 1.5, made with SMARTS 2.9.2), as the table with the
columns wavelength, extraterrestrial, global, direct in W/m²/nm that pvlib ships as ASTMG173.csv.

  python3 scripts/relativity/build_sunlight.py ASTMG173.csv

`direct` is the sun's own light, on a surface that faces it. `global` falls on one tilted by 37°
with the sun 48.19° from the vertical, so 11.19° from its normal: what is left of it without the
direct part is the light of the sky. Averages over steps of 0.5 % in wavelength, as natural
logarithms times 100.
"""

import csv
import json
import math
import pathlib
import sys

FIRST, LAST, STEP = 280.0, 4000.0, 0.005
OUT = pathlib.Path(__file__).parents[2] / "src/relativity/sunlight.json"

if len(sys.argv) != 2:
    sys.exit(__doc__)
with open(sys.argv[1]) as f:
    rows = [[float(x) for x in r[:4]] for r in list(csv.reader(f))[2:]]
wavelengths = [r[0] for r in rows]
direct = [r[3] for r in rows]
tilt = math.cos(math.radians(48.19 - 37))
sky = [max(r[2] - tilt * r[3], 1e-4 * r[3]) for r in rows]


def at(ys, l):
    l = min(max(l, wavelengths[0]), wavelengths[-1])
    i = next(i for i in range(1, len(rows)) if wavelengths[i] >= l)
    t = (l - wavelengths[i - 1]) / (wavelengths[i] - wavelengths[i - 1])
    return ys[i - 1] + t * (ys[i] - ys[i - 1])


def table(ys):
    n = round(math.log(LAST / FIRST) / STEP)
    out = []
    for i in range(n + 1):
        parts = [at(ys, FIRST * math.exp((i + (k + 0.5) / 8 - 0.5) * STEP)) for k in range(8)]
        out.append(max(-4000, round(100 * math.log(max(sum(parts) / 8, 1e-300)))))
    return out


data = {"first": FIRST, "step": STEP, "direct": table(direct), "sky": table(sky)}
OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
