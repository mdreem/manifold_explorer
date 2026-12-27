"""Builds public/people/ from Microsoft Rocketbox avatars (MIT licence).

Usage: pip install bpy numpy pillow; python scripts/people/build_people.py [cache dir]

For each person in PEOPLE it writes
  <id>.webp  one atlas: body (1024²) on top, head and opacity (hair, lashes; 512² each) below
  <id>.bin   vertices and indices (three levels of detail), and one skinning matrix per bone and frame of a walk
             cycle, then of a standing clip for the player's avatar
and people.json, which describes them. src/people/people.ts reads this format.

The avatars and the animations share one skeleton (same bones, same rest axes), so a walk is
retargeted by taking the clip's bone rotations and the avatar's own bone lengths. The clip
travels forwards; its even travel is removed, because the simulation moves the walker, and is
kept as `stride`, the metres walked per cycle. Playing the clip by distance walked instead of
by time then keeps the feet from sliding.
"""

import json
import sys
import urllib.request
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

COMMIT = "0943055db6ec570bcef9f2c8b41c9e5467c808f9"
RAW = f"https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{COMMIT}/"
OUT = Path(__file__).resolve().parents[2] / "public" / "people"
WALKS = "Assets/Animations/all_animations_max_motextr_xy/"
IDLES = "Assets/Animations/all_animations_max_motextr_static/"
# Every how many frames of the standing clip to keep: breathing is slow.
IDLE_STEP = 2
# Triangles of the simplified figures; src/render/curved/skinned.ts says how far away they are used.
LOD_TRIANGLES = (1800, 450)

# avatar folder, texture prefix, has an opacity texture, walk clip, standing clip (only for the
# player's avatar: the crowd never stops)
PEOPLE = [
    ("Adults/Female_Adult_01", "f001", True, "f_walk_neutral"),
    ("Adults/Male_Adult_08", "m014", True, "m_walk_neutral"),
    ("Professions/Business_Female_01", "f014", True, "f_walk_neutral_01"),
    ("Adults/Male_Adult_12", "m007", False, "m_walk_stroll_01"),
    ("Adults/Female_Adult_03", "f003", True, "f_walk_stroll_01"),
    ("Adults/Male_Adult_13", "m010", False, "m_walk_neutral_01"),
    ("Adults/Female_Adult_14", "f017", True, "f_walk_neutral"),
    ("Professions/Business_Male_02", "m008", True, "m_walk_neutral"),
    ("Adults/Female_Adult_17", "f006", True, "f_walk_neutral_01"),
    ("Adults/Male_Adult_04", "m006", True, "m_walk_stroll_01"),
    ("Adults/Male_Adult_06", "m011", True, "m_walk_neutral", "m_idle_breathe_01"),
]

BODY, SMALL = 1024, 512
ATLAS = (BODY, BODY + SMALL)
# Material suffix -> x, y, size in the atlas (pixels, y down).
SLOTS = {"body": (0, 0, BODY), "head": (0, BODY, SMALL), "opacity": (SMALL, BODY, SMALL)}

