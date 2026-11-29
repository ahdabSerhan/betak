// Yesterday's showroom rooms, with real product photos (cut out of their backgrounds) standing on the floor.
import * as THREE from "three";
import { productById, type Product } from "../data/catalog";
import { cutoutAspect, cutoutOf } from "../data/cutouts";
import { plant, rug } from "../showroom-classic/furniture";
import { buildShowroom, ZONE_WIDTH, ZONES, type Showroom } from "../showroom-classic/scene";

// One product on the floor: where it stands in its room and how wide it is, in metres.
type Spot = [id: number, x: number, z: number, width: number];

// The pieces of each room, in the same order as the showroom's zones: living room, bedroom, dining.
const FLOORS: Spot[][] = [
  [[1873, -2.3, -2, 3.1], [1672, 2.9, -2.4, 2.9], [1829, -4.6, 0.9, 1.3], [1951, 4.7, 1, 1.2], [2031, 0.5, 1.1, 1.6]],
  [[1991, 0, -2, 2.5], [2002, -4, -0.6, 2.5], [1994, 4, -0.7, 2.4], [2044, -1.5, 1.4, 1.1], [1955, 1.8, 1.4, 1.15]],
  [[1805, 0, -1.6, 2.5], [1803, -4, -0.3, 2.4], [1850, 4, -0.3, 2.4], [1847, -1.3, 1.5, 0.65], [1852, 1.3, 1.5, 0.7]],
];

export interface FloorShowroom extends Showroom {
  // Each standing product: a group holding its photo and shadow, with the product in userData.
  pieces: THREE.Group[];
}

// A soft dark ellipse that grounds a standing photo on the floor.
function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, "rgba(30, 20, 12, 0.6)");
  gradient.addColorStop(1, "rgba(30, 20, 12, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

// A product's cut-out photo standing upright, with a shadow under it.
function standee(product: Product, width: number, loader: THREE.TextureLoader, shade: THREE.Texture) {
  const height = width / cutoutAspect(product);
  const texture = loader.load(cutoutOf(product)!);
  texture.colorSpace = THREE.SRGBColorSpace;
  // alphaTest drops the transparent background, so pieces in front hide the ones behind correctly.
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.5, toneMapped: false }));
  photo.position.y = height / 2;

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.15, width * 0.3), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  // The shadow sits just behind the photo's foot, so the piece reads as standing on the floor.
  shadow.position.set(0, 0.02, -0.12);

  const piece = new THREE.Group();
  piece.add(shadow, photo);
  piece.userData = { product, photo };
  return piece;
}

export function buildFloorShowroom(): FloorShowroom {
  const showroom = buildShowroom(false);
  const loader = new THREE.TextureLoader();
  const shade = shadowTexture();
  const pieces: THREE.Group[] = [];

  FLOORS.forEach((spots, index) => {
    const room = new THREE.Group();
    room.position.x = index * ZONE_WIDTH;
    room.add(rug(6, 3.6), plant().translateX(index % 2 ? 5.8 : -5.8).translateZ(-5.2));
    for (const [id, x, z, width] of spots) {
      const product = productById(id);
      if (!product || !cutoutOf(product)) continue;
      const piece = standee(product, width, loader, shade);
      piece.position.set(x, 0, z);
      room.add(piece);
      pieces.push(piece);
    }
    showroom.scene.add(room);
  });

  return { ...showroom, pieces };
}

export { ZONES };
