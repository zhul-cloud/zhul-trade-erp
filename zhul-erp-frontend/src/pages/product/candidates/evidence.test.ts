import { evidenceText } from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  history: { push: jest.fn() },
  request: jest.fn(),
  useAccess: () => ({}),
}));

/** UI-139 第 7 批 N6：可信度的依据和档位同一来源，历史单据、其他公司来源也写出来 */
describe('evidenceText', () => {
  it('只写有值的依据', () => {
    expect(evidenceText({ inquiryCount: 2, dealCount: 1 })).toBe(
      '询盘 2 · 成交 1',
    );
  });
  it('已成交来自历史单据或其他公司时写出来，不写「未成交」', () => {
    expect(
      evidenceText({
        inquiryCount: 0,
        dealCount: 0,
        historyCount: 1,
        otherSourceCount: 3,
      }),
    ).toBe('历史单据 1 · 其他公司 3');
  });
  it('导入、手动来源也写进依据，不留「—」', () => {
    expect(
      evidenceText({
        inquiryCount: 0,
        dealCount: 0,
        importCount: 2,
        manualCount: 1,
      }),
    ).toBe('导入 2 · 手动 1');
  });
  it('都没有时写占位', () => {
    expect(evidenceText({ inquiryCount: 0, dealCount: 0 })).toBe('—');
  });
});
