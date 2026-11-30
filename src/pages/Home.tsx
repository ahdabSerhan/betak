import { lazy, Suspense, useRef } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { CategoryBento } from "../components/CategoryBento";
import { DesignerPrompt } from "../components/DesignerPrompt";
import { HeroFilm } from "../components/HeroFilm";
import { HeroBook } from "../components/HeroBook";
import { HeroMagazine } from "../components/HeroMagazine";
import { HeroRing } from "../components/HeroRing";
import { HeroRoom } from "../components/HeroRoom";
import { ProductCard } from "../components/ProductCard";
import { Reveal } from "../components/Reveal";
import AnimatedContent from "../components/bits/AnimatedContent";
import Magnet from "../components/bits/Magnet";
import SplitText from "../components/bits/SplitText";
import { PRODUCTS } from "../data/catalog";
import { useShop } from "../state/ShopContext";
import { asset } from "../lib/asset";
import { calm, smallScreen } from "../lib/motion";
import { href } from "../lib/routes";

const FEATURED = PRODUCTS.filter((product) => product.featured);

// Which header the home page shows. Change this one word to try another:
// "magazine" is an open furniture magazine on a table whose pages turn, one product a page;
// "floor" is yesterday's 3D showroom with real product photos standing on the floor, to drag and choose;
// "ring" is product photos turning in a 3D ring that the visitor spins; "film" is wide room photos that fade into each other, with a dot on each product; "catalogue" is the open book
// whose pages turn; "room" is the room that furnishes itself as the visitor chooses;
// "gallery" is the 3D gallery that glides through every collection; "showroom" is the first 3D showroom, with
// furniture to move and turn.
const HEADER: "magazine" | "floor" | "ring" | "film" | "catalogue" | "room" | "gallery" | "showroom" = "magazine";

// three.js is heavy, so the 3D headers load on their own after the page shows.
const Showroom = lazy(() => import("../showroom/Showroom"));
const ClassicShowroom = lazy(() => import("../showroom-classic/Showroom"));
const FloorShowroom = lazy(() => import("../showroom-floor/Showroom"));

export function Home() {
  const { t } = useShop();
  // The list is doubled so the marquee can loop without a gap.
  const marquee = [...t.values, ...t.values, ...t.values, ...t.values];
  const hero = useRef<HTMLElement>(null);
  // The featured cards slide in sideways on wide screens; on phones they only fade up, so swiping the row stays steady.
  const phone = smallScreen();

  // As the visitor scrolls past the header, its headline drifts up and fades out.
  useGSAP(() => {
    if (calm()) return;
    gsap.fromTo(".showroom-copy", { yPercent: 0, opacity: 1 }, {
      yPercent: -35,
      opacity: 0,
      ease: "none",
      scrollTrigger: { trigger: hero.current, start: "top top", end: "bottom 30%", scrub: true },
    });
  }, { scope: hero });

  return (
    <>
      {HEADER === "magazine" ? <HeroMagazine /> : HEADER === "floor" ? (
        <section className="showroom" ref={hero}>
          <img className="showroom-still" src={asset("img/hero1.webp")} alt="" />
          <Suspense fallback={null}><FloorShowroom /></Suspense>
          <div className="showroom-copy">
            <span className="eyebrow">✦ {t.showroomLabel}</span>
            <SplitText tag="h1" text={t.heroTitle} splitType="words" effect="blur" trigger="load" delay={70} duration={1} textAlign="start" />
            <p>{t.showroomFloorHint}</p>
          </div>
        </section>
      ) : HEADER === "ring" ? <HeroRing /> : HEADER === "film" ? <HeroFilm /> : HEADER === "room" ? <HeroRoom /> : HEADER === "showroom" ? (
        <section className="showroom" ref={hero}>
          <img className="showroom-still" src={asset("img/hero1.webp")} alt="" />
          <Suspense fallback={null}><ClassicShowroom /></Suspense>
          <div className="showroom-copy">
            <span className="eyebrow">✦ {t.showroomLabel}</span>
            <SplitText tag="h1" text={t.heroTitle} splitType="words" effect="blur" trigger="load" delay={70} duration={1} textAlign="start" />
            <p>{t.showroomClassicHint}</p>
          </div>
          <div className="showroom-prompt"><DesignerPrompt /></div>
        </section>
      ) : HEADER === "gallery" ? (
        <section className="showroom hero gallery" ref={hero}>
          <Suspense fallback={null}><Showroom /></Suspense>
          <div className="showroom-copy">
            <SplitText tag="h1" text={t.heroTitle} splitType="words" effect="blur" trigger="load" delay={70} duration={1} textAlign="start" />
            <div className="hero-actions">
              <a className="btn gold" href={href("designer")}>✦ {t.tryDesigner}</a>
            </div>
          </div>
        </section>
      ) : (
        <section className="showroom hero book-hero" ref={hero}>
          <img className="hero-table" src={asset("img/hero1.webp")} alt="" />
          <div className="showroom-copy">
            <SplitText tag="h1" text={t.heroTitle} splitType="words" effect="blur" trigger="load" delay={70} duration={1} textAlign="center" />
          </div>
          <HeroBook />
          <div className="hero-actions">
            <a className="btn gold" href={href("designer")}>✦ {t.tryDesigner}</a>
            <a className="btn light" href={href("sofas")}>{t.shopSofas}</a>
          </div>
        </section>
      )}

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {marquee.map(([title], index) => <span key={index}>{title} ✦</span>)}
        </div>
      </div>

      <section className="block wrap">
        <AnimatedContent className="section-head" distance={30} duration={0.7}><h2>{t.collections}</h2></AnimatedContent>
        <Reveal><CategoryBento /></Reveal>
      </section>

      <section className="block flush-top">
        <div className="wrap section-head">
          <h2>{t.featured}</h2>
          <a href={href("sofas")}>{t.allModels}</a>
        </div>
        <AnimatedContent className="carousel" direction={phone ? "vertical" : "horizontal"} reverse={!phone} distance={phone ? 16 : 60} duration={phone ? 0.45 : 0.8} stagger={phone ? 0.04 : 0.08}>
          {FEATURED.map((product) => <ProductCard product={product} key={product.id} />)}
        </AnimatedContent>
      </section>

      <section className="block wrap flush-top">
        <Reveal className="how">
          <div className="stack">
            <h2>{t.promoTitle}</h2>
            <p className="muted">{t.promoText}</p>
            <Magnet padding={40} magnetStrength={4}><a className="btn" href={href("designer")}>{t.tryDesigner}</a></Magnet>
          </div>
          <ol className="how-steps">
            {t.promoSteps.map((step, index) => <li key={step}><b>{index + 1}</b>{step}</li>)}
          </ol>
        </Reveal>
      </section>

      <section className="block wrap flush-top">
        <Reveal className="values">
          {t.values.map(([title, text]) => (
            <div className="value" key={title}>
              <b>{title}</b>
              <span className="muted">{text}</span>
            </div>
          ))}
        </Reveal>
      </section>
    </>
  );
}
