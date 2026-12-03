#!/usr/bin/env python3
# Cuts each product out of its photo again (transparent background) for the room designer and the showroom.
# Only products that already have a cutout are redone. Rewrites public/img/cut and src/data/cutouts.json.
# The default model gives the cleanest edges and needs about 8 GB of free memory.
# Needs: pip install "rembg[cpu]" scipy. Run: python3 scripts/cutouts.py [model] [product id ...]
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from rembg import new_session, remove
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASPECTS = os.path.join(ROOT, "src/data/cutouts.json")
MODEL = sys.argv[1] if len(sys.argv) > 1 else "birefnet-general"
# A pixel the model kept at least this much is furniture; anything fainter is haze or a staged prop.
SOLID_ALPHA = 190
# A separate blob smaller than this share of the main piece is a leftover from the staged room.
STRAY_SHARE = 0.08
# Glass pieces keep the model's soft alpha so the room shows through the glass.
GLASS = {"2061"}
# Photos with a large staged prop (a vase on a tray in front of the sofa) keep only the biggest piece.
ONE_PIECE = {"1881"}


def solidify(cut, one_piece=False):
    """Makes the piece fully opaque so the visitor's room never shows through a cushion."""
    rgba = np.asarray(cut).copy()
    piece = ndimage.binary_fill_holes(rgba[..., 3] >= SOLID_ALPHA)
    labels, count = ndimage.label(piece, structure=np.ones((3, 3)))
    if count:
        sizes = ndimage.sum(piece, labels, range(1, count + 1))
        keep = [int(np.argmax(sizes))] if one_piece else np.flatnonzero(sizes >= STRAY_SHARE * sizes.max())
        piece = np.isin(labels, np.asarray(keep) + 1)
    edge = Image.fromarray((piece * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
    rgba[..., 3] = np.asarray(edge)
    return Image.fromarray(rgba)


with open(ASPECTS) as file:
    aspects = json.load(file)
session = new_session(MODEL)
for product in sys.argv[2:] or sorted(aspects, key=int):
    photo = Image.open(os.path.join(ROOT, f"public/img/p{product}.webp")).convert("RGB")
    cut = remove(photo, session=session).convert("RGBA")
    if product not in GLASS:
        cut = solidify(cut, product in ONE_PIECE)
    box = cut.getchannel("A").getbbox()
    if not box:
        print(f"{product}: nothing found, kept the old cutout")
        continue
    cut = cut.crop(box)
    cut.save(os.path.join(ROOT, f"public/img/cut/c{product}.webp"), quality=92)
    aspects[product] = round(cut.width / cut.height, 3)
    print(f"{product}: {cut.width}x{cut.height}")

with open(ASPECTS, "w") as file:
    json.dump(aspects, file, indent=0)
