import {
  formatAmount,
  formatMoney,
  formatRate,
  formatUnitPriceFull,
} from './format';

describe('formatAmount（金额显示规范：币种代码 + 空格 + 两位小数千分位）', () => {
  it('整数补两位小数', () => {
    expect(formatAmount(4120, 'CNY')).toBe('CNY 4,120.00');
  });

  it('两位小数与千分位', () => {
    expect(formatAmount(1285.62, 'USD')).toBe('USD 1,285.62');
    expect(formatAmount(1234567.891, 'EUR')).toBe('EUR 1,234,567.89');
    expect(formatAmount('463.2', 'USD')).toBe('USD 463.20');
  });

  it('负数保留负号', () => {
    expect(formatAmount(-85.56, 'USD')).toBe('USD -85.56');
  });

  it('空值显示「—」', () => {
    expect(formatAmount(null)).toBe('—');
    expect(formatAmount(undefined, 'USD')).toBe('—');
    expect(formatAmount('', 'USD')).toBe('—');
    expect(formatAmount('abc', 'USD')).toBe('—');
  });

  it('没给币种时按人民币', () => {
    expect(formatAmount(0)).toBe('CNY 0.00');
  });
});

describe('formatMoney（整列、整表同币种时只写数字）', () => {
  it('两位小数、千分位，不带币种', () => {
    expect(formatMoney(4120)).toBe('4,120.00');
    expect(formatMoney('1234.5')).toBe('1,234.50');
    expect(formatMoney(0)).toBe('0.00');
  });

  it('负数保留负号', () => {
    expect(formatMoney(-85.556)).toBe('-85.56');
  });

  it('空值、空字符串、非数字显示「—」', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney('')).toBe('—');
    expect(formatMoney('abc')).toBe('—');
  });

  it('与 formatAmount 的数字部分一致', () => {
    expect(formatAmount(98765.4, 'CNY')).toBe(`CNY ${formatMoney(98765.4)}`);
  });
});

describe('formatRate（汇率统一 6 位，财务规则）', () => {
  it('补足 6 位、不加千分位', () => {
    expect(formatRate(7.15)).toBe('7.150000');
    expect(formatRate('1')).toBe('1.000000');
    expect(formatRate(0.0471234567)).toBe('0.047123');
  });

  it('空值、非数字显示「—」', () => {
    expect(formatRate(null)).toBe('—');
    expect(formatRate(undefined)).toBe('—');
    expect(formatRate('')).toBe('—');
    expect(formatRate('abc')).toBe('—');
  });
});

describe('formatUnitPriceFull（单价悬停看的全精度）', () => {
  it('至少两位、最多六位，去掉末尾的 0', () => {
    expect(formatUnitPriceFull(92)).toBe('92.00');
    expect(formatUnitPriceFull('92.123400')).toBe('92.1234');
    expect(formatUnitPriceFull(1234.123456)).toBe('1,234.123456');
  });

  it('负数用半角负号，空值「—」', () => {
    expect(formatUnitPriceFull(-0.5)).toBe('-0.50');
    expect(formatUnitPriceFull(null)).toBe('—');
  });
});
