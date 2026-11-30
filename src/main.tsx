import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startAnalytics } from "./lib/analytics";
import { ShopProvider } from "./state/ShopContext";
import "./styles.css";

// Analytics starts only for visitors who already accepted the cookie notice.
void startAnalytics();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShopProvider>
      <App />
    </ShopProvider>
  </StrictMode>,
);
