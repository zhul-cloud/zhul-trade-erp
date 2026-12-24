/**
 * 取用新成本价（spec quotation/quotation「取用新成本价」）：采购在报价后又有了新的采购成本价时，
 * 草稿和修改中的版本由业务员点击后才取用。这里只算页面上的草稿，保存时后端按同一口径重算。
 */
import { MODE_MARGIN, MODE_PRICE } from './calc';
import type { QuotationItem, SaveQuotationItem } from './service';

/** 取用会改到的定价字段，撤销时放回 */
export type Taken = Pick<
  SaveQuotationItem,
  'leadTime' | 'pricingMode' | 'marginRate' | 'markupAmount' | 'unitPrice'
>;

export const isTaken = (src: QuotationItem, d: SaveQuotationItem) =>
  src.newCost != null && d.costQuoteId === src.newCost.costQuoteId;

/** 取用后这一行的成本价、货况、建议毛利率等；没有取用时原样返回 */
export const withTaken = (
  src: QuotationItem,
  d?: SaveQuotationItem,
): QuotationItem => {
  const n = src.newCost;
  if (!n || !d || !isTaken(src, d)) return src;
  return {
    ...src,
    costPrice: n.costPrice,
    itemCondition: n.itemCondition,
    conditionName: n.conditionName,
    suggestedMargin: n.suggestedMargin,
    suggestBasis: n.suggestBasis,
    floorMargin: n.floorMargin,
    hints: n.hints ?? [],
    noStock: false,
    noStockLine: false,
  };
};

/**
 * 取用：按毛利率、加价定价的保持比率或加价，直接填售价的保持售价；
 * 原来没有售价的（无货行）按建议毛利率定价。
 */
export const takeCost = (
  src: QuotationItem,
  d: SaveQuotationItem,
): SaveQuotationItem => {
  const n = src.newCost;
  if (!n) return d;
  const priced = (d.unitPrice ?? 0) > 0;
  const next = { ...d, costQuoteId: n.costQuoteId, leadTime: n.leadTime };
  // 原来没有成本价的行，售价只可能是直接填的
  if (src.costPrice == null && priced)
    return { ...next, pricingMode: MODE_PRICE };
  if (src.costPrice == null || (d.pricingMode === MODE_PRICE && !priced))
    return {
      ...next,
      pricingMode: MODE_MARGIN,
      marginRate: n.suggestedMargin ?? null,
      markupAmount: null,
    };
  return next;
};

export const pricingOf = (d: SaveQuotationItem): Taken => ({
  leadTime: d.leadTime,
  pricingMode: d.pricingMode,
  marginRate: d.marginRate,
  markupAmount: d.markupAmount,
  unitPrice: d.unitPrice,
});

export const undoTake = (
  d: SaveQuotationItem,
  before?: Taken,
): SaveQuotationItem => ({ ...d, ...before, costQuoteId: undefined });

/** 取用的成本价已经失效：退回取用前的定价，取用后又改过的定价、货期保留 */
export const undoStale = (
  src: QuotationItem,
  d: SaveQuotationItem,
  before?: Taken,
): SaveQuotationItem => {
  if (!before) return undoTake(d);
  const after = takeCost(src, { ...d, ...before });
  const repriced =
    d.pricingMode !== after.pricingMode ||
    (d.marginRate ?? null) !== (after.marginRate ?? null) ||
    (d.markupAmount ?? null) !== (after.markupAmount ?? null) ||
    (d.pricingMode === MODE_PRICE && d.unitPrice !== after.unitPrice);
  // 原来没有成本价的行，退回后只有直接填的售价还有意义
  const keep =
    repriced && (src.costPrice != null || d.pricingMode === MODE_PRICE);
  return {
    ...undoTake(d, keep ? undefined : before),
    leadTime: d.leadTime !== after.leadTime ? d.leadTime : before.leadTime,
  };
};

/** 新旧成本价之差：正为涨价；原来没有成本价（无货）时为空 */
export const costDelta = (src: QuotationItem) =>
  src.newCost && src.costPrice != null
    ? src.newCost.costPrice - src.costPrice
    : null;

/** 汇总提示里提醒的几类变化，如「1 个涨价、1 个货况不同」 */
export const changeSummary = (items: QuotationItem[]) => {
  const up = items.filter((i) => (costDelta(i) ?? 0) > 0).length;
  const cond = items.filter(
    (i) =>
      !i.noStock && i.newCost && i.newCost.itemCondition !== i.itemCondition,
  ).length;
  return [up && `${up} 个涨价`, cond && `${cond} 个货况不同`]
    .filter(Boolean)
    .join('、');
};
