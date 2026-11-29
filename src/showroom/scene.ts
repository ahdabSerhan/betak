// Builds the showroom: one bright gallery with a hall for each collection and the store's own product photos on its wall.
import * as THREE from "three";
import { CATEGORIES, productsIn, type Category, type Product } from "../data/catalog";

export interface Hall {
  category: Category;
  products: Product[];
}

// A place the camera stops at: a whole hall, or one photo.
export interface Stop {
  hall: number;
  x: number;
  // How much of the wall must fit in the view, in metres.
  width: number;
}

export interface Showroom {
  scene: THREE.Scene;
  // Clickable product photos; each carries its product and its place on the wall in userData.
  displays: THREE.Mesh[];
  hallStops: Stop[];
  photoStops: Stop[];
  dispose: () => void;
}

const PHOTOS_PER_HALL = 4;
const PHOTO_SIZE = 2.5;
const PHOTO_GAP = 0.5;
const HALL_WIDTH = PHOTOS_PER_HALL * (PHOTO_SIZE + PHOTO_GAP) + 1.6;
const HEIGHT = 4.4;
const DEPTH = 15;
// The wall the photos hang on, and how high their centres are.
export const WALL_Z = -4;
export const PHOTO_Y = 2.15;
const TITLE_Y = 3.85;
const PLAQUE = { width: 2.5, height: 0.42 };
const COLORS = { wall: 0xf4ede3, floor: 0xd8c6ad, ceiling: 0xfbf8f3, wood: 0x8a5a36, ink: "#2a1b12", accent: "#8a5a1c", frame: 0x2a1b12 };

// The halls: every collection with products, showing its picks first.
export const HALLS: Hall[] = CATEGORIES.map((category) => {
  const products = [...productsIn(category.id)].sort((a, b) => Number(b.featured) - Number(a.featured));
  return { category, products: products.slice(0, PHOTOS_PER_HALL) };
}).filter((hall) => hall.products.length > 0);

// Text drawn on a canvas, as a texture; the canvas is wide so the letters stay sharp up close.
function textTexture(lines: { text: string; font: string; color: string }[], width: number, height: number, rtl: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.direction = rtl ? "rtl" : "ltr";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach(({ text, font, color }, index) => {
    context.font = font;
    context.fillStyle = color;
    context.fillText(text, width / 2, (height * (index + 0.5)) / lines.length, width - 24);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Lettering is drawn after the wall's light pools and leaves no mark of its own, so only the letters show.
function label(texture: THREE.Texture, width: number, height: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  mesh.renderOrder = 2;
  return mesh;
}

// A soft pool of light on the wall behind each photo, like a gallery spotlight.
function spotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(128, 110, 10, 128, 128, 128);
  gradient.addColorStop(0, "rgba(255, 244, 222, 0.9)");
  gradient.addColorStop(1, "rgba(255, 244, 222, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function addRoom(scene: THREE.Scene, length: number) {
  const centre = length / 2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(length + 8, DEPTH), new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centre, 0, WALL_Z + DEPTH / 2);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(length + 8, DEPTH), new THREE.MeshBasicMaterial({ color: COLORS.ceiling, toneMapped: false }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(centre, HEIGHT, WALL_Z + DEPTH / 2);

  const wall = new THREE.Mesh(new THREE.PlaneGeometry(length + 8, HEIGHT), new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.95 }));
  wall.position.set(centre, HEIGHT / 2, WALL_Z);

  const skirting = new THREE.Mesh(new THREE.BoxGeometry(length + 8, 0.14, 0.05), new THREE.MeshStandardMaterial({ color: COLORS.wood, roughness: 0.6 }));
  skirting.position.set(centre, 0.07, WALL_Z + 0.03);

  scene.add(floor, ceiling, wall, skirting);

  // A wooden fin between halls gives the long wall a rhythm.
  for (let index = 0; index <= HALLS.length; index++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, HEIGHT, 1.1), new THREE.MeshStandardMaterial({ color: COLORS.wood, roughness: 0.7 }));
    fin.position.set(index * HALL_WIDTH, HEIGHT / 2, WALL_Z + 0.55);
    scene.add(fin);
  }

  scene.add(new THREE.HemisphereLight(0xffffff, 0xcdbb9f, 2.3));
  const sun = new THREE.DirectionalLight(0xfff3e0, 1.2);
  sun.position.set(centre - 8, 9, 10);
  scene.add(sun);
}

