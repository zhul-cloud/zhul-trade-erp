import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { poApi } from '../service';
import PurchaseOrderList from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  useAccess: () => ({}),
  useLocation: () => ({
    pathname: '/purchase/orders',
    search: '?supplierId=12',
  }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams()],
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([])),
}));
jest.mock('@/pages/supplier/service', () => ({
  ...jest.requireActual('@/pages/supplier/service'),
  supplierApi: {
    get: jest.fn(() => Promise.resolve({ id: 12, name: '华芯电子' })),
  },
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  poApi: {
    ...jest.requireActual('../service').poApi,
    page: jest.fn(),
    stats: jest.fn(),
  },
}));

const lastQuery = () => (poApi.page as jest.Mock).mock.calls.at(-1)?.[0];

/** UI-139 第 4 批：从供应商详情「在列表中打开」带供应商来，按供应商看全部日期；筛选区显示供应商，重置回默认视图 */
it('地址带 supplierId：按供应商查全部日期，收起的更多筛选显示供应商胶囊，重置后回到最近 3 个月', async () => {
  (poApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
  (poApi.stats as jest.Mock).mockResolvedValue({
    monthOrderedCny: 0,
    monthOrderedCount: 0,
    monthBargain: 0,
    monthBargainRate: null,
    drafts: 0,
    pendingShip: 0,
    overdueShip: 0,
    staleDrafts: 0,
    orderCancelled: 0,
  });
  render(
    React.createElement(App, null, React.createElement(PurchaseOrderList)),
  );
  await waitFor(() => expect(lastQuery()?.supplierId).toBe(12));
  expect(lastQuery()?.orderFrom).toBeUndefined();
  expect(await screen.findByText('供应商：华芯电子')).toBeTruthy();

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
  });
  await waitFor(() => expect(lastQuery()?.supplierId).toBeUndefined());
  expect(lastQuery()?.orderFrom).toBeTruthy();
  expect(screen.queryByText('供应商：华芯电子')).toBeNull();
});
