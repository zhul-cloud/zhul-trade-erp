import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { MenuCount, refreshMenuCount } from './MenuCount';

const mockRequest = jest.fn();
jest.mock('@umijs/max', () => ({
  request: (...args: unknown[]) => mockRequest(...args),
}));

const h = React.createElement;

it('线索管理显示待处理数量，处理完后立刻更新，为 0 不显示', async () => {
  mockRequest.mockResolvedValue({ data: { total: 7 } });
  render(h(MenuCount, { path: '/crm/leads' }));
  expect(await screen.findByText('7')).toBeTruthy();
  mockRequest.mockResolvedValue({ data: { total: 0 } });
  await act(() => refreshMenuCount('/crm/leads'));
  expect(screen.queryByText('7')).toBeNull();
});

it('其他菜单不取数', () => {
  mockRequest.mockClear();
  const { container } = render(h(MenuCount, { path: '/crm/opportunities' }));
  expect(container.innerHTML).toBe('');
  expect(mockRequest).not.toHaveBeenCalled();
});
