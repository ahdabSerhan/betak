import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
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
const SCENE_MS = 3800;
// The curtain hangs from the lamp above the header and swings between these angles (180 is straight down).
const SWING = { right: 78, left: 282, seconds: 1.5 };
// Half the curtain's width as an angle: the next scene shows from the curtain's trailing edge.
const CURTAIN_HALF_ANGLE = 9;

// A cinematic header: each scene zooms in slowly, then a curtain swings across like a pendulum and uncovers the next one.
export function HeroReel() {
  const { t, lang } = useShop();
  const reel = useRef<HTMLDivElement>(null);
  const swings = useRef(0);
  const [scene, setScene] = useState(0);
  // The scene the curtain is uncovering, or null between swings.
  const [next, setNext] = useState<number | null>(null);
  // The reel plays by itself unless the visitor asked for less motion or paused it.
  const [playing, setPlaying] = useState(() => !calm());

  const show = useCallback((index: number) => {
    const host = reel.current;
    if (!host || index === scene || next !== null) return;
    // With less motion the scene simply changes.
    if (calm()) return setScene(index);
    // Each swing goes the other way, like a pendulum.
    const toLeft = swings.current++ % 2 === 0;
    const angle = { value: toLeft ? SWING.right : SWING.left };
    host.classList.toggle("back", !toLeft);
    setNext(index);
    gsap.to(angle, {
      value: toLeft ? SWING.left : SWING.right,
      duration: SWING.seconds,
      ease: "sine.inOut",
      onUpdate: () => {
        host.style.setProperty("--curtain", `${angle.value - 180}deg`);
        host.style.setProperty("--edge", `${angle.value + (toLeft ? -CURTAIN_HALF_ANGLE : CURTAIN_HALF_ANGLE)}deg`);
      },
      onComplete: () => {
        setScene(index);
        setNext(null);
      },
    });
  }, [scene, next]);

  useEffect(() => {
    if (!playing || next !== null) return;
    // A hidden tab waits, so the visitor returns to the scene they left.
    const timer = window.setTimeout(() => !document.hidden && show((scene + 1) % SCENES.length), SCENE_MS);
    return () => window.clearTimeout(timer);
  }, [playing, scene, next, show]);

  const nameOf = (to: CategoryId | "designer") => (to === "designer" ? t.tryDesigner : CATEGORIES.find((item) => item.id === to)![lang]);
  const current = SCENES[next ?? scene];

  return (
    <div className={`reel ${next !== null ? "swinging" : ""}`} ref={reel}>
      {SCENES.map(({ photo }, index) => (
        <img className={`reel-scene ${index === scene ? "on" : index === next ? "in" : ""}`} src={asset(photo)} alt="" loading={index === 0 ? "eager" : "lazy"} key={photo} />
      ))}
      <span className="reel-curtain" aria-hidden="true" />
      <span className="reel-lamp" aria-hidden="true" />
      <div className="reel-bar">
        <a className="reel-link" href={href(current.to)}>{nameOf(current.to)} {lang === "he" ? "←" : "→"}</a>
        <div className="reel-dots" role="group" aria-label={t.collections}>
          {SCENES.map(({ to }, index) => (
            <button type="button" aria-pressed={index === (next ?? scene)} aria-label={nameOf(to)} onClick={() => show(index)} key={to} />
          ))}
        </div>
        <button type="button" className="reel-pause" aria-label={playing ? t.reelPause : t.reelPlay} onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
      </div>
    </div>
  );
}
