import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Product } from "../data/catalog";
import { swatchLabel } from "../data/fabrics";
import { designRows, hasFirmness, EXTRA_PER_STEP, EXTRA_STEP_CM, FIRMNESS, seatChoices, SHOW_SEATS, sizeKey, sizeLabel, withWidth, type Design, type DesignRules } from "../lib/custom";

// "160x200" as the width and length of a design.
const sizeOf = (size: string) => {
  const [width, depth] = size.split("x").map(Number);
  return { width, depth };
};
import { money } from "../lib/format";
import { calm } from "../lib/motion";
import { useShop } from "../state/ShopContext";
import { DesignDrawing } from "./DesignDrawing";
import { FabricPicker } from "./FabricPicker";
import { Fold } from "./Fold";

type Step = "size" | "seats" | "fabric" | "firmness";

interface ConfiguratorProps {
  product: Product;
  design: Design;
  rules: DesignRules;
  onChange: (design: Design) => void;
  onReset: () => void;
  // Goes up each time the visitor tries to add the piece without a fabric.
  fabricAsked?: number;
}

interface SliderProps {
  label: string;
  value: number;
  range: { min: number; max: number; step: number };
  unit: string;
  onChange: (value: number) => void;
}

function Slider({ label, value, range, unit, onChange }: SliderProps) {
  return (
    <label className="config-slider">
      <span>{label}<b>{value} {unit}</b></span>
      <input type="range" min={range.min} max={range.max} step={range.step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <small className="muted">{range.min}–{range.max} {unit}</small>
    </label>
  );
}

// What the visitor chose in each step, as short text.
function useChosen(design: Design): Record<Step, string> {
  const { t, lang } = useShop();
  return {
    size: [`${design.width} × ${design.depth} ${t.cm}`, design.ottoman && t.ottomanWith(sizeLabel(design.ottoman)), design.storage && t.storageWith].filter(Boolean).join(" · "),
    seats: t.seatsCount(design.seats),
    fabric: design.colorCode ? swatchLabel(design.colorCode, lang) : t.colorCodeMissing,
    firmness: t.firmness[design.firmness],
  };
}

// "Your design": the finished choice as a small drawing and a table, with a code the store can read it from.
export function DesignSummary({ product, design, rules }: { product: Product; design: Design; rules: DesignRules }) {
  const { t, lang } = useShop();
  const [copied, setCopied] = useState(false);

  const spec = designRows(product, design, rules, t, lang);

  const copySpec = async () => {
    await navigator.clipboard?.writeText(spec.map(([label, value]) => `${label}: ${value}`).join("\n"));
    setCopied(true);
  };

  return (
    <section className="config-sheet" aria-label={t.configYours}>
      <h3>{t.configYours}</h3>
      <DesignDrawing design={design} rules={rules} outline />
      <dl>
        {spec.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <button className="link small" onClick={copySpec}>⧉ {copied ? t.specCopied : t.specCopy}</button>
      <small className="muted">{t.configNote}</small>
    </section>
  );
}

// "Make it yours": numbered sections that expand in place; each closed row shows the current choice.
export function Configurator({ product, design, rules, onChange, onReset, fabricAsked = 0 }: ConfiguratorProps) {
  const { t } = useShop();
  const fabricStep = useRef<HTMLDivElement>(null);
  // Seats only when shown and offered; seat softness only for pieces with a seat (not beds).
  const steps: Step[] = (["size", "seats", "fabric", "firmness"] as Step[])
    .filter((step) => (step !== "seats" || (SHOW_SEATS && rules.seats.length > 0)) && (step !== "firmness" || hasFirmness(rules)));
  const [open, setOpen] = useState<Step | null>("size");
  const change = (part: Partial<Design>) => onChange({ ...design, ...part });

  const chosen = useChosen(design);

  // A missing fabric opens the fabric step and brings it into view.
  useEffect(() => {
    if (fabricAsked === 0) return;
    setOpen("fabric");
    fabricStep.current?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" });
  }, [fabricAsked]);

  const panels: Record<Step, ReactNode> = {
    size: (
      <>
        {/* Beds sold in set mattress sizes: one choice per size, with what it adds. */}
        {rules.sizes && (
          <div className="config-row">
            <span>{t.mattressSizes}</span>
            <div className="chips">
              {rules.sizes.map(({ size, extra }) => (
                <button className="chip" aria-pressed={sizeKey(design) === size} onClick={() => change(sizeOf(size))} key={size}>
                  <span dir="ltr">{sizeLabel(size)}</span>{extra > 0 && <small> · <bdi dir="ltr">+{money(extra)}</bdi></small>}
                </button>
              ))}
            </div>
          </div>
        )}
        {!rules.sizes && <Slider label={rules.shape === "bed" ? t.configMattress : rules.shape === "seat" && rules.depths.length === 0 ? t.configWidth : t.configSofaLength} value={design.width} range={rules.width} unit={t.cm} onChange={(width) => onChange(withWidth(design, rules, width))} />}
        {rules.depths.length > 0 && !rules.sizes && (
          <div className="config-row">
            <span>{rules.shape === "bed" ? t.configLength : rules.chaise ? t.configSofaDepth : t.configDepth}</span>
            <div className="chips">
              {rules.depths.map((depth) => <button className="chip" aria-pressed={design.depth === depth} onClick={() => change({ depth })} key={depth}>{depth} {t.cm}</button>)}
            </div>
          </div>
        )}
        {rules.chaise && (
          <>
            <Slider label={t.configChaise} value={design.chaiseLength} range={rules.chaise} unit={t.cm} onChange={(chaiseLength) => change({ chaiseLength })} />
            {/* The chaise seat has its own depth, chosen from the same depths as the sofa. */}
            <div className="config-row">
              <span>{t.configChaiseDepth}</span>
              <div className="chips">
                {rules.depths.map((chaiseDepth) => <button className="chip" aria-pressed={design.chaiseDepth === chaiseDepth} onClick={() => change({ chaiseDepth })} key={chaiseDepth}>{chaiseDepth} {t.cm}</button>)}
              </div>
            </div>
            <div className="config-row">
              <span>{t.configSide}</span>
              <div className="chips">
                {(["right", "left"] as const).map((side) => <button className="chip" aria-pressed={design.chaiseSide === side} onClick={() => change({ chaiseSide: side })} key={side}>{t.sides[side]}</button>)}
              </div>
            </div>
          </>
        )}
        {/* 3-seat sofas: a matching ottoman can be added, picked from a list. */}
        {rules.ottomans && (
          <label className="config-row" htmlFor={`ottoman-${product.id}`}>
            <span>{t.ottomanSizes}</span>
            <select id={`ottoman-${product.id}`} className="config-select" value={design.ottoman} onChange={(event) => change({ ottoman: event.target.value })}>
              <option value="">{t.ottomanNone}</option>
              {rules.ottomans.map(({ size, extra }) => (
                <option value={size} key={size}>{`${sizeLabel(size)} ${t.cm} · ${t.ottomanPrice(money(extra))}`}</option>
              ))}
            </select>
          </label>
        )}
        {/* Beds: a bedding box can be added. */}
        {rules.storage && (
          <div className="config-row">
            <span>{t.storage}</span>
            <div className="chips">
              <button className="chip" aria-pressed={!design.storage} onClick={() => change({ storage: false })}>{t.storageNo}</button>
              <button className="chip" aria-pressed={design.storage} onClick={() => change({ storage: true })}>
                {t.storageYes}<small> · <bdi dir="ltr">+{money(rules.storage)}</bdi></small>
              </button>
            </div>
          </div>
        )}
        {/* Sofas cost more above the size their listed price is for. */}
        {rules.priceBase.width && (
          <small className="muted">
            {rules.priceBase.chaiseLength
              ? t.sizePriceRule(rules.priceBase.width, rules.priceBase.chaiseLength, EXTRA_STEP_CM, money(EXTRA_PER_STEP))
              : t.lengthPriceRule(rules.priceBase.width, EXTRA_STEP_CM, money(EXTRA_PER_STEP))}
          </small>
        )}
      </>
    ),
    seats: (
      <div className="config-cards">
        {seatChoices(rules, design.width).map((seats) => (
          <button aria-pressed={design.seats === seats} onClick={() => change({ seats })} key={seats}>
            <DesignDrawing design={{ ...design, seats }} rules={rules} outline dimensions={false} />
            {t.seatsCount(seats)}
          </button>
        ))}
      </div>
    ),
    firmness: (
      <div className="config-cards">
        {FIRMNESS.map((firmness) => (
          <button aria-pressed={design.firmness === firmness} onClick={() => change({ firmness })} key={firmness}>
            {/* The store recommends medium foam for most customers. */}
            {firmness === "medium" && <span className="config-rec">{t.firmnessRecommended}</span>}
            <b>{t.firmness[firmness]}</b>
            <small>{t.firmnessFeel[firmness]}</small>
          </button>
        ))}
      </div>
    ),
    fabric: <FabricPicker product={product} code={design.colorCode} onPick={(colorCode) => change({ colorCode })} />,
  };

  return (
    <section className="config" aria-label={t.configTitle} data-buddy="configure" data-esentrix-spot="options" data-esentrix-say={t.agentSay.spot.configure}>
      <header className="config-head">
        <b>✦ {t.configTitle}</b>
        <button className="link small" onClick={onReset}>{t.configReset}</button>
      </header>

      {steps.map((step, index) => (
        <div ref={step === "fabric" ? fabricStep : undefined} className={step === "fabric" && fabricAsked > 0 && !design.colorCode ? "config-missing" : undefined} key={step}>
          <Fold number={index + 1} title={t.configSteps[step]} required={step === "fabric"} chosen={chosen[step]} open={open === step} onToggle={() => setOpen(open === step ? null : step)}>
            {panels[step]}
          </Fold>
        </div>
      ))}
    </section>
  );
}
