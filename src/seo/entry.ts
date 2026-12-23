// What the page builder (scripts/prerender.mjs) needs from the app, bundled by Vite so it can read TypeScript and JSON.
export { CATEGORIES, PRODUCTS, productsIn, TYPE_NAMES } from "../data/catalog";
export { detailsOf } from "../data/details";
export { pathOf, productRoute } from "../lib/routes";
export { OTTOMAN_PRODUCTS, OTTOMAN_TYPES, STORAGE_INCLUDED, STORAGE_TYPES, ottomanTable, sizeExtraTable, storageTable } from "../lib/custom";
export { ACCESSIBILITY } from "../data/accessibility";
export { PRIVACY } from "../data/privacy";
export { SHIPPING } from "../data/shipping";
export { TERMS } from "../data/terms";
export { STORE } from "../data/store";
export { TEXT } from "../i18n/text";
export { categoryText } from "../data/categoryText";
