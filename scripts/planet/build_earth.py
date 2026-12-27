"""Builds the maps of the wormhole's planet in public/planet/ from satellite maps of the Earth.

Usage: npm pack three-globe@2.45.7, unpack it, then
       pip install numpy pillow; python scripts/planet/build_earth.py <unpacked package>

Every map covers the globe, longitude −180° to 180° from left to right and north at the top:
  ground.webp  colour of land and sea by day
  clouds.webp  how much cloud covers the ground
  layers.webp  three grey pictures in a column, in the order of LAYERS in src/render/planet-maps.ts:
               height of the land, water, and lights at night
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "public" / "planet"
LAYER = (2048, 1024)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1]) / "example"
    OUT.mkdir(parents=True, exist_ok=True)

    ground = Image.open(source / "img" / "earth-blue-marble.jpg").convert("RGB")
    ground.save(OUT / "ground.webp", quality=86, method=6)

    clouds = Image.open(source / "clouds" / "clouds.png").convert("RGBA").getchannel("A")
    clouds.convert("RGB").save(OUT / "clouds.webp", quality=80, method=6)

    height = Image.open(source / "img" / "earth-topology.png").convert("L").resize(LAYER, Image.LANCZOS)
    water = Image.open(source / "img" / "earth-water.png").convert("L").resize(LAYER, Image.LANCZOS)
    # The night map shows the lights over a dim blue picture of the ground. The lights are what is
    # warmer than that.
    night = np.asarray(Image.open(source / "img" / "earth-night.jpg").convert("RGB")).astype(np.float32)
    warm = np.clip((night[..., 0] - 0.45 * night[..., 2] - 6) / 90, 0, 1)
    lights = Image.fromarray((warm * 255).astype(np.uint8)).resize(LAYER, Image.BOX)

    layers = Image.new("L", (LAYER[0], 3 * LAYER[1]))
    for i, layer in enumerate((height, water, lights)):
        layers.paste(layer, (0, i * LAYER[1]))
    layers.convert("RGB").save(OUT / "layers.webp", quality=88, method=6)


if __name__ == "__main__":
    main()
