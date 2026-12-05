import { levelShort, levelTag } from './service';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

describe('levelShort 售后等级短名（UI-139）', () => {
  it('定了等级直接显示代码', () => {
    expect(levelShort('S1')).toBe('S1');
    expect(levelShort('S5')).toBe('S5');
  });

  it('还没定（PENDING、空、null）写「等级待定」，不写「待确认」', () => {
    expect(levelShort('PENDING')).toBe('等级待定');
    expect(levelShort('')).toBe('等级待定');
    expect(levelShort(undefined)).toBe('等级待定');
    expect(levelShort(null)).toBe('等级待定');
  });
});

describe('levelTag 等级标签文字（UI-139）', () => {
  it('带「等级」前缀，和状态标签分得开', () => {
    expect(levelTag('S1')).toBe('等级 S1');
    expect(levelTag('PENDING')).toBe('等级待定');
    expect(levelTag(null)).toBe('等级待定');
  });
});
