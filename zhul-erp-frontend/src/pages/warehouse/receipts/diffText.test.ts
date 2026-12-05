import { diffText } from './dialogs';

const q = (receivedQty: number, qualifiedQty = receivedQty) => ({
  receivedQty,
  qualifiedQty,
  defectiveQty: receivedQty - qualifiedQty,
});

/** UI-139 第 6 批：直接收货（没有发货单）部分到货不算少发，只提示不良、多发 */
describe('收货差异提示', () => {
  it('按发货单验收：少收算少发', () => {
    expect(diffText(10, q(8))).toBe('少发 2');
    expect(diffText(10, q(10, 9))).toBe('不良 1');
    expect(diffText(10, q(12))).toBe('多发 2');
  });
  it('直接收货：没填、部分到货都不算少发', () => {
    expect(diffText(10, q(0), true)).toBe('');
    expect(diffText(10, q(3), true)).toBe('');
    expect(diffText(10, q(3, 2), true)).toBe('不良 1');
    expect(diffText(10, q(12), true)).toBe('多发 2');
  });
});
