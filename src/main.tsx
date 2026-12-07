import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startAnalytics } from "./lib/analytics";
import { guardStorePhone } from "./lib/phoneGuard";
import { loadLiveCatalog } from "./lib/products";
import "./styles.css";

// Keeps the store's real phone number on the page, whatever ad scripts do.
guardStorePhone();

// Analytics starts only for visitors who already accepted the cookie notice.
void startAnalytics();

// The store's own product changes are put over the built-in catalog first, and only then are the pages
// loaded, because many of them read the catalog the moment they load.
async function start() {
  await loadLiveCatalog();
  const [{ App }, { ShopProvider }] = await Promise.all([import("./App"), import("./state/ShopContext")]);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ShopProvider>
        <App />
      </ShopProvider>
    </StrictMode>,
  );
}

void start();
