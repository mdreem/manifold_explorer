"""Builds public/city/materials.webp, the pictures on the streets, buildings and cars of the city.

Usage: pip install numpy pillow; python scripts/city/build_materials.py

A column of square pictures, one per layer, in the order of CITY_LAYERS in src/city/layers.ts.
Everything is painted here from noise; brick, plaster, slate and windows come from the painters
of scripts/scenery/build_materials.py. Pictures of walls and streets repeat without a seam.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "scenery"))
import build_materials as house  # noqa: E402
from build_materials import N, X, Y, box, courses, noise, per_block, rgb, shade, smooth  # noqa: E402

OUT = ROOT / "public" / "city" / "materials.webp"
rng = house.rng


def flat(c, light) -> np.ndarray:
    return shade(rgb(*c), light)


def over(below: np.ndarray, above: np.ndarray, cover: np.ndarray) -> np.ndarray:
    return below + (above - below) * cover[..., None]


def ashlar() -> np.ndarray:
    """Cut limestone blocks, 1 m by 40 cm on 2 m."""
    rows, columns = 5, 2
    row, column, u, v = courses(rows, columns)
    edge = np.minimum(np.minimum(u, 1 - u) * 100, np.minimum(v, 1 - v) * 40)
    tone = per_block(row, column, rows, columns)
    stone = flat((206, 196, 174), 1 + 0.035 * tone + 0.03 * noise(8, 5) + 0.03 * noise(150, 150, 1))
    light = 1 - 0.38 * smooth(1.3, 0.5, edge) + 0.05 * smooth(2.4, 1.4, edge)
    streaks = np.clip(noise(30, 2), 0, 3)
    return shade(stone, light - 0.02 * streaks)


def concrete() -> np.ndarray:
    """Precast panels, 2 m wide."""
    light = 1 + 0.035 * noise(4, 4) + 0.03 * noise(90, 90, 1) - 0.05 * np.clip(noise(24, 2), 0, 3)
    pores = smooth(2.3, 2.9, noise(180, 180, 0.8))
    joint = smooth(0.006, 0.003, np.minimum(np.minimum(X, 1 - X), np.minimum(Y, 1 - Y)))
    return flat((172, 170, 163), light - 0.25 * pores - 0.45 * joint)


def asphalt() -> np.ndarray:
    """4 m wide: chippings, tyre-polished patches, a few sealed cracks."""
    chips = noise(260, 260, 0.6)
    light = 1 + 0.13 * chips + 0.07 * noise(3, 3) + 0.05 * noise(20, 20)
    light += 0.25 * smooth(2.2, 3.0, chips)
    crack = smooth(0.05, 0.015, np.abs(noise(3, 3, 1.2) - 0.9)) * smooth(-0.3, 0.6, noise(2, 2))
    return flat((74, 75, 79), light - 0.3 * crack)


def paving() -> np.ndarray:
    """Concrete slabs, 50 cm on 2 m, in a half bond."""
    rows, columns = 4, 4
    row, column, u, v = courses(rows, columns)
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) * 50
    tone = per_block(row, column, rows, columns)
    slab = flat((158, 154, 146), 1 + 0.045 * tone + 0.03 * noise(9, 9) + 0.045 * noise(170, 170, 0.8))
    gum = smooth(2.7, 3.1, noise(45, 45, 1.2))
    return shade(slab, 1 - 0.4 * smooth(0.9, 0.4, edge) - 0.18 * gum)


def gravel() -> np.ndarray:
    return flat((128, 124, 117), 1 + 0.16 * noise(120, 120, 0.8) + 0.08 * noise(6, 6))


def glass_picture(sky_share: np.ndarray, dark=(30, 38, 46)) -> np.ndarray:
    sky = over(flat((128, 158, 186), np.ones_like(X)), flat((196, 214, 228), np.ones_like(X)), 1 - Y)
    return over(flat(dark, np.ones_like(X)), sky, sky_share)


def sash() -> np.ndarray:
    """A tall town window: two casements under a fanlight."""
    mirror = 0.3 + 0.28 * smooth(0.2, 0.8, 0.5 + 0.12 * noise(2, 3) + 0.4 * (X - Y))
    glass = glass_picture(mirror)
    folds = 0.84 + 0.12 * np.sin(2 * np.pi * (X * 23 + 0.2 * np.sin(5 * Y)))
    curtain = smooth(0.004, -0.004, np.minimum(X, 1 - X) - (0.24 - 0.07 * Y))
    glass = over(glass, flat((206, 200, 188), folds), 0.55 * curtain)
    picture = flat((232, 230, 222), 0.97 + 0.012 * noise(8, 60))
    for x0, y0, x1, y1 in ((0.07, 0.05, 0.93, 0.27), (0.07, 0.33, 0.47, 0.95), (0.53, 0.33, 0.93, 0.95)):
        pane = box(x0, y0, x1, y1)
        shadow = 1 - 0.55 * smooth(0.04, 0, np.minimum(Y - y0, X - x0 + 0.012))
        bevel = 1 - 0.25 * smooth(-0.016, -0.002, pane)
        picture = over(shade(picture, bevel), shade(glass, shadow), smooth(-0.002, 0.002, pane))
    return picture


def office() -> np.ndarray:
    """One bay and storey of a curtain wall: a glass pane over an opaque band."""
    mirror = 0.42 + 0.3 * smooth(0.1, 0.9, 0.5 + 0.1 * noise(2, 2) + 0.35 * (0.6 * X - Y))
    picture = glass_picture(mirror, (22, 38, 48))
    # Ceiling lights far inside, seen through the upper half.
    for y in (0.13, 0.22):
        lamp = box(0.18, y, 0.82, y + 0.018)
        picture = over(picture, flat((236, 232, 206), np.ones_like(X)), 0.4 * smooth(-0.004, 0.004, lamp))
    blind = smooth(0.003, -0.003, Y - 0.1 - 0.0 * X)
    picture = over(picture, flat((186, 192, 194), 0.92 + 0.08 * np.sin(2 * np.pi * Y * 60)), 0.6 * blind)
    band = smooth(-0.002, 0.002, Y - 0.76)
    picture = over(picture, flat((70, 88, 98), 0.96 + 0.02 * noise(3, 3)), band)
    frame = np.minimum(np.minimum(X, 1 - X), np.minimum(np.abs(Y - 0.76), np.minimum(Y, 1 - Y)))
    metal = flat((168, 174, 178), 0.9 + 0.25 * smooth(0.0, 0.02, frame))
    return over(picture, metal, smooth(0.026, 0.02, frame))


def shop() -> np.ndarray:
    """A shop window 3 m wide with goods in it."""
    room = flat((92, 82, 66), 1.1 - 0.6 * np.abs(X - 0.5) - 0.35 * Y)
    for _ in range(26):
        x, w = rng.random() * 0.86 + 0.04, rng.uniform(0.03, 0.11)
        shelf = rng.choice([0.52, 0.72, 0.93])
        h = rng.uniform(0.06, 0.17)
        colour = rng.uniform(70, 225, 3)
        item = box(x, shelf - h, x + w, shelf)
        room = over(room, flat(colour, 1 - 0.3 * smooth(0.02, 0, item)), smooth(-0.002, 0.002, item))
    for y in (0.52, 0.72, 0.93):
        room = over(room, flat((208, 190, 160), np.ones_like(X)), smooth(0.008, 0.005, np.abs(Y - y - 0.006)))
    lamps = sum(np.exp(-(((X - x) / 0.09) ** 2 + ((Y - 0.12) / 0.07) ** 2)) for x in (0.2, 0.5, 0.8))
    room = room + rgb(120, 104, 70) * lamps[..., None]
    mirror = 0.12 + 0.26 * smooth(0.25, 0.85, 0.5 + 0.12 * noise(2, 2) + 0.5 * (X - Y))
    picture = over(room, glass_picture(np.ones_like(X)), mirror)
    edge = np.minimum(np.minimum(X, 1 - X), np.minimum(Y, 1 - Y))
    bars = np.minimum(edge, np.abs(X - 0.5) + 0.008)
    return over(picture, flat((52, 54, 56), 0.9 + 0.3 * smooth(0, 0.02, bars)), smooth(0.026, 0.02, bars))


def entrance() -> np.ndarray:
    """A town house door: two dark leaves with panels and a light above."""
    wood = flat((62, 76, 66), 0.97 + 0.05 * noise(50, 2))
    light = np.ones((N, N))
    for x0 in (0.09, 0.55):
        for y0, y1 in ((0.3, 0.58), (0.63, 0.94)):
            d = box(x0, y0, x0 + 0.36, y1)
            rim = smooth(-0.004, 0.004, d) * smooth(0.04, 0.026, d)
            light *= 1 + rim * (np.where((d == Y - y0) | (d == X - x0), 0.6, 1.16) - 1)
    light *= 1 - 0.7 * smooth(0.008, 0.003, np.abs(X - 0.5))
    picture = shade(wood, light)
    pane = box(0.09, 0.05, 0.91, 0.21)
    picture = over(picture, glass_picture(0.35 + 0.3 * (X - Y)), smooth(-0.002, 0.002, pane))
    knob = np.hypot(X - 0.56, 1.9 * (Y - 0.6))
    return over(picture, flat((204, 178, 112), 1.1 - 6 * np.clip(knob, 0, 0.05)), smooth(0.022, 0.017, knob))


def wheel() -> np.ndarray:
    r = 2 * np.hypot(X - 0.5, Y - 0.5)
    a = np.arctan2(Y - 0.5, X - 0.5)
    tyre = flat((34, 34, 36), 1 + 0.12 * np.sin(60 * r) * (r > 0.72))
    spokes = smooth(-0.25, 0.1, np.cos(5 * a) - 0.35 + 0.5 * (0.35 - r))
    rim = flat((178, 182, 188), 0.75 + 0.3 * spokes - 0.62 * (1 - spokes) * (r > 0.2) * (r < 0.6))
    return over(tyre, rim, smooth(0.69, 0.67, r))


def plain(light=0.985) -> np.ndarray:
    """White paint or enamel, for things that get their colour from the tint."""
    return flat((250, 250, 250), light + 0.006 * noise(6, 6))


def awning() -> np.ndarray:
    stripe = smooth(-0.02, 0.02, np.abs(((X * 6) % 1) - 0.5) - 0.25)
    return shade(over(flat((248, 246, 240), np.ones_like(X)), flat((176, 60, 52), np.ones_like(X)), stripe), 0.97 + 0.02 * noise(60, 60))


def darkglass() -> np.ndarray:
    return glass_picture(0.2 + 0.32 * smooth(0.2, 0.8, 0.5 + 0.3 * (0.4 - Y)), (18, 22, 28))


def red() -> np.ndarray:
    """The ribbed glass of a tail light."""
    return flat((186, 24, 22), 0.9 + 0.16 * np.sin(2 * np.pi * 9 * X) * np.sin(2 * np.pi * 9 * Y))


def iron() -> np.ndarray:
    return flat((58, 62, 64), 1 + 0.04 * noise(50, 50))


def lawn() -> Image.Image:
    return house.grass().convert("RGB").convert("RGBA")


PAINTERS = [
    house.brick, house.plaster, ashlar, concrete, house.slate, gravel, asphalt, paving,
    sash, office, shop, entrance, wheel, plain, darkglass, awning, red, iron,
]  # fmt: skip


def main() -> None:
    layers = [house.painted(f()) for f in PAINTERS] + [lawn()]
    size = house.SIZE
    column = Image.new("RGB", (size, size * len(layers)))
    for i, image in enumerate(layers):
        column.paste(image.convert("RGB"), (0, i * size))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    column.save(OUT, quality=82, method=6)
    print(OUT, column.size, OUT.stat().st_size)


if __name__ == "__main__":
    main()
