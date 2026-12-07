import { checkGrade, formatGradeValue, isGradeKey } from './gradeConfig';

const R = 'customer.grade.recency-days';
const F = 'customer.grade.frequency-orders';
const W = 'customer.grade.weights';
const CUT = 'customer.grade.cutoffs';
const FOLLOW = 'customer.grade.follow-days';

describe('经营等级参数校验（与后端 CustomerGradeSettings.check 一致）', () => {
  it('默认值通过', () => {
    expect(checkGrade(R, '30,90,180,365')).toBeUndefined();
    expect(checkGrade(F, '13,6,3,1')).toBeUndefined();
    expect(checkGrade(W, '0.3,0.4,0.3')).toBeUndefined();
    expect(checkGrade(CUT, '4.5,3.5,2.5')).toBeUndefined();
    expect(checkGrade(FOLLOW, '7,14,30,60')).toBeUndefined();
  });

  it('只管经营等级的键', () => {
    expect(isGradeKey(R)).toBe(true);
    expect(isGradeKey('purchase.transit.default-days')).toBe(false);
    expect(checkGrade('purchase.transit.default-days', 'x')).toBeUndefined();
  });

  it('个数不对、中文逗号、空段', () => {
    expect(checkGrade(R, '30,90,180')).toContain('4 个数');
    expect(checkGrade(R, '30，90，180，365')).toContain('4 个数');
    expect(checkGrade(R, '30,,180,365')).toContain('第 2 个不是数字');
    expect(checkGrade(R, '')).toContain('4 个数');
  });

  it('顺序', () => {
    expect(checkGrade(R, '365,180,90,30')).toContain('从小到大');
    expect(checkGrade(F, '1,3,6,13')).toContain('从大到小');
    expect(checkGrade(CUT, '4.5,4.5,2.5')).toContain('不能相等');
    expect(checkGrade(FOLLOW, '7,7,30,60')).toBeUndefined();
  });

  it('范围与整数', () => {
    expect(checkGrade(R, '0,90,180,365')).toContain('1 以上');
    expect(checkGrade(R, '30.5,90,180,365')).toContain('整数');
    expect(checkGrade(R, '30.0,90,180,365')).toContain('整数');
    expect(checkGrade(R, '30,90,180,3000000000')).toContain('整数');
    expect(checkGrade(F, '13,6,3,0')).toContain('1 以上');
    expect(
      checkGrade('customer.grade.monetary-usd', '9000,4700,4000,0'),
    ).toContain('0.01 以上');
    expect(checkGrade(CUT, '5.5,3.5,2.5')).toContain('1–5');
  });

  it('权重加起来等于 1，不受浮点误差影响', () => {
    expect(checkGrade(W, '0.7,0.2,0.1')).toBeUndefined();
    expect(checkGrade(W, '0.3,0.3,0.3')).toContain('现在是 0.9');
  });
});

describe('经营等级参数在列表里的显示（UI-139 第 6 批 C17）', () => {
  it('逗号串按段写成读得懂的一行', () => {
    expect(formatGradeValue(R, '30,90,180,365')).toBe(
      '5 分 ≤30 · 4 分 ≤90 · 3 分 ≤180 · 2 分 ≤365 天',
    );
    expect(formatGradeValue(W, '0.3,0.4,0.3')).toBe('R 0.3 · F 0.4 · M 0.3');
    expect(formatGradeValue(CUT, '4.5,3.5,2.5')).toBe(
      'S ≥4.5 · A ≥3.5 · B ≥2.5',
    );
    expect(formatGradeValue(FOLLOW, '7,14,30,60')).toBe(
      'S 7 · A 14 · B 30 · C 60 天',
    );
  });

  it('段数不对或不是经营等级参数时返回 undefined，由调用处显示原值', () => {
    expect(formatGradeValue(R, '30,90')).toBeUndefined();
    expect(formatGradeValue(R, '')).toBeUndefined();
    expect(formatGradeValue('company.name', 'ACME')).toBeUndefined();
  });
});
