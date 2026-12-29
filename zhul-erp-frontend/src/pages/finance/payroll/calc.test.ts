import {
  calcLine,
  commissionOf,
  percent,
  performanceOf,
  quarterName,
  quarterOfMonth,
  rateOf,
  tierName,
} from './calc';

/** openspec payroll：修改工资时的即时预览与后端同一口径 */
const grade = {
  payMode: 1,
  baseWage: 3000,
  overtimeAllowance: 600,
  secrecyWage: 400,
  fullAttendance: 200,
  performance: 800,
};
const rule = {
  startQuarter: '2026Q4',
  marginThreshold: 0.2,
  fullCut: 0.004,
  partCut: 0.008,
  tiers: [
    { salesFrom: 0, salesTo: 200000, fullRate: 0, partRate: 0 },
    { salesFrom: 200000, salesTo: 500000, fullRate: 0.01, partRate: 0.02 },
    { salesFrom: 500000, fullRate: 0.02, partRate: 0.04 },
  ],
};

describe('工资计算预览', () => {
  it('缺勤按天数算，四舍五入到分', () => {
    const r = calcLine({ ...grade, dueDays: 22, actualDays: 19 });
    expect(r).toMatchObject({ wage: 5000, absence: 681.82, net: 4318.18 });
  });

  it('手工缺勤扣款优先，半天与代扣都算进应扣', () => {
    const r = calcLine({
      ...grade,
      commission: 1800,
      otherPay: 100,
      dueDays: 22,
      actualDays: 21.5,
      absence: 50,
      otherDeduct: 20,
      social: 300,
      tax: 30.5,
    });
    expect(r.autoAbsence).toBe(113.64);
    expect(r).toMatchObject({ gross: 6900, deduct: 400.5, net: 6499.5 });
  });

  it('固定总额只看合计', () => {
    expect(
      calcLine({
        ...grade,
        payMode: 2,
        fixedWage: 2000,
        dueDays: 22,
        actualDays: 22,
      }).net,
    ).toBe(2000);
  });
});

describe('提成', () => {
  it('利润点低于门槛时下调，正好等于门槛不下调', () => {
    expect(rateOf(300000.55, 0.185, 1, rule).rate).toBe(0.006);
    expect(commissionOf(300000.55, 0.006)).toBe(1800);
    expect(rateOf(500000, 0.2, 1, rule).rate).toBe(0.02);
    expect(rateOf(300000, 0.1, 2, rule).rate).toBe(0.012);
  });

  it('比例不低于 0，负的销售额不计提成', () => {
    expect(rateOf(100, 0.1, 1, rule).rate).toBe(0);
    expect(commissionOf(-500, 0.02)).toBe(0);
  });
});

it('显示写法', () => {
  expect(percent(0.006)).toBe('0.60%');
  expect(percent(0.00625)).toBe('0.625%');
  expect(quarterName('2026Q4')).toBe('2026 年第四季度');
  expect(quarterOfMonth('2026-03')).toBe('第一季度');
  expect(tierName(0, 200000)).toBe('20 万以下');
  expect(tierName(200000, 500000)).toBe('20 万（含）至 50 万');
  expect(tierName(500000)).toBe('50 万（含）以上');
});

describe('绩效依据', () => {
  it('刚好到达标线不差钱，差一分就显示一分；没有目标或业绩没有依据', () => {
    expect(performanceOf(90000, 120000, 0.75)).toEqual({ ratio: 0.75, gap: 0 });
    expect(performanceOf(89999.99, 120000, 0.75)?.gap).toBe(0.01);
    expect(performanceOf(-100, 100, 0.75)?.gap).toBe(175);
    expect(performanceOf(100, undefined, 0.75)).toBeUndefined();
    expect(performanceOf(undefined, 100, 0.75)).toBeUndefined();
  });
});
