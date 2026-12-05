import { calcLine, MODE_MARGIN, MODE_PRICE, round2 } from '../calc';
import type { PricingStrategy } from '../service';

/** 品相待确认：按低值耗材金额分层 */
const TO_CONFIRM = 7;

/**
 * 红线价：毛利率不低于红线的最低外币售价（精确到分）。
 * 与后端同口径：报价行毛利率 = 1 − 采购成本价 ÷ (外币售价 × 汇率)，两位 HALF_UP 后小于红线才标红（QuotationPricing.belowFloor）。
 */
export const floorPrice = (cost: number, floor: number, rate: number) => {
  const margin = (p: number) =>
    calcLine({
      costPrice: cost,
      quantity: 1,
      rate,
      mode: MODE_PRICE,
      unitPrice: p,
    }).marginRate ?? Number.NEGATIVE_INFINITY;
  let p = round2(cost / (1 - floor / 100) / rate);
  // 舍入到分后可能差一分：向上补到不标红，再向下收到最低
  while (margin(p) < floor) p = round2(p + 0.01);
  while (p > 0.01 && margin(round2(p - 0.01)) >= floor) p = round2(p - 0.01);
  return p;
};

export interface TrialRow {
  key: string;
  label: string;
  marginRate: number;
  floorRate?: number | null;
  /** 建议售价（人民币） */
  priceCny: number;
  /** 建议售价（外币）；没有汇率时为空 */
  price?: number;
  /** 红线价（外币）；没有红线或汇率时为空 */
  floorPrice?: number;
}

/**
 * 按当前定价策略试算一个采购成本价（UI-139 第 7 批：原来「计算示例」的数字是写死的）。
 * 有明确品相且设置了毛利率的按该品相的建议毛利率；品相待确认、或品相没设置毛利率的，落在低值耗材分层内才给建议（与后端 QuotationPricing.suggest 一致）。
 * 售价(CNY) = 采购成本价 ÷ (1 − 毛利率)，外币售价 = 售价(CNY) ÷ 汇率，金额两位 HALF_UP、汇率 6 位，算法用 calcLine（与后端同口径）。
 */
export const trialRows = (
  s: Pick<PricingStrategy, 'conditions' | 'tiers'>,
  cost: number,
  rate?: number,
): TrialRow[] => {
  const line = (marginRate: number) =>
    calcLine({
      costPrice: cost,
      quantity: 1,
      rate: rate ?? 1,
      mode: MODE_MARGIN,
      marginRate,
    });
  const row = (
    key: string,
    label: string,
    marginRate: number,
    floorRate?: number | null,
  ): TrialRow => {
    const r = line(marginRate);
    return {
      key,
      label,
      marginRate,
      floorRate,
      priceCny: r.unitPriceCny,
      price: rate ? r.unitPrice : undefined,
      floorPrice:
        rate && floorRate != null
          ? floorPrice(cost, floorRate, rate)
          : undefined,
    };
  };
  const out = s.conditions
    .filter(
      (c) =>
        c.itemCondition !== TO_CONFIRM && c.configured && c.marginRate != null,
    )
    .map((c) =>
      row(
        String(c.itemCondition),
        c.conditionName,
        c.marginRate as number,
        c.floorRate,
      ),
    );
  const tier = [...s.tiers]
    .sort((a, b) => a.maxCost - b.maxCost)
    .find((t) => cost <= t.maxCost);
  if (tier) {
    out.push(
      row(
        'tier',
        `品相待确认或未设毛利率（≤ CNY ${tier.maxCost}）`,
        tier.marginRate,
      ),
    );
  }
  return out;
};
