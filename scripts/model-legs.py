#!/usr/bin/env python3
# Tidies a sofa model made by models3d.py: keeps only the sofa, gives it the real wooden legs, recolours it cream and centres it.
# Run it on the model straight from models3d.py, not on one it has already tidied.
# TRELLIS.2 builds the model from one photo, so it also models the coffee table and vase in that photo,
# guesses the back legs (odd wedges) and smudges the fabric. The store's photo of the real sofa's back shows
# a cream sofa standing on one flat walnut arch under each arm, its two feet at the front and back corners.
#   pip install trimesh shapely mapbox_earcut
#   python scripts/model-legs.py public/models/1686.glb
import sys
import numpy as np
import trimesh
from PIL import Image, ImageFilter
from scipy.spatial import cKDTree
from shapely.geometry import box

# The arch in model units (the sofa is about 0.88 wide, so 0.01 is about 2.6 cm): how high it rises into the arm,
# how wide the wooden band is, how thick the plank is, how round its top corners are, and how far in from the arm's side.
LEG_HEIGHT = 0.14
LEG_BAND = 0.03
LEG_THICK = 0.024
LEG_ROUND = 0.05
LEG_INSET = 0.02
# Dark walnut, as in the product photo (sRGB).
WALNUT = (66, 44, 30)
# Anything this far above the floor is the sofa itself, not a leg; the sofa is cut level here.
LEG_ZONE = 0.057
CUT = 0.10
# Near the arms' corners and below this height the old legs left loose flaps of fabric; they are smoothed away.
FLAP_REACH = (0.13, 0.08)
FLAP_HEIGHT = 0.16
SMOOTHING = 40
# The closed bottom, a shaded fabric colour (sRGB).
BASE_COLOR = (150, 140, 126)
# The real fabric is cream all over (sRGB); the old texture only lends it soft shading.
CREAM = np.array([226, 214, 196])


def srgb_to_linear(value):
    c = value / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def arch(depth):
    # The arch seen from the side: a wooden band shaped like an upside-down U, feet on the floor at both ends.
    outer = box(0, -LEG_ROUND, depth, LEG_HEIGHT).buffer(-LEG_ROUND).buffer(LEG_ROUND)
    inner = box(LEG_BAND, -1, depth - LEG_BAND, LEG_HEIGHT - LEG_BAND)
    band = outer.difference(inner).intersection(box(-1, 0, depth + 1, 1))
    # Softly rounded wooden edges.
    return band.buffer(-0.004).buffer(0.004)


def make_leg(x_outer, side, z_range):
    # Extrude the arch across the plank's thickness, then turn it so depth runs along z and height along y.
    leg = trimesh.creation.extrude_polygon(arch(z_range[1] - z_range[0]), LEG_THICK)
    depth, up, across = leg.vertices.T
    leg.vertices = np.column_stack([x_outer - side * (LEG_INSET + across), up, z_range[0] + depth])
    if side < 0:
        # Mirrored once, so turn the faces back outward.
        leg.invert()
    return leg


def smooth_corners(mesh, floor, x_range, z_range):
    # Relax the fabric near the bottom of each arm corner, so the flaps the old legs left settle into the surface.
    joined = mesh.copy()
    joined.merge_vertices(merge_tex=True, merge_norm=True)
    v = joined.vertices.copy()
    # Each textured point's place in the joined mesh, whose seams are closed.
    _, same = cKDTree(v).query(mesh.vertices)
    near_side = np.minimum(v[:, 0] - x_range[0], x_range[1] - v[:, 0]) < FLAP_REACH[0]
    near_end = np.minimum(v[:, 2] - z_range[0], z_range[1] - v[:, 2]) < FLAP_REACH[1]
    loose = near_side & near_end & (v[:, 1] < floor + FLAP_HEIGHT) & (v[:, 1] > floor + CUT + 0.003)
    neighbours = joined.vertex_neighbors
    for _ in range(SMOOTHING):
        average = np.array([v[n].mean(0) if n else p for p, n in zip(v, neighbours)])
        v[loose] = average[loose]
    mesh.vertices = v[same]


