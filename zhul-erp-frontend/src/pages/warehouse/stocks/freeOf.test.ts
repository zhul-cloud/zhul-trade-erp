import { freeOf } from './dialogs';

jest.mock('@umijs/max', () => ({ request: jest.fn(), history: {} }));

/** UI-139 第 6 批 N7：其他出库的商品下拉写可出数量，可出 0 的置灰 */
it('可出 = 合格 + 不良 − 订单预占 − 退货预占，不为负', () => {
  expect(
    freeOf({ good: 5, defective: 2, orderReserved: 3, returnReserved: 1 }),
  ).toBe(3);
  expect(
    freeOf({ good: 2, defective: 0, orderReserved: 2, returnReserved: 0 }),
  ).toBe(0);
  expect(
    freeOf({ good: 1, defective: 0, orderReserved: 2, returnReserved: 0 }),
  ).toBe(0);
});
