import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { type Product } from "../data/catalog";
import { navigate } from "../hooks/useRoute";
import { money } from "../lib/format";
import { calm as wantsCalm } from "../lib/motion";
import { productRoute } from "../lib/routes";
import { useShop } from "../state/ShopContext";
import { buildShowroom, HALLS, PHOTO_Y, WALL_Z, type Stop } from "./scene";

const EYE_HEIGHT = 2.1;
// The stretch of wall a hall view frames: from under the plaques to above the collection's name.
const FRAME_HEIGHT = 4.1;
const FRAME_Y = 2.2;
const GLIDE_SPEED = 2.2;
const AUTO_TOUR_MS = 6000;
// The camera never backs away further than this, so photos stay large even on a narrow screen.
const MAX_DISTANCE = 10.5;
// A photo seen up close fills the view down to its plaque.
const CLOSE_UP = { height: 3.7, y: PHOTO_Y - 0.2 };
// Moving the pointer shifts the view only slightly, so the wall stays straight.
const GAZE = { x: 0.22, y: 0.1 };
// A press that moves less than this many pixels is a click, not a drag.
const CLICK_SLOP = 6;
// Dragging this far sideways walks to the next stop.
const SWIPE = 60;
// Screens narrower than they are tall see one photo at a time instead of a whole hall.
const NARROW_ASPECT = 0.9;

interface Hover {
  product: Product;
  x: number;
  y: number;
}

// What the render loop needs to know; kept in a ref so the scene is built only once.
interface View {
  stop: number;
  // The photo seen up close, as an index into the photo stops, or null in the gallery.
  focus: number | null;
  narrow: boolean;
}

