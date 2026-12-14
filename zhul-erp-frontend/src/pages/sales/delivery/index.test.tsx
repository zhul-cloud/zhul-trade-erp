import { render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { customerDateOf } from './ArrivalDrawer';
import DeliveryPage from './index';
import { arrivalBreakdown, deliveryApi } from './service';

let mockSearch = '';
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/sales/delivery', search: mockSearch }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  deliveryApi: { arrivals: jest.fn(), shipments: jest.fn() },
}));

const row = {
  soId: 1,
  soNo: 'SO1',
  customerName: 'ACROBOT',
  totalQty: 130,
  arrivedQty: 84,
  newQty: 24,
  fullCount: 2,
  partialCount: 1,
  pendingCount: 1,
  status: 1,
};

beforeEach(() => {
  mockSearch = '';
  jest.clearAllMocks();
  (deliveryApi.arrivals as jest.Mock).mockResolvedValue({
    total: 1,
    records: [row],
    statusCounts: { 1: 4, 2: 6, 3: 2 },
  });
  (deliveryApi.shipments as jest.Mock).mockResolvedValue({
    total: 0,
    records: [],
    statusCounts: { 1: 3, 2: 5 },
  });
});

// 用 createElement：本文件里 React 只给 JSX 用时会被 babel 当成类型导入删掉
const renderPage = () =>
  render(React.createElement(App, null, React.createElement(DeliveryPage)));

describe('交付跟进列表', () => {
  it('默认看到货页签的「有新到货」，两个页签都带待办数', async () => {
    renderPage();
    await screen.findByText('已到 84 / 130 件');
    expect(deliveryApi.arrivals).toHaveBeenCalledWith(
      expect.objectContaining({ status: 1, page: 1 }),
    );
    expect(screen.getByText('新到 24 件 ·')).toBeTruthy();
    expect(screen.getByText('已到 84 / 130 件')).toBeTruthy();
    // 另一个页签只取一次数量
    await waitFor(() =>
      expect(deliveryApi.shipments).toHaveBeenCalledWith({
        page: 1,
        pageSize: 1,
      }),
    );
  });

  it('工作台带 tab=ship&status=1 进来时直接看待发清单', async () => {
    mockSearch = '?tab=ship&status=1';
    renderPage();
    await waitFor(() =>
      expect(deliveryApi.shipments).toHaveBeenCalledWith(
        expect.objectContaining({ status: 1, page: 1, pageSize: 20 }),
      ),
    );
  });
});

describe('到货清单的计算', () => {
  // 不在测试里引用 service 的类型：被 jest.mock 的模块再做类型标注时 babel 转换会报错
  const line = (p: Record<string, unknown>) =>
    ({
      soItemId: 1,
      model: 'M',
      quantity: 10,
      arrived: 4,
      pending: 6,
      photos: [],
      bufferDays: 3,
      ...p,
    }) as never;

  it('给客户的日期 = 推算日期 + 风险天数，手填优先', () => {
    const l = line({ baseDate: '2026-12-16' });
    expect(customerDateOf(l)).toBe('2026-12-19');
    expect(customerDateOf(l, { bufferDays: 0 })).toBe('2026-12-16');
    expect(customerDateOf(l, { bufferDays: 5, manualDate: '2027-01-02' })).toBe(
      '2027-01-02',
    );
  });

  it('推算不出或已超时，又没手填：清单写 TBC', () => {
    expect(customerDateOf(line({}))).toBeUndefined();
    expect(
      customerDateOf(line({ baseDate: '2026-12-01', late: true })),
    ).toBeUndefined();
  });

  it('到货摘要按到齐、部分、未到排，全到时写已全部到货', () => {
    expect(arrivalBreakdown(row as never)).toBe('到齐 2 · 部分 1 · 未到 1');
    expect(
      arrivalBreakdown({
        ...row,
        fullCount: 4,
        partialCount: 0,
        pendingCount: 0,
      } as never),
    ).toBe('已全部到货');
  });
});
