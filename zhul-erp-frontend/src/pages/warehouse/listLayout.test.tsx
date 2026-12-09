import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import Outbounds from './outbounds';
import Receipts from './receipts';

/** openspec doc-list-unify：状态放在搜索条件栏的下拉，主内容区放主操作 */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), replace: jest.fn() },
  Link: ({ children }: { children?: unknown }) => children ?? null,
  request: jest.fn(),
  useAccess: () => ({
    'warehouse:receipt:create': true,
    'warehouse:outbound:pack': true,
    'logistics:outbound:pack': true,
  }),
  useLocation: () => ({ pathname: '/warehouse', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const page = (records: unknown[] = []) => ({
  data: { total: records.length, records },
});

it('采购入库：待收货、已入库是视图页签（工作队列显示数量），切到已入库请求入库单', async () => {
  const urls: string[] = [];
  (request as jest.Mock).mockImplementation((url: string) => {
    urls.push(url);
    if (url.endsWith('/counts'))
      return Promise.resolve({ data: { pending: 3 } });
    return Promise.resolve(page());
  });
  render(React.createElement(App, null, React.createElement(Receipts)));
  expect(await screen.findByRole('tab', { name: '待收货 3' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /直接收货/ })).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('tab', { name: '已入库' }));
  });
  await waitFor(() =>
    expect(urls).toContain('/api/v1/warehouse/receipts/page'),
  );
  expect(screen.getByText('共 0 张')).toBeTruthy();
});

it('销售出库：待打包、待交货代是视图页签（数量为 0 也显示），切到待交货代按状态查询', async () => {
  const bodies: Record<string, unknown>[] = [];
  (request as jest.Mock).mockImplementation(
    (url: string, opt?: { data?: Record<string, unknown> }) => {
      if (url.endsWith('/outbounds/counts'))
        return Promise.resolve({ data: { pending: 0, packed: 5 } });
      if (url.endsWith('/outbounds/page')) bodies.push(opt?.data ?? {});
      return Promise.resolve(page());
    },
  );
  render(React.createElement(App, null, React.createElement(Outbounds)));
  expect(await screen.findByRole('tab', { name: '待打包 0' })).toBeTruthy();
  expect(screen.queryByRole('combobox', { name: '状态' })).toBeNull();
  const before = bodies.length;
  await act(async () => {
    fireEvent.click(screen.getByRole('tab', { name: '待交货代 5' }));
  });
  await waitFor(() => expect(bodies.length).toBeGreaterThan(before));
  expect(bodies[bodies.length - 1].status).not.toEqual(bodies[0].status);
  expect(within(document.body).queryByRole('radio')).toBeNull();
});
