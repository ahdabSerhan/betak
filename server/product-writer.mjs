// Writes a first draft of a product for the admin page: from the store's own notes and photos, the site's AI
// suggests the category, the type, the model name, a description and specs, in Hebrew and English.
// The store reads the draft and saves it; nothing here is ever published by itself.

// Photos the AI looks at; more would slow the answer without adding much.
export const MAX_DRAFT_PHOTOS = 3;
const MAX_NOTES = 2000;
// Existing products shown to the AI as examples of the store's style.
const STYLE_EXAMPLES = 3;

const lines = (value, limit) => (Array.isArray(value) ? value : []).map((line) => String(line ?? "").trim().slice(0, 400)).filter(Boolean).slice(0, limit);
const name = (value) => String(value ?? "").trim().slice(0, 60);

export const cleanNotes = (value) => String(value ?? "").trim().slice(0, MAX_NOTES);

// The instructions for the AI. The examples are real products of the store, so the draft sounds like them.
export function writerPrompt(catalog) {
  const examples = catalog.products.filter((product) => product.description.he.length && product.specs.he.length).slice(0, STYLE_EXAMPLES)
    .map(({ category, type, he, en, description, specs }) => JSON.stringify({ category, type, he, en, description, specs }));
  return [
    "You write product pages for Betak Furniture (רהיטי ביתאק), an Israeli furniture maker that builds to order.",
    "The store owner gives you short notes and up to three photos of one product. Write a draft for its page.",
    "",
    "Truth rules, which come before everything else:",
    "- Use only facts from the owner's notes and what is plainly visible in the photos (shape, colour, legs, number of seats).",
    "- Never invent measurements, materials, fillings, warranty terms, prices or delivery times. If the notes give none, leave them out.",
    "- Specs are short facts taken from the notes, one per line (e.g. \"אורך: 300 ס\\\"מ\"). No facts in the notes means an empty specs list.",
    "- Never mention a price.",
    "- Never write \"התאמה אישית\" or \"custom-made\"; write \"במידות שלכם\" / \"in your sizes\" instead.",
    "",
    "Style: two or three short, plain sentences per language, like the examples. No exclamation marks, no superlatives.",
    "Hebrew is the main language; the English says the same thing naturally, not word for word.",
    "",
    `Choose "category" from: ${catalog.categories.map((category) => `${category.id} (${category.he})`).join(", ")}.`,
    `Choose "type" from: ${Object.entries(catalog.types).map(([key, [he]]) => `${key} (${he})`).join(", ")}.`,
    "\"he\" and \"en\" are the model name only (e.g. \"קאמילה\" / \"Camila\"), taken from the notes; leave both empty when the notes give no name.",
    "",
    "Answer with JSON only, in this shape:",
    '{"category": "", "type": "", "he": "", "en": "", "description": {"he": [""], "en": [""]}, "specs": {"he": [""], "en": [""]}}',
    "",
    "Examples from the store's catalog:",
    ...examples,
  ].join("\n");
}

// Keeps only what a draft may hold; an unknown category or type is left empty for the store to choose.
export function cleanDraft(text, catalog) {
  const reply = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  return {
    category: catalog.categories.some((category) => category.id === reply.category) ? reply.category : "",
    type: reply.type in catalog.types ? reply.type : "",
    he: name(reply.he),
    en: name(reply.en),
    description: { he: lines(reply.description?.he, 4), en: lines(reply.description?.en, 4) },
    specs: { he: lines(reply.specs?.he, 12), en: lines(reply.specs?.en, 12) },
  };
}
