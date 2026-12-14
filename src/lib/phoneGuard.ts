import { STORE } from "../data/store";

// The store's number as bare digits, e.g. 0546938334.
const DIGITS = STORE.phone.replace(/\D/g, "");

// True when a piece of text or a link holds the store's number (in any spacing or dash style).
const hasNumber = (value: string | null) => !!value && value.replace(/\D/g, "").includes(DIGITS);

// Google Ads' "calls from website" tag swaps the store's number for a Google forwarding number
// (it showed visitors a wrong, US-style number). This puts the real number straight back.
export function guardStorePhone() {
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      const { target, oldValue } = change;
      if (!hasNumber(oldValue)) continue;
      // Text that held the number lost it: restore the text.
      if (change.type === "characterData" && !hasNumber(target.nodeValue)) target.nodeValue = oldValue;
      // A tel: link or label that held the number lost it: restore the attribute.
      if (change.type === "attributes" && target instanceof Element) {
        const name = change.attributeName!;
        if (!hasNumber(target.getAttribute(name))) target.setAttribute(name, oldValue!);
      }
    }
  });
  observer.observe(document.documentElement, {
    subtree: true,
    characterData: true,
    characterDataOldValue: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["href", "aria-label"],
  });
}
