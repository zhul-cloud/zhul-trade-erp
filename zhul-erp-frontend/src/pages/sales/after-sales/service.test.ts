import { levelShort } from './service';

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
