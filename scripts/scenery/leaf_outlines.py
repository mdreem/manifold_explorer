"""Prints LEAF_OUTLINES of src/scenery/tree.ts: the smallest quadrangle round what can be seen of
each leaf picture. The GPU has to look at every pixel of a leaf card, also the empty ones.

Run it again when the leaf pictures change:  python3 scripts/scenery/leaf_outlines.py
"""

from itertools import combinations
from pathlib import Path

import numpy as np
from PIL import Image

PICTURES = Path(__file__).resolve().parents[2] / "public" / "scenery" / "materials.webp"
LEAVES = ["oakLeaves", "ashLeaves", "birchLeaves", "spruceLeaves"]  # the first layers
# The shader shows nothing below this where the picture is as sharp as it gets.
VISIBLE = 0.1
# Shrunk pictures are blurred, so what is seen grows. Cards are never drawn smaller than this
# number of halvings.
MIPS = 5
# A card shows this part of its picture (see `leaves`); an outline must not leave it.
LOW, HIGH = 0.0, 1.0


def hull(points):
    points = sorted(points)

    def half(ps):
        h = []
        for p in ps:
            while len(h) > 1 and cross(h[-2], h[-1], p) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]

    return half(points) + half(points[::-1])


def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def area(ps):
    return sum(cross((0, 0), p, q) for p, q in zip(ps, ps[1:] + ps[:1])) / 2


def meet(a, b):
    """Where two lines (nx, ny, c) with n·x = c cross."""
    det = a[0] * b[1] - a[1] * b[0]
    if abs(det) < 1e-9:
        return None
    return ((a[2] * b[1] - a[1] * b[2]) / det, (a[0] * b[2] - a[2] * b[0]) / det)


def smallest_quadrangle(h):
    """Its sides lie along sides of the hull, or along those of the card."""
    lines = []
    for p, q in zip(h, h[1:] + h[:1]):
        n = np.array([q[1] - p[1], p[0] - q[0]])
        n = n / np.hypot(*n)
        lines.append((n[0], n[1], n @ p))
    for n in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        lines.append((*n, max(np.dot(n, p) for p in h)))
    lines.sort(key=lambda l: np.arctan2(l[1], l[0]))
    best = None
    for four in combinations(lines, 4):
        corners = [meet(a, b) for a, b in zip(four, four[1:] + four[:1])]
        if any(c is None or min(c) < LOW - 1e-6 or max(c) > HIGH + 1e-6 for c in corners):
            continue
        # Every corner must be inside the other two sides, or this is no convex quadrangle.
        if any(l[0] * c[0] + l[1] * c[1] > l[2] + 1e-6 for l in four for c in corners):
            continue
        if best is None or area(corners) < area(best):
            best = corners
    return best


def visible(alpha):
    """Points (x, y) of the card, y upwards, near which the picture shows at some size."""
    size = alpha.shape[0]
    seen = np.zeros_like(alpha, bool)
    for m in range(MIPS + 1):
        s = size >> m
        small = alpha.reshape(s, 1 << m, s, 1 << m).mean((1, 3)).astype(np.float32)
        # As the GPU does it: linear between the centres of the texels.
        at = np.clip((np.arange(size) + 0.5) / (1 << m) - 0.5, 0, s - 1)
        i = np.minimum(at.astype(int), s - 2)
        f = at - i
        rows = small[i] * (1 - f)[:, None] + small[i + 1] * f[:, None]
        seen |= rows[:, i] * (1 - f) + rows[:, i + 1] * f > VISIBLE
    ys, xs = np.where(seen)
    corners = {(x + dx, y + dy) for x, y in zip(xs, ys) for dx in (0, 1) for dy in (0, 1)}
    # u = 0.01 + 0.98 x and v = 0.99 − 0.98 y.
    return [
        (
            float(np.clip((u / size - 0.01) / 0.98, 0, 1)),
            float(np.clip((0.99 - v / size) / 0.98, 0, 1)),
        )
        for u, v in corners
    ]


def main():
    column = np.asarray(Image.open(PICTURES))
    size = column.shape[1]
    for i, name in enumerate(LEAVES):
        alpha = column[i * size : (i + 1) * size, :, 3] / 255
        quad = smallest_quadrangle(hull(visible(alpha)))
        corners = ", ".join(f"[{x:.3f}, {y:.3f}]" for x, y in quad)
        print(f"  {name}: [{corners}], // {area(quad):.0%} of the card")


if __name__ == "__main__":
    main()
