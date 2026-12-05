/**
 * 存下的合计和后端按算式核对的值（型号小计 + 各费用行 − 折扣）对不上时，返回按算式算的值，否则 undefined。
 * 详情的金额卡用它决定要不要提示「按明细算应为 X，和合计对不上」（UI-139 第 7 批）。
 * 金额都是后端两位 HALF_UP 后的值，按数值比较（"503.80" 和 503.8 相等）；没有核对值（列表、旧接口）时不提示。
 */
export const totalMismatch = (o: {
  formulaTotal?: number | null;
  totalAmount?: number | null;
}): number | undefined =>
  o.formulaTotal != null && Number(o.formulaTotal) !== Number(o.totalAmount)
    ? Number(o.formulaTotal)
    : undefined;
