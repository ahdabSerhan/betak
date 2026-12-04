import { keepWheel } from "../lib/motion";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { cutoutOf } from "../data/cutouts";
import type { Piece, SlotKey } from "../lib/designer";
import { money, quantitySuffix } from "../lib/format";
import { useShop } from "../state/ShopContext";

type Spot = "main" | "left" | "right" | "front" | "far-left" | "far-right" | "rug" | "solo";

// How a piece was moved and resized by the visitor. x / y are fractions of the room's width and height.
interface Placement {
  x: number;
  y: number;
  zoom: number;
  // Degrees, clockwise.
  turn: number;
  // Mirrored left to right, e.g. to move a corner sofa's chaise to the other side.
  flipped: boolean;
}

interface Point {
  x: number;
  y: number;
}

// One hand gesture on a piece: one pointer moves (or turns) it, two pointers pinch and twist it.
interface Gesture {
  id: number;
  mode: "move" | "turn";
  pointers: Map<number, Point>;
  from: Placement;
  start: Point;
  centre: Point;
  // How far the piece may travel, so its centre stays inside the room.
  reach: { minX: number; maxX: number; minY: number; maxY: number };
  // Distance and angle between the two fingers when the pinch began.
  span: number;
  angle: number;
  moved: boolean;
}

// Where each kind of furniture likes to stand in the room.
const PREFERRED: Record<SlotKey, Spot> = {
  sofa: "main", bed: "main", table: "main",
  tables: "right", sideboard: "right", mattress: "right",
  armchair: "left", chairs: "left",
  ottoman: "front", rug: "rug",
};
const SPARE: Spot[] = ["left", "right", "front", "far-left", "far-right"];
const UNMOVED: Placement = { x: 0, y: 0, zoom: 1, turn: 0, flipped: false };
// A press that moves less than this many pixels is a click (select), not a drag.
const CLICK_SLOP = 6;
const ZOOM = { min: 0.4, max: 2.6, step: 0.08 };
// The arrow keys nudge a selected piece by this share of the room; with Shift by the larger one.
const NUDGE = { fine: 0.004, coarse: 0.03 };
const TURN_STEP = 5;
const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
const WHEEL = { zoom: 0.0015, turn: 0.15 };
// Pieces dragged toward the viewer grow a little, as they would in a real room.
const DEPTH_GROWTH = 0.9;
// A piece pushed to the back wall never shrinks below this.
const MIN_DEPTH_SCALE = 0.55;
const RIGHT_BUTTON = 2;
// How wide a piece standing alone on the visitor's photo is, as a share of the photo: a sofa fills the middle, a stool doesn't.
const SOLO_WIDTH: Record<SlotKey, number> = {
  sofa: 48, bed: 50, table: 40, sideboard: 40, mattress: 42,
  armchair: 26, chairs: 30, tables: 22, ottoman: 20, rug: 62,
};
// The piece is lit like the photo: its brightness follows the room's, within these bounds, and a warm room tints it.
const LIGHT = { base: 0.55, gain: 0.55, min: 0.75, max: 1.05 };
const WARMTH = { gain: 0.6, max: 0.18 };
// The photo is averaged at this size: enough for its overall light, quick to read.
const SAMPLE = 24;

interface Tone {
  light: number;
  warm: number;
}

// The overall light and warmth of the visitor's photo, so the furniture placed on it does not look pasted on.
function useTone(photo: string | null | undefined): Tone | null {
  const [tone, setTone] = useState<Tone | null>(null);
  useEffect(() => {
    setTone(null);
    if (!photo) return;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SAMPLE;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
      const pixels = context.getImageData(0, 0, SAMPLE, SAMPLE).data;
      let red = 0, green = 0, blue = 0;
      for (let at = 0; at < pixels.length; at += 4) {
        red += pixels[at];
        green += pixels[at + 1];
        blue += pixels[at + 2];
      }
      const count = pixels.length / 4;
      const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / count / 255;
      setTone({
        light: clamp(LIGHT.base + LIGHT.gain * luminance, LIGHT.min, LIGHT.max),
        warm: clamp(((red - blue) / count / 255) * WARMTH.gain, 0, WARMTH.max),
      });
    };
    image.src = photo;
  }, [photo]);
  return tone;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const degrees = (radians: number) => (radians * 180) / Math.PI;
const between = (a: Point, b: Point) => ({ span: Math.hypot(b.x - a.x, b.y - a.y), angle: degrees(Math.atan2(b.y - a.y, b.x - a.x)) });

// Gives every piece its own spot: the preferred one, or the next free one.
function arrange(pieces: Piece[]): Spot[] {
  const taken = new Set<Spot>();
  return pieces.map((piece) => {
    const wanted = PREFERRED[piece.slot.key];
    const spot = taken.has(wanted) ? SPARE.find((spare) => !taken.has(spare)) ?? wanted : wanted;
    taken.add(spot);
    return spot;
  });
}

