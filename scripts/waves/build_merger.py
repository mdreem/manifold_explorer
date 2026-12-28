"""Writes src/waves/merger.json: how two equal black holes without spin merge, and the wave they send out.

  pip install lalsuite==8.0.2 scipy && python3 scripts/waves/build_merger.py

The model is SEOBNRv4 (Bohé et al. 2017, arXiv:1611.03703), as the LIGO Algorithm Library ships it. It
solves the motion of the pair as that of one body (effective one body) and is fitted to simulations of
Einstein's equations. All in units of the total mass (G = c = 1), with t = 0 where the wave is strongest.
Columns, at times that suit cubic splines:

  t      time as far-away clocks count it, less what light needs to get there
  h      |h22|, times the distance
  phase  half the phase of the wave, 0 at t = 0
  orbit  the angle that the pair has turned, in the same count: it falls a little behind the wave's phase
  r      distance of the two in the model's coordinate, like Schwarzschild's r (up to t = 4, then null)
"""

import json
import pathlib

import lal
import lalsimulation
import numpy as np
from scipy.interpolate import CubicSpline

OUT = pathlib.Path(__file__).parents[2] / "src/waves/merger.json"
SUNS = 1e6
STEP = 0.5
# The model's motion ends just after the peak.
LAST_R = 4.0

second = SUNS * lal.MTSUN_SI
half = SUNS / 2 * lal.MSUN_SI
nqc = lal.CreateREAL8Vector(10)
nqc.data[:] = 0
waves, low, high = lalsimulation.SimIMRSpinAlignedEOBModes(
    STEP * second, half, half, 0.012 / np.pi / second, 1e6 * lal.MRSUN_SI,
    0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, nqc, 0, None, None,
)  # fmt: skip
h22 = waves.mode.data.data
t = np.arange(len(h22)) * STEP
size = CubicSpline(t, abs(h22))
# For slow holes h22 = −|h22| e^(−2i orbit).
phase = CubicSpline(t, np.unwrap(np.angle(-np.conj(h22))) / 2)
fine = t[abs(h22).argmax()] + np.linspace(-2, 2, 4001)
peak = fine[size(fine).argmax()]

# The motion comes in two parts: coarse, and fine for the end.
low = low.data.reshape(5, -1)
high = high.data.reshape(5, -1)
early = low[0] < high[0][0]
moments = np.r_[low[0][early], high[0]]
r = CubicSpline(moments, np.r_[low[1][early], high[1]])
orbit = CubicSpline(moments, np.r_[low[2][early], high[2]])

knots = np.r_[-640:-160:20, -160:-40:8, -40:101:2]
# Beyond the end of the motion the remnant turns with its wave.
lag = orbit(peak + np.minimum(knots, LAST_R)) - phase(peak + np.minimum(knots, LAST_R))
lag -= np.pi * np.round(lag[0] / np.pi)
turned = phase(peak + knots) - phase(peak)
rows = {
    "t": knots.tolist(),
    "h": [round(float(x), 6) for x in size(peak + knots)],
    "phase": [round(float(x), 5) for x in turned],
    "orbit": [round(float(x), 5) for x in turned + lag],
    "r": [round(float(r(peak + x)), 5) if x <= LAST_R else None for x in knots],
}
OUT.write_text(json.dumps(rows) + "\n")
print(f"{len(knots)} rows, {OUT.stat().st_size} bytes, lag {lag[0]:.3f} to {lag[-1]:.3f}")