// The 3D showroom: a gallery of the store's product photos. The camera glides from hall to hall and flies in to a clicked photo.
export default function Showroom() {
  const { t, lang, nameOf, addToCart, openCart } = useShop();
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ stop: 0, focus: null, narrow: false });
  const touched = useRef(false);
  const stops = useRef<{ halls: Stop[]; photos: Stop[] }>({ halls: [], photos: [] });
  const [hall, setHall] = useState(0);
  const [focused, setFocused] = useState<Product | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [failed, setFailed] = useState(false);
  const halls = useRef<HTMLDivElement>(null);

  // The chip of the hall on screen stays in view in its row.
  useEffect(() => {
    halls.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [hall]);

  // The stops the visitor walks between: whole halls on a wide screen, single photos on a narrow one.
  const walkStops = () => (view.current.narrow ? stops.current.photos : stops.current.halls);

  const goTo = (index: number, byVisitor = true) => {
    const list = walkStops();
    if (list.length === 0) return;
    view.current.stop = (index + list.length) % list.length;
    view.current.focus = null;
    touched.current ||= byVisitor;
    setFocused(null);
    setHall(list[view.current.stop].hall);
  };

  const goToHall = (index: number) => goTo(walkStops().findIndex((stop) => stop.hall === index));

  // Flies in to one photo; the product comes from the scene, so the panel always matches the wall.
  const focusOn = useRef<(photo: number) => void>(() => {});
  const stepFocus = (by: number) => {
    const count = stops.current.photos.length;
    if (view.current.focus !== null) focusOn.current((view.current.focus + by + count) % count);
  };

  useEffect(() => {
    const host = mount.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // No WebGL (old device or blocked): the still photo behind stays.
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(renderer.domElement);

    const showroom = buildShowroom(lang, nameOf, (product) => money(product.price));
    stops.current = { halls: showroom.hallStops, photos: showroom.photoStops };
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
    const lookAt = new THREE.Vector3(showroom.hallStops[0].x, PHOTO_Y, WALL_Z);
    const goal = { position: new THREE.Vector3(), lookAt: new THREE.Vector3() };
    const gaze = new THREE.Vector2();
    const pointer = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    const calm = wantsCalm();
    let hovered: THREE.Mesh | null = null;
    let press: { x: number; y: number } | null = null;
    let visible = true;
    let frame = 0;
    let last = performance.now();
    let first = true;

    focusOn.current = (photo) => {
      const stop = showroom.photoStops[photo];
      view.current.focus = photo;
      touched.current = true;
      setFocused(showroom.displays[photo].userData.product as Product);
      setHall(stop.hall);
      // Walking on from here continues from this photo's place.
      view.current.stop = view.current.narrow ? photo : stop.hall;
    };

    const resize = () => {
      const { clientWidth, clientHeight } = host;
      renderer.setSize(clientWidth, clientHeight);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      const narrow = camera.aspect < NARROW_ASPECT;
      if (narrow === view.current.narrow) return;
      // The same hall stays in view when the screen turns.
      const current = (view.current.narrow ? showroom.photoStops : showroom.hallStops)[view.current.stop]?.hall ?? 0;
      view.current.narrow = narrow;
      view.current.stop = (narrow ? showroom.photoStops : showroom.hallStops).findIndex((stop) => stop.hall === current);
    };

    // How far back the camera stands so a stretch of wall this wide (and this tall) fits the view.
    const distanceFor = (width: number, height: number) => {
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      return Math.min(MAX_DISTANCE, Math.max(width / 2 / (halfHeight * camera.aspect), height / 2 / halfHeight));
    };

    const setGoal = () => {
      const { stop, focus, narrow } = view.current;
      if (focus !== null) {
        const photo = showroom.photoStops[focus];
        goal.position.set(photo.x, CLOSE_UP.y, WALL_Z + distanceFor(photo.width, CLOSE_UP.height));
        goal.lookAt.set(photo.x, CLOSE_UP.y, WALL_Z);
        return;
      }
      const at = (narrow ? showroom.photoStops : showroom.hallStops)[stop];
      goal.position.set(at.x + gaze.x * GAZE.x, EYE_HEIGHT + gaze.y * GAZE.y, WALL_Z + distanceFor(at.width, FRAME_HEIGHT));
      goal.lookAt.set(at.x + gaze.x * GAZE.x, FRAME_Y + gaze.y * GAZE.y, WALL_Z);
    };

    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (!visible) return;
      const delta = Math.min((now - last) / 1000, 0.1);
      last = now;
      setGoal();
      // The first frame starts in place; after that the camera glides.
      const ease = calm || first ? 1 : 1 - Math.exp(-delta * GLIDE_SPEED);
      first = false;
      camera.position.lerp(goal.position, ease);
      lookAt.lerp(goal.lookAt, ease);
      camera.lookAt(lookAt);
      // The photo under the pointer steps forward.
      for (const photo of showroom.displays) {
        const scale = photo === hovered && view.current.focus === null ? 1.04 : 1;
        photo.parent!.scale.lerp(new THREE.Vector3(scale, scale, 1), 0.15);
      }
      renderer.render(showroom.scene, camera);
    };

    const photoAt = (event: MouseEvent) => {
      const box = host.getBoundingClientRect();
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return { box, hit: (raycaster.intersectObjects(showroom.displays)[0]?.object as THREE.Mesh | undefined) ?? null };
    };

    const onPointerMove = (event: PointerEvent) => {
      const { box, hit } = photoAt(event);
      gaze.copy(pointer);
      hovered = hit;
      host.style.cursor = hit ? "pointer" : "grab";
      setHover(hit && event.pointerType === "mouse" ? { product: hit.userData.product as Product, x: event.clientX - box.left, y: event.clientY - box.top } : null);
    };

    const onPointerUp = (event: PointerEvent) => {
      const start = press;
      press = null;
      if (!start) return;
      const moved = event.clientX - start.x;
      // A sideways drag walks along the gallery (or to the next photo, up close); a click opens a photo.
      if (Math.abs(moved) > SWIPE) return view.current.focus !== null ? stepFocus(moved > 0 ? -1 : 1) : goTo(view.current.stop + (moved > 0 ? -1 : 1));
      if (Math.abs(moved) > CLICK_SLOP || Math.abs(event.clientY - start.y) > CLICK_SLOP) return;
      const { hit } = photoAt(event);
      if (hit) focusOn.current(hit.userData.stop as number);
      else if (view.current.focus !== null) goTo(view.current.stop);
    };

    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    const sizer = new ResizeObserver(resize);
    watcher.observe(host);
    sizer.observe(host);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerleave", () => { hovered = null; gaze.set(0, 0); setHover(null); });
    host.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; });
    host.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointercancel", () => { press = null; });
    resize();
    frame = requestAnimationFrame(render);

    // Until the visitor takes over, the tour walks on by itself.
    const tour = calm ? 0 : window.setInterval(() => {
      if (!touched.current && visible) goTo(view.current.stop + 1, false);
    }, AUTO_TOUR_MS);

    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(tour);
      watcher.disconnect();
      sizer.disconnect();
      showroom.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // The gallery is built once; its plaques are in the language the visitor opened it in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) return null;

  const buy = (product: Product) => {
    addToCart(product.id, 1);
    openCart();
  };

  return (
    <>
      <div className="showroom-canvas" ref={mount} />
      {hover && !focused && (
        <div className="showroom-tip" style={{ left: hover.x, top: hover.y }}>
          <b>{nameOf(hover.product)}</b>
          <span className="price">{money(hover.product.price)}</span>
        </div>
      )}
      {focused ? (
        <div className="showroom-focus">
          <button className="round" onClick={() => stepFocus(lang === "he" ? 1 : -1)} aria-label={t.showroomPrevPhoto}>‹</button>
          <div>
            <b>{nameOf(focused)}</b>
            <span className="price">{money(focused.price)}</span>
          </div>
          <button className="btn gold small" onClick={() => buy(focused)}>{t.add}</button>
          <button className="btn ghost small" onClick={() => navigate(productRoute(focused))}>{t.viewProduct}</button>
          <button className="btn ghost small" onClick={() => goTo(view.current.stop)}>{t.showroomBack}</button>
          <button className="round" onClick={() => stepFocus(lang === "he" ? -1 : 1)} aria-label={t.showroomNextPhoto}>›</button>
        </div>
      ) : (
        <nav className="showroom-nav" aria-label={t.showroomNav}>
          <button className="round" onClick={() => goTo(view.current.stop + (lang === "he" ? 1 : -1))} aria-label={t.showroomPrev}>‹</button>
          <div className="showroom-halls" ref={halls}>
            {HALLS.map((item, index) => (
              <button className="chip dark" aria-pressed={hall === index} onClick={() => goToHall(index)} key={item.category.id}>{item.category[lang]}</button>
            ))}
          </div>
          <button className="round" onClick={() => goTo(view.current.stop + (lang === "he" ? -1 : 1))} aria-label={t.showroomNext}>›</button>
        </nav>
      )}
    </>
  );
}
