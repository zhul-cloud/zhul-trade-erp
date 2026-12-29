import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { shipmentApi } from '@/pages/warehouse/service';
import { ShipmentsTab } from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), replace: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/purchase/shipments', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams(), jest.fn()],
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/pages/warehouse/service', () => ({
  ...jest.requireActual('@/pages/warehouse/service'),
  shipmentApi: { page: jest.fn() },
}));

const listCall = () =>
  (shipmentApi.page as jest.Mock).mock.calls
    .map((c) => c[0])
    .filter((q) => !q.countOnly)
    .at(-1);
const open = () =>
  render(React.createElement(App, null, React.createElement(ShipmentsTab)));

beforeEach(() => {
  jest.clearAllMocks();
  (shipmentApi.page as jest.Mock).mockImplementation((q) =>
    Promise.resolve(
      q.countOnly
        ? { total: 3, records: [] }
        : { total: 0, records: [], statusCounts: {} },
    ),
  );
  window.history.replaceState(null, '', '/purchase/shipments');
});

it('从工作台带 overdue=1 进来只看在途的超期发货单', async () => {
  window.history.replaceState(null, '', '/purchase/shipments?overdue=1');
  open();
  await waitFor(() =>
    expect(listCall()).toMatchObject({ overdue: true, status: 1 }),
  );
  const chip = await screen.findByRole('button', { name: /超期未到货 3/ });
  await act(async () => {
    fireEvent.click(chip);
  });
  await waitFor(() => expect(listCall()?.overdue).toBeUndefined());
  expect(listCall()?.status).toBeUndefined();
  // 地址里的参数一起去掉，刷新、返回后不会又筛上
  expect(history.replace).toHaveBeenLastCalledWith('/purchase/shipments');
});

it('点「超期未到货」筛选', async () => {
  open();
  await waitFor(() => expect(listCall()).toBeTruthy());
  expect(listCall().overdue).toBeUndefined();
  const chip = await screen.findByRole('button', { name: /超期未到货 3/ });
  await act(async () => {
    fireEvent.click(chip);
  });
  await waitFor(() =>
    expect(listCall()).toMatchObject({ overdue: true, status: 1 }),
  );
});