interface RoomSceneProps {
  pieces: Piece[];
  // The visitor's own room photo; without it a drawn room is shown.
  photo?: string | null;
  // The products to show; the others keep their place in the room but are left out of the picture.
  shown?: ReadonlySet<number>;
  onSwap: (index: number) => void;
  // Shows the product's real photo; the button is left out when not given.
  onView?: (index: number) => void;
  onRemove: (index: number) => void;
  // In the home page header the wheel is left to scroll the page.
  wheel?: boolean;
}

// An empty room with the chosen furniture in it.
// Mouse: drag to move, wheel to zoom, Shift + wheel or right-drag to turn.
// Touch: drag to move, pinch to zoom, twist two fingers to turn.
export function RoomScene({ pieces, photo, shown, onSwap, onView, onRemove, wheel = true }: RoomSceneProps) {
  const { t, nameOf } = useShop();
  const scene = useRef<HTMLDivElement>(null);
  const [placements, setPlacements] = useState<Record<number, Placement>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const spots = arrange(pieces);
  const tone = useTone(photo);
  const visible = shown ? pieces.filter((piece) => shown.has(piece.product.id)).length : pieces.length;
  // One piece on the visitor's photo stands front and centre, sized for what it is.
  const alone = Boolean(photo) && visible === 1;

  const placementOf = (id: number) => placements[id] ?? UNMOVED;
  const update = (id: number, change: Partial<Placement> | ((current: Placement) => Partial<Placement>)) =>
    setPlacements((all) => {
      const current = all[id] ?? UNMOVED;
      return { ...all, [id]: { ...current, ...(typeof change === "function" ? change(current) : change) } };
    });

  // Restarts the gesture's reference points, e.g. when a second finger lands or one lifts.
  const rebase = (current: Gesture, from: Placement) => {
    const [first, second] = [...current.pointers.values()];
    current.from = from;
    current.start = first;
    if (second) Object.assign(current, between(first, second));
  };

  const onPiecePointerDown = (event: PointerEvent<HTMLDivElement>, id: number) => {
    if (gesture.current) return;
    if (!scene.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const room = scene.current.getBoundingClientRect();
    const from = placementOf(id);
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    gesture.current = {
      id, from, centre, start: { x: event.clientX, y: event.clientY }, span: 0, angle: 0, moved: false,
      mode: event.button === RIGHT_BUTTON || event.altKey ? "turn" : "move",
      pointers: new Map(),
      reach: {
        minX: from.x - (centre.x - room.left) / room.width, maxX: from.x + (room.right - centre.x) / room.width,
        minY: from.y - (centre.y - room.top) / room.height, maxY: from.y + (room.bottom - centre.y) / room.height,
      },
    };
  };

  // Every pointer that lands in the room while a piece is held joins that piece's gesture.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current) {
      if (event.target === event.currentTarget) setSelected(null);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    rebase(current, placementOf(current.id));
    if (current.pointers.size > 1) current.moved = true;
    setBusy(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current?.pointers.has(event.pointerId) || !scene.current) return;
    current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [first, second] = [...current.pointers.values()];

    if (second) {
      // Two fingers: their distance zooms the piece, their angle turns it.
      const now = between(first, second);
      update(current.id, { zoom: clamp((current.from.zoom * now.span) / current.span, ZOOM.min, ZOOM.max), turn: current.from.turn + now.angle - current.angle });
      return;
    }
    const deltaX = first.x - current.start.x;
    const deltaY = first.y - current.start.y;
    if (!current.moved && Math.hypot(deltaX, deltaY) < CLICK_SLOP) return;
    current.moved = true;
    if (current.mode === "turn") {
      const before = degrees(Math.atan2(current.start.y - current.centre.y, current.start.x - current.centre.x));
      const after = degrees(Math.atan2(first.y - current.centre.y, first.x - current.centre.x));
      update(current.id, { turn: current.from.turn + after - before });
      return;
    }
    const { width, height } = scene.current.getBoundingClientRect();
    const { reach } = current;
    update(current.id, { x: clamp(current.from.x + deltaX / width, reach.minX, reach.maxX), y: clamp(current.from.y + deltaY / height, reach.minY, reach.maxY) });
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current?.pointers.delete(event.pointerId)) return;
    if (current.pointers.size > 0) return rebase(current, placementOf(current.id));
    // A press without movement selects the piece and shows its tools.
    if (!current.moved) setSelected(selected === current.id ? null : current.id);
    gesture.current = null;
    setBusy(false);
  };

  // The wheel zooms the piece under the pointer; with Shift it turns it. Needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    if (!wheel) return;
    const room = scene.current!;
    const onWheel = (event: WheelEvent) => {
      const piece = (event.target as Element).closest<HTMLElement>("[data-piece]");
      if (!piece) return;
      keepWheel(event);
      const id = Number(piece.dataset.piece);
      const amount = event.deltaY || event.deltaX;
      if (event.shiftKey) update(id, (current) => ({ turn: current.turn + amount * WHEEL.turn }));
      else update(id, (current) => ({ zoom: clamp(current.zoom - amount * WHEEL.zoom, ZOOM.min, ZOOM.max) }));
    };
    room.addEventListener("wheel", onWheel, { passive: false });
    return () => room.removeEventListener("wheel", onWheel);
  }, [wheel]);

  const zoom = (id: number, direction: 1 | -1) => update(id, (current) => ({ zoom: clamp(current.zoom + direction * ZOOM.step, ZOOM.min, ZOOM.max) }));
  const turn = (id: number, direction: 1 | -1) => update(id, (current) => ({ turn: current.turn + direction * TURN_STEP }));
  const reset = (id: number) => setPlacements(({ [id]: _, ...rest }) => rest);

  // Keyboard fine-tuning of the selected piece: arrows move it, + / - resize it, [ / ] turn it.
  const onPieceKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: number) => {
    if (event.key === "Enter") return setSelected(id);
    const arrow = ARROWS[event.key];
    const step = event.shiftKey ? NUDGE.coarse : NUDGE.fine;
    if (arrow) update(id, (current) => ({ x: clamp(current.x + arrow.x * step, -1, 1), y: clamp(current.y + arrow.y * step, -1, 1) }));
    else if (event.key === "+" || event.key === "=") zoom(id, 1);
    else if (event.key === "-") zoom(id, -1);
    else if (event.key === "]") turn(id, 1);
    else if (event.key === "[") turn(id, -1);
    else return;
    event.preventDefault();
    setSelected(id);
  };

  return (
    <div className={`scene ${busy ? "busy" : ""} ${photo ? "own" : ""}`} ref={scene}
      style={tone ? ({ "--photo-light": tone.light, "--photo-warm": tone.warm } as CSSProperties) : undefined} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onContextMenu={(event) => event.preventDefault()}>
      {photo ? <img className="scene-photo" src={photo} alt="" draggable={false} /> : (
        <>
          <div className="scene-window" />
          <div className="scene-curtain" />
          <div className="scene-floor" />
          <div className="scene-light" />
        </>
      )}
      {pieces.map((piece, index) => {
        const id = piece.product.id;
        if (shown && !shown.has(id)) return null;
        const spot: Spot = alone ? "solo" : spots[index];
        const cutout = cutoutOf(piece.product);
        const placement = placementOf(id);
        const kind = cutout ? "" : piece.slot.key === "rug" ? "flat" : "framed";
        const style = {
          "--dx": placement.x * 100, "--dy": placement.y * 100, // On the visitor's own photo the depth is unknown, so only the visitor's zoom sets the size.
          "--grow": (photo ? 1 : Math.max(MIN_DEPTH_SCALE, 1 + placement.y * DEPTH_GROWTH)) * placement.zoom,
          "--turn": `${placement.turn}deg`, "--flip": placement.flipped ? -1 : 1, animationDelay: `${index * 140}ms`,
          "--solo-width": `${SOLO_WIDTH[piece.slot.key]}%`,
        } as CSSProperties;
        return (
          <div className={`scene-piece at-${spot} ${kind} ${piece.slot.key === "rug" ? "rug-piece" : ""} ${selected === id ? "selected" : ""}`} style={style} data-piece={id} role="button" tabIndex={0} aria-label={nameOf(piece.product)}
            onPointerDown={(event) => onPiecePointerDown(event, id)} onKeyDown={(event) => onPieceKeyDown(event, id)} key={`${piece.slot.key}-${id}`}>
            <img src={cutout ?? piece.product.image} alt="" draggable={false} />
            <span className="scene-tag">
              <b>{nameOf(piece.product)}{quantitySuffix(piece.quantity)}</b>
              <span className="price">{money(piece.product.price * piece.quantity)}</span>
            </span>
            {selected === id && (
              // The tools must not start a drag of the piece under them.
              <span className="scene-tools" onPointerDown={(event) => event.stopPropagation()}>
                <button onClick={() => zoom(id, -1)} aria-label={t.zoomOut}>−</button>
                <button onClick={() => zoom(id, 1)} aria-label={t.zoomIn}>+</button>
                <button onClick={() => turn(id, -1)} aria-label={t.rotateBack}>⟲</button>
                <button onClick={() => turn(id, 1)} aria-label={t.rotate}>⟳</button>
                <button onClick={() => update(id, { flipped: !placement.flipped })}>{t.flip}</button>
                <button onClick={() => reset(id)}>{t.resetPlace}</button>
                {onView && <button onClick={() => onView(index)}>📷 {t.realPhoto}</button>}
                <button onClick={() => onSwap(index)}>{t.swap}</button>
                <button className="danger" onClick={() => { setSelected(null); onRemove(index); }}>{t.remove}</button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
