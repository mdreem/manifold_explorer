"""Compare an app screenshot with a gr_raytracer render of the exported view.

gr_raytracer maps view directions stereographically (angle = 2·atan(r)), the app gnomonically
(angle = atan(r)). This script resamples the gr_raytracer image into the app's projection,
then reports how well the two silhouettes overlap and writes a red/green overlay
(red: app only, green: gr only, orange: both).

    python scripts/compare_with_gr.py app.png gr.png --fov 75 --out overlay.png

Both images must have the same size; fog should be 0 in the app for a fair comparison.
"""

import argparse
import math

import numpy as np
from PIL import Image


def to_gnomonic(gr: np.ndarray, fov_deg: float) -> np.ndarray:
    h, w = gr.shape[:2]
    f = math.radians(fov_deg)
    ys, xs = np.mgrid[0:h, 0:w].astype(float)
    sx = (xs + 0.5 - w / 2) / (h / 2)
    sy = (ys + 0.5 - h / 2) / (h / 2)
    r = np.hypot(sx, sy)
    theta = np.arctan(r * math.tan(f / 2))
    rg = np.tan(theta / 2) / math.tan(f / 4)
    scale = np.where(r > 0, rg / np.maximum(r, 1e-12), 1.0)
    gx = np.clip((sx * scale) * (h / 2) + w / 2, 0, w - 1).astype(int)
    gy = np.clip((sy * scale) * (h / 2) + h / 2, 0, h - 1).astype(int)
    return gr[gy, gx]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("app")
    ap.add_argument("gr")
    ap.add_argument("--fov", type=float, default=75.0, help="vertical field of view in degrees")
    ap.add_argument("--threshold", type=float, default=40.0)
    ap.add_argument("--out", default="overlay.png")
    args = ap.parse_args()

    app = np.asarray(Image.open(args.app).convert("L"), dtype=float)
    gr = to_gnomonic(np.asarray(Image.open(args.gr).convert("L"), dtype=float), args.fov)
    a = app > args.threshold
    g = gr > args.threshold
    iou = (a & g).sum() / max(1, (a | g).sum())
    print(f"IoU {iou:.3f}  app-only {(a & ~g).sum() / max(1, a.sum()):.3f}  gr-only {(g & ~a).sum() / max(1, g.sum()):.3f}")
    rgb = np.zeros(app.shape + (3,), np.uint8)
    rgb[..., 0] = np.clip(app * 2, 0, 255)
    rgb[..., 1] = np.clip(gr, 0, 255)
    Image.fromarray(rgb).save(args.out)


if __name__ == "__main__":
    main()
