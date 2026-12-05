import { tierDuplicate, tierRanges } from './index';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: {},
  useAccess: () => ({}),
}));

/** UI-139 第 6 批 N7：低值耗材分层的金额上限重复时指出是哪两档 */
it('找出金额上限重复的两档', () => {
  expect(tierDuplicate([100, 300, 200])).toBeUndefined();
  expect(tierDuplicate([300, 100, 300])).toEqual([0, 2]);
  expect(tierDuplicate([])).toBeUndefined();
});

it('每档覆盖的区间按上限从低到高接续，重复或没填的不给区间', () => {
  expect(tierRanges([300, 100, null, 500])).toEqual([
    '覆盖 CNY 100.01 – 300.00',
    '覆盖 CNY 0.00 – 100.00',
    undefined,
    '覆盖 CNY 300.01 – 500.00',
  ]);
  expect(tierRanges([100, 100])).toEqual([undefined, undefined]);
});
