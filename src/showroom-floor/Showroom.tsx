import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { type Product } from "../data/catalog";
import { navigate } from "../hooks/useRoute";
import { money } from "../lib/format";
import { productRoute } from "../lib/routes";
import { useShop } from "../state/ShopContext";
import { buildFloorShowroom, ZONES } from "./scene";

const EYE_HEIGHT = 1.75;
// Where the camera stands and looks while touring a room.
const TOUR = { z: 5.6, lookY: 1.1, lookZ: -3 };
// How close the camera comes to a chosen product.
const CLOSE = { back: 4.4, height: 1.5, lookY: 0.75 };
const GLIDE_SPEED = 1.8;
const AUTO_TOUR_MS = 9000;
// Dragging empty space looks around the room.
const LOOK = { speed: 0.012, x: 6 };
// A press that moves less than this many pixels is a click, not a drag.
const CLICK_SLOP = 5;

// What the visitor is dragging: a product on the floor, or the view itself.
interface Drag {
  piece: THREE.Object3D | null;
  // Where on the floor the product was grabbed, relative to its own position.
  grip: THREE.Vector3;
  x: number;
  moved: boolean;
}

interface Hover {
  product: Product;
  x: number;
  y: number;
}

// The 3D showroom with real product photos standing on the floor. Visitors drag them around the room,
// and a click on one brings the camera close and shows its price and add to cart.
export default function Showroom() {
  const { t, nameOf, addToCart, openCart } = useShop();
  const mount = useRef<HTMLDivElement>(null);
  // What the render loop reads; kept in a ref so the scene is built only once.
  const view = useRef<{ zone: number; chosen: THREE.Object3D | null }>({ zone: 0, chosen: null });
  const touched = useRef(false);
  const choose = useRef<(piece: THREE.Object3D | null) => void>(() => {});
  const [zone, setZone] = useState(0);
  const [chosen, setChosen] = useState<Product | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [failed, setFailed] = useState(false);

  const goTo = (index: number, byVisitor = true) => {
    const next = (index + ZONES.length) % ZONES.length;
    view.current.zone = next;
    touched.current ||= byVisitor;
    if (byVisitor) choose.current(null);
    setZone(next);
  };

  const addAndShowCart = (product: Product) => {
    addToCart(product.id);
    openCart();
  };

  useEffect(() => {
    const host = mount.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      // No WebGL: the still photo behind the canvas stays as the header.
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);

    const showroom = buildFloorShowroom();
    const photos = showroom.pieces.map((piece) => piece.userData.photo as THREE.Mesh);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80);
    camera.position.set(-3, EYE_HEIGHT, TOUR.z);
    const lookAt = new THREE.Vector3(0, TOUR.lookY, TOUR.lookZ);
    const goal = { position: new THREE.Vector3(), lookAt: new THREE.Vector3() };
    const pointer = new THREE.Vector2();
    const gaze = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-still");
    // A gold ring on the floor marks the chosen product.
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: 0xd9a441, transparent: true, opacity: 0.9, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    showroom.scene.add(ring);
    let drag: Drag | null = null;
    let lookX = 0;
    let visible = true;
    let frame = 0;
    let last = performance.now();

    choose.current = (piece) => {
      view.current.chosen = piece;
      if (piece) touched.current = true;
      setChosen(piece ? (piece.userData.product as Product) : null);
    };

    const resize = () => {
      const { clientWidth, clientHeight } = host;
      renderer.setSize(clientWidth, clientHeight);
      camera.aspect = clientWidth / clientHeight;
      // Narrow screens need a wider lens to keep the room in view.
      camera.fov = camera.aspect < 1 ? 78 : 58;
      camera.updateProjectionMatrix();
    };

    // The product under the pointer, if any.
    const pieceAt = (event: MouseEvent) => {
      const box = host.getBoundingClientRect();
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return { box, piece: raycaster.intersectObjects(photos)[0]?.object.parent ?? null };
    };

    // Where the pointer's ray meets the floor, in the product's own room.
    const floorPoint = (piece: THREE.Object3D) => {
      const point = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
      return point && piece.parent!.worldToLocal(point);
    };

    const onPointerDown = (event: PointerEvent) => {
      const { piece } = pieceAt(event);
      const grip = (piece && floorPoint(piece)?.sub(piece.position)) || new THREE.Vector3();
      drag = { piece, grip, x: event.clientX, moved: false };
      host.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      const { box, piece } = pieceAt(event);
      if (!drag) {
        gaze.copy(pointer);
        host.style.cursor = piece ? "grab" : "";
        setHover(piece ? { product: piece.userData.product, x: event.clientX - box.left, y: event.clientY - box.top } : null);
        return;
      }
      const distance = event.clientX - drag.x;
      if (!drag.moved && Math.abs(distance) < CLICK_SLOP) return;
      drag.moved = touched.current = true;
      setHover(null);
      if (drag.piece) {
        // The product follows the pointer across the floor and stays inside its room.
        const point = floorPoint(drag.piece)?.sub(drag.grip);
        if (point) drag.piece.position.set(THREE.MathUtils.clamp(point.x, -showroom.floor.x, showroom.floor.x), 0, THREE.MathUtils.clamp(point.z, showroom.floor.back, showroom.floor.front));
      } else {
        lookX = THREE.MathUtils.clamp(lookX - distance * LOOK.speed, -LOOK.x, LOOK.x);
        drag.x = event.clientX;
      }
    };

    // A click on a product chooses it; a click on empty floor lets go.
    const onPointerUp = () => {
      const held = drag;
      drag = null;
      if (held && !held.moved) choose.current(held.piece);
    };

    const setGoal = (now: number) => {
      const { zone: zoneIndex, chosen: piece } = view.current;
      if (piece) {
        const place = piece.getWorldPosition(new THREE.Vector3());
        goal.position.set(place.x, CLOSE.height, place.z + CLOSE.back);
        goal.lookAt.set(place.x, CLOSE.lookY, place.z);
        return;
      }
      const centre = showroom.zoneCentre(zoneIndex);
      const sway = calm ? 0 : Math.sin(now / 2600) * 0.12;
      goal.position.set(centre + gaze.x * 1.2 + sway + lookX * 0.5, EYE_HEIGHT + gaze.y * 0.25, TOUR.z);
      goal.lookAt.set(centre + gaze.x * 2.4 + lookX, TOUR.lookY + gaze.y * 0.5, TOUR.lookZ);
    };

    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (!visible) return;
      const delta = Math.min((now - last) / 1000, 0.1);
      last = now;

      setGoal(now);
      const ease = calm ? 1 : 1 - Math.exp(-delta * GLIDE_SPEED);
      camera.position.lerp(goal.position, ease);
      lookAt.lerp(goal.lookAt, ease);
      camera.lookAt(lookAt);

      // Every photo turns to face the camera, so it never looks flat from the side.
      const place = new THREE.Vector3();
      for (const piece of showroom.pieces) {
        piece.getWorldPosition(place);
        (piece.userData.photo as THREE.Mesh).rotation.y = Math.atan2(camera.position.x - place.x, camera.position.z - place.z);
      }
      const marked = view.current.chosen;
      ring.visible = Boolean(marked);
      if (marked) ring.position.copy(marked.getWorldPosition(place)).setY(0.03);
      renderer.render(showroom.scene, camera);
    };

    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    const sizer = new ResizeObserver(resize);
    watcher.observe(host);
    sizer.observe(host);
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointercancel", () => { drag = null; });
    host.addEventListener("pointerleave", () => setHover(null));
    resize();
    frame = requestAnimationFrame(render);

    // Until the visitor takes over, the tour walks on to the next room by itself.
    const tour = calm ? 0 : window.setInterval(() => {
      if (!touched.current && visible) goTo(view.current.zone + 1, false);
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
  }, []);

  if (failed) return null;

  return (
    <>
      <div className="showroom-canvas floor-canvas" ref={mount} />
      {hover && !chosen && (
        <div className="showroom-tip" style={{ left: hover.x, top: hover.y }}>
          <b>{nameOf(hover.product)}</b>
          <span className="price">{money(hover.product.price)}</span>
        </div>
      )}
      {chosen ? (
        <div className="showroom-focus">
          <div>
            <b>{nameOf(chosen)}</b>
            <span className="price">{money(chosen.price)}</span>
          </div>
          <button className="btn gold small" onClick={() => addAndShowCart(chosen)}>{t.add}</button>
          <button className="btn small" onClick={() => navigate(productRoute(chosen))}>{t.viewProduct}</button>
          <button className="btn ghost small" onClick={() => choose.current(null)}>{t.showroomBack}</button>
        </div>
      ) : (
        <nav className="showroom-nav" aria-label={t.showroomNav}>
          <button className="round" onClick={() => goTo(zone - 1)} aria-label={t.showroomPrev}>‹</button>
          {ZONES.map((item, index) => (
            <button className="chip dark" aria-pressed={zone === index} onClick={() => goTo(index)} key={item.key}>{t.rooms[item.key][0]}</button>
          ))}
          <button className="round" onClick={() => goTo(zone + 1)} aria-label={t.showroomNext}>›</button>
        </nav>
      )}
    </>
  );
}
