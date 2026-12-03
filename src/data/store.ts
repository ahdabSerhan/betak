// Store contact details, taken from betak.co.il.
export const STORE = {
  phone: "054-6938334",
  whatsapp: "972546938334",
  email: "support@betak.co.il",
  instagram: "https://www.instagram.com/betak_furniture_/",
  facebook: "https://www.facebook.com/profile.php?id=100089950808897",
};

// eSentriX agent widget (CommerceOS → Channels → Website).
// VITE_ESENTRIX_STORE=betak replaces the built-in chat, buddy and search AI with eSentriX's; unset keeps the site's own.
export const ESENTRIX = {
  storeId: import.meta.env.VITE_ESENTRIX_STORE ?? "",
  storeName: "Betak",
  // VITE_ESENTRIX_SDK points at another onboarding service, e.g. a local one while trying eSentriX changes.
  embedSrc: `${import.meta.env.VITE_ESENTRIX_SDK ?? "https://onboarding-service-230492521256.me-west1.run.app"}/sdk/embed.js`,
  api: "https://core-backend-230492521256.me-west1.run.app",
};
