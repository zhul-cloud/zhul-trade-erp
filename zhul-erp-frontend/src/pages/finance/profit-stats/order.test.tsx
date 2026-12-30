import { act, fireEvent, render, screen } from '@testing-library/react';
import { history } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import OrderProfitPage from './order';
import { profitApi } from './service';

/** 订单利润页（spec finance/order-profit） */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: ({ children, to }: { children: unknown; to: string }) =>
    jest.requireActual('react').createElement('a', { href: to }, children),
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({ salesOrders: true }),
  useLocation: () => ({ pathname: '/finance/profit-stats/orders/7' }),
  useModel: () => ({ initialState: {} }),
  useParams: () => ({ id: '7' }),
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  profitApi: { order: jest.fn(), orderByNo: jest.fn() },
}));

const base = {
  soId: 7,
  soNo: 'SO7',
  salesDate: '2026-12-05',
  currencyCode: 'USD',
  totalAmount: 1000,
  cancelled: false,
};

const full = {
  ...base,
  revenue: 6550,
  refund: 0,
  cost: 5000,
  profit: 1550,
  profitRate: 23.66,
  fxDiff: 60,
  profitAfterFx: 1610,
  profitAfterFxRate: 24.36,
  finished: false,
  pending: ['USD 600.00 还没结汇'],
  receivedAmount: 1000,
  paid: true,
  settleTotal: 1000,
  settledTotal: 400,
  legacyRate: false,
  revenueRows: [
    {
      label: '客户付款',
      receiptId: 1,
      receiptNo: 'SK1',
      currencyCode: 'USD',
      amount: 1000,
      rate: 6.55,
      amountCny: 6550,
    },
  ],
  refunds: [],
  costRows: [
    {
      label: '采购货款',
      amountCny: 5000,
      sources: [{ type: 'PO', id: 3, no: 'PO3', amount: 5000 }],
    },
  ],
  fxRows: [
    {
      receiptId: 1,
      receiptNo: 'SK1',
      currencyCode: 'USD',
      amount: 400,
      settlementId: 2,
      settleNo: 'JH2',
      settleDate: '2026-12-10',
      settleRate: 6.7,
      bookRate: 6.55,
      actualCny: 2680,
      bookCny: 2620,
      diffCny: 60,
      differenceId: 9,
      differenceNo: 'HD9',
      differenceStatus: 2,
      legacy: false,
    },
    {
      receiptId: 1,
      receiptNo: 'SK1',
      currencyCode: 'USD',
      amount: 600,
      bookRate: 6.55,
      bookCny: 3930,
      legacy: false,
    },
  ],
  costDetail: { lines: [] },
};

const show = async (p: object) => {
  (profitApi.order as jest.Mock).mockResolvedValue(p);
  await act(async () => {
    render(
      React.createElement(App, null, React.createElement(OrderProfitPage)),
    );
  });
};

it('暂估：算式、还差的项、来源单据和没结汇的部分都列出来', async () => {
  await show(full);
  expect(screen.getByText('暂估')).toBeTruthy();
  expect(screen.getByText('CNY 1,610.00')).toBeTruthy();
  expect(
    screen.getByText('还差 1 项才是最终结果：USD 600.00 还没结汇'),
  ).toBeTruthy();
  expect(screen.getByText('还没结汇')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'PO3' }).getAttribute('href')).toBe(
    '/purchase/orders/3',
  );
  expect(screen.getByRole('link', { name: 'HD9' })).toBeTruthy();
});

it('最终：没有待办提示', async () => {
  await show({ ...full, finished: true, pending: [] });
  expect(screen.getByText('最终')).toBeTruthy();
  expect(screen.queryByText(/才是最终结果/)).toBeNull();
});

it('已取消的订单不计算利润', async () => {
  await show({ ...base, cancelled: true });
  expect(screen.getByText('订单已取消，不计算利润')).toBeTruthy();
});

it('补发订单可以打开原订单的利润', async () => {
  await show({ ...base, replacementOfId: 5, replacementOfNo: 'SO5' });
  fireEvent.click(screen.getByRole('button', { name: '查看原订单利润' }));
  expect(history.push).toHaveBeenCalledWith('/finance/profit-stats/orders/5');
});
