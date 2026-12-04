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
import { paymentApi } from '@/pages/finance/payables/service';
import { poApi } from '@/pages/purchase/service';
import SupplierDetailPage from './detail';
import { supplierApi } from './service';

let mockAccess: Record<string, boolean> = {};

jest.mock('@umijs/max', () => ({
  history: {
    push: jest.fn(),
    replace: jest.fn(),
    location: { pathname: '/supplier/list/5', search: '', hash: '' },
    listen: jest.fn(),
  },
  request: jest.fn(() => new Promise(() => undefined)),
  useParams: () => ({ id: '5' }),
  useLocation: () => ({ pathname: '/supplier/list/5', search: '' }),
  useModel: () => ({ initialState: {} }),
  Link: (p: { children: unknown }) => p.children,
  useAccess: () => mockAccess,
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  supplierApi: { get: jest.fn(), dealings: jest.fn() },
}));
jest.mock('@/pages/purchase/service', () => ({
  ...jest.requireActual('@/pages/purchase/service'),
  poApi: { page: jest.fn() },
}));
jest.mock('@/pages/finance/payables/service', () => ({
  ...jest.requireActual('@/pages/finance/payables/service'),
  paymentApi: { page: jest.fn() },
}));

const h = React.createElement;

const supplier = {
  id: 5,
  supplierCode: 'SU100045',
  name: '深圳市华芯电子有限公司',
  shortName: '华芯电子',
  supplierType: 1,
  industry: 0,
  creditCode: '',
  legalRepresentative: '',
  country: 'CN',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  wechat: '',
  region: '',
  address: '',
  accounts: [],
  attachments: [],
  productScopes: [],
  remark: '',
  status: 1,
  createTime: '2026-01-01 10:00:00',
  createBy: 'sys',
  updateTime: '2026-01-01 10:00:00',
  updateBy: 'sys',
};

/** 往来汇总（SupplierDealings）：付款为 null 表示后端判定没有权限（后端 VO 显式输出 null，与接口一致） */
const dealings = (over: object = {}) => ({
  purchaseOrders: 12,
  openOrders: 3,
  creditOrders: 1,
  shipments: 9,
  inTransitShipments: 2,
  receipts: 0,
  payments: null,
  voidPayments: null,
  purchaseReturns: 1,
  unpaid: [
    { currencyCode: 'CNY', amount: 70 },
    { currencyCode: 'USD', amount: 50 },
  ],
  ...over,
});

const renderPage = async () => {
  const r = render(h(App, null, h(SupplierDetailPage)));
  await screen.findByRole('tab', { name: /资料/ });
  return r;
};

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  mockAccess = {
    purchaseOrders: true,
    purchaseShipments: true,
    warehouseReceipts: true,
    financePayments: true,
    purchaseReturns: false,
  };
  (supplierApi.get as jest.Mock).mockResolvedValue(supplier);
  (supplierApi.dealings as jest.Mock).mockResolvedValue(dealings());
  (poApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
  (paymentApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
});

