import { DISP } from '@/pages/sales/after-sales/service';
import { disposeCheck } from './dialogs';

jest.mock('@umijs/max', () => ({ request: jest.fn(), history: {} }));

const item = { id: 1, receivedQty: 3, qualifiedQty: 1, disposedQty: 0 };

/** UI-139 第 6 批 N7：处理去向的数量不能超过未处理，转可用库存不能超过合格 */
describe('处理去向数量防错', () => {
  it('已分配不超过未处理时没有错误', () => {
    const c = disposeCheck(
      [item],
      [],
      [
        { itemId: 1, disposition: DISP.SUPPLIER, quantity: 2 },
        { itemId: 1, disposition: DISP.HOLD, quantity: 1 },
      ],
    ).get(1);
    expect(c).toMatchObject({ left: 3, allocated: 3, canHold: 1 });
    expect(c?.error).toBeUndefined();
  });
  it('超出未处理时报出超出件数', () => {
    expect(
      disposeCheck(
        [item],
        [],
        [{ itemId: 1, disposition: DISP.SCRAP, quantity: 5 }],
      ).get(1)?.error,
    ).toBe('超出未处理 2 件');
  });
  it('转可用库存不能超过合格（扣掉已转的）', () => {
    const c = disposeCheck(
      [{ ...item, disposedQty: 1 }],
      [{ itemId: 1, disposition: DISP.HOLD, quantity: 1 }],
      [{ itemId: 1, disposition: DISP.HOLD, quantity: 1 }],
    ).get(1);
    expect(c?.canHold).toBe(0);
    expect(c?.error).toBe('转可用库存最多 0 件（只有合格的能转）');
  });
});
