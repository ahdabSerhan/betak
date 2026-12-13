import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { productById, type Product } from "../data/catalog";
import { navigate } from "../hooks/useRoute";
import { trackAddToCart } from "../lib/analytics";
import { countStep } from "../lib/visits";
import { usePersistentState } from "../hooks/usePersistentState";
import { describeDesign, designRows, isMattress, mattressSize, rulesFor, savedDesign, sizeExtra, sizeKey, sizeLabel, type Design, type SpecRow } from "../lib/custom";
import type { Piece } from "../lib/designer";
import type { RoomDimensions } from "../lib/measure";
import { askEsentrix, esentrixEnabled, loadEsentrixWidget } from "../lib/esentrix";
import { fetchOffer, OFFER_PARAM, type Offer } from "../lib/offers";
import { TEXT, type Lang, type Text } from "../i18n/text";

// What the agent learned about the room: its measurements and the budget.
export type AgentBrief = Partial<RoomDimensions> & { budget?: number };

export interface CartLine {
  product: Product;
  quantity: number;
}

interface Shop {
  lang: Lang;
  t: Text;
  nameOf: (product: Product) => string;
  toggleLang: () => void;
  cartLines: CartLine[];
  // A ready-made cart the store sent as a link; while it is open, the cart shows it instead of the visitor's own.
  offer: Offer | null;
  closeOffer: () => void;
  cartCount: number;
  cartTotal: number;
  clearCart: () => void;
  addToCart: (productId: number, quantity?: number) => void;
  saved: number[];
  isSaved: (productId: number) => boolean;
  toggleSaved: (productId: number) => void;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  agentOpen: boolean;
  // Opens the chat widget; a prompt, if given, is sent right away.
  openAgent: (prompt?: string) => void;
  closeAgent: () => void;
  agentPrompt: string | null;
  clearAgentPrompt: () => void;
  // The latest room the agent proposed, shown in the 3D designer.
  // The conversation with the assistant; the chat and the AI search both read and add to it.
  agentTurns: AgentTurn[];
  setAgentTurns: (turns: AgentTurn[]) => void;
  agentRoom: Piece[] | null;
  // The size and fabric the visitor chose for a product, and the same as one line of text (null when unchanged).
  designs: Record<number, Design>;
  setDesign: (productId: number, design: Design | null) => void;
  designNote: (product: Product) => string | null;
  // The same choices as labelled rows for the order (null for a product sold as it is).
  designSpecs: (product: Product) => SpecRow[] | null;
  // True for a product with a fabric choice whose fabric was not picked yet; it cannot be ordered so.
  needsFabric: (product: Product) => boolean;
  // The full design (with standard choices filled in), or null for a product sold as it is.
  designOf: (product: Product) => Design | null;
  // A mattress's chosen size ("160x200"); the listed size until the visitor picks another.
  mattressOf: (product: Product) => string;
  setMattress: (productId: number, size: string) => void;
  // The chosen sizes the server prices an order line with.
  sizeOf: (product: Product) => OrderSize | undefined;
  // What the chosen size adds to the listed price, and the price with it.
  extraOf: (product: Product) => number;
  priceOf: (product: Product) => number;
  // The visitor's own room photo, used as the backdrop of the designed room (kept only for this visit).
  roomPhoto: string | null;
  setRoomPhoto: (photo: string | null) => void;
  setAgentRoom: (pieces: Piece[] | null) => void;
  agentBrief: AgentBrief;
  setAgentBrief: (brief: AgentBrief) => void;
  showInRoom: (pieces: Piece[], from?: Product) => void;
  // The product page the visitor opened the room from, for the way back.
  roomFrom: Product | null;
}

export type OrderSize = { width: number; chaiseLength: number; size: string; ottoman: string; storage: string } | { mattress: string };

// One message of the conversation with the assistant.
export interface AgentTurn {
  role: "user" | "assistant";
  content: string;
  // Products the assistant suggested with this answer.
  pieces?: Piece[];
  // A page of the site the assistant pointed to.
  page?: string;
  // Follow-ups the visitor can tap, offered with the latest answer.
  suggestions?: string[];
}

