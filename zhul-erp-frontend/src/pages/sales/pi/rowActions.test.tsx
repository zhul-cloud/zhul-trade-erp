import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { piApi } from '../service';
import PiListPage from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  // 业务员和财务的收款权限都有：未收款的行主动作是「上传水单」
  useAccess: () => ({
    'sales:pi:receipt-slip': true,
    'sales:pi:receipt-confirm': true,
  }),
  useLocation: () => ({ pathname: '/sales/pi', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams()],
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([])),
}));
jest.mock('./NewPiModal', () => () => null);
// 弹窗本身在详情页的测试里覆盖，这里只看列表打开的是哪一个、带的是哪张 PI
jest.mock('./dialogs', () => ({
  SlipModal: (p: { open: boolean; owner?: { id: number } }) =>
    p.open ? `水单弹窗 ${p.owner?.id}` : null,
  ConfirmReceiptModal: (p: { open: boolean; owner?: { id: number } }) =>
    p.open ? `到账弹窗 ${p.owner?.id}` : null,
}));
jest.mock('../orders/dialogs', () => ({
  ConvertOrderModal: (p: { open: boolean; pi?: { id: number } }) =>
    p.open ? `转订单弹窗 ${p.pi?.id}` : null,
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  piApi: {
    ...jest.requireActual('../service').piApi,
    page: jest.fn(),
    stats: jest.fn(),
    overdue: jest.fn(),
    detail: jest.fn(),
  },
  piReceiptOwner: (pi: { id: number }) => ({ id: pi.id }),
}));

const row = (
  id: number,
  status: number,
  receiptStatus: number,
  extra: Record<string, unknown> = {},
) => ({
  id,
  piNo: `PI2026120500${id}`,
  customerName: 'ACME',
  itemCount: 1,
  currencyCode: 'USD',
  totalAmount: 100,
  receiptStatus,
  receiptStatusName: '',
  status,
  statusName: '',
  currentVersionNo: 1,
  revising: false,
  quotationNos: [],
  quotations: [],
  ...extra,
});

/** UI-139 第 7 批：PI 列表按状态放行内动作，复用详情页的弹窗 */
it('未收款的放「上传水单」，有水单的放「转成订单」，修改中的转订单置灰，已收齐的已转订单不放主动作', async () => {
  (piApi.page as jest.Mock).mockResolvedValue({
    total: 4,
    records: [
      // 已发送、未付款
      row(1, 2, 1),
      // 已发送、待到账（有水单）
      row(2, 2, 2),
      // 已发送、待到账，但新版本还在修改
      row(3, 2, 2, { revising: true }),
      // 已转订单、已到账
      row(4, 3, 4),
    ],
  });
  (piApi.stats as jest.Mock).mockResolvedValue({});
  (piApi.overdue as jest.Mock).mockResolvedValue({ count: 0 });
  (piApi.detail as jest.Mock).mockImplementation((id: number) =>
    Promise.resolve({ id }),
  );
  render(React.createElement(App, null, React.createElement(PiListPage)));
  await screen.findByText('PI20261205001');

  expect(screen.getAllByRole('button', { name: '上传水单' })).toHaveLength(1);
  const converts = screen.getAllByRole('button', { name: '转成订单' });
  expect(converts).toHaveLength(2);
  expect((converts[0] as HTMLButtonElement).disabled).toBe(false);
  expect((converts[1] as HTMLButtonElement).disabled).toBe(true);
  expect(
    screen.getByText('新版本还在修改，发送或放弃这个版本后才能转订单'),
  ).toBeTruthy();

  // 点了先取详情，再用详情打开同一个弹窗
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '上传水单' }));
  });
  await waitFor(() => expect(piApi.detail).toHaveBeenCalledWith(1));
  expect(await screen.findByText('水单弹窗 1')).toBeTruthy();

  await act(async () => {
    fireEvent.click(converts[0]);
  });
  await waitFor(() => expect(piApi.detail).toHaveBeenCalledWith(2));
  expect(await screen.findByText('转订单弹窗 2')).toBeTruthy();
});
