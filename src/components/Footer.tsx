import { CATEGORIES } from "../data/catalog";
import { STORE } from "../data/store";
import { phoneLink, whatsappLink } from "../lib/format";
import { useShop } from "../state/ShopContext";
import { href } from "../lib/routes";

export function Footer() {
  const { t, lang } = useShop();

  return (
    <footer className="site">
      <div className="wrap">
        <div className="foot">
          <div>
            <h3>Betak</h3>
            <p>{t.footTag}</p>
          </div>
          <div>
            <h3>{t.footCollections}</h3>
            <ul>
              {CATEGORIES.map((category) => (
                <li key={category.id}><a href={href(category.id)}>{category[lang]}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{t.footInfo}</h3>
            <ul>
              <li><a href={href("about")}>{t.about}</a></li>
              <li><a href={href("contact")}>{t.contact}</a></li>
              <li><a href={href("designer")}>{t.designer}</a></li>
              <li><a href={href("terms")}>{t.terms}</a></li>
              <li><a href={href("shipping")}>{t.shipping}</a></li>
              <li><a href={href("privacy")}>{t.privacy}</a></li>
              <li><a href={href("accessibility")}>{t.accessibility}</a></li>
            </ul>
          </div>
          <div>
            <h3>{t.contact}</h3>
            <ul>
              <li><a href={phoneLink} dir="ltr">{STORE.phone}</a></li>
              <li><a href={whatsappLink()} target="_blank" rel="noopener">{t.whatsapp}</a></li>
              <li><a href={`mailto:${STORE.email}`}>{STORE.email}</a></li>
              <li>{t.pobox}</li>
              <li className="foot-social">
                {/* Instagram and Facebook as clear buttons with their icons. */}
                <a href={STORE.instagram} target="_blank" rel="noopener">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 2c-2.7 0-3 0-4.1.1-1 0-1.8.2-2.4.5a5 5 0 0 0-2.9 2.9c-.3.6-.4 1.4-.5 2.4C2 9 2 9.3 2 12s0 3 .1 4.1c0 1 .2 1.8.5 2.4a5 5 0 0 0 2.9 2.9c.6.3 1.4.4 2.4.5H12c2.7 0 3 0 4.1-.1 1 0 1.8-.2 2.4-.5a5 5 0 0 0 2.9-2.9c.3-.6.4-1.4.5-2.4V12c0-2.7 0-3-.1-4.1 0-1-.2-1.8-.5-2.4a5 5 0 0 0-2.9-2.9c-.6-.3-1.4-.4-2.4-.5H12Zm0 1.8h4c1 .1 1.4.2 1.8.3.4.2.8.4 1.1.7.3.3.6.7.7 1.1.1.4.3.8.3 1.8v8.6c-.1 1-.2 1.4-.3 1.8-.2.4-.4.8-.7 1.1-.3.3-.7.6-1.1.7-.4.1-.8.3-1.8.3H7.9c-1-.1-1.4-.2-1.8-.3a3 3 0 0 1-1.1-.7 3 3 0 0 1-.7-1.1c-.1-.4-.3-.8-.3-1.8V7.9c.1-1 .2-1.4.3-1.8.2-.4.4-.8.7-1.1.3-.3.7-.6 1.1-.7.4-.1.8-.3 1.8-.3H12Z" /></svg>
                  Instagram
                </a>
                <a href={STORE.facebook} target="_blank" rel="noopener">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z" /></svg>
                  Facebook
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="legal">{t.rights}</div>
      </div>
    </footer>
  );
}
