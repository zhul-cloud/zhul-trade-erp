import type { Receipt } from '../service';

/**
 * 水单手续费（openspec feedback-1211，spec sales/payment-receipt「水单手续费」）：
 * 客户付款时被银行、支付宝等扣掉、我们少收到的钱。金额两位小数，四舍五入与后端 HALF_UP 一致。
 */

const round2 = (v: number) => Math.round(v * 100) / 100;

/** 手续费币种：外币单据的微信、支付宝水单填了客户实付人民币时为人民币，否则为单据币种 */
export const slipFeeCurrency = (
  docCurrency: string | undefined,
  receivedCny?: number | null,
) =>
  docCurrency && docCurrency !== 'CNY' && receivedCny && receivedCny > 0
    ? 'CNY'
    : docCurrency;

/** 上传水单时手续费的校验：大于 0，人民币时不能大于客户实付人民币，否则不能大于付款金额 */
export const slipFeeError = (
  fee: number | null | undefined,
  amount: number | null | undefined,
  receivedCny: number | null | undefined,
  cny: boolean,
) => {
  if (fee == null) return undefined;
  if (fee <= 0) return '手续费需要大于 0';
  if (cny && receivedCny && fee > receivedCny)
    return '手续费不能大于客户实付人民币';
  if (!cny && amount && fee > amount) return '手续费不能大于付款金额';
  return undefined;
};

type Slip = Pick<
  Receipt,
  'amount' | 'receivedAmount' | 'slipFee' | 'slipFeeCurrency'
>;

/**
 * 登记到账时按水单带出：
 * - 同币种收款、手续费为单据币种：到账金额 = 水单金额 − 手续费，手续费带出；
 * - 人民币收款、手续费为人民币：实收人民币 = 客户实付人民币 − 手续费，抵扣金额 = 水单金额，不另记手续费；
 * - 币种对不上时不带出手续费。
 */
export const prefillFromSlip = (
  slip: Slip,
  docCurrency: string | undefined,
  rmb: boolean,
) => {
  const fee = slip.slipFee ?? 0;
  if (!rmb && fee > 0 && slip.slipFeeCurrency === docCurrency)
    return {
      amount: round2(slip.amount - fee),
      fee,
      received: slip.receivedAmount ?? null,
    };
  if (rmb && fee > 0 && slip.slipFeeCurrency === 'CNY' && slip.receivedAmount)
    return {
      amount: slip.amount,
      fee: null,
      received: round2(slip.receivedAmount - fee),
    };
  return {
    amount: slip.amount,
    fee: null,
    received: slip.receivedAmount ?? null,
  };
};

/** 登记到账时手续费的校验：大于 0、不超过系统设置的上限、不超过本次到账后的剩余金额 */
export const confirmFeeError = (
  fee: number | null | undefined,
  after: number,
  tolerance: number,
  currency: string,
  format: (v: number, c: string) => string,
) => {
  if (fee == null) return undefined;
  if (fee <= 0) return '手续费需要大于 0';
  if (fee > tolerance)
    return `手续费不能超过 ${format(tolerance, currency)}（系统设置的上限）`;
  if (fee > Math.max(after, 0))
    return `手续费不能超过 ${format(Math.max(after, 0), currency)}（本次到账后剩余）`;
  return undefined;
};
