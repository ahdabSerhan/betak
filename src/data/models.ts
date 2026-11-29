// Products that have a 3D model in public/models (made from the product photo by scripts/models3d.py).
import { asset } from "../lib/asset";
import ids from "./models.json";

const MODEL_IDS = new Set<number>(ids);

export const modelOf = (productId: number) => (MODEL_IDS.has(productId) ? asset(`models/${productId}.glb`) : null);
