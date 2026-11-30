import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useShop } from "../state/ShopContext";

interface PaymentDialogProps {
  url: string;
  number: number;
  onClose: () => void;
}

// The clearing company's secure payment page, in a window over the site. The card is typed inside that page,
// so this site never sees it. After paying, the page inside moves the whole tab to the thank-you page.
export function PaymentDialog({ url, number, onClose }: PaymentDialogProps) {
  const { t } = useShop();
  const c = t.checkout;
  const close = useRef<HTMLButtonElement>(null);

  // Focus moves into the window and Escape closes it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    close.current?.focus();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <>
      <div className="scrim pay-scrim" />
      <div className="modal pay-modal">
        <div className="pay-window" role="dialog" aria-modal="true" aria-label={c.payWindowTitle(number)}>
          <header>
            <b><span aria-hidden="true">🔒</span> {c.payWindowTitle(number)}</b>
            <button className="close" ref={close} onClick={onClose} aria-label={t.close}>✕</button>
          </header>
          <iframe src={url} title={c.payWindowTitle(number)} allow="payment" />
          <footer>
            <small>{c.payWindowNote} {c.payWindowLater}</small>
            {/* Some payment pages refuse to show inside another site; this opens the same page on its own. */}
            <a href={url} target="_blank" rel="noopener">{c.payWindowOpen}</a>
          </footer>
        </div>
      </div>
    </>,
    document.body,
  );
}
