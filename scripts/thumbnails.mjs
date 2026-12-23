// Small copies of the product photos for cards, lists and the cart (dist/img/t), so a category page
// loads a few hundred KB of photos instead of several MB. Runs after `vite build`; the full photos stay
// for the product page and zoom. src/lib/thumb.ts points the cards at these files.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "public/img");
const TARGET = join(ROOT, "dist/img/t");
// Wide enough for a card on a sharp phone screen (two columns at 3x) or a desktop grid at 2x.
const WIDTH = 600;
const QUALITY = 78;

// The main photos (img/p<id>.webp) and the gallery photos (img/g/<n>.webp), which the store can set as a main photo.
const photos = [
  ...readdirSync(SOURCE).filter((name) => /^p\d+\.webp$/.test(name)),
  ...readdirSync(join(SOURCE, "g")).filter((name) => /^\d+\.webp$/.test(name)).map((name) => `g/${name}`),
];

mkdirSync(join(TARGET, "g"), { recursive: true });
let made = 0;
for (const photo of photos) {
  const from = join(SOURCE, photo);
  const to = join(TARGET, photo);
  const { width } = await sharp(from).metadata();
  // A photo already this small is used as it is.
  if (width <= WIDTH) copyFileSync(from, to);
  else await sharp(from).resize({ width: WIDTH }).webp({ quality: QUALITY }).toFile(to);
  made++;
}
console.log(`Made ${made} card-size photos in dist/img/t`);
