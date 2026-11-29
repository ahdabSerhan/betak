#!/usr/bin/env python3
# Cuts each product out of its photo again (transparent background) for the room designer and the showroom.
# Only products that already have a cutout are redone. Rewrites public/img/cut and src/data/cutouts.json.
# The default model gives the cleanest edges and needs about 8 GB of free memory.
# Needs: pip install "rembg[cpu]". Run: python3 scripts/cutouts.py [model] [product id ...]
import json, os, sys
from PIL import Image
from rembg import new_session, remove

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASPECTS = os.path.join(ROOT, "src/data/cutouts.json")
MODEL = sys.argv[1] if len(sys.argv) > 1 else "birefnet-general"
# Fainter pixels are haze around the piece, not furniture.
HAZE_ALPHA = 40

with open(ASPECTS) as file:
    aspects = json.load(file)
session = new_session(MODEL)
for product in sys.argv[2:] or sorted(aspects, key=int):
    photo = Image.open(os.path.join(ROOT, f"public/img/p{product}.webp")).convert("RGB")
    cut = remove(photo, session=session)
    alpha = cut.getchannel("A").point(lambda value: 0 if value < HAZE_ALPHA else value)
    cut.putalpha(alpha)
    box = alpha.getbbox()
    if not box:
        print(f"{product}: nothing found, kept the old cutout")
        continue
    cut = cut.crop(box)
    cut.save(os.path.join(ROOT, f"public/img/cut/c{product}.webp"), quality=90)
    aspects[product] = round(cut.width / cut.height, 3)
    print(f"{product}: {cut.width}x{cut.height}")

with open(ASPECTS, "w") as file:
    json.dump(aspects, file, indent=0)