// One product on the wall: its photo in a thin frame, lit from above, with a name and price plaque under it.
function display(product: Product, loader: THREE.TextureLoader, spot: THREE.Texture, name: string, price: string, rtl: boolean) {
  const texture = loader.load(product.image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  // The photo lights itself, so its colours are exactly the catalog's.
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_SIZE, PHOTO_SIZE), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  photo.position.z = 0.05;

  const frame = new THREE.Mesh(new THREE.BoxGeometry(PHOTO_SIZE + 0.1, PHOTO_SIZE + 0.1, 0.07), new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.5 }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_SIZE * 2, PHOTO_SIZE * 2.1), new THREE.MeshBasicMaterial({ map: spot, transparent: true, depthWrite: false }));
  glow.position.set(0, 0.2, -0.02);

  const plaque = label(textTexture([
    { text: name, font: "600 50px Assistant, Arial, sans-serif", color: COLORS.ink },
    { text: price, font: "700 46px Assistant, Arial, sans-serif", color: COLORS.accent },
  ], 1024, 172, rtl), PLAQUE.width, PLAQUE.height);
  plaque.position.set(0, -PHOTO_SIZE / 2 - 0.1 - PLAQUE.height / 2, 0.03);

  const group = new THREE.Group();
  group.add(glow, frame, photo, plaque);
  return { group, photo };
}

// nameOf and priceOf give the words on the plaques, in the visitor's language.
export function buildShowroom(lang: "he" | "en", nameOf: (product: Product) => string, priceOf: (product: Product) => string): Showroom {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.ceiling);
  scene.fog = new THREE.Fog(COLORS.ceiling, 26, 60);

  const rtl = lang === "he";
  const loader = new THREE.TextureLoader();
  const spot = spotTexture();
  const displays: THREE.Mesh[] = [];
  const hallStops: Stop[] = [];
  const photoStops: Stop[] = [];

  addRoom(scene, HALLS.length * HALL_WIDTH);

  HALLS.forEach((hall, index) => {
    const centre = index * HALL_WIDTH + HALL_WIDTH / 2;
    hallStops.push({ hall: index, x: centre, width: HALL_WIDTH - 0.6 });

    const title = label(textTexture([{ text: hall.category[lang], font: "700 110px 'Frank Ruhl Libre', Georgia, serif", color: COLORS.ink }], 2048, 190, rtl), 7, 0.65);
    title.position.set(centre, TITLE_Y, WALL_Z + 0.03);
    scene.add(title);

    hall.products.forEach((product, slot) => {
      const { group, photo } = display(product, loader, spot, nameOf(product), priceOf(product), rtl);
      // In Hebrew the first product hangs on the right, the way the wall is read.
      const place = (slot - (hall.products.length - 1) / 2) * (PHOTO_SIZE + PHOTO_GAP) * (rtl ? -1 : 1);
      group.position.set(centre + place, PHOTO_Y, WALL_Z + 0.04);
      scene.add(group);
      photo.userData = { product, stop: photoStops.length };
      displays.push(photo);
      photoStops.push({ hall: index, x: centre + place, width: PHOTO_SIZE + 0.7 });
    });
  });

  const dispose = () => scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((item) => {
      (item as THREE.MeshBasicMaterial).map?.dispose();
      item.dispose();
    });
  });

  return { scene, displays, hallStops, photoStops, dispose };
}
