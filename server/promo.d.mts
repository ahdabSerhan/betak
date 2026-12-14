// Types for promo.mjs, so the site's TypeScript can share it.
export interface PromoTier { minimum: number; amount: number }
export declare const PROMO: { tiers: PromoTier[]; endsAt: string };
export declare const TOP_TIER: PromoTier;
export declare const FIRST_TIER: PromoTier;
export declare function promoActive(now?: Date): boolean;
export declare function promoDiscount(subtotal: number, now?: Date): number;
export declare function nextTier(subtotal: number, now?: Date): PromoTier | undefined;
