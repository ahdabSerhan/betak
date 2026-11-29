#!/usr/bin/env python3
# Finds where each product's cut-out sits inside its photo, for the catalogue header where the product rises
# out of the page. Writes src/data/popouts.json: product id -> [left, top, width, height] as parts of the photo.
# A cut-out that does not match its photo well (leftovers, a different crop) is left out, and so are rugs,
# whose cut-outs carry pieces of the sofa standing on them.
# Needs: pip install opencv-python-headless numpy. Run: python3 scripts/popouts.py
import json, os, re
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The cut-outs were saved a little smaller or larger than they are in the photo, so a range of scales is tried.
SCALES = np.arange(0.5, 1.16, 0.03)
FINE = np.arange(-0.02, 0.021, 0.01)
MAX_ERROR = 0.03

with open(os.path.join(ROOT, "src/data/cutouts.json")) as file:
    products = sorted(json.load(file), key=int)
with open(os.path.join(ROOT, "src/data/catalog.ts")) as file:
    rugs = set(re.findall(r'\[(\d+), "rug"', file.read()))


def best_match(photo, cutout, scales, shrink):
    """The scale and place where the cut-out differs least from the photo, compared at 1/shrink size."""
    height, width = photo.shape[:2]
    small = cv2.resize(photo, (width // shrink, height // shrink))
    best = None
    for scale in scales:
        w, h = int(cutout.shape[1] * scale / shrink), int(cutout.shape[0] * scale / shrink)
        if w > small.shape[1] or h > small.shape[0] or w < 8 or h < 8:
            continue
        piece = cv2.resize(cutout, (w, h))
        mask = (piece[..., 3] > 128).astype(np.uint8)
        result = cv2.matchTemplate(small, piece[..., :3], cv2.TM_SQDIFF_NORMED, mask=mask)
        result[~np.isfinite(result)] = 1
        error, _, (x, y), _ = cv2.minMaxLoc(result)
        if best is None or error < best[0]:
            best = (float(error), float(scale), x * shrink, y * shrink, w * shrink, h * shrink)
    return best


places = {}
for product in products:
    if product in rugs:
        continue
    photo = cv2.imread(os.path.join(ROOT, f"public/img/p{product}.webp"))
    cutout = cv2.imread(os.path.join(ROOT, f"public/img/cut/c{product}.webp"), cv2.IMREAD_UNCHANGED)
    if photo is None or cutout is None or cutout.shape[2] < 4:
        continue
    coarse = best_match(photo, cutout, SCALES, 2)
    fine = coarse and best_match(photo, cutout, coarse[1] + FINE, 1)
    if not fine or fine[0] > MAX_ERROR:
        print(f"{product}: left out", flush=True)
        continue
    error, _, x, y, w, h = fine
    height, width = photo.shape[:2]
    places[product] = [round(x / width, 4), round(y / height, 4), round(w / width, 4), round(h / height, 4)]
    print(f"{product}: {error:.4f}", flush=True)

with open(os.path.join(ROOT, "src/data/popouts.json"), "w") as file:
    json.dump(places, file, separators=(",", ":"))
print(f"{len(places)} of {len(products)} products can rise from the page")
