import { progressSummary } from './parts';

const g = (o: Partial<Parameters<typeof progressSummary>[0] & object>) => ({
  shipped: 0,
  handed: 0,
  received: 0,
  total: 30,
  ...o,
});

/** 用户决定 9（UI-139 第 6 批）：主状态保留最慢型号，第二行按件数写走得最快、还没走完的一段 */
describe('销售订单状态的第二行摘要', () => {
  it('部分出运写已出运件数', () => {
    expect(progressSummary(g({ shipped: 2, received: 12 }))).toBe(
      '部分已出运 2/30',
    );
  });
  it('还没出运、部分交货代时写已交货代', () => {
    expect(progressSummary(g({ handed: 5, received: 5 }))).toBe(
      '部分已交货代 5/30',
    );
  });
  it('还没出库、部分入库时写已入库', () => {
    expect(progressSummary(g({ received: 10 }))).toBe('部分已入库 10/30');
  });
  it('全部走完或一件没动时不写', () => {
    expect(progressSummary(g({ shipped: 30, received: 30 }))).toBeUndefined();
    expect(progressSummary(g({}))).toBeUndefined();
    expect(progressSummary(undefined)).toBeUndefined();
    expect(progressSummary(g({ total: 0 }))).toBeUndefined();
  });
  it('详情页没有 received 时按出运、交货代、在仓相加', () => {
    expect(
      progressSummary({ shipped: 0, handed: 0, inWarehouse: 4, total: 30 }),
    ).toBe('部分已入库 4/30');
  });
});
