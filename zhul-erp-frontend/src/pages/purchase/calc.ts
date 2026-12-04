/**
 * 采购价与砍价的即时预览（spec purchase/purchase-order「价格、开票与砍价」），口径与后端 PurchaseCalc 一致，保存后以后端为准：
 * 人民币单价 = 单价 × 汇率；砍价 = (目标价 − 人民币单价) × 数量；砍价率 = 砍价 ÷ 目标金额；开票成本 = 开票金额 × 税点。
 */
import type { PaymentTerm } from './service';

/** 两位小数；-0 归为 0，避免显示「-0.00」 */
export const round2 = (v: number) =>
  Math.round((v + Number.EPSILON) * 100) / 100 || 0;

export const netPrice = (unitPrice: number | null | undefined, rate: number) =>
  unitPrice == null ? null : unitPrice * rate;

export const bargainOf = (
  target: number | null | undefined,
  unitPrice: number | null | undefined,
  quantity: number,
  rate: number,
) => {
  const net = netPrice(unitPrice, rate);
  // 单价为 0（样品、赠送）不算砍价，与后端 PurchaseCalc.bargain 一致
  if (target == null || net == null || unitPrice === 0) return null;
  return round2((target - net) * quantity);
};

/** 默认单价 = 目标价（CNY）÷ 汇率，与后端 PurchaseDrafts.defaultPrice 一致 */
export const defaultPrice = (
  target: number | null | undefined,
  rate: number,
) => (target == null ? null : round2(target / rate));

/** 开票成本 = 开票金额 × 税点 ÷ 100 */
export const invoiceCostOf = (amount: number, taxPoint: number) =>
  round2((amount * taxPoint) / 100);

export const rateOf = (
  bargain: number | null | undefined,
  targetAmount: number,
) =>
  bargain == null || !targetAmount
    ? null
    : round2((bargain * 100) / targetAmount);

export const TRIGGERS: Record<number, string> = {
  1: '下单后',
  2: '发货前',
  3: '入库后',
};

/** 付款条件文字：与后端 PaymentTerms.text 一致 */
export const termsText = (terms: PaymentTerm[]) => {
  if (!terms.length) return '';
  if (terms.length === 1) {
    const t = terms[0];
    if (t.trigger === 1) return '全额预付';
    if (t.trigger === 3) return t.days ? `入库后 ${t.days} 天` : '货到付款';
    return '发货前付全款';
  }
  return terms
    .map((t) => {
      const when =
        t.trigger === 3 && t.days ? `入库后 ${t.days} 天` : TRIGGERS[t.trigger];
      return `${Number(t.percent)}% ${when}`;
    })
    .join(' · ');
};

export const termsTotal = (terms: PaymentTerm[]) =>
  round2(terms.reduce((s, t) => s + (Number(t.percent) || 0), 0));

/**
 * 型号行像不像运费、快递费这类费用（UI-139 第 4 批：采购订单把「DHL运费」录成型号行，计入了货款、登记发货时还要发 1 件）。
 * 只认费用词，不认快递公司名：工控产品里 UPS 是不间断电源，「DHL」「UPS」单独出现不算。
 * 费用应录在「其他费用与优惠」里；这里只做前端提示和下单前确认（关键词判断会误判，用户可以仍要下单），后端校验另做。
 */
const FEE_LIKE =
  /运费|快递费|物流费|邮费|运输费|freight|shipping\s*(cost|fee|charge)/i;
export const isFeeLikeModel = (model?: string | null) =>
  !!model && FEE_LIKE.test(model);
