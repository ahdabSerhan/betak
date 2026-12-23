// What search engines read in a page's <head>: title, description, canonical address, social cards and
// schema.org data. Shared by the page builder (scripts/prerender.mjs) and the server's pages of changed products,
// so both write the same tags.

export const BRAND = "רהיטי ביתאק";
export const BRAND_EN = "Betak Furniture";
const DESCRIPTION_LENGTH = 155;

export const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

// A description short enough that Google shows it whole, cut at a word.
export const clip = (text) => (text.length <= DESCRIPTION_LENGTH ? text : `${text.slice(0, DESCRIPTION_LENGTH - 1).replace(/\s+\S*$/, "")}…`);

const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

// The head tags of one page. `url` and `image` are full addresses; `data` is a list of schema.org objects.
export function headTags({ title, description, url, image, index = true, data = [] }) {
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    // Large photo previews in Google Images and Discover, which matter for furniture.
    index ? `<meta name="robots" content="max-image-preview:large" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${BRAND}" />`,
    `<meta property="og:locale" content="he_IL" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    image ? `<meta property="og:image" content="${image}" />` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />`,
    ...data.map(jsonLd),
  ].filter(Boolean).join("\n    ");
}

// The path from the home page to this page, as [full address, name] pairs.
export const breadcrumbs = (items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([url, name], index) => ({ "@type": "ListItem", position: index + 1, name, item: url })),
});

// A product with its price, for Google's product results. `photos` are full addresses.
export function productData({ name, description, photos, sku, price, url, category }) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    description,
    image: photos,
    sku,
    url,
    category,
    brand: { "@type": "Brand", name: BRAND },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "ILS",
      price,
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: BRAND },
    },
  };
}

// The products listed on a category page, in order.
export const itemList = (urls) => ({
  "@context": "https://schema.org",
  "@type": "ItemList",
  itemListElement: urls.map((url, index) => ({ "@type": "ListItem", position: index + 1, url })),
});

// One sitemap entry, on one line (the server drops hidden products line by line), with the product's photos
// so they can show in Google Images.
export const sitemapEntry = (url, photos = []) =>
  `  <url><loc>${url}</loc>${photos.map((photo) => `<image:image><image:loc>${escapeHtml(photo)}</image:loc></image:image>`).join("")}</url>`;

export const SITEMAP_OPEN = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`;

// A category's own text and common questions (src/data/categoryText.ts), as page content for search engines.
export function aboutCategory(about) {
  if (!about) return "";
  const paragraphs = about.paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("");
  const faq = about.faq.map(([question, answer]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(answer)}</dd>`).join("");
  return `<h2>${escapeHtml(about.title)}</h2>${paragraphs}<h2>שאלות נפוצות</h2><dl>${faq}</dl>`;
}
