import { request } from '@umijs/max';
import { renderHook, waitFor } from '@testing-library/react';
import { useDutyUsers, withCurrent } from './useDutyUsers';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));

/** openspec feedback-1217：指派只取启用的人，筛选带上名下有旧单据的人 */
it('指派与筛选的取数参数不同', async () => {
  (request as jest.Mock).mockResolvedValue({ data: [{ id: 1, name: '甲' }] });
  const { result } = renderHook(() => useDutyUsers('PURCHASE'));
  await waitFor(() =>
    expect(result.current).toEqual([{ value: 1, label: '甲' }]),
  );
  renderHook(() => useDutyUsers('SALES', true));
  const params = (request as jest.Mock).mock.calls.map((c) => c[1].params);
  expect(params).toEqual([
    { duty: 'PURCHASE', status: 1 },
    { duty: 'SALES', history: true },
  ]);
});

it('已指派的人不在名单里时补进选项，在名单里或没指派时不变', () => {
  const list = [{ value: 1, label: '甲' }];
  expect(withCurrent(list, 2, '乙')).toEqual([
    ...list,
    { value: 2, label: '乙' },
  ]);
  expect(withCurrent(list, 1, '甲')).toBe(list);
  expect(withCurrent(list, null, null)).toBe(list);
});
