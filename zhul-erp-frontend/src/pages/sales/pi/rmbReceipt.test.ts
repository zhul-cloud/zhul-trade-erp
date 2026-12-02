import {
  deviationTooLarge,
  isRmbAccount,
  rateDeviation,
  rmbRate,
} from './rmbReceipt';

describe('人民币收款的折合汇率', () => {
  it('只有外币单据选人民币账户才算人民币收款', () => {
    expect(isRmbAccount('USD', 'CNY')).toBe(true);
    expect(isRmbAccount('USD', 'USD')).toBe(false);
    expect(isRmbAccount('CNY', 'CNY')).toBe(false);
    expect(isRmbAccount('USD', 'EUR')).toBe(false);
  });

  it('折合汇率 = 实收人民币 ÷ 抵扣金额，6 位小数', () => {
    expect(rmbRate(7150, 1000)).toBe(7.15);
    expect(rmbRate(6800, 970)).toBe(7.010309);
    expect(rmbRate(null, 1000)).toBeNull();
    expect(rmbRate(7150, 0)).toBeNull();
  });

  it('与系统汇率相差的百分比，超过 5% 提醒', () => {
    expect(rateDeviation(7.15, 7.1)).toBe(0.7);
    expect(rateDeviation(6, 7.1)).toBe(15.49);
    expect(rateDeviation(7.15, null)).toBeNull();
    expect(deviationTooLarge(15.49)).toBe(true);
    expect(deviationTooLarge(5)).toBe(false);
    expect(deviationTooLarge(null)).toBe(false);
  });
});
