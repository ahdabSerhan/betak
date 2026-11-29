import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { CATEGORIES, type CategoryId } from "../data/catalog";
import { asset } from "../lib/asset";
import { calm } from "../lib/motion";
import { useShop } from "../state/ShopContext";

export type SceneTarget = CategoryId | "designer";

// The scenes of the home page header: real photos of the store's rooms, each leading to a collection or to the room designer.
const SCENES: { photo: string; to: SceneTarget }[] = [
  { photo: "img/hero1.webp", to: "sofas" },
  { photo: "img/banner_beds.webp", to: "beds" },
  { photo: "img/hero2.webp", to: "designer" },
  { photo: "img/banner_sideboards.webp", to: "sideboards" },
];
const SCENE_MS = 5200;
const WIPE_SECONDS = 1.3;
// The wipe's edge travels from before the frame to past it, so its soft band fully leaves the photo.
const WIPE = { from: -20, to: 125 };

// A cinematic header: each scene pushes in slowly, then the next one is wiped in across it with a soft edge.
// onScene tells the page which scene is showing, so its text can lead to the right place.
export function HeroReel({ onScene }: { onScene: (to: SceneTarget) => void }) {
  const { t, lang } = useShop();
  const reel = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(0);
  // The scene being wiped in, or null between changes.
  const [next, setNext] = useState<number | null>(null);
  // The reel plays by itself unless the visitor asked for less motion or paused it.
  const [playing, setPlaying] = useState(() => !calm());

  const show = useCallback((index: number) => {
    const host = reel.current;
    if (!host || index === scene || next !== null) return;
    onScene(SCENES[index].to);
    // With less motion the scene simply changes.
    if (calm()) return setScene(index);
    const edge = { value: WIPE.from };
    host.style.setProperty("--edge", `${edge.value}%`);
    setNext(index);
    gsap.to(edge, {
      value: WIPE.to,
      duration: WIPE_SECONDS,
      ease: "power2.inOut",
      onUpdate: () => host.style.setProperty("--edge", `${edge.value}%`),
      onComplete: () => {
        setScene(index);
        setNext(null);
      },
    });
  }, [scene, next, onScene]);

  useEffect(() => {
    if (!playing || next !== null) return;
    // A hidden tab waits, so the visitor returns to the scene they left.
    const timer = window.setTimeout(() => !document.hidden && show((scene + 1) % SCENES.length), SCENE_MS);
    return () => window.clearTimeout(timer);
  }, [playing, scene, next, show]);

  const nameOf = (to: SceneTarget) => (to === "designer" ? t.tryDesigner : CATEGORIES.find((item) => item.id === to)![lang]);
  const active = next ?? scene;

  return (
    <div className="reel" ref={reel}>
      {SCENES.map(({ photo }, index) => (
        <img className={`reel-scene ${index === scene ? "on" : index === next ? "in" : ""}`} src={asset(photo)} alt="" loading={index === 0 ? "eager" : "lazy"} key={photo} />
      ))}
      <div className="reel-bar">
        <div className="reel-steps" role="group" aria-label={t.collections}>
          {SCENES.map(({ to }, index) => (
            <button type="button" className={index === active && playing ? "filling" : ""} aria-pressed={index === active} aria-label={nameOf(to)} onClick={() => show(index)} key={to}><i /></button>
          ))}
        </div>
        <button type="button" className="reel-pause" aria-label={playing ? t.reelPause : t.reelPlay} onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
      </div>
    </div>
  );
}
