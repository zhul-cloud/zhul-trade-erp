import { calcLine, MODE_MARGIN, MODE_MARKUP, MODE_PRICE } from './calc';
import {
  changeSummary,
  costDelta,
  isTaken,
  pricingOf,
  takeCost,
  undoStale,
  undoTake,
  withTaken,
} from './newCost';

type QuotationItem = import('./service').QuotationItem;
type SaveQuotationItem = import('./service').SaveQuotationItem;

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

/** 原来 520 元全新现货，采购后来找到 460 元、二手、另一个货期的 */
const src = (patch: Partial<QuotationItem> = {}) =>
  ({
    id: 1,
    model: '6ES7214-1AG40-0XB0',
    costQuoteId: 10,
    costPrice: 520,
    itemCondition: 1,
    leadTime: 1,
    suggestedMargin: 25,
    floorMargin: 15,
    hints: ['旧提示'],
    noStock: false,
    newCost: {
      costQuoteId: 20,
      costPrice: 460,
      itemCondition: 2,
      leadTime: 3,
      suggestedMargin: 30,
      floorMargin: 18,
      hints: [],
    },
    ...patch,
  }) as unknown as QuotationItem;
const line = (patch: Partial<SaveQuotationItem> = {}) =>
  ({
    id: 1,
    quantity: 2,
    leadTime: 1,
    pricingMode: MODE_MARGIN,
    marginRate: 20,
    markupAmount: null,
    unitPrice: 0,
    ...patch,
  }) as SaveQuotationItem;
const priceOf = (s: QuotationItem, d: SaveQuotationItem) => {
  const x = withTaken(s, d);
  return calcLine({
    costPrice: x.costPrice,
    quantity: d.quantity,
    rate: 7,
    mode: d.pricingMode,
    marginRate: d.marginRate,
    markupAmount: d.markupAmount,
    unitPrice: d.unitPrice,
  });
};

it('没点取用时按原来的成本价算', () => {
  expect(withTaken(src(), line())).toEqual(src());
  expect(isTaken(src(), line())).toBe(false);
});

it('按毛利率：比率不变，售价随成本降低', () => {
  const d = takeCost(src(), line());
  expect(d).toMatchObject({ costQuoteId: 20, leadTime: 3, marginRate: 20 });
  expect(withTaken(src(), d)).toMatchObject({
    costPrice: 460,
    itemCondition: 2,
    suggestedMargin: 30,
    floorMargin: 18,
    hints: [],
  });
  // 460 ÷ 0.8 ÷ 7 = 82.142…
  expect(priceOf(src(), d).unitPrice).toBe(82.14);
});

it('按加价：加价不变', () => {
  const d = takeCost(
    src(),
    line({ pricingMode: MODE_MARKUP, marginRate: null, markupAmount: 100 }),
  );
  expect(d.markupAmount).toBe(100);
  // (460 + 100) ÷ 7
  expect(priceOf(src(), d).unitPrice).toBe(80);
});

it('直接填售价：售价不变，毛利重算', () => {
  const before = line({
    pricingMode: MODE_PRICE,
    marginRate: null,
    unitPrice: 85,
  });
  const d = takeCost(src(), before);
  expect(d).toMatchObject({ pricingMode: MODE_PRICE, unitPrice: 85 });
  const r = priceOf(src(), d);
  expect(r.unitPrice).toBe(85);
  // 1 − 460 ÷ 595
  expect(r.marginRate).toBe(22.69);
});

it('原来无货：取用后有货，按建议毛利率定价；已经填了售价的保持售价', () => {
  const s = src({ costPrice: null, noStock: true, noStockLine: true });
  const d = takeCost(s, line({ pricingMode: MODE_PRICE, marginRate: null }));
  expect(d).toMatchObject({ pricingMode: MODE_MARGIN, marginRate: 30 });
  expect(withTaken(s, d)).toMatchObject({ noStock: false, costPrice: 460 });
  expect(
    takeCost(s, line({ pricingMode: MODE_MARGIN, unitPrice: 85 })),
  ).toMatchObject({ pricingMode: MODE_PRICE, unitPrice: 85 });
  expect(costDelta(s)).toBeNull();
});

it('撤销：恢复取用前的货期和定价', () => {
  const before = line({ marginRate: 22 });
  const changed = { ...takeCost(src(), before), marginRate: 40 };
  expect(undoTake(changed, pricingOf(before))).toEqual({
    ...before,
    costQuoteId: undefined,
  });
});

it('取用的成本价失效时，取用后又改过的售价、货期保留，没改过的退回', () => {
  const s = src();
  const before = line({ pricingMode: 3, unitPrice: 85 });
  const took = takeCost(s, before);
  const kept = undoStale(
    s,
    { ...took, unitPrice: 78, leadTime: 5 },
    pricingOf(before),
  );
  expect(kept).toMatchObject({ unitPrice: 78, leadTime: 5 });
  expect(kept.costQuoteId).toBeUndefined();
  expect(undoStale(s, took, pricingOf(before))).toEqual({
    ...before,
    costQuoteId: undefined,
  });
  // 原来无货的行：按毛利率定价要有成本价，退回后不能留下
  const none = src({ costPrice: undefined, noStock: true });
  const blank = line({ pricingMode: 3, unitPrice: undefined });
  const priced = { ...takeCost(none, blank), marginRate: 40 };
  expect(undoStale(none, priced, pricingOf(blank))).toEqual({
    ...blank,
    costQuoteId: undefined,
  });
});

it('汇总里只提醒涨价和货况不同的', () => {
  const n = src().newCost as NonNullable<QuotationItem['newCost']>;
  const up = src({ newCost: { ...n, costPrice: 600, itemCondition: 1 } });
  const same = src({ newCost: { ...n, costPrice: 500, itemCondition: 1 } });
  expect(changeSummary([src(), up, same])).toBe('1 个涨价、1 个货况不同');
  expect(changeSummary([same])).toBe('');
});
