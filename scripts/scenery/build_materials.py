"""Builds public/scenery/materials.webp, the pictures on the generated trees and houses.

Usage: npm pack @dgreenheck/ez-tree@1.1.0, unpack it, then
       pip install numpy pillow; python scripts/scenery/build_materials.py <unpacked package>

The file is a column of square pictures, one per layer of the texture array, in the order of
LAYERS in src/scenery/layers.ts. Leaves and bark are photographs that come with ez-tree (MIT
licence); every house material is painted here from noise and repeats without a seam. So are the
grass and the earth, whose transparency holds a height: the higher one hides the other.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / "public" / "scenery" / "materials.webp"
SIZE = 512
# House materials are painted at twice the size and shrunk, which smooths their edges.
N = 2 * SIZE
rng = np.random.default_rng(4)
Y, X = np.mgrid[0:N, 0:N] / N


def noise(fx: float, fy: float, falloff: float = 1.6) -> np.ndarray:
    """Seamless noise, mean 0 and deviation 1, with features about 1/fx by 1/fy of the picture."""
    kx = np.fft.fftfreq(N, 1 / N)[None, :] / fx
    ky = np.fft.fftfreq(N, 1 / N)[:, None] / fy
    k = np.hypot(kx, ky)
    spectrum = np.fft.fft2(rng.standard_normal((N, N))) * np.where(k > 0.3, 1 / (1 + k**2) ** falloff, 0)
    n = np.real(np.fft.ifft2(spectrum))
    return n / n.std()


def rgb(*c: float) -> np.ndarray:
    return np.array(c, float)


def shade(colour: np.ndarray, light: np.ndarray) -> np.ndarray:
    return colour * light[..., None]


def smooth(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def courses(rows: int, columns: int, wobble: float = 0.0):
    """Rows of blocks, every other row moved by half a block: block numbers and place in the block."""
    y = (Y + wobble * noise(9, 9) / N) % 1 * rows
    row = np.floor(y).astype(int) % rows
    x = ((X + wobble * noise(9, 9) / N) % 1 * columns + 0.5 * (row % 2)) % columns
    column = np.floor(x).astype(int) % columns
    return row, column, x % 1, y % 1


def per_block(row, column, rows: int, columns: int, *shape: int) -> np.ndarray:
    return rng.standard_normal((rows, columns, *shape))[row, column]


def brick() -> np.ndarray:
    rows, columns = 26, 8  # 25 × 7.7 cm on 2 m
    row, column, u, v = courses(rows, columns, 1.6)
    edge = np.minimum(np.minimum(u, 1 - u) * 25, np.minimum(v, 1 - v) * 7.7)
    face = smooth(0.35, 0.75, edge + 0.12 * noise(60, 60))
    tone = per_block(row, column, rows, columns)
    burnt = per_block(row, column, rows, columns) > 1.3
    colour = rgb(150, 92, 74) * (1 + 0.11 * tone)[..., None] + per_block(row, column, rows, columns, 3) * 2.5
    colour = np.where(burnt[..., None], colour * rgb(0.68, 0.66, 0.72), colour)
    colour = shade(colour, 1 + 0.07 * noise(90, 90) + 0.05 * noise(14, 14))
    mortar = shade(rgb(176, 168, 154), 0.86 + 0.06 * noise(120, 120))
    # The mortar lies back: the lower lip of each brick above throws a little shadow on it.
    mortar = shade(mortar, 1 - 0.3 * smooth(0.12, 0.0, v))
    return mortar + (colour - mortar) * face[..., None]


def plaster() -> np.ndarray:
    light = 0.94 + 0.022 * noise(5, 3) + 0.016 * noise(70, 70, 1) + 0.012 * noise(220, 220, 1)
    streaks = np.clip(noise(26, 2), 0, 3)
    return shade(rgb(236, 231, 220), light - 0.013 * streaks)


def grain(across: float, along: float) -> np.ndarray:
    """Wood grain that runs along x."""
    rings = np.sin(9 * noise(along, across, 1.4))
    return 0.6 * noise(along * 2, across * 14, 1.1) + 0.4 * rings


def planks() -> np.ndarray:
    boards = 11  # 18 cm on 2 m
    y = Y * boards
    v = y % 1
    row = np.floor(y).astype(int)
    tone = rng.standard_normal(boards)[row]
    light = 0.9 + 0.035 * tone + 0.03 * grain(6, 2) + 0.05 * v
    # Each board overlaps the one below it and shades its upper edge.
    light *= 1 - 0.5 * smooth(0.11, 0.0, v)
    joint = (X * 1 + rng.random(boards)[row]) % 1
    light *= 1 - 0.45 * smooth(0.0018, 0.0006, np.abs(joint - 0.5))
    return shade(rgb(226, 222, 212), light)


def tiles() -> np.ndarray:
    rows, columns = 7, 10  # 20 cm wide, 29 cm showing, on 2 m
    y = Y * rows
    v = y % 1
    row = np.floor(y).astype(int)
    x = X * columns
    u = x % 1
    column = np.floor(x).astype(int)
    tone = per_block(row, column, rows, columns)
    # A pantile: a high roll beside a flat valley.
    height = np.where(u < 0.42, np.sin(np.pi * u / 0.42), -0.45 * np.sin(np.pi * (u - 0.42) / 0.58))
    slope = np.where(u < 0.42, np.cos(np.pi * u / 0.42), -0.33 * np.cos(np.pi * (u - 0.42) / 0.58))
    light = 0.84 + 0.18 * height + 0.12 * slope + 0.09 * tone
    lip = 0.13 - 0.05 * height
    light *= 1 - 0.55 * smooth(1, 0, v / lip)
    light *= 1 + 0.1 * smooth(0.9, 0.99, v)
    light *= 1 + 0.05 * noise(80, 80) + 0.05 * noise(8, 8)
    colour = rgb(158, 92, 68) + per_block(row, column, rows, columns, 3) * 3
    moss = smooth(1.1, 2.4, noise(11, 11) + 0.35 * noise(70, 70) - 0.5 * height)
    colour = colour + (rgb(104, 104, 66) - colour) * (0.6 * moss)[..., None]
    return shade(colour, light)


def slate() -> np.ndarray:
    rows, columns = 10, 8
    row, column, u, v = courses(rows, columns, 0.7)
    tone = per_block(row, column, rows, columns)
    light = 0.88 + 0.12 * tone + 0.05 * noise(40, 120) + 0.05 * noise(9, 9) + 0.06 * v
    light *= 1 - 0.55 * smooth(0.1, 0.0, v)
    light *= 1 - 0.55 * smooth(0.028, 0.008, np.minimum(u, 1 - u))
    return shade(rgb(94, 101, 112) + per_block(row, column, rows, columns, 3) * 1.5, light)


def stone() -> np.ndarray:
    """Rubble: the cells of points on a jittered grid."""
    g = 8
    cell = np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1) + 0.5 + rng.uniform(-0.36, 0.36, (g, g, 2))
    px = X * g + 0.035 * noise(24, 24)
    py = Y * g + 0.035 * noise(24, 24)
    first = np.full((N, N), 9.0)
    second = np.full((N, N), 9.0)
    owner = np.zeros((N, N), int)
    for j in range(g):
        for i in range(g):
            dx = (px - cell[j, i, 0] + g / 2) % g - g / 2
            dy = (py - cell[j, i, 1] + g / 2) % g - g / 2
            d = np.hypot(dx, 1.35 * dy)
            nearer = d < first
            second = np.where(nearer, first, np.minimum(second, d))
            owner = np.where(nearer, j * g + i, owner)
            first = np.minimum(first, d)
    gap = second - first
    face = smooth(0.05, 0.16, gap)
    tone = rng.standard_normal(g * g)[owner]
    hue = rng.standard_normal((g * g, 3))[owner] * 2
    colour = shade(rgb(150, 143, 130) + hue, 1 + 0.13 * tone + 0.09 * noise(50, 50) + 0.07 * noise(14, 14))
    colour = shade(colour, 0.78 + 0.26 * smooth(0.05, 0.45, gap))
    return shade(rgb(128, 121, 108), 0.75 + 0.06 * noise(100, 100)) * (1 - face[..., None]) + colour * face[..., None]


def rock() -> np.ndarray:
    """Weathered granite, 1 m wide: grains of feldspar, quartz and mica, fine cracks, lichen."""
    grains = noise(170, 170, 1.2)
    colour = shade(rgb(150, 146, 138), 1 + 0.05 * noise(6, 6) + 0.06 * noise(40, 40))
    colour += smooth(0.7, 1.5, grains)[..., None] * rgb(30, 27, 22)
    colour -= smooth(1.0, 1.7, noise(150, 150, 1.2))[..., None] * rgb(62, 60, 56)
    rough = 0.7 * noise(18, 18) + 0.6 * noise(60, 60) + 0.4 * noise(180, 180, 1)
    slope = np.roll(rough, 1, 0) - np.roll(rough, -1, 0)
    colour = shade(colour, 1 + 0.05 * rough - 0.4 * np.clip(slope, -0.5, 0.5))
    # Cracks: where one noise changes its sign and another allows it.
    crack = smooth(0.05, 0.0, np.abs(noise(4, 4, 1.9))) * smooth(0.2, 1.0, noise(3, 3))
    colour = shade(colour, 1 - 0.45 * crack)
    for tone, share in ((rgb(176, 180, 158), 1.35), (rgb(120, 122, 100), 1.7), (rgb(178, 140, 70), 2.35)):
        lichen = smooth(share, share + 0.12, noise(13, 13, 1.4) + 0.22 * noise(80, 80))
        colour += (shade(tone, 1 + 0.08 * noise(90, 90)) - colour) * (0.6 * lichen)[..., None]
    return colour


def timber() -> np.ndarray:
    crack = smooth(1.5, 2.3, noise(1.5, 40))
    return shade(rgb(92, 68, 50), 0.92 + 0.13 * grain(5, 1.5) - 0.45 * crack)


def box(x0: float, y0: float, x1: float, y1: float) -> np.ndarray:
    """Distance into a box, in picture widths; negative outside."""
    return np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Y - y0, y1 - Y))


def window() -> np.ndarray:
    # A dark room behind glass that mirrors the sky, more of it higher up.
    sky = rgb(150, 178, 202) * (1 - Y)[..., None] + rgb(92, 104, 104) * Y[..., None]
    room = rgb(38, 40, 44) * np.ones((N, N, 1))
    mirror = 0.36 + 0.3 * smooth(0.25, 0.75, 0.5 + 0.18 * noise(2, 2) + 0.35 * (X - Y))
    glass = room + (sky - room) * mirror[..., None]
    folds = 0.8 + 0.13 * np.sin(2 * np.pi * (X * 21 + 0.25 * np.sin(4 * Y)))
    width = 0.27 - 0.09 * smooth(0.2, 0.95, Y)
    curtain = smooth(0.004, -0.004, np.minimum(X, 1 - X) - width)
    glass += (shade(rgb(196, 190, 176), folds) - glass) * (0.62 * curtain)[..., None]
    frame = shade(rgb(236, 234, 226), 0.97 + 0.015 * noise(8, 60))
    picture = frame
    # Two casements of three panes.
    for i in range(2):
        for j in range(3):
            x0 = 0.075 + i * 0.445
            y0 = 0.075 + j * 0.29
            pane = box(x0, y0, x0 + 0.405, y0 + 0.27)
            shadow = 1 - 0.5 * smooth(0.035, 0.0, np.minimum(Y - y0, 0.8 * (X - x0) + 0.01))
            inside = smooth(-0.002, 0.002, pane)[..., None]
            bevel = 1 - 0.22 * smooth(-0.014, -0.002, pane)
            picture = shade(picture, bevel) * (1 - inside) + shade(glass, shadow) * inside
    return shade(picture, 1 - 0.4 * smooth(0.004, 0.0, np.abs(X - 0.5)))


def door() -> np.ndarray:
    wood = shade(rgb(74, 104, 98), 0.96 + 0.04 * noise(40, 2))
    light = np.ones((N, N))
    for x0 in (0.13, 0.54):
        for y0, y1 in ((0.4, 0.62), (0.67, 0.93)):
            d = box(x0, y0, x0 + 0.33, y1)
            rim = smooth(-0.004, 0.004, d) * smooth(0.036, 0.024, d)
            lit = np.where((d == Y - y0) | (d == X - x0), 0.62, 1.12)
            light *= 1 + rim * (lit - 1)
    light *= 1 - 0.5 * smooth(0.02, 0.0, box(0, 0, 1, 1))
    picture = shade(wood, light)
    pane = smooth(-0.002, 0.002, box(0.16, 0.07, 0.84, 0.34))[..., None]
    glass = rgb(60, 68, 74) + rgb(70, 76, 80) * (smooth(0.1, 0.9, X - Y + 0.5))[..., None]
    bars = np.minimum(np.abs(X - 0.39), np.abs(X - 0.61))
    glass = shade(glass, 1 - 0.35 * smooth(0.09, 0.07, Y))
    glass = glass + (rgb(222, 218, 208) - glass) * smooth(0.012, 0.009, bars)[..., None]
    picture = picture * (1 - pane) + glass * pane
    knob = np.hypot(X - 0.925, 2.1 * (Y - 0.55))
    metal = rgb(196, 170, 110) * (1.15 - 9 * np.clip(knob, 0, 0.05))[..., None]
    return picture + (metal - picture) * smooth(0.026, 0.02, knob)[..., None]


def painted(picture: np.ndarray) -> Image.Image:
    image = Image.fromarray(np.clip(picture, 0, 255).astype(np.uint8), "RGB")
    return image.resize((SIZE, SIZE), Image.LANCZOS).convert("RGBA")


def bark(file: Path, light: float = 1.0) -> Image.Image:
    image = Image.open(file).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    return image.point(lambda x: min(255, int(x * light))).convert("RGBA")


def blade(draw: ImageDraw.ImageDraw, foot, tip, bend: float, width: float, low, high, shifts=(0,), parts=5) -> None:
    """A blade of grass from foot to tip (pixels), pointed; its colour runs from `low` to `high`."""
    foot, tip, low, high = (np.array(x, float) for x in (foot, tip, low, high))
    along = tip - foot
    side = np.array([-along[1], along[0]])
    t = np.linspace(0, 1, parts + 1)[:, None]
    line = foot + t * along + bend * t * t * side
    half = 0.5 * width * side / max(np.hypot(*side), 1e-9) * (1 - t**1.6)
    for dx in shifts:
        for dy in shifts:
            at = line + (dx, dy)
            if at.max() < 0 or (at.min(0) > N).any() or (at.max(0) < 0).any():
                continue
            for k in range(parts):
                corners = [at[k] - half[k], at[k + 1] - half[k + 1], at[k + 1] + half[k + 1], at[k] + half[k]]
                colour = low + (high - low) * (k + 0.5) / parts
                draw.polygon([tuple(c) for c in corners], fill=tuple(int(c) for c in np.clip(colour, 0, 255)))


def blade_colour() -> np.ndarray:
    fresh, dry = rgb(98, 124, 52), rgb(158, 146, 92)
    mixed = fresh + (dry - fresh) * (rng.random() ** 5 * 0.9)
    return mixed * (0.86 + 0.28 * rng.random()) + rng.normal(0, 4, 3)


def grass(blades: int = 42000) -> Image.Image:
    """A meadow from above, 2 m wide. Transparency is height: 0.3 on the ground, 1 at the tips."""
    ground = np.concatenate([shade(rgb(58, 62, 34), 1 + 0.12 * noise(40, 40)), np.full((N, N, 1), 78.0)], -1)
    image = Image.fromarray(np.clip(ground, 0, 255).astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(image)
    thick = noise(7, 7)
    for i in range(blades):
        level = i / blades  # Later blades lie higher and get more light.
        foot = rng.random(2) * N
        lush = thick[int(foot[1]), int(foot[0])]
        if rng.random() < 0.25 - 0.3 * lush:
            continue
        angle = 2 * np.pi * rng.random()
        length = N / 2 * rng.uniform(0.035, 0.085)
        tip = foot + length * np.array([np.cos(angle), np.sin(angle)])
        light = 0.55 + 0.45 * level
        colour = blade_colour() * light
        height = 90 + 130 * level
        blade(
            draw, foot, tip, rng.normal(0, 0.25), rng.uniform(3, 5.5),
            [*colour * 0.62, height - 10], [*colour * 1.12, height + 30], (-N, 0, N),
        )  # fmt: skip
    return image.resize((SIZE, SIZE), Image.BOX)


def earth() -> Image.Image:
    """Bare soil with small stones, 2 m wide; transparency is height, as for the grass."""
    rough = 0.6 * noise(12, 12) + 0.5 * noise(45, 45) + 0.35 * noise(160, 160, 1)
    colour = shade(rgb(126, 101, 74), 1 + 0.1 * rough)
    height = 0.5 + 0.09 * rough
    slope = np.roll(rough, 1, 0) - np.roll(rough, -1, 0)
    colour = shade(colour, 1 - 0.55 * np.clip(slope, -0.4, 0.4))
    for _ in range(420):
        cx, cy = rng.random(2)
        radius = 0.0025 + 0.011 * rng.random() ** 3
        a, squeeze = 2 * np.pi * rng.random(), rng.uniform(0.6, 1)
        dx, dy = (X - cx + 0.5) % 1 - 0.5, (Y - cy + 0.5) % 1 - 0.5
        u, v = dx * np.cos(a) + dy * np.sin(a), (dy * np.cos(a) - dx * np.sin(a)) / squeeze
        d = np.hypot(u, v) / radius
        inside = smooth(1.05, 0.9, d)
        shadow = 0.35 * smooth(1.5, 0.9, d)
        stone_colour = rgb(150, 141, 126) * rng.uniform(0.75, 1.15)
        lit = 0.8 + 0.3 * np.sqrt(np.clip(1 - d * d, 0, 1)) - 0.12 * np.clip((dx + dy) / radius, -1, 1)
        colour = shade(colour, 1 - shadow) * (1 - inside[..., None]) + shade(stone_colour, lit) * inside[..., None]
        height = height + inside * 0.25
    picture = np.concatenate([colour, 255 * np.clip(height, 0.3, 1)[..., None]], -1)
    return Image.fromarray(np.clip(picture, 0, 255).astype(np.uint8), "RGBA").resize((SIZE, SIZE), Image.BOX)


def tuft() -> Image.Image:
    """Grass from the side, to stand up from the meadow."""
    image = Image.new("RGBA", (N, N))
    draw = ImageDraw.Draw(image)
    for i in range(190):
        level = i / 190
        middle = rng.normal(0, 1)
        foot = np.array([N * (0.5 + 0.13 * np.clip(middle, -2.4, 2.4)), N * 1.01])
        lean = 0.35 * middle + rng.normal(0, 0.35)
        height = N * rng.uniform(0.35, 0.97) * (1 - 0.12 * abs(middle))
        tip = [np.clip(foot[0] + 0.3 * height * lean, 0.03 * N, 0.97 * N), foot[1] - max(height, 0.2 * N)]
        colour = blade_colour() * (0.7 + 0.3 * level)
        blade(
            draw, foot, tip, -0.16 * np.sign(lean) * rng.random(), rng.uniform(9, 17),
            [*colour * 0.5, 255], [*colour * 1.15, 255], parts=16,
        )  # fmt: skip
    return cutout(image)


def twig(file: Path, recolour=np.eye(3) * 1.1) -> Image.Image:
    return cutout(Image.open(file).convert("RGBA"), recolour)


def cutout(image: Image.Image, recolour=np.eye(3)) -> Image.Image:
    """A twig, its colours spread into the transparent part so that no rim shows when shrunk."""
    # Colour counts only where the leaf is: shrink premultiplied, then divide again.
    a = np.asarray(image, float)
    a[..., :3] = np.clip(a[..., :3] @ recolour.T, 0, 255)
    a[..., :3] *= a[..., 3:] / 255
    f = a.shape[0] // SIZE
    a = a.reshape(SIZE, f, SIZE, f, 4).mean((1, 3))
    colour, weight = a[..., :3], a[..., 3:] / 255
    filled = np.where(weight > 0.02, colour / np.maximum(weight, 0.02), 0)
    known = weight > 0.5
    result = np.where(known, filled, 0)
    for radius in (2, 4, 8, 16, 32, 64, 128):
        blur = lambda x: np.asarray(  # noqa: E731
            Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(radius)), float
        )
        near = blur(known[..., 0] * 255.0)[..., None]
        spread = blur(result * known) * 255 / np.maximum(near, 1)
        fill = ~known & (near > 8)
        result = np.where(fill, spread, result)
        known = known | fill
    alpha = np.clip(255 * weight, 0, 255)
    return Image.fromarray(np.clip(np.concatenate([result, alpha], -1), 0, 255).astype(np.uint8), "RGBA")


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    assets = Path(sys.argv[1]) / "src" / "lib" / "assets"
    leaves, barks = assets / "leaves", assets / "bark"
    # The aspen twig was photographed in autumn; this makes it a birch in summer.
    summer = np.array([[0.42, 0.24, 0.0], [0.26, 0.7, 0.0], [0.1, 0.1, 0.4]])
    layers = [
        twig(leaves / "oak_color.png"),
        twig(leaves / "ash_color.png"),
        twig(leaves / "aspen_color.png", summer),
        twig(leaves / "pine_color.png", np.diag([1.15, 1.3, 1.45])),
        bark(barks / "oak_color_1k.jpg", 1.15),
        bark(barks / "willow_color_1k.jpg"),
        bark(barks / "birch_color_1k.jpg", 1.1),
        bark(barks / "pine_color_1k.jpg", 1.1),
        *(painted(f()) for f in (brick, plaster, planks, tiles, slate, stone, timber, window, door)),
    ]
    # Lossy colours run a little into the next picture, so like lies next to like.
    layers.insert(14, earth())
    layers += [tuft(), grass()]
    layers.insert(14, painted(rock()))
    column = Image.new("RGBA", (SIZE, SIZE * len(layers)))
    for i, image in enumerate(layers):
        column.paste(image, (0, i * SIZE))
    column.save(OUT, quality=82, alpha_quality=90, method=6, exact=True)
    print(OUT, column.size, OUT.stat().st_size)


if __name__ == "__main__":
    main()
