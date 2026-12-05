import { totalMismatch } from './totalMismatch';

/** UI-139 第 7 批：订单详情的合计和「小计 + 费用 − 折扣」对不上时提示 */
describe('totalMismatch', () => {
  it('相等时不提示，字符串和数字按数值比较', () => {
    expect(
      totalMismatch({
        formulaTotal: '503.80' as unknown as number,
        totalAmount: 503.8,
      }),
    ).toBeUndefined();
  });
  it('对不上时返回按算式算的值', () => {
    expect(totalMismatch({ formulaTotal: 503.8, totalAmount: 520 })).toBe(
      503.8,
    );
  });
  it('边界：零值、负值也照样比较', () => {
    expect(totalMismatch({ formulaTotal: 0, totalAmount: 0 })).toBeUndefined();
    expect(totalMismatch({ formulaTotal: -10, totalAmount: 0 })).toBe(-10);
  });
  it('没有核对值时不提示', () => {
    expect(totalMismatch({ totalAmount: 100 })).toBeUndefined();
    expect(
      totalMismatch({ formulaTotal: null, totalAmount: 100 }),
    ).toBeUndefined();
  });
});
