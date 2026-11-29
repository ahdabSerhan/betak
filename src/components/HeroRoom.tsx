import { useState } from "react";
import { BUDGETS, buildRoom, NO_TASTE, ROOM_KEYS, roomTotal, type Piece, type RoomKey } from "../lib/designer";
import { money } from "../lib/format";
import { useShop } from "../state/ShopContext";
import { RoomScene } from "./RoomScene";

// How much the suggestions vary when the visitor asks for another room.
const VARIETY = 6;
// Rug photos all show a sofa standing on the rug, so their cut-outs carry pieces of it; the header leaves rugs out.
const roomOf = (room: RoomKey, budget: number, variety = 0) => buildRoom(room, "medium", budget, NO_TASTE, variety).filter((piece) => piece.slot.key !== "rug");
// The budgets offered for a room: its lowest, its usual and its highest.
const budgetsOf = (room: RoomKey) => [BUDGETS[room].min, BUDGETS[room].initial, BUDGETS[room].max];

// The home page header: a room that furnishes itself. Each choice beside it (which room, what budget, another
// idea) refurnishes the room at once from the store's catalog, with the price and a way to buy it all.
export function HeroRoom() {
  const { t, nameOf, addToCart, openCart, showInRoom } = useShop();
  const [room, setRoom] = useState<RoomKey>("living");
  const [budget, setBudget] = useState(BUDGETS.living.initial);
  const [pieces, setPieces] = useState<Piece[]>(() => roomOf("living", BUDGETS.living.initial));

  const furnish = (nextRoom: RoomKey, nextBudget: number, variety = 0) => {
    setRoom(nextRoom);
    setBudget(nextBudget);
    setPieces(roomOf(nextRoom, nextBudget, variety));
  };

  const addAll = () => {
    pieces.forEach((piece) => addToCart(piece.product.id, piece.quantity));
    openCart();
  };

  return (
    <section className="hero-room">
      <div className="wrap hero-room-grid">
        <div className="hero-room-side">
          <h1>{t.heroTitle}</h1>
          <p className="muted">{t.heroRoomText}</p>

          <div className="hero-room-choice" role="group" aria-label={t.heroRoomWhich}>
            {ROOM_KEYS.map((key) => (
              <button type="button" className="chip" aria-pressed={room === key} onClick={() => furnish(key, BUDGETS[key].initial)} key={key}>{t.rooms[key][0]}</button>
            ))}
          </div>
          <div className="hero-room-choice" role="group" aria-label={t.budget}>
            {budgetsOf(room).map((amount) => (
              <button type="button" className="chip" aria-pressed={budget === amount} onClick={() => furnish(room, amount)} key={amount}>{t.upTo} {money(amount)}</button>
            ))}
          </div>

          {/* What is in the room now, so the price is never a surprise. */}
          <ul className="hero-room-list" aria-live="polite">
            {pieces.map((piece) => (
              <li key={piece.slot.key}><span>{nameOf(piece.product)}{piece.quantity > 1 && ` ×${piece.quantity}`}</span><b className="price">{money(piece.product.price * piece.quantity)}</b></li>
            ))}
          </ul>

          <div className="hero-room-actions">
            <button type="button" className="btn gold" onClick={addAll}>{t.agentAddAll} · {money(roomTotal(pieces))}</button>
            <button type="button" className="btn ghost" onClick={() => furnish(room, budget, VARIETY)}>✦ {t.heroRoomAnother}</button>
            <button type="button" className="btn ghost" onClick={() => showInRoom(pieces)}>{t.heroRoomOpen}</button>
          </div>
        </div>

        {/* Swapping a piece is done in the full designer; removing one works here. */}
        <RoomScene pieces={pieces} wheel={false} onSwap={() => showInRoom(pieces)} onRemove={(index) => setPieces(pieces.filter((_, at) => at !== index))} />
      </div>
    </section>
  );
}
