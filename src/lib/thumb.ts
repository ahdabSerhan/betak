// The card-size copy of a product photo, made at build time by scripts/thumbnails.mjs (dist/img/t).
// Only built-in photos have one; photos uploaded in the admin, and the dev server and Claude preview, use the full photo.
const HAS_THUMBS = import.meta.env.PROD && import.meta.env.BASE_URL === "/";

export const thumb = (src: string) => (HAS_THUMBS && /^\/img\/(p\d+|g\/\d+)\.webp$/.test(src) ? src.replace("/img/", "/img/t/") : src);
