import { render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import ReceiptDocDetail from './detail';
import { receiptDocApi } from './service';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: ({ children }: { children?: unknown }) => children,
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/receipts/5', search: '' }),
  useModel: () => ({ initialState: {} }),
  useParams: () => ({ id: '5' }),
}));
jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn(), setTitle: jest.fn() },
}));
jest.mock('@/components/DocFiles', () => ({ DocFilesCard: () => null }));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  receiptDocApi: { detail: jest.fn() },
}));

const doc = (rateSource: number) => ({
  receipt: {
    id: 5,
    receiptNo: 'SK20261128001',
    status: 1,
    currencyCode: 'USD',
    amount: 532,
    platformFee: 0,
    feeDiff: 0,
    netAmount: 532,
    exchangeRate: 7.15,
    rateSource,
    netAmountCny: 3803.8,
    receiptDate: '2026-11-28',
  },
  files: [],
  attachments: [],
  settlements: [],
  editable: false,
});

/** 到账时按记账汇率确定人民币，结汇前后都写「实收人民币」（openspec fx-difference-confirm） */
it('没结汇也写确定的实收人民币，汇率写明来源', async () => {
  (receiptDocApi.detail as jest.Mock).mockResolvedValue(doc(3));
  render(React.createElement(App, null, React.createElement(ReceiptDocDetail)));
  expect(await screen.findByText('实收人民币')).toBeTruthy();
  expect(screen.getByText('CNY 3,803.80')).toBeTruthy();
  expect(screen.getByText('记账汇率')).toBeTruthy();
  expect(screen.getByText(/最近一次结汇/)).toBeTruthy();
  expect(screen.queryByText(/≈|预计/)).toBeNull();
});

it('部分结汇：结汇列表带汇兑差额，未结汇写账面人民币', async () => {
  const d = doc(3);
  (receiptDocApi.detail as jest.Mock).mockResolvedValue({
    ...d,
    settlements: [
      {
        settlementId: 1,
        settleNo: 'JH20261201001',
        settleDate: '2026-12-01',
        amount: 300,
        exchangeRate: 7.1,
        amountCny: 2130,
        diffCny: -15,
        differenceId: 8,
        differenceNo: 'HD20261201001',
        differenceStatus: 1,
      },
    ],
    unsettledAmount: 232,
    unsettledAmountCny: 1658.8,
  });
  render(React.createElement(App, null, React.createElement(ReceiptDocDetail)));
  expect(await screen.findByText('-15.00')).toBeTruthy();
  expect(
    screen.getByText(/未结汇 USD 232\.00，账面 CNY 1,658\.80/),
  ).toBeTruthy();
  expect(screen.getByText('CNY 3,803.80')).toBeTruthy();
});
