import { act, fireEvent, render, screen } from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import { salesReturnApi } from '@/pages/sales/after-sales/service';
import RefundRequestDetail from './request-detail';
import { refundRequestApi } from './service';

let mockAccess: Record<string, boolean> = {};
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
  Link: () => null,
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/finance/refund-requests/5', search: '' }),
  useModel: () => ({ initialState: {} }),
  useParams: () => ({ id: '5' }),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));
jest.mock('@/components/DocFiles', () => ({ DocFilesCard: () => null }));
jest.mock('@/pages/warehouse/components', () => ({ ReasonModal: () => null }));
jest.mock('./RefundModal', () => () => null);
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  refundRequestApi: { detail: jest.fn() },
}));
jest.mock('@/pages/sales/after-sales/service', () => ({
  ...jest.requireActual('@/pages/sales/after-sales/service'),
  salesReturnApi: { detail: jest.fn() },
}));

const h = React.createElement;

/** 退货退款的申请，仓库还没验收退货 */
const request = (over: Record<string, unknown> = {}) => ({
  id: 5,
  requestNo: 'RQ20261115001',
  salesReturnId: 9,
  afterSalesId: 7,
  asNo: 'AS20261115001',
  soId: 3,
  soNo: 'SO20261115001',
  customerName: 'Siam Automation',
  currencyCode: 'USD',
  amount: 1860,
  reason: 'QUALITY',
  reasonName: '质量问题',
  method: 1,
  status: 0,
  statusName: '待验收',
  items: [],
  logs: [],
  createTime: '2026-11-15 11:05:00',
  ...over,
});
const salesReturn = {
  id: 9,
  returnNo: 'TH20261115001',
  afterSalesId: 7,
  soId: 3,
  handling: 2,
  handlingName: '退货退款',
  status: 2,
  statusName: '待入库',
  items: [],
  receipt: { id: 21, no: 'RR20261115001', status: 1, statusName: '待入库' },
};

const page = () =>
  h(
    App,
    null,
    h(
      PaneContext.Provider,
      { value: { active: true, entryKey: 'e1' } },
      h(RefundRequestDetail),
    ),
  );
const flush = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = { 'finance:refund:edit': true };
  (refundRequestApi.detail as jest.Mock).mockResolvedValue(request());
  (salesReturnApi.detail as jest.Mock).mockResolvedValue(salesReturn);
});

/** UI-139 第 4 批：「执行」被退货入库挡住时页头下列出单据，可点进去办 */
it('待验收：「执行」置灰，页头下列出退货入库单，点单号进入库单', async () => {
  render(page());
  await flush();
  const callout = screen.getByRole('status');
  expect(callout.textContent).toContain('执行前先办完：');
  expect(callout.textContent).toContain('（待入库）');
  fireEvent.click(
    screen.getByRole('button', { name: '退货入库单 RR20261115001' }),
  );
  expect(history.push).toHaveBeenCalledWith(expect.stringContaining('21'));
  expect(
    screen.getByRole('button', { name: /执\s*行/ }).hasAttribute('disabled'),
  ).toBe(true);
});

it('退货单据取回来之前不显示提醒，不先出现兜底文字', async () => {
  let resolve: (v: unknown) => void = () => undefined;
  (salesReturnApi.detail as jest.Mock).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  render(page());
  await flush();
  expect(screen.queryByText(/执行前先办完/)).toBeNull();
  await act(async () => resolve(salesReturn));
  expect(screen.getByText(/执行前先办完/)).toBeTruthy();
});

it('没有执行权限（只能审批）时看不到「执行」，也不显示这条提醒', async () => {
  mockAccess = { 'finance:refund-request:approve': true };
  render(page());
  await flush();
  expect(screen.queryByText(/执行前先办完/)).toBeNull();
  expect(screen.queryByRole('button', { name: /执\s*行/ })).toBeNull();
});