const ShopContext = createContext<Shop | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = usePersistentState<Lang>("betak.lang", "he");
  const [cart, setCart] = usePersistentState<Record<number, number>>("betak.cart", {});
  const [saved, setSaved] = usePersistentState<number[]>("betak.saved", []);
  const [designs, setDesigns] = usePersistentState<Record<number, Design>>("betak.designs", {});
  const [mattresses, setMattresses] = usePersistentState<Record<number, string>>("betak.mattresses", {});
  const [offer, setOffer] = usePersistentState<Offer | null>("betak.offer", null);
  const [cartOpen, setCartOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState<string | null>(null);
  const [agentTurns, setAgentTurns] = useState<AgentTurn[]>([]);
  const [agentRoom, setAgentRoom] = useState<Piece[] | null>(null);
  const [roomFrom, setRoomFrom] = useState<Product | null>(null);
  const [roomPhoto, setRoomPhoto] = useState<string | null>(null);
  const [agentBrief, setAgentBrief] = useState<AgentBrief>({});

  // Hebrew reads right to left, English left to right.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
  }, [lang]);

  useEffect(() => loadEsentrixWidget(lang), [lang]);

  // A ready-made cart link (?offer=…) fills the cart and opens it; a kept one is read again in case the store changed or removed it.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get(OFFER_PARAM) ?? offer?.id;
    if (!id) return;
    const fromLink = url.searchParams.has(OFFER_PARAM);
    if (fromLink) {
      url.searchParams.delete(OFFER_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const opened = !offer || offer.id !== id;
    fetchOffer(id).then((found) => {
      if (found === undefined) return;
      // A kept cart that was emptied meanwhile (the order went out) stays empty.
      setOffer((current) => (fromLink || current?.id === id ? found : current));
      if (found && opened) setCartOpen(true);
    });
    // Only once, when the site opens.
  }, []);

  const addToCart = useCallback((productId: number, quantity = 1) => {
    const added = productById(productId);
    if (added && quantity > 0) trackAddToCart({ item_id: String(added.id), item_name: added.name.he, item_category: added.category, price: added.price, quantity });
    setCart((current) => {
      const next = { ...current, [productId]: (current[productId] ?? 0) + quantity };
      if (next[productId] <= 0) delete next[productId];
      return next;
    });
  }, [setCart]);

  // An order went out: the cart and any ready-made cart it came from are emptied.
  const clearCart = useCallback(() => {
    setCart({});
    setOffer(null);
  }, [setCart, setOffer]);

  const toggleSaved = useCallback((productId: number) => {
    setSaved((current) => (current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId]));
  }, [setSaved]);

  const shop = useMemo<Shop>(() => {
    // Choices saved before a newer option existed are completed with the standard ones.
    const designOf = (product: Product) => {
      const rules = rulesFor(product);
      return rules && savedDesign(product, rules, designs[product.id]);
    };
    const mattressOf = (product: Product) => mattressSize(mattresses[product.id]).size;
    const extraOf = (product: Product) => {
      if (isMattress(product)) return mattressSize(mattresses[product.id]).extra;
      const rules = rulesFor(product);
      const design = designOf(product);
      return rules && design ? sizeExtra(rules, design) : 0;
    };
    const priceOf = (product: Product) => product.price + extraOf(product);
    const cartLines = Object.entries(cart).flatMap(([id, quantity]) => {
      const product = productById(Number(id));
      return product ? [{ product, quantity }] : [];
    });
    return {
      lang,
      t: TEXT[lang],
      nameOf: (product) => product.name[lang],
      toggleLang: () => setLang(lang === "he" ? "en" : "he"),
      cartLines,
      offer,
      closeOffer: () => setOffer(null),
      cartCount: (offer ? offer.lines : cartLines).reduce((sum, line) => sum + line.quantity, 0),
      cartTotal: cartLines.reduce((sum, line) => sum + priceOf(line.product) * line.quantity, 0),
      addToCart,
      clearCart,
      saved,
      isSaved: (productId) => saved.includes(productId),
      toggleSaved,
      cartOpen,
      openCart: () => setCartOpen(true),
      closeCart: () => setCartOpen(false),
      agentOpen,
      openAgent: (prompt) => {
        countStep("designer");
        // With eSentriX connected, its widget is the store's agent.
        if (esentrixEnabled) return askEsentrix(prompt);
        if (prompt) setAgentPrompt(prompt);
        setAgentOpen(true);
      },
      closeAgent: () => setAgentOpen(false),
      agentPrompt,
      clearAgentPrompt: () => setAgentPrompt(null),
      agentTurns,
      setAgentTurns,
      agentRoom,
      designs,
      setDesign: (productId, design) => setDesigns(({ [productId]: _old, ...others }) => (design ? { ...others, [productId]: design } : others)),
      designNote: (product) => {
        // A mattress always names its size, so the store knows which one to send.
        if (isMattress(product)) return `${TEXT[lang].mattressSize}: ${sizeLabel(mattressOf(product))} ${TEXT[lang].cm}`;
        const rules = rulesFor(product);
        const design = designOf(product);
        return rules && design && designs[product.id] ? describeDesign(design, rules, TEXT[lang], lang) : null;
      },
      designSpecs: (product) => {
        if (isMattress(product)) return [[TEXT[lang].mattressSize, `${sizeLabel(mattressOf(product))} ${TEXT[lang].cm}`]];
        const rules = rulesFor(product);
        const design = designOf(product);
        return rules && design ? designRows(product, design, rules, TEXT[lang], lang) : null;
      },
      needsFabric: (product) => Boolean(rulesFor(product) && !designOf(product)?.colorCode),
      designOf,
      mattressOf,
      setMattress: (productId, size) => setMattresses((current) => ({ ...current, [productId]: size })),
      sizeOf: (product) => {
        if (isMattress(product)) return { mattress: mattressOf(product) };
        const design = designOf(product);
        return design ? { width: design.width, chaiseLength: design.chaiseLength, size: sizeKey(design), ottoman: design.ottoman, storage: design.storage ? "yes" : "" } : undefined;
      },
      extraOf,
      priceOf,
      roomPhoto,
      setRoomPhoto,
      setAgentRoom,
      agentBrief,
      setAgentBrief,
      roomFrom,
      showInRoom: (pieces, from) => {
        setAgentRoom(pieces);
        setRoomFrom(from ?? null);
        // The chat steps aside so the room is fully visible; the launcher stays to bring it back.
        setAgentOpen(false);
        navigate("designer");
      },
    };
  }, [lang, cart, offer, setOffer, saved, cartOpen, agentOpen, agentPrompt, agentTurns, agentRoom, roomFrom, roomPhoto, designs, setDesigns, mattresses, setMattresses, agentBrief, addToCart, toggleSaved, setLang, clearCart]);

  return <ShopContext.Provider value={shop}>{children}</ShopContext.Provider>;
}

export function useShop() {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop must be used inside ShopProvider");
  return shop;
}
