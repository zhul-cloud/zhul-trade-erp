import { act, render, screen } from '@testing-library/react';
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

/** UI-139 第 6 批 C1：没结汇的外币收款，人民币是估算数，叫「预计人民币」、前加 ≈ */
it('估算汇率折出的人民币写「预计人民币 ≈」，按结汇的写「实收人民币」', async () => {
  (receiptDocApi.detail as jest.Mock).mockResolvedValue(doc(3));
  const view = render(
    React.createElement(App, null, React.createElement(ReceiptDocDetail)),
  );
  expect(await screen.findByText('预计人民币')).toBeTruthy();
  expect(screen.getByText(/≈ CNY 3,803\.80/)).toBeTruthy();
  expect(screen.queryByText('实收人民币')).toBeNull();
  view.unmount();

  (receiptDocApi.detail as jest.Mock).mockResolvedValue(doc(4));
  await act(async () => {
    render(
      React.createElement(App, null, React.createElement(ReceiptDocDetail)),
    );
  });
  expect(await screen.findByText('实收人民币')).toBeTruthy();
});

/** UI-139 第 6 批 C1、第 7 批：部分结汇时按算式拆成已结汇（确定数）+ 未结汇（估算）≈ 预计人民币 */
it('部分结汇时写「已结汇 CNY x + 未结汇 USD y（≈ CNY w）≈ 预计人民币 CNY z」', async () => {
  const d = doc(1);
  (receiptDocApi.detail as jest.Mock).mockResolvedValue({
    ...d,
    // 后端：实收人民币 = 已结汇人民币 + 未结汇 × 估算汇率；未结汇人民币 = 实收人民币 − 已结汇人民币
    receipt: { ...d.receipt, netAmountCny: 3788.8 },
    settlements: [
      {
        settlementId: 1,
        settleNo: 'JH20261201001',
        settleDate: '2026-12-01',
        amount: 300,
        exchangeRate: 7.1,
        amountCny: 2130,
      },
    ],
    unsettledAmount: 232,
    unsettledAmountCny: 1658.8,
  });
  await act(async () => {
    render(
      React.createElement(App, null, React.createElement(ReceiptDocDetail)),
    );
  });
  const formula = (await screen.findByText('已结汇')).closest('[data-formula]');
  expect(formula?.textContent).toMatch(
    // 运算符：看到的符号 + 读屏念的中文
    /^已结汇CNY 2,130\.00\+加未结汇USD 232\.00≈ CNY 1,658\.80≈约等于预计人民币.*CNY 3,788\.80$/,
  );
  // 结论是估算：名称旁有口径说明
  expect(screen.getByRole('button', { name: '预计人民币说明' })).toBeTruthy();
});
