# Betak website

New site for Betak Furniture (רהיטי ביתאק), replacing the old betak.co.il on the 2all builder.
Vite + React 19 + TypeScript, plain CSS, three.js. Hebrew (RTL) and English.

## Commands
- `npm install` then `npm run dev`: local development (the AI agent falls back to simple rules, there is no server).
- `npm run build`: builds the app, pre-builds one HTML page per route (SEO), sitemap.xml, robots.txt and routes.json into `dist/`.
- Where the data lives (`server/orders.mjs`, `firestore()`): `FIRESTORE_DATABASE` picks the Firestore database (default `(default)`), `FIRESTORE_PREFIX` puts every collection under one business document. Standalone Betak: `FIRESTORE_DATABASE=betak`, no prefix. Inside CommerceOS: the platform's database with `FIRESTORE_PREFIX=businesses/betak`. The same Google Cloud project also runs the eSentriX/CommerceOS backend, so Betak's data should not sit at the top of `(default)`. `scripts/copy-firestore.mjs` copies the data between places (never overwrites, never deletes).
- Catalog source of truth: Firestore (`products` in the `betak` database) holds the whole catalog and always wins. The browser puts it over the built-in copy before any page loads, so the shop, cart, search, the AI agent and Google Analytics events all use it; the server prices orders and writes the Google feed, the sitemap, and the pages of every product and category that differs from the build. The built-in catalog (`src/data/catalog.ts`, `details.json`) only seeds a new database and keeps the shop open if Firestore cannot be read; change products in the admin, not in those files.
- Product writer: on the product form, "מילוי אוטומטי" asks the site's AI (`server/product-writer.mjs`, Gemini) for a draft from the store's notes and photos; it never invents facts or prices, and the store saves it. Text boxes there also take dictation (`src/lib/voice.ts`).
- Products admin: `/admin/products` (`src/pages/AdminProducts.tsx`) adds, edits and hides products and uploads photos. The changes live in Firestore (`server/catalog.mjs`: collections `products` and `photos`) and are put over the built-in catalog: in the browser before the pages load (`src/lib/products.ts`, `applyCatalog`), and on the server for order prices, `/sitemap.xml`, the pages of changed products and the Google feed.
- Google Shopping: `/google-shopping.xml` is written by the server on each request (`server/shopping-feed.mjs`) from the live catalog, for Google Merchant Center.
- `npm run check:a11y`: after a build, runs axe on every page in Hebrew and English; fails on any violation.
- `PORT=8080 node server/server.mjs`: serves `dist/` like production, including 301 redirects and `/api/designer`.
- Deploy: every push to `main` deploys to the live site automatically (Cloud Build trigger). Before pushing, run `npm run build` and `npm run check:a11y` and make sure they pass. GitHub Actions (`.github/workflows/checks.yml`) runs both on every pull request and push to main.
  Live: https://betak-website-230492521256.me-west1.run.app (noindex until the betak.co.il domain points here).

