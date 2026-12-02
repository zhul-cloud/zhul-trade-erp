/**
 * 人民币收款（openspec rmb-wallet-receipt）：外币单据用人民币账户（支付宝、微信、人民币银行卡）收款。
 * 抵扣金额按单据币种计入已到账；折合汇率 = 实收人民币 ÷ 抵扣金额，6 位小数、四舍五入（与后端 HALF_UP 一致）。
 */

/** 折合汇率与系统汇率相差超过这个百分比时提醒核对（用户 2026-12-02 确认） */
export const RMB_DEVIATION_LIMIT = 5;

/** 外币单据选的是人民币账户 */
export const isRmbAccount = (docCurrency?: string, accountCurrency?: string) =>
  !!docCurrency && docCurrency !== 'CNY' && accountCurrency === 'CNY';

/** 折合汇率（6 位）；任一金额缺失或不大于 0 时为空 */
export const rmbRate = (
  receivedCny?: number | null,
  offset?: number | null,
) => {
  if (!receivedCny || !offset || receivedCny <= 0 || offset <= 0) return null;
  return Math.round((receivedCny / offset) * 1e6) / 1e6;
};

/** 与系统汇率相差的百分比（绝对值，2 位）；没有系统汇率时为空 */
export const rateDeviation = (
  rate?: number | null,
  systemRate?: number | null,
) => {
  if (!rate || !systemRate || systemRate <= 0) return null;
  return Math.round((Math.abs(rate - systemRate) / systemRate) * 10000) / 100;
};

/** 超过提醒阈值 */
export const deviationTooLarge = (deviation: number | null) =>
  deviation != null && deviation > RMB_DEVIATION_LIMIT;
