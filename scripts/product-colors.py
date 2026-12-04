# Reads each product's colours from its room-view cutout into src/data/colors.json, so the AI agent knows them:
# the main colour (fabric or top) and, when there is one, a dark accent (wooden or metal legs, a frame).
import glob, json, os
import numpy as np
from PIL import Image

# Shadows darken a photo, so the main colour takes its lightness from the lit part of the piece.
LIT_PERCENTILE = 85
ACCENT_SHARE = 0.08
ACCENT_DARKER = 0.55


def colours_of(path):
    pixels = np.asarray(Image.open(path).convert("RGBA").resize((160, 160)))
    pixels = pixels[pixels[..., 3] > 200][:, :3].astype(float)
    light = pixels.mean(1)
    median = np.median(pixels, 0)
    main = np.clip(median * np.percentile(light, LIT_PERCENTILE) / max(median.mean(), 1), 0, 255)
    found = [main]
    # A few rounds of k-means; a clearly darker group that is big enough is the accent.
    centres = pixels[np.random.default_rng(0).choice(len(pixels), 4, replace=False)]
    for _ in range(12):
        nearest = np.argmin(((pixels[:, None] - centres) ** 2).sum(-1), axis=1)
        centres = np.array([pixels[nearest == k].mean(0) if (nearest == k).any() else centres[k] for k in range(4)])
    shares = np.bincount(nearest, minlength=4) / len(pixels)
    darker = [k for k in range(4) if shares[k] >= ACCENT_SHARE and centres[k].mean() < ACCENT_DARKER * main.mean()]
    if darker:
        found.append(centres[min(darker, key=lambda k: centres[k].mean())])
    return ["#%02x%02x%02x" % tuple(int(v) for v in colour) for colour in found]


colours = {
    "products": {os.path.basename(path)[1:-5]: colours_of(path) for path in sorted(glob.glob("public/img/cut/c*.webp"))},
}
json.dump(colours, open("src/data/colors.json", "w"), indent=0)
print(len(colours["products"]), "products")
