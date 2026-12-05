import { tierDuplicate } from './index';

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
