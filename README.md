# Betak Furniture website

React + TypeScript + Vite storefront for [betak.co.il](https://betak.co.il), in Hebrew and English.

## Run

```bash
npm install
npm run dev      # local development
npm run build    # production build in dist/
```

Upload the contents of `dist/` to any static host.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/data/catalog.ts` | Categories, product types and every product (name, price, SKU, image) |
| `src/data/store.ts` | Phone, WhatsApp, email and social links |
| `src/i18n/text.ts` | All interface copy, Hebrew and English |
| `src/pages/` | Home, category, room designer, saved list, about, contact |
| `src/components/` | Header, footer, product card, cart drawer, dialogs, 3D room |
| `src/lib/designer.ts` | Room designer rules: slots per room, taste scoring, budget split |
| `src/lib/agent.ts` | AI designer: prompt, transports (server or Claude preview), answer parsing, fallback |
| `server/server.mjs` | Production server: serves `dist/` and the AI designer endpoint (Gemini on Vertex AI) |
| `src/showroom/` | The three.js 3D showroom on the home page |
| `Dockerfile`, `cloudbuild.yaml` | Container image and Google Cloud Build / Cloud Run deployment |
| `src/styles.css` | Design tokens and all styles |
| `public/img/` | Product photos (`p<image id>.webp`), logo and hero images |

## Adding a product

Add a row to its category in `src/data/catalog.ts` and put the photo in `public/img/p<image id>.webp`.

## AI room designer

The designer chat sends the conversation and the catalog to Gemini on Vertex AI and gets back a room made of
real product ids. The call is made by `server/server.mjs`, never by the website code.

Local run, signed in with your own Google account:

```bash
npm run build
GOOGLE_CLOUD_PROJECT=cs-poc-powbbzquo5jfciibv06ma0z GOOGLE_ACCESS_TOKEN=$(gcloud auth print-access-token) npm start
```

Settings (environment variables): `GEMINI_MODEL` (default `gemini-3.8-flash`), `VERTEX_LOCATION` (default `global`).
If the call fails, the chat still answers with the rule-based builder in `src/lib/designer.ts`.

## The eSentriX agent behind Betak's own chat

With `ESENTRIX_STORE` set on the server, the floating chat, its buddy and the header search's AI keep Betak's look but
their answers come from the eSentriX agent (`server/esentrix.mjs`, `POST /api/ucp/discover`). Unset, nothing changes.

- The server sends the visitor's question, their cart and the product they are looking at, so the agent can suggest
  what goes with it. eSentriX keeps the conversation; the browser keeps its session in `sessionStorage` (`betak.esentrix`).
- Products in the answer are matched to Betak's own by id, product page or a name only one product has; anything
  else is dropped, so the chat never shows a product Betak does not sell.
- When the visitor asks the agent to add something or to pay, it goes into Betak's own cart and the cart opens, so
  the order is paid with Betak's checkout (Invoice4U / UPay) as any other order.
- If eSentriX does not answer, Gemini answers as before.
- Settings: `ESENTRIX_STORE` (Betak's store id in CommerceOS, e.g. `betak`), `ESENTRIX_API` (default the eSentriX
  core backend). Betak's store in CommerceOS must allow the `web` channel, or eSentriX refuses and Gemini answers.
- Try it locally (in two terminals; `AI_SERVER` keeps `npm run dev` from sending the chat to the live site):

```bash
npm run build && ORDERS_STORE=memory ESENTRIX_STORE=betak npm start
AI_SERVER=http://localhost:8080 npm run dev
```

## Swapping in eSentriX's own widget

The floating chat, its buddy and the header search's AI are built in. `VITE_ESENTRIX_STORE` switches all three to
eSentriX; unset, the site keeps its own.

- Try it locally: `VITE_ESENTRIX_STORE=betak npm run dev`. To try eSentriX changes that are not deployed yet, run its
  onboarding service locally (`core/onboarding/launch.sh`, port 8020) and add `VITE_ESENTRIX_SDK=http://localhost:8020`.
- The site then loads eSentriX's `embed.js` (the chat and its buddy) and hides the built-in chat; every "ask the
  assistant" button and the home page prompt open the eSentriX widget.
- The header's search box is handed to eSentriX's search connector (`EsentrixSearch`, loaded with `data-search="on"`):
  matches while typing, the agent's answer under the box, add all, the designed room and follow-up questions.
- To publish it, set `VITE_ESENTRIX_STORE` for the build (it is read when the site is built, not on the server).

## Deploy to Google Cloud Run

One container (`Dockerfile`) serves the built site and `/api/designer`.
`cloudbuild.yaml` builds the image, pushes it to Artifact Registry and deploys it to Cloud Run:

```bash
gcloud builds submit --project cs-poc-powbbzquo5jfciibv06ma0z --config cloudbuild.yaml
```

One-time setup in the project (run with your own account):

```bash
PROJECT=cs-poc-powbbzquo5jfciibv06ma0z
gcloud services enable cloudbuild.googleapis.com run.googleapis.com artifactregistry.googleapis.com aiplatform.googleapis.com --project $PROJECT
gcloud artifacts repositories create betak --repository-format docker --location me-west1 --project $PROJECT
```

- The Cloud Build service account needs: Cloud Run Admin, Service Account User, Artifact Registry Writer, Logs Writer.
- The Cloud Run service account needs: Vertex AI User (so the designer can call Gemini).

## Ordering

The cart asks for the same details as the old site: first and last name, email, main and other phone, the
full address (city, street, house, entrance, floor, apartment, door code, postcode), notes, whether there is
a lift, and how to pay. The order is saved on the server (`POST /api/orders`, kept in Firestore with its own
order number from 5001). Prices and the total come from the catalog (`dist/prices.json`, written by the build),
never from the browser.

- **Order by phone:** WhatsApp opens with the order and its number, as before. If saving fails, WhatsApp still opens.
- **Pay by credit card (UPay):** the customer moves to UPay's secure payment page (`server/upay.mjs`); card
  details never reach this site. UPay sends the customer back to `/paid?order=<number>` and reports the payment
  to `/api/upay/ipn`, which marks the order on the orders page. Shown only when `UPAY_EMAIL` is set.

### Card payments (UPay)

Settings on the Cloud Run service (none of them is a secret):

| Variable | Meaning |
| --- | --- |
| `UPAY_EMAIL` | The UPay account's email. Turns card payment on. |
| `UPAY_LIVE` | `1` takes real money. Anything else uses UPay's test mode. |
| `UPAY_MAX_PAYMENTS` | Most installments offered (default 10). |
| `UPAY_INVOICE` | `1` asks UPay to issue the invoice and receipt. |
| `PUBLIC_SITE_URL` | Optional, e.g. `https://betak.co.il`, for UPay's return and report addresses. |

```bash
gcloud run services update betak-website --region me-west1 --project $PROJECT --update-env-vars UPAY_EMAIL=<upay email>,UPAY_LIVE=0
```

UPay does not publish its API, so the report from UPay is stored as it arrives and read defensively. Every
order's report address carries a random token, but the customer can see that address, so a report is not proof
of payment: the orders page says "UPay reported paid" and asks to confirm in UPay before shipping. Once UPay
send their API documentation and an API key, the server can check each payment with UPay directly; the key
then goes in Secret Manager (`--update-secrets UPAY_KEY=upay-key:latest`), never in the code or the chat.

### The store's orders page

`/admin` is the dashboard (`src/pages/AdminDashboard.tsx`): revenue, orders and average order against the previous period, checkout completion, a revenue chart, best-selling products, top cities, what is waiting, and the latest orders.

`/admin/orders` lists the orders (newest first, up to 300) with WhatsApp, phone and email links, a "read"
checkbox, search, an unread filter and export to Excel. It is linked from nowhere, never indexed, and the
server hands orders only to a Google account listed in `ADMIN_EMAILS` (`server/admin-auth.mjs`).

One-time setup in the project:

```bash
PROJECT=cs-poc-powbbzquo5jfciibv06ma0z
gcloud services enable firestore.googleapis.com --project $PROJECT
gcloud firestore databases create --location me-west1 --project $PROJECT
# The Cloud Run service account reads and writes orders:
gcloud projects add-iam-policy-binding $PROJECT --member serviceAccount:<run service account> --role roles/datastore.user
```

- Google sign-in: in the Cloud console, Google Auth Platform → Clients → Create client → Web application.
  Authorized JavaScript origins: the Cloud Run address and `https://betak.co.il`. Copy the client id.
- Tell the service who may sign in (kept on the service, not in the code):
  `gcloud run services update betak-website --region me-west1 --project $PROJECT --update-env-vars GOOGLE_CLIENT_ID=<client id>,ADMIN_EMAILS=<gmail>`
  (several emails: separate with `\,` or use `--env-vars-file`).

- Or sign in with a username and password (kept on the service, never in the code):
  `gcloud run services update betak-website --region me-west1 --project $PROJECT --update-env-vars ADMIN_USER=<username>,ADMIN_PASSWORD=<password>`
  The page then shows a sign-in form. A session lasts 12 hours; five wrong tries lock an address for 15 minutes.

### Order tracking

`/admin/checkouts` (same Google sign-in, linked only from `/admin/orders`) lists every order and every checkout that
was started and not sent, with filters for all / not finished / finished:
- Form drafts: once a phone or email is typed in the cart form, the browser saves a short draft
  (`PUT /api/checkouts/<random id>`, `server/checkouts.mjs`, Firestore collection `checkouts`): name, phone,
  email, city and cart only, never the street address or note. Sending the order marks the draft with the order
  number. Drafts are kept with the order records (no automatic deletion). A draft with no change for 30 minutes
  counts as left.
- Card orders that went to UPay and were not paid within 30 minutes, or whose payment failed (from `orders`).

The "טופל" checkbox marks a row as handled (for an order it is the order's "read" mark). No setup needed beyond
the orders setup above.

### Contact form and email alerts

The contact page form saves each message in Firestore (`messages`, `server/messages.mjs`); they show in the
"פניות מהאתר" tab of `/admin/orders`. To also get an email for each new message (`server/mail.mjs`, Gmail SMTP):

1. On the Gmail account, turn on 2-Step Verification, then create an app password at
   https://myaccount.google.com/apppasswords (16 letters).
2. Keep it in Secret Manager and give it to the service (the run service account needs
   `roles/secretmanager.secretAccessor` on the secret):

```bash
printf '%s' '<app password>' | gcloud secrets create alert-email-password --data-file=- --project $PROJECT
gcloud run services update betak-website --region me-west1 --project $PROJECT \
  --update-env-vars ALERT_EMAIL_USER=<gmail> --update-secrets ALERT_EMAIL_PASSWORD=alert-email-password:latest
```

`ALERT_EMAIL_TO` sends the alerts to another address (default: the same Gmail). Without these settings the form
works the same, with no email.

The same Gmail also emails every new order as an order sheet (`server/order-sheet.mjs`): one copy to the store
(`ORDER_EMAIL_TO`, default betakfurniture23@gmail.com) and one to the customer. The admin's **הצגה** button shows the same sheet.

Local run without Google Cloud: `ORDERS_STORE=memory npm start` keeps orders in memory. To open the orders
page locally, also set `ADMIN_TEST_TOKEN` and put the same value in the tab's `sessionStorage`
(`betak.admin.token`); the production image ignores it.
