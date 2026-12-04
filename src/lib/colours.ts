// Names a colour (hex) by the nearest of the furniture colours people use, in Hebrew and English.
import type { Lang } from "../i18n/text";

const NAMED: [hex: string, he: string, en: string][] = [
  ["#f3f1ec", "לבן", "white"],
  ["#ebe2d0", "קרם", "cream"],
  ["#d8c6aa", "בז'", "beige"],
  ["#c2a983", "חול", "sand"],
  ["#a08e78", "טאופ", "taupe"],
  ["#c4c3bf", "אפור בהיר", "light grey"],
  ["#8f8f8c", "אפור", "grey"],
  ["#5d5d5b", "אפור כהה", "dark grey"],
  ["#3a3a3c", "אנטרציט", "anthracite"],
  ["#1c1c1e", "שחור", "black"],
  ["#6b4a33", "חום", "brown"],
  ["#8a5c38", "אגוז", "walnut"],
  ["#c9965f", "עץ טבעי", "natural wood"],
  ["#a3622e", "קוניאק", "cognac"],
  ["#3f6b4c", "ירוק", "green"],
  ["#2f4a3a", "ירוק כהה", "dark green"],
  ["#8fa38c", "ירוק מרווה", "sage green"],
  ["#6f6c3e", "זית", "olive"],
  ["#2f5e6b", "פטרול", "petrol blue"],
  ["#4f6f95", "כחול", "blue"],
  ["#9fb3cc", "תכלת", "light blue"],
  ["#1f2a44", "כחול נייבי", "navy"],
  ["#c9a227", "חרדל", "mustard"],
  ["#c0602e", "כתום", "orange"],
  ["#b0583e", "טרקוטה", "terracotta"],
  ["#6e1f24", "בורדו", "burgundy"],
  ["#a3262b", "אדום", "red"],
  ["#e6cdc9", "ורוד", "pink"],
  ["#b07b78", "ורוד עתיק", "dusty rose"],
];

// sRGB to CIE Lab, where distances match how different two colours look.
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel > 0.04045 ? ((channel + 0.055) / 1.055) ** 2.4 : channel / 12.92;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// Photos make colours lighter or darker than they are, so hue counts more than lightness.
const LIGHTNESS_WEIGHT = 0.4;
const NAMED_LAB = NAMED.map(([hex, he, en]) => ({ lab: lab(hex), he, en }));

export function colourName(hex: string, lang: Lang = "en"): string {
  const [l, a, b] = lab(hex);
  const nearest = NAMED_LAB.reduce((best, named) => {
    const distance = LIGHTNESS_WEIGHT * (named.lab[0] - l) ** 2 + (named.lab[1] - a) ** 2 + (named.lab[2] - b) ** 2;
    return distance < best.distance ? { named, distance } : best;
  }, { named: NAMED_LAB[0], distance: Infinity }).named;
  return nearest[lang];
}