def recolour(mesh):
    # TRELLIS.2 smudged the fabric grey, black and taupe; paint it all cream, keeping only soft shading.
    image = mesh.visual.material.baseColorTexture.convert("RGB")
    light = np.asarray(image.convert("L").filter(ImageFilter.GaussianBlur(8))).astype(float)
    shade = 0.82 + 0.18 * np.clip(light / 190, 0, 1)
    mesh.visual.material.baseColorTexture = Image.fromarray((CREAM * shade[..., None]).astype(np.uint8))


def bottom(mesh, level):
    # A flat bottom in the shade of the fabric, so the cut sofa is closed from below.
    section = mesh.section(plane_origin=[0, level, 0], plane_normal=[0, 1, 0])
    planar, to_3d = section.to_2D(to_2D=trimesh.geometry.plane_transform([0, level, 0], [0, -1, 0]))
    caps = [trimesh.creation.extrude_polygon(shape.buffer(-0.002), 0.002) for shape in planar.polygons_full]
    base = trimesh.util.concatenate(caps)
    base.apply_transform(to_3d)
    color = [round(srgb_to_linear(c) * 255) for c in BASE_COLOR] + [255]
    base.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        name="base", baseColorFactor=color, roughnessFactor=0.9, metallicFactor=0.0))
    return base


def main(path):
    scene = trimesh.load(path)
    name, mesh = next(iter(scene.geometry.items()))

    # Keep the biggest connected piece (the sofa); the table, vase and lamp from the photo are separate pieces.
    joined = mesh.copy()
    joined.merge_vertices(merge_tex=True, merge_norm=True)
    labels = trimesh.graph.connected_component_labels(joined.face_adjacency, node_count=len(joined.faces))
    keep = labels == np.bincount(labels).argmax()

    # The sofa's footprint, measured just above the old legs.
    sofa = mesh.vertices[np.unique(mesh.faces[keep])]
    floor = sofa[:, 1].min()
    low = sofa[(sofa[:, 1] > floor + LEG_ZONE) & (sofa[:, 1] < floor + LEG_ZONE + 0.02)]
    x_min, x_max = low[:, 0].min(), low[:, 0].max()
    z_min, z_max = low[:, 2].min(), low[:, 2].max()

    # Drop the guessed legs: cut the sofa level just above them and close the bottom.
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
    mesh = mesh.slice_plane([0, floor + CUT, 0], [0, 1, 0])
    smooth_corners(mesh, floor, (x_min, x_max), (z_min, z_max))
    recolour(mesh)
    base = bottom(mesh, floor + CUT)

    # One arch under each arm, standing on the old floor.
    wood = trimesh.util.concatenate([make_leg(x, side, (z_min, z_max)) for x, side in ((x_min, -1), (x_max, 1))])
    wood.apply_translation([0, floor, 0])
    color = [round(srgb_to_linear(c) * 255) for c in WALNUT] + [255]
    wood.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        name="walnut", baseColorFactor=color, roughnessFactor=0.55, metallicFactor=0.0))

    # Centred on the floor, so the model turns around its own middle in the viewer and the room.
    out = trimesh.Scene()
    out.add_geometry(mesh, geom_name=name)
    out.add_geometry(wood, geom_name="legs")
    out.add_geometry(base, geom_name="base")
    bounds = out.bounds
    out.apply_translation([-(bounds[0][0] + bounds[1][0]) / 2, -bounds[0][1], -(bounds[0][2] + bounds[1][2]) / 2])
    out.export(path)
    print(f"{path}: {len(mesh.faces)} sofa faces, 2 leg arches, size {np.round(out.extents, 3).tolist()}")


if __name__ == "__main__":
    for model in sys.argv[1:]:
        main(model)
