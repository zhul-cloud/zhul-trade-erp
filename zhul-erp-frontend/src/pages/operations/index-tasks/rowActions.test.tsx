import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import IndexTasksPage from './index';
import { indexApi } from './service';

/** 收录任务：工作队列页签各有行内主动作，已是主动作的不在「更多」里重复（UI-139 第 6 批复审） */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: ({ children }: { children: unknown }) => children,
  request: jest.fn(),
  useAccess: () => ({ 'operations:index:edit': true }),
  useLocation: () => ({ pathname: '/operations/index-tasks', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams()],
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  indexApi: {
    page: jest.fn(),
    counts: jest.fn(() => Promise.resolve({ failed: 1 })),
    sites: jest.fn(() => Promise.resolve([])),
  },
}));

const failedRow = {
  id: 7,
  siteId: 1,
  siteName: '站点',
  url: 'https://example.com/p/a',
  lang: 'en',
  pageType: 'product',
  engine: 'bing',
  status: 4,
};

it('「推送失败」页签：行内是「重新推送」，「更多」里不再重复', async () => {
  (indexApi.page as jest.Mock).mockImplementation((q: { tab: string }) =>
    Promise.resolve(
      q.tab === 'failed'
        ? { records: [failedRow], total: 1 }
        : { records: [], total: 0 },
    ),
  );
  await act(async () => {
    render(React.createElement(App, null, React.createElement(IndexTasksPage)));
  });
  await act(async () => {
    fireEvent.click(await screen.findByRole('tab', { name: /推送失败/ }));
  });
  const link = await screen.findByText('/p/a');
  const row = link.closest('tr') as HTMLElement;
  expect(within(row).getByRole('button', { name: /重新推送/ })).toBeTruthy();

  await act(async () => {
    fireEvent.click(within(row).getByRole('button', { name: '更多' }));
  });
  const menu = Array.from(
    document.querySelectorAll('.ant-dropdown-menu-item'),
  ).map((el) => el.textContent);
  expect(menu.length).toBeGreaterThan(0);
  expect(menu.some((t) => t?.includes('重新推送'))).toBe(false);
});
