/** Smallest amount a gateway accepts (Razorpay: 100 paise). */
export const MIN_CHARGE_PAISE = 100;

export interface PromoRule {
  code: string;
  percentOff: number;
  active: boolean;
}
export interface TaxRule {
  taxRateBp: number | null;
  taxLabel: string;
  pricesIncludeTax: boolean;
}

export interface Quote {
  currency: 'INR';
  listPricePaise: number;
  discountPaise: number;
  promoCode: string | null;
  /** Price after the discount, before tax is added (equals the total when there is no tax or it is inclusive). */
  subtotalPaise: number;
  taxPaise: number;
  taxRateBp: number | null;
  taxLabel: string | null;
  taxInclusive: boolean;
  totalPaise: number;
}

export type QuoteError = 'PROMO_INVALID' | 'BELOW_MINIMUM';

/**
 * The only place a payable amount is computed. Inputs are server records: the course's published price, the
 * promo codes in System Settings and the billing tax rule. Half-paise round half up; with no tax rule, no tax.
 */
export function quote(
  listPricePaise: number,
  promos: PromoRule[],
  tax: TaxRule,
  promoCode?: string | null,
): Quote | { error: QuoteError } {
  let discountPaise = 0;
  let applied: string | null = null;
  const code = promoCode?.trim().toUpperCase();
  if (code) {
    const p = promos.find((x) => x.active && x.code === code);
    if (!p) return { error: 'PROMO_INVALID' };
    discountPaise = Math.round((listPricePaise * p.percentOff) / 100);
    applied = p.code;
  }
  const subtotalPaise = listPricePaise - discountPaise;
  const bp = tax.taxRateBp;
  let taxPaise = 0;
  let totalPaise = subtotalPaise;
  if (bp) {
    if (tax.pricesIncludeTax) taxPaise = Math.round((subtotalPaise * bp) / (10_000 + bp));
    else {
      taxPaise = Math.round((subtotalPaise * bp) / 10_000);
      totalPaise = subtotalPaise + taxPaise;
    }
  }
  if (totalPaise < MIN_CHARGE_PAISE) return { error: 'BELOW_MINIMUM' };
  return {
    currency: 'INR',
    listPricePaise,
    discountPaise,
    promoCode: applied,
    subtotalPaise,
    taxPaise,
    taxRateBp: bp ?? null,
    taxLabel: bp ? tax.taxLabel : null,
    taxInclusive: !!bp && tax.pricesIncludeTax,
    totalPaise,
  };
}
