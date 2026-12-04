import { act, fireEvent, render, screen } from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import { logisticsApi } from '../service';
import ShipmentDetail from './detail';

let mockAccess: Record<string, boolean> = {};
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
  Link: (p: { children: unknown }) => p.children,
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/logistics/shipments/8', search: '' }),
  useModel: () => ({ initialState: {} }),
  useParams: () => ({ id: '8' }),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));
jest.mock('@/components/DocFiles', () => ({ DocFilesCard: () => null }));
/** 确认实收抽屉：打开时写出是哪张直发货 */
jest.mock('./dialogs', () => ({
  ConfirmDirectDrawer: (p: { direct?: { sdNo: string } }) =>
    p.direct ? `确认实收抽屉：${p.direct.sdNo}` : null,
  DocsModal: () => null,
  FaceSheets: () => null,
  ItemsModal: () => null,
  ShipModal: () => null,
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  logisticsApi: { detail: jest.fn() },
}));

const h = React.createElement;

/** 待出运，装了一张还没确认实收的直发货 */
const shipment = (over: Record<string, unknown> = {}) => ({
  id: 8,
  shNo: 'SH20261119005',
  customerId: 1,
  customerName: 'Siam Automation',
  forwarderId: 2,
  forwarderName: '上海环球货运代理',
  volumeDivisor: 6000,
  status: 1,
  statusName: '待出运',
  reconciled: false,
  outboundCount: 0,
  orders: [],
  boxCount: 0,
  chargeableWeight: 0,
  outbounds: [],
  directs: [
    {
      id: 31,
      sdNo: 'SD20261118002',
      poId: 4,
      supplierName: '深圳市华芯电子有限公司',
      soNos: [],
      confirmed: false,
      items: [],
    },
  ],
  createTime: '2026-11-19 09:40:00',
  ...over,
});

const page = () =>
  h(
    App,
    null,
    h(
      PaneContext.Provider,
      { value: { active: true, entryKey: 'e1' } },
      h(ShipmentDetail),
    ),
  );
const flush = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = { 'logistics:shipment:edit': true };
  (logisticsApi.detail as jest.Mock).mockResolvedValue(shipment());
});

/** UI-139 第 4 批：「登记出运」被直发货挡住时页头下列出直发货，可点单号去办或在本页确认实收 */
it('直发货待确认实收：「登记出运」置灰，页头下列出直发货', async () => {
  render(page());
  await flush();
  const callout = screen.getByRole('status');
  expect(callout.textContent).toContain('登记出运前先办完：');
  expect(callout.textContent).toContain('深圳市华芯电子有限公司 · 待确认实收');
  expect(
    screen.getByRole('button', { name: /登记出运/ }).hasAttribute('disabled'),
  ).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: '直发货 SD20261118002' }));
  expect(history.push).toHaveBeenCalledWith('/purchase/shipments/31');
  fireEvent.click(screen.getByRole('button', { name: '确认实收' }));
  expect(screen.getByText('确认实收抽屉：SD20261118002')).toBeTruthy();
});

it('没有编辑权限时看不到「登记出运」，也不显示这条提醒', async () => {
  mockAccess = {};
  render(page());
  await flush();
  expect(screen.queryByText(/登记出运前先办完/)).toBeNull();
  expect(screen.queryByRole('button', { name: /登记出运/ })).toBeNull();
});

it('迁移来的出运单只读，不显示这条提醒', async () => {
  (logisticsApi.detail as jest.Mock).mockResolvedValue(
    shipment({ migrated: true }),
  );
  render(page());
  await flush();
  expect(screen.queryByText(/登记出运前先办完/)).toBeNull();
  expect(screen.queryByRole('button', { name: '确认实收' })).toBeNull();
});
