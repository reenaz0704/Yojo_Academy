import { quote, type TaxRule } from './pricing';

const noTax: TaxRule = { taxRateBp: null, taxLabel: 'GST', pricesIncludeTax: false };
const promos = [
  { code: 'WELCOME10', percentOff: 10, active: true },
  { code: 'OLD50', percentOff: 50, active: false },
  { code: 'ALL', percentOff: 100, active: true },
];

describe('checkout pricing', () => {
  it('charges the list price when there is no promo and no tax rule', () => {
    expect(quote(2_400_000, promos, noTax)).toMatchObject({
      listPricePaise: 2_400_000,
      discountPaise: 0,
      taxPaise: 0,
      taxLabel: null,
      totalPaise: 2_400_000,
    });
  });

  it('applies an active promo code (case-insensitive) and refuses unknown or inactive ones', () => {
    expect(quote(99_900, promos, noTax, 'welcome10')).toMatchObject({
      discountPaise: 9_990,
      promoCode: 'WELCOME10',
      totalPaise: 89_910,
    });
    expect(quote(99_900, promos, noTax, 'OLD50')).toEqual({ error: 'PROMO_INVALID' });
    expect(quote(99_900, promos, noTax, 'NOPE')).toEqual({ error: 'PROMO_INVALID' });
  });

  it('adds tax on top, or reports the tax inside an inclusive price', () => {
    const exclusive = { taxRateBp: 1800, taxLabel: 'GST', pricesIncludeTax: false };
    expect(quote(100_000, [], exclusive)).toMatchObject({
      subtotalPaise: 100_000,
      taxPaise: 18_000,
      totalPaise: 118_000,
    });
    const inclusive = { ...exclusive, pricesIncludeTax: true };
    expect(quote(118_000, [], inclusive)).toMatchObject({ taxPaise: 18_000, totalPaise: 118_000, taxInclusive: true });
  });

  it('never produces a charge below the gateway minimum', () => {
    expect(quote(99_900, promos, noTax, 'ALL')).toEqual({ error: 'BELOW_MINIMUM' });
    expect(quote(50, [], noTax)).toEqual({ error: 'BELOW_MINIMUM' });
  });
});
