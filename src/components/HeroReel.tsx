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
const SCENE_MS = 4200;
// The curtain hangs from the lamp above the header and swings between these angles (180 is straight down).
const SWING = { right: 62, left: 298, seconds: 1.7 };
// The next scene shows from the curtain's trailing edge, this far behind its middle.
const TRAIL_ANGLE = 6;

// A cinematic header, seen as if from under a hanging lamp: each scene pushes in slowly, then a curtain swings
// across like a pendulum and the next scene appears behind it.
// onScene tells the page which scene is showing, so its text can lead to the right place.
export function HeroReel({ onScene }: { onScene: (to: SceneTarget) => void }) {
  const { t, lang } = useShop();
  const reel = useRef<HTMLDivElement>(null);
  const swings = useRef(0);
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
    // Each swing goes the other way, like a pendulum.
    const toLeft = swings.current++ % 2 === 0;
    const angle = { value: toLeft ? SWING.right : SWING.left };
    const place = () => {
      host.style.setProperty("--curtain", `${angle.value - 180}deg`);
      host.style.setProperty("--edge", `${angle.value + (toLeft ? -TRAIL_ANGLE : TRAIL_ANGLE)}deg`);
    };
    host.classList.toggle("back", !toLeft);
    place();
    setNext(index);
    gsap.to(angle, {
      value: toLeft ? SWING.left : SWING.right,
      duration: SWING.seconds,
      ease: "sine.inOut",
      onUpdate: place,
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
    <div className={`reel ${next !== null ? "swinging" : ""}`} ref={reel}>
      {SCENES.map(({ photo }, index) => (
        <img className={`reel-scene ${index === scene ? "on" : index === next ? "in" : ""}`} src={asset(photo)} alt="" loading={index === 0 ? "eager" : "lazy"} key={photo} />
      ))}
      {/* Sunlight drifting across the room, the curtain, and the lamp it hangs from. */}
      <span className="reel-sun" aria-hidden="true" />
      <span className="reel-curtain" aria-hidden="true"><i /></span>
      <span className="reel-lamp" aria-hidden="true" />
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
