#!/usr/bin/env python3
# Makes a 3D model (GLB) of each product from its photo with Microsoft's TRELLIS.2 (MIT licence).
# Runs on a Linux machine with an NVIDIA GPU of 24 GB or more, inside TRELLIS.2's own environment:
#   git clone -b main https://github.com/microsoft/TRELLIS.2.git --recursive && cd TRELLIS.2
#   . ./setup.sh --new-env --basic --flash-attn --nvdiffrast --nvdiffrec --cumesh --o-voxel --flexgemm
#   python /path/to/betak/scripts/models3d.py /path/to/betak [product id ...]
# Without ids it does every product that stands in the room designer. Models that exist are skipped.
# Writes public/models/<id>.glb and the list of ids in src/data/models.json.
import json, os, sys
os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
from PIL import Image
import o_voxel
from trellis2.pipelines import Trellis2ImageTo3DPipeline

REPO = sys.argv[1]
MODELS = os.path.join(REPO, "public/models")
LIST = os.path.join(REPO, "src/data/models.json")
# Small enough to load fast on a phone: the showroom shows many models at once.
FACES = 60_000
TEXTURE_SIZE = 1024
# The most faces the texture baker accepts.
BAKER_LIMIT = 16_777_216

with open(os.path.join(REPO, "src/data/cutouts.json")) as file:
    products = sys.argv[2:] or sorted(json.load(file), key=int)

pipeline = Trellis2ImageTo3DPipeline.from_pretrained("microsoft/TRELLIS.2-4B")
pipeline.cuda()

for product in products:
    target = os.path.join(MODELS, f"{product}.glb")
    if os.path.exists(target):
        continue
    try:
        mesh = pipeline.run(Image.open(os.path.join(REPO, f"public/img/p{product}.webp")).convert("RGB"))[0]
        mesh.simplify(BAKER_LIMIT)
        glb = o_voxel.postprocess.to_glb(
            vertices=mesh.vertices, faces=mesh.faces, attr_volume=mesh.attrs, coords=mesh.coords, attr_layout=mesh.layout,
            voxel_size=mesh.voxel_size, aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
            decimation_target=FACES, texture_size=TEXTURE_SIZE, remesh=True, remesh_band=1, remesh_project=0, verbose=False,
        )
        glb.export(target, extension_webp=True)
        print(f"{product}: {os.path.getsize(target) // 1024} KB", flush=True)
    except Exception as error:
        # One bad photo must not stop the rest of the catalog.
        print(f"{product}: failed, {error}", flush=True)

made = sorted(int(name[:-4]) for name in os.listdir(MODELS) if name.endswith(".glb"))
with open(LIST, "w") as file:
    json.dump(made, file)
print(f"{len(made)} models listed in src/data/models.json")