# Blender (z up, the avatar faces −y) to the app (x right, y up, z back).
TO_APP = np.array([[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)


def fetch(cache: Path, path: str) -> Path:
    file = cache / Path(path).name
    if not file.exists():
        urllib.request.urlretrieve(RAW + path, file)
    return file


def load(file: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=str(file))
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")


def matrix(m) -> np.ndarray:
    return np.array(m, float)


def rotation(m: np.ndarray) -> np.ndarray:
    """The rotation of a matrix with uniform scale."""
    return m[:3, :3] / np.cbrt(np.linalg.det(m[:3, :3]))


def read_clip(file: Path):
    """Per frame: the root's position and rotation, and each bone's rotation in its parent."""
    arm = load(file)
    first, last = (int(x) for x in bpy.data.actions[0].frame_range)
    frames = []
    for t in range(first, last + 1):
        bpy.context.scene.frame_set(t)
        root = matrix(arm.matrix_world)
        local = {}
        for b in arm.pose.bones:
            m = b.parent.matrix.inverted() @ b.matrix if b.parent else b.matrix
            local[b.name] = rotation(matrix(m))
        frames.append((root[:3, 3], rotation(root), local))
    travel = frames[-1][0] - frames[0][0]
    # The last frame repeats the first one a cycle later: spread the travel evenly and drop it.
    n = len(frames) - 1
    clip = [(p - travel * i / n, r, local) for i, (p, r, local) in enumerate(frames[:n])]
    return clip, float(np.hypot(travel[0], travel[1]))


def deforming(bone):
    """The face is not animated, so its bones follow the head."""
    b = bone
    while b:
        if b.name == "Bip01 Head":
            return b.name
        b = b.parent
    return bone.name


def build(cache: Path, folder: str, prefix: str, has_opacity: bool, walk: str, idle="") -> dict:
    clip, stride = read_clip(fetch(cache, f"{WALKS}{walk}.max.fbx"))
    clips = [clip]
    if idle:
        clips.append(read_clip(fetch(cache, f"{IDLES}{idle}.max.fbx"))[0][::IDLE_STEP])
    name = folder.split("/")[1]
    arm = load(fetch(cache, f"Assets/Avatars/{folder}/Export/{name}.fbx"))
    bpy.context.scene.frame_set(1)
    root = matrix(arm.matrix_world)
    scale = np.cbrt(np.linalg.det(root[:3, :3]))
    bones = list(arm.data.bones)
    rest = {b.name: root @ matrix(b.matrix_local) for b in bones}
    offset = {
        b.name: matrix(b.parent.matrix_local.inverted() @ b.matrix_local if b.parent else b.matrix_local)[:3, 3]
        for b in bones
    }
    target = {b.name: deforming(b) for b in bones}
    used = [b.name for b in bones if target[b.name] == b.name]
    index = {b: i for i, b in enumerate(used)}

    # Vertices: one per distinct (position, normal, uv) corner.
    obj = next(o for o in bpy.data.objects if o.type == "MESH")
    mesh = obj.data
    world = matrix(obj.matrix_world)
    normal_matrix = TO_APP[:3, :3] @ rotation(world)
    group = {g.index: index[target[g.name]] for g in obj.vertex_groups}
    slot = [SLOTS[m.name.split("_")[-1].split(".")[0]] for m in mesh.materials]

    def extract(mesh) -> tuple[np.ndarray, np.ndarray]:
        mesh.calc_loop_triangles()
        uvs = mesh.uv_layers[0].data
        vertices, indices, seen = [], [], {}
        for tri in mesh.loop_triangles:
            ox, oy, size = slot[tri.material_index]
            for loop in tri.loops:
                vi = mesh.loops[loop].vertex_index
                u, v = uvs[loop].uv
                uv = ((ox + u * size) / ATLAS[0], (oy + (1 - v) * size) / ATLAS[1])
                n = normal_matrix @ np.array(mesh.corner_normals[loop].vector)
                key = (vi, tuple(np.round(n, 2)), tuple(np.round(uv, 5)))
                if key not in seen:
                    weights = np.zeros(len(used))
                    for g in mesh.vertices[vi].groups:
                        weights[group[g.group]] += g.weight
                    top = np.argsort(-weights, kind="stable")[:4]
                    w = np.floor(weights[top] / weights[top].sum() * 255 + 0.5).astype(int)
                    w[0] += 255 - w.sum()
                    p = TO_APP @ world @ np.append(np.array(mesh.vertices[vi].co), 1)
                    seen[key] = len(vertices)
                    vertices.append((p[:3], np.append(n, 0) * 127, np.clip(uv, 0, 1), top, w))
                indices.append(seen[key])
        layout = np.dtype(
            [("p", "<f4", 3), ("n", "i1", 4), ("uv", "<u2", 2), ("j", "u1", 4), ("w", "u1", 4)]
        )
        vb = np.zeros(len(vertices), layout)
        for i, (p, n, uv, j, w) in enumerate(vertices):
            vb[i] = (p, np.round(n), np.round(np.array(uv) * 65535), j, w)
        return vb, np.array(indices, "<u2")

    # The full figure, and simplified ones for people far away.
    for m in list(obj.modifiers):
        obj.modifiers.remove(m)
    lods = [extract(mesh)]
    full = len(lods[0][1]) // 3
    for triangles in LOD_TRIANGLES:
        simplify = obj.modifiers.new("simplify", "DECIMATE")
        simplify.ratio = triangles / full
        evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        lods.append(extract(evaluated.to_mesh()))
        evaluated.to_mesh_clear()
        obj.modifiers.remove(simplify)
    vb = lods[0][0]

    # Skinning matrices, app space to app space: (posed bone) · (rest bone)⁻¹.
    to_blender = np.linalg.inv(TO_APP)
    unbind = {b: np.linalg.inv(rest[b]) @ to_blender for b in used}
    ps = np.c_[vb["p"], np.ones(len(vb))]

    def bake(clip) -> np.ndarray:
        start = clip[0][0]
        lift = root[2, 3] / np.mean([p[2] for p, _, _ in clip])  # longer legs, higher hips
        palette = np.zeros((len(clip), len(used), 3, 4), "<f4")
        lowest = []
        for t, (pos, rot, local) in enumerate(clip):
            g = np.eye(4)
            g[:3, :3] = rot * scale
            g[:3, 3] = [pos[0] - start[0], pos[1] - start[1], pos[2] * lift]
            posed = {}
            for b in bones:
                m = np.eye(4)
                m[:3, :3] = local[b.name]
                m[:3, 3] = offset[b.name]
                posed[b.name] = (posed[b.parent.name] if b.parent else g) @ m
            for b in used:
                palette[t, index[b]] = (TO_APP @ posed[b] @ unbind[b])[:3]
            m = palette[t][vb["j"]]  # vertex, influence, 3, 4
            y = np.einsum("vi,vij,vj->v", vb["w"] / 255.0, m[:, :, 1, :], ps)
            lowest.append(y.min())
        # Stand on the ground: the sole of the planted foot is the lowest point of the cycle.
        palette[:, :, 1, 3] -= np.median(lowest)
        print(name, "feet", np.round([min(lowest), np.median(lowest), max(lowest)], 3))
        return palette

    palette = np.concatenate([bake(c) for c in clips])

    ident = name.lower().replace("_", "-")
    ib = np.concatenate([i for _, i in lods])
    if len(ib) % 2:
        ib = np.append(ib, 0).astype("<u2")
    vertices = b"".join(v.tobytes() for v, _ in lods)
    (OUT / f"{ident}.bin").write_bytes(vertices + ib.tobytes() + palette.tobytes())

    atlas = Image.new("RGBA", ATLAS, (0, 0, 0, 255))
    for part, (x, y, size) in SLOTS.items():
        if part == "opacity" and not has_opacity:
            continue
        image = Image.open(fetch(cache, f"Assets/Avatars/{folder}/Textures/{prefix}_{part}_color.tga"))
        image = image.convert("RGBA" if part == "opacity" else "RGB").resize((size, size), Image.LANCZOS)
        atlas.paste(image, (x, y))
    atlas.save(OUT / f"{ident}.webp", quality=82, method=6, exact=True)
    print(name, [len(i) // 3 for _, i in lods], len(used), len(palette), round(stride, 3))
    info = {
        "id": ident,
        "lods": [{"vertices": len(v), "indices": len(i)} for v, i in lods],
        "bones": len(used),
        "frames": len(clip),
        "stride": round(stride, 4),
    }
    if idle:
        # The first-person camera: level with the eyes, 2 cm in front of the face, on the head.
        head = index["Bip01 Head"]
        eyes = TO_APP @ (rest["Bip01 LEye"][:, 3] + rest["Bip01 REye"][:, 3]) / 2
        on_head = (vb["j"][:, 0] == head) & (vb["w"][:, 0] > 200)
        front = vb["p"][on_head][:, 2].min()
        eye = [0, round(float(eyes[1]), 4), round(float(front) - 0.02, 4)]
        info["player"] = {"idleFrames": len(clips[1]), "headBone": head, "eye": eye}
    return info


def main() -> None:
    cache = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rocketbox")
    cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    people = [build(cache, *p) for p in PEOPLE]
    (OUT / "people.json").write_text(json.dumps(people, indent=2) + "\n")
    fetch(cache, "LICENSE.md")
    (OUT / "LICENSE.md").write_text(
        f"The people in this folder are converted from Microsoft Rocketbox\n"
        f"(https://github.com/microsoft/Microsoft-Rocketbox, commit {COMMIT[:7]})\n"
        f"by scripts/people/build_people.py, under this licence:\n\n"
        + (cache / "LICENSE.md").read_text()
    )


if __name__ == "__main__":
    main()
