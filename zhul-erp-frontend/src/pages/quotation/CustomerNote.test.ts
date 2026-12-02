import { bringIn, CUSTOMER_NOTE_MAX } from './CustomerNote';

describe('行备注「带入」', () => {
  it('备注为空时直接填入参考内容', () => {
    expect(bringIn('', '2021 年产，原包装')).toBe('2021 年产，原包装');
    expect(bringIn('  ', '原包装')).toBe('原包装');
  });

  it('已有内容时接在后面，不覆盖业务员写的', () => {
    expect(bringIn('2021 年产 ', '原包装')).toBe('2021 年产；原包装');
  });

  it('超出上限截断到 200 字', () => {
    const out = bringIn('甲'.repeat(150), '乙'.repeat(100));
    expect(out).toHaveLength(CUSTOMER_NOTE_MAX);
    expect(out.startsWith('甲'.repeat(150))).toBe(true);
  });
});
