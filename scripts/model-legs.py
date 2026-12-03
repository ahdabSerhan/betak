#!/usr/bin/env python3
# Tidies a sofa model made by models3d.py: keeps only the sofa, gives it four matching wooden legs, cleans the cushions and centres it.
# Run it on the model straight from models3d.py, not on one it has already tidied.
# TRELLIS.2 builds the model from one photo, so it also models the coffee table and vase in that photo,
# and it has to guess the back legs, which come out as odd wedges. The new legs copy the front legs in the photo.
#   pip install trimesh shapely mapbox_earcut scipy
#   python scripts/model-legs.py public/models/1686.glb
import sys
import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree
from shapely.geometry import Polygon

# The leg in model units (the sofa is about 0.85 wide): a curved walnut plate on each end of each arm,
# as in the photo. It is as wide as the arm, rises a third of the way up it and bows out in the middle.
LEG_HEIGHT = 0.145
LEG_WIDTH = 0.075
LEG_BOW = 0.016
LEG_THICK = (0.012, 0.03)
# Dark walnut, as in the product photo (sRGB).
WALNUT = (66, 44, 30)
# Anything this far above the floor is the sofa itself, not a leg; the sofa is cut level here.
LEG_ZONE = 0.057
CUT = 0.09
# The closed bottom, a shaded fabric colour (sRGB).
BASE_COLOR = (120, 108, 94)
# Around each corner, up to this height, the old legs are painted over with the fabric beside them.
PAINT_HEIGHT = 0.14
PAINT_REACH = (0.15, 0.11)
FABRIC_LIGHT = 110
# The photo's cushions are cream; between the arms and above this height they are repainted that colour.
CUSHION_HEIGHT = 0.15
SEAT_TOP = 0.185
SEAT_EDGE = 0.1
CUSHION = np.array([226, 214, 196])
ARM_WIDTH = 0.09
BACK_DEPTH = 0.06


def srgb_to_linear(value):
    c = value / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def leg_profile():
    # (depth, height) points: the outer face bows out from the arm, the inner face follows it a plate's thickness in.
    steps = np.linspace(0, 1, 24)
    outer = -LEG_BOW * np.sin(steps * np.pi) ** 0.8
    thick = LEG_THICK[0] + (LEG_THICK[1] - LEG_THICK[0]) * np.sin(steps * np.pi)
    points = [(u, LEG_HEIGHT * t) for u, t in zip(outer, steps)]
    points += [(u + w, LEG_HEIGHT * t) for u, w, t in zip(outer[::-1], thick[::-1], steps[::-1])]
    return Polygon(points)


def make_leg(x_outer, side, z_edge, facing):
    # Extrude the profile across the arm, then turn it so depth runs along z and height along y.
    leg = trimesh.creation.extrude_polygon(leg_profile(), LEG_WIDTH)
    depth, up, across = leg.vertices.T
    leg.vertices = np.column_stack([x_outer - side * across, up, z_edge + facing * depth])
    if side * facing < 0:
        # Mirrored once, so turn the faces back outward.
        leg.invert()
    return leg


def cover_old_legs(mesh, floor, corners):
    # The old legs also run up the arms; paint the corners the colour of the fabric just above and beside them.
    image = mesh.visual.material.baseColorTexture.convert("RGB")
    pixels = np.asarray(image)
    size = np.array(image.size)
    triangles = mesh.visual.uv[mesh.faces] * size
    triangles[..., 1] = size[1] - triangles[..., 1]
    middle = triangles.mean(1).astype(int).clip(0, size - 1)
    colors = pixels[middle[:, 1], middle[:, 0]].astype(float)
    center = mesh.triangles_center
    old = np.zeros(len(center), bool)
    for x, side, z, facing in corners:
        old |= (side * (x - center[:, 0]) < PAINT_REACH[0]) & (facing * (center[:, 2] - z) < PAINT_REACH[1])
    old &= center[:, 1] < floor + PAINT_HEIGHT
    fabric = ~old & (center[:, 1] < floor + PAINT_HEIGHT + 0.05) & (colors.mean(1) >= FABRIC_LIGHT)
    _, nearest = cKDTree(center[fabric]).query(center[old], k=12)
    paint = ImageDraw.Draw(image)
    for triangle, neighbours in zip(triangles[old], nearest):
        color = tuple(int(c) for c in np.median(colors[fabric][neighbours], axis=0))
        paint.polygon([tuple(p) for p in triangle], fill=color, outline=color, width=2)
    mesh.visual.material.baseColorTexture = image


def clean_cushions(mesh, floor, x_range, z_range):
    # TRELLIS.2 smudged the cushions grey and black; repaint them cream, keeping only soft shading from the old texture.
    image = mesh.visual.material.baseColorTexture.convert("RGB")
    size = np.array(image.size)
    triangles = mesh.visual.uv[mesh.faces] * size
    triangles[..., 1] = size[1] - triangles[..., 1]
    center, normal = mesh.triangles_center, mesh.face_normals
    # Between the arms, above the seat and behind its front edge, but not the seat itself or the sofa's outer back.
    height = center[:, 1] - floor
    cushions = ((height > CUSHION_HEIGHT) & (center[:, 2] < z_range[1] - SEAT_EDGE)
                & ~((height < SEAT_TOP) & (normal[:, 1] > 0.7))
                & (center[:, 0] > x_range[0] + ARM_WIDTH) & (center[:, 0] < x_range[1] - ARM_WIDTH)
                & ~((normal[:, 2] < -0.6) & (center[:, 2] < z_range[0] + BACK_DEPTH)))
    mask = Image.new("L", image.size)
    draw = ImageDraw.Draw(mask)
    for triangle in triangles[cushions]:
        draw.polygon([tuple(p) for p in triangle], fill=255, outline=255, width=2)
    inside = np.asarray(mask) > 0
    pixels = np.asarray(image).astype(float)
    light = np.asarray(image.convert("L").filter(ImageFilter.GaussianBlur(6))).astype(float)
    shade = 0.8 + 0.2 * np.clip(light / 190, 0, 1)
    pixels[inside] = CUSHION * shade[inside, None]
    mesh.visual.material.baseColorTexture = Image.fromarray(pixels.astype(np.uint8))


def bottom(mesh, level):
    # A flat bottom in the shade of the fabric, so the cut sofa is closed from below.
    section = mesh.section(plane_origin=[0, level, 0], plane_normal=[0, 1, 0])
    planar, to_3d = section.to_2D(to_2D=trimesh.geometry.plane_transform([0, level, 0], [0, -1, 0]))
    caps = [trimesh.creation.extrude_polygon(shape.buffer(0.004), 0.002) for shape in planar.polygons_full]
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
    corners = [(x, side, z, facing) for x, side in ((x_min, -1), (x_max, 1)) for z, facing in ((z_max, -1), (z_min, 1))]

    # Drop the guessed legs: cut the sofa level just above them and close the bottom.
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
    mesh = mesh.slice_plane([0, floor + CUT, 0], [0, 1, 0])
    cover_old_legs(mesh, floor, corners)
    clean_cushions(mesh, floor, (x_min, x_max), (z_min, z_max))
    base = bottom(mesh, floor + CUT)

    # Four matching legs on the ends of the arms, standing on the old floor.
    wood = trimesh.util.concatenate([make_leg(*corner) for corner in corners])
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
    print(f"{path}: {len(mesh.faces)} sofa faces, 4 legs, size {np.round(out.extents, 3).tolist()}")


if __name__ == "__main__":
    for model in sys.argv[1:]:
        main(model)
