/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Betak's store id in CommerceOS; set it to use the eSentriX agent instead of the site's own.
  readonly VITE_ESENTRIX_STORE?: string;
  // The onboarding service the eSentriX scripts load from; unset is the live one.
  readonly VITE_ESENTRIX_SDK?: string;
}