## Layout
- `src/pages`, `src/components`: UI. `src/i18n/text.ts`: every visible string, in `he` and `en`.
- `src/lib/routes.ts`, `src/hooks/useRoute.ts`: real paths (`/sofas`, `/product/1686-camila-...`) with pushState.
- `src/data`: catalog, `galleries.json` (photos per product, files in `public/img/g`), `reviews.json`, `accessibility.ts` (accessibility statement), `store.ts` (phone, email).
- `scripts/prerender.mjs` + `src/seo/entry.ts`: static pages with titles, meta, canonical and JSON-LD.
- `server/server.mjs`: no-dependency Node server. `server/redirects.json` maps old betak.co.il addresses to new ones (301).
- Orders: the cart form saves each order (`src/lib/orders.ts` → `POST /api/orders`, `server/orders.mjs`, Firestore) then opens WhatsApp. The private page `/admin/orders` (`src/pages/AdminOrders.tsx`) needs Google sign-in with an account in `ADMIN_EMAILS` (`server/admin-auth.mjs`). Setup in README.
- Google Analytics: `src/lib/analytics.ts` sends GA4 shop events (view_item, add_to_cart, begin_checkout, purchase with order number and value) once the visitor accepts the cookie notice. Turned on by `GA_MEASUREMENT_ID` (e.g. G-ABC123) on the server.
- Meta pixel (Facebook/Instagram ads): the same file sends PageView, ViewContent, AddToCart, InitiateCheckout, Purchase, Lead and Contact, each with `traffic_source` (google_ads / google_organic / other, read on the landing page from gclid, utm or the referrer), and a custom `GoogleVisitor` event once a visit for visitors from Google (for a retargeting audience). Same cookie consent. Pixel 692722239137932 (the store's dataset in Meta Events Manager), set in `server/server.mjs`; `META_PIXEL_ID` on the server overrides it.
- Ready cart links: `/admin/offers` (`src/pages/AdminOffers.tsx`) builds a cart (products, sizes, fabric, firmness, agreed prices) and saves it in Firestore (`server/offers.mjs`, collection `offers`) under a random id; `/?offer=<id>` fills the visitor's cart with it (`src/lib/offers.ts`, ShopContext). An order from it is priced from the saved cart on the server, with no year-end discount on top.
- Year-end sale: `server/promo.mjs` holds the cart discount steps (250 ILS from 2,500, 500 from 4,000) and the end date (ended Dec 31, 2026; a later `endsAt` turns it back on); the server takes it off each order's total (card amount, emails, admin), the cart shows it, and `src/components/SalePopup.tsx` shows the sale once per visit (sessionStorage). Separate from product sale prices (`SALES_ON`).
- Assistant conversations: each chat with the AI assistant or the AI search is saved in Firestore (`server/conversations.mjs`, collection `conversations`, one document per chat id from the browser tab), phone numbers and emails masked, no visitor details. Read through `/api/data/conversations?days=N`, and in the admin at `/admin/conversations` (`src/pages/AdminConversations.tsx`, `/api/admin/conversations`).
- Data for the back office: `server/data-api.mjs` serves `/api/data/visits?days=N` and `/api/data/orders?days=N` (read-only, no customer details) to a caller with `DATA_API_KEY` (a secret, sent as `Authorization: Bearer`). commerceOS reads them for Analytics → Website and its product advice; off when the key is not set.
- Card payments (Invoice4U): `server/invoice4u.mjs` asks Invoice4U for a hosted payment page (`INVOICE4U_API_KEY`, a secret; `INVOICE4U_QA=1` for their test system; `INVOICE4U_WALLETS=bit,applepay,googlepay`; `INVOICE4U_INVOICE=1`), shown in `src/components/PaymentDialog.tsx`; Invoice4U reports back to `/api/invoice4u/callback`. Used when the key is set; otherwise UPay below.
- Card payments: `server/upay.mjs` sends card orders to UPay's hosted payment page (`UPAY_EMAIL`, `UPAY_LIVE`); UPay reports back to `/api/upay/ipn`, the customer returns to `/paid`.
- AI agent: `src/lib/agent.ts` calls `/api/designer`, which calls Gemini on Vertex AI (`GEMINI_MODEL`, default gemini-3.8-flash).
- Room designer (`src/pages/Designer.tsx`, scene) and 3D showroom (`src/showroom`). AI-made 3D models in `public/models`.

## Rules
- Never invent products, photos or reviews: everything comes from the original betak.co.il.
- Every change works in Hebrew (RTL) and English; use logical CSS (`inset-inline-start`, not `left`).
- Motion: Lenis smooth scroll and GSAP live in `src/lib/motion.ts`; React Bits components are in `src/components/bits`. Any new animation checks `calm()` so it stops for reduced motion and the accessibility menu.
- Accessibility: IS 5568 / WCAG AA. Keep axe-core at zero violations. Accessibility menu options are classes on `<html>` (`a11y-*`).
- Code style: simple and readable, like a senior Google engineer would write it; one-line comments on new code.

## Open items
- Google reviews widget: needs the embed code or business link.
- Product descriptions and specs (he + en) are in `src/data/details.json`, read from betak.co.il; 2054 (Kiara table set) has none because its page is empty. The configurator's size ranges and the sample fabric list in `fabrics.ts` are still generic.
- UPay: their API isn't public; payment reports are not yet verified with UPay (needs their docs + API key).
- Domain move: betak.co.il is managed by 2all; DNS has to point here (keep the MX records for email).