/** UI-139 第 4 批，原型 R46 方案 B：页头汇总 + 视图页签 */
describe('供应商详情的往来单据', () => {
  it('页签按权限显示、带数量；数量为 0 只写名称；后端判定没有权限的不显示', async () => {
    await renderPage();
    const tabs = await screen.findAllByRole('tab');
    await waitFor(() =>
      expect(tabs.map((t) => t.textContent?.replace(/\s+/g, ' '))).toEqual([
        '资料',
        '采购订单 12',
        '发货 9',
        '入库',
      ]),
    );
    // 前端有付款菜单，但汇总接口说没有（null）：页签去掉；没有采购退货菜单：不显示
    expect(screen.queryByRole('tab', { name: /付款/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /采购退货/ })).toBeNull();
  });

  it('页头写未付（按币种）和在途订单', async () => {
    await renderPage();
    expect(await screen.findByText('CNY 70.00 · USD 50.00')).toBeTruthy();
    expect(screen.getByText('未付')).toBeTruthy();
    expect(screen.getByText('在途订单')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('都付清了写 0.00；没有采购订单与应付权限时不显示未付、在途订单', async () => {
    (supplierApi.dealings as jest.Mock).mockResolvedValue(
      dealings({ unpaid: [] }),
    );
    const first = await renderPage();
    expect(await screen.findByText('0.00')).toBeTruthy();
    first.unmount();

    mockAccess = { financePayments: true };
    (supplierApi.dealings as jest.Mock).mockResolvedValue(
      dealings({ unpaid: null, purchaseOrders: null, openOrders: null }),
    );
    await renderPage();
    await waitFor(() => expect(supplierApi.dealings).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('未付')).toBeNull();
    expect(screen.queryByText('在途订单')).toBeNull();
  });

  // 后端显式输出 null（接口契约）；字段缺失（全局配置不输出 null 时的形状）同样去掉
  const noPo = dealings({
    purchaseOrders: null,
    openOrders: null,
    creditOrders: null,
    unpaid: null,
  });
  const { purchaseOrders, openOrders, creditOrders, unpaid, ...noPoMissing } =
    dealings();
  it.each([
    ['为 null', noPo],
    ['字段缺失', noPoMissing],
  ])('汇总回来前照菜单权限显示；回来后%s的页签和页头项去掉', async (_, back) => {
    mockAccess = { ...mockAccess, financePayables: true };
    let resolve: (v: unknown) => void = () => undefined;
    (supplierApi.dealings as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    await renderPage();
    // 汇总还没回来：前端有采购订单、应付菜单，页签和页头项先按菜单显示（数值「—」）
    expect(screen.getByRole('tab', { name: /采购订单/ })).toBeTruthy();
    expect(screen.getByText('未付')).toBeTruthy();
    expect(screen.getByText('在途订单')).toBeTruthy();

    // 后端判定没有采购订单、应付权限（菜单缓存过期、权限刚调整）
    await act(async () => {
      resolve(back);
    });
    await waitFor(() =>
      expect(screen.queryByRole('tab', { name: /采购订单/ })).toBeNull(),
    );
    expect(screen.queryByText('未付')).toBeNull();
    expect(screen.queryByText('在途订单')).toBeNull();
    expect(screen.getByRole('tab', { name: /发货/ })).toBeTruthy();
  });

  it('默认打开资料；切到采购订单按供应商查，记住每人上次选的页签', async () => {
    const first = await renderPage();
    expect(
      screen.getByRole('tab', { name: /资料/ }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(poApi.page).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(await screen.findByRole('tab', { name: /采购订单/ }));
    });
    await waitFor(() =>
      expect(poApi.page).toHaveBeenLastCalledWith(
        expect.objectContaining({ supplierId: 5, page: 1 }),
      ),
    );
    expect(
      [...Object.keys(localStorage)].some((k) =>
        k.startsWith('zhul_supplier_tab:v1:'),
      ),
    ).toBe(true);

    // 快捷筛选「未完成」= 在途订单的口径
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: /未完成 3/ }));
    });
    await waitFor(() =>
      expect(poApi.page).toHaveBeenLastCalledWith(
        expect.objectContaining({ supplierId: 5, shipProgress: 'OPEN' }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /在采购订单列表打开/ }));
    expect(history.push).toHaveBeenCalledWith('/purchase/orders?supplierId=5');

    // 再次打开：直接是上次的页签
    first.unmount();
    await renderPage();
    await waitFor(() =>
      expect(
        screen
          .getByRole('tab', { name: /采购订单/ })
          .getAttribute('aria-selected'),
      ).toBe('true'),
    );
  });

  it('上次选的页签现在没有权限了，回到资料', async () => {
    // 没有登录信息时账号部分是「/anon」（ColumnSettings 的 userKey）；采购退货没有菜单权限
    localStorage.setItem('zhul_supplier_tab:v1:/anon', 'returns');
    await renderPage();
    expect(
      screen.getByRole('tab', { name: /资料/ }).getAttribute('aria-selected'),
    ).toBe('true');
  });
});
