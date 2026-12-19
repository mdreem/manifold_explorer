"""Build the low-poly, part-split character used by the S³ world case.

Reads gr_raytracer's character (resources/character/*.obj + textures, ~148k triangles, no
rig), splits it into rigid parts (body, head, hair, left/right arm, left/right leg), decimates every
(material, part) piece, and writes src/cases/s3-world/character.json:

    uv run --with fast-simplification --with numpy --with pillow \
        scripts/character/build_character.py ../gr_raytracer/resources/character

Output frame: metres, x right, y up, z back (the character looks along -z), feet at y = 0.
Each piece gets one colour: the mean of its texture over the piece's uv coordinates.
"""

import base64
import json
import sys
from pathlib import Path

import fast_simplification
import numpy as np
from PIL import Image

# Triangle budget per material (total ~5k).
BUDGET = {"skin": 1700, "shirt": 1000, "trousers": 900, "shoes": 400, "hair": 800, "eyes": 120}
FEET_Y = 1.629  # gr frame: y down, feet at y = 1.629, eyes at the origin
CENTRE_Z = -0.12
HIP_Y = 0.82  # gr frame
PARTS = ["body", "head", "hair", "arm_l", "arm_r", "leg_l", "leg_r"]
NECK = (0.16, -0.15)  # gr frame (y, z) of the head's pivot
CROWN = (-0.11, -0.14)  # gr frame (y, z) where the hair hangs from


def read_obj(path: Path):
    v, vt, faces = [], [], []
    for line in path.open():
        if line.startswith("v "):
            v.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("vt "):
            vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("f "):
            faces.append([[int(i) - 1 for i in c.split("/")[:2]] for c in line.split()[1:4]])
    return np.array(v), np.array(vt), np.array(faces)


def part_of(material: str, c: np.ndarray) -> str:
    x, y = c[0], c[1]
    side = "l" if x > 0 else "r"
    if material == "hair":
        return "hair"
    if material == "eyes" or (material == "skin" and y < 0.13 and abs(x) < 0.12):
        return "head"
    if material in ("trousers", "shoes") and (y > HIP_Y or material == "shoes"):
        return f"leg_{side}"
    if material == "shirt" and abs(x) > 0.17:
        return f"arm_{side}"
    if material == "skin":
        if y > HIP_Y and abs(x) < 0.17:
            return f"leg_{side}"
        if y > 0.2 and abs(x) > 0.11:
            return f"arm_{side}"
    return "body"


def mean_colour(texture: Path, uv: np.ndarray) -> list[float]:
    img = np.asarray(Image.open(texture).convert("RGB"), dtype=float) / 255
    h, w = img.shape[:2]
    px = np.clip((uv[:, 0] % 1) * (w - 1), 0, w - 1).astype(int)
    py = np.clip((1 - uv[:, 1] % 1) * (h - 1), 0, h - 1).astype(int)
    srgb = img[py, px].mean(0)
    return [round(float(c), 4) for c in srgb]


def b64(a: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def main(src: Path, out: Path) -> None:
    pieces = []
    for material, budget in BUDGET.items():
        v, vt, faces = read_obj(src / f"{material}.obj")
        tri_v = faces[:, :, 0]
        centroids = v[tri_v].mean(1)
        labels = np.array([part_of(material, c) for c in centroids])
        total = len(tri_v)
        for part in PARTS:
            sel = tri_v[labels == part]
            if len(sel) == 0:
                continue
            used, inverse = np.unique(sel, return_inverse=True)
            pts = v[used].astype(np.float32)
            tris = inverse.reshape(-1, 3).astype(np.int32)
            target = max(8, int(budget * len(sel) / total))
            reduction = max(0.0, 1 - target / len(tris))
            if reduction > 0:
                pts, tris = fast_simplification.simplify(pts, tris, target_reduction=reduction)
            uv = vt[faces[labels == part][:, :, 1].ravel()]
            colour = mean_colour(src / f"{material}.png", uv)
            # gr frame (y down, forward +z, eye at origin) -> ours (y up, forward -z, feet at 0).
            p = np.stack([pts[:, 0], FEET_Y - pts[:, 1], -(pts[:, 2] - CENTRE_Z)], 1)
            # A proper rotation (diag(1,-1,-1)), so the triangle winding is unchanged.
            n = np.zeros_like(p)
            a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
            fn = np.cross(b - a, c - a)
            for k in range(3):
                np.add.at(n, tris[:, k], fn)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            pieces.append(
                {
                    "material": material,
                    "part": part,
                    "colour": colour,
                    "positions": b64(p.astype(np.float32)),
                    "normals": b64(n.astype(np.float32)),
                    "indices": b64(tris.astype(np.uint16)),
                }
            )
            print(f"{material:9s} {part:6s} {len(tris):5d} triangles colour {colour}")
    pivots = {
        "hip": [0.0, FEET_Y - HIP_Y, 0.0],
        "shoulder": [0.0, FEET_Y - 0.2, 0.0],
        "neck": [0.0, FEET_Y - NECK[0], -(NECK[1] - CENTRE_Z)],
        "crown": [0.0, FEET_Y - CROWN[0], -(CROWN[1] - CENTRE_Z)],
    }
    out.write_text(json.dumps({"pieces": pieces, "pivots": pivots, "height": FEET_Y + 0.13}))
    print(f"wrote {out} ({out.stat().st_size // 1024} KiB)")


if __name__ == "__main__":
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "../gr_raytracer/resources/character")
    main(src, Path("src/cases/s3-world/character.json"))
