import { useEffect, useState } from "react";
import { CATEGORIES, type CategoryId } from "../data/catalog";
import { asset } from "../lib/asset";
import { calm } from "../lib/motion";
import { href } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// The scenes of the home page header: real photos of the store's rooms, each leading to a collection or to the room designer.
const SCENES: { photo: string; to: CategoryId | "designer" }[] = [
  { photo: "img/hero1.webp", to: "sofas" },
  { photo: "img/banner_beds.webp", to: "beds" },
  { photo: "img/hero2.webp", to: "designer" },
  { photo: "img/banner_sideboards.webp", to: "sideboards" },
];
const SCENE_MS = 5500;

// A cinematic header: each scene zooms slowly, then a curtain sweeps across and the next one appears.
export function HeroReel() {
  const { t, lang } = useShop();
  const [scene, setScene] = useState(0);
  // The reel plays by itself unless the visitor asked for less motion or paused it.
  const [playing, setPlaying] = useState(() => !calm());

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      // A hidden tab keeps its place, so the visitor returns to the scene they left.
      if (!document.hidden) setScene((current) => (current + 1) % SCENES.length);
    }, SCENE_MS);
    return () => window.clearInterval(timer);
  }, [playing]);

  const nameOf = (to: CategoryId | "designer") => (to === "designer" ? t.tryDesigner : CATEGORIES.find((item) => item.id === to)![lang]);
  const current = SCENES[scene];

  return (
    <div className="reel">
      {SCENES.map(({ photo }, index) => (
        <img className={`reel-scene ${index === scene ? "on" : ""}`} src={asset(photo)} alt="" loading={index === 0 ? "eager" : "lazy"} key={photo} />
      ))}
      {/* A new curtain for every scene, so its sweep starts again. */}
      <span className="reel-curtain" key={scene} aria-hidden="true" />
      <div className="reel-bar">
        <a className="reel-link" href={href(current.to)}>{nameOf(current.to)} {lang === "he" ? "←" : "→"}</a>
        <div className="reel-dots" role="group" aria-label={t.collections}>
          {SCENES.map(({ to }, index) => (
            <button type="button" aria-pressed={index === scene} aria-label={nameOf(to)} onClick={() => setScene(index)} key={to} />
          ))}
        </div>
        <button type="button" className="reel-pause" aria-label={playing ? t.reelPause : t.reelPlay} onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
      </div>
    </div>
  );
}
