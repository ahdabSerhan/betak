import { lazy, Suspense, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { CategoryBento } from "../components/CategoryBento";
import { HeroReel, type SceneTarget } from "../components/HeroReel";
import { Dialog } from "../components/Dialog";
import { DesignerPrompt } from "../components/DesignerPrompt";
import { ProductCard } from "../components/ProductCard";
import { Reveal } from "../components/Reveal";
import AnimatedContent from "../components/bits/AnimatedContent";
import Magnet from "../components/bits/Magnet";
import SplitText from "../components/bits/SplitText";
import { CATEGORIES, PRODUCTS } from "../data/catalog";
import { useShop } from "../state/ShopContext";
import { asset } from "../lib/asset";
import { calm, smallScreen } from "../lib/motion";
import { href } from "../lib/routes";

const FEATURED = PRODUCTS.filter((product) => product.featured);

// three.js is heavy, so the showroom loads only when the visitor enters it.
const Showroom = lazy(() => import("../showroom/Showroom"));

export function Home() {
  const { t, lang } = useShop();
  // Where the scene now showing in the header leads.
  const [sceneTo, setSceneTo] = useState<SceneTarget>("sofas");
  const sceneName = sceneTo === "designer" ? t.tryDesigner : CATEGORIES.find((item) => item.id === sceneTo)![lang];
  // The list is doubled so the marquee can loop without a gap.
  const marquee = [...t.values, ...t.values, ...t.values, ...t.values];
  const hero = useRef<HTMLElement>(null);
  // The 3D showroom opens over the page, so it has the whole screen and the page keeps its place.
  const [touring, setTouring] = useState(false);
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
      {touring && (
        <Dialog label={t.showroomLabel} onClose={() => setTouring(false)}>
          <div className="showroom tour-room"><Suspense fallback={null}><Showroom /></Suspense></div>
        </Dialog>
      )}
      <section className="showroom hero" ref={hero}>
        <HeroReel onScene={setSceneTo} />
        <div className="showroom-copy">
          <SplitText tag="h1" text={t.heroTitle} splitType="words" effect="blur" trigger="load" delay={70} duration={1} textAlign="start" />
          <p>{t.heroText}</p>
          <div className="hero-actions">
            {/* The first button follows the scene on screen. */}
            <a className="btn gold" href={href(sceneTo)} key={sceneTo}>{sceneName} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span></a>
            <button type="button" className="btn light" onClick={() => setTouring(true)}>✦ {t.showroomLabel}</button>
          </div>
        </div>
        <div className="showroom-prompt"><DesignerPrompt /></div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {marquee.map(([title], index) => <span key={index}>{title} ✦</span>)}
        </div>
      </div>

      <section className="block wrap">
        <AnimatedContent className="section-head" distance={30} duration={0.7}><h2>{t.collections}</h2></AnimatedContent>
        <Reveal><CategoryBento /></Reveal>
      </section>

      <section className="block wrap flush-top">
        <div className="showroom tour">
          <img className="showroom-still" src={asset("img/hero1.webp")} alt="" loading="lazy" />
          <div className="tour-invite">
            <span className="eyebrow">✦ {t.showroomLabel}</span>
            <p>{t.showroomHint}</p>
            <button type="button" className="btn gold" onClick={() => setTouring(true)}>{t.showroomEnter}</button>
          </div>
        </div>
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
