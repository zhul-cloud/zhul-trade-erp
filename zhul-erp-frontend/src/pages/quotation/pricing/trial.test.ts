import { calcLine, MODE_PRICE } from '../calc';
import { floorPrice, trialRows } from './trial';

const strategy = {
  conditions: [
    {
      itemCondition: 1,
      conditionName: '全新原装',
      marginRate: 10,
      floorRate: 8,
      configured: true,
    },
    {
      itemCondition: 4,
      conditionName: '二手',
      marginRate: 30,
      floorRate: null,
      configured: true,
    },
    { itemCondition: 9, conditionName: '新货况', configured: false },
    { itemCondition: 7, conditionName: '待确认', configured: true },
  ],
  tiers: [
    { maxCost: 500, marginRate: 40 },
    { maxCost: 100, marginRate: 60 },
  ],
};

describe('定价策略试算（UI-139 第 7 批）', () => {
  it('按品相毛利率算人民币与外币售价，跳过未设置的品相', () => {
    const rows = trialRows(strategy, 2640, 7.15);
    expect(rows.map((r) => r.label)).toEqual(['全新原装', '二手']);
    expect(rows[0].priceCny).toBe(2933.33);
    expect(rows[0].price).toBe(410.26);
    expect(rows[1].floorPrice).toBeUndefined();
  });

  it('品相待确认只在低值耗材分层内给建议，按上限从低到高找第一档', () => {
    const rows = trialRows(strategy, 80, 7.15);
    expect(rows[rows.length - 1]).toMatchObject({
      key: 'tier',
      marginRate: 60,
      priceCny: 200,
    });
    expect(trialRows(strategy, 600, 7.15).some((r) => r.key === 'tier')).toBe(
      false,
    );
  });

  it('没有汇率时只算人民币', () => {
    const rows = trialRows(strategy, 2640);
    expect(rows[0].priceCny).toBe(2933.33);
    expect(rows[0].price).toBeUndefined();
    expect(rows[0].floorPrice).toBeUndefined();
  });

  it('红线价是不标红的最低价：再低一分毛利率就低于红线', () => {
    const margin = (p: number) =>
      calcLine({
        costPrice: 2640,
        quantity: 1,
        rate: 7.15,
        mode: MODE_PRICE,
        unitPrice: p,
      }).marginRate as number;
    const p = floorPrice(2640, 8, 7.15);
    expect(margin(p)).toBeGreaterThanOrEqual(8);
    expect(margin(Math.round((p - 0.01) * 100) / 100)).toBeLessThan(8);
  });

  it('边界：成本为 0、红线为 0', () => {
    expect(floorPrice(0, 8, 7.15)).toBe(0.01);
    expect(floorPrice(715, 0, 7.15)).toBe(100);
  });
});
