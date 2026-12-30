import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import FundBalancesPage from './index';
import { fundApi } from './service';

/** 资金余额按事业部看（spec finance/fund-ledger）：只列只适用于它的账户，合计跟着变 */
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn().mockResolvedValue({ data: [] }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/fund-balances', search: '' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('@/utils/businessUnit', () => ({
  ...jest.requireActual('@/utils/businessUnit'),
  useBusinessUnits: () => [
    {
      enabled: true,
      units: [
        { id: 1, name: '一部' },
        { id: 2, name: '二部' },
      ],
    },
    jest.fn(),
  ],
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  fundApi: { balances: jest.fn() },
}));

const account = (accountId: number, units: number[], total: number) => ({
  accountId,
  label: `账户${accountId}`,
  category: 1,
  enabled: true,
  businessUnitIds: units,
  totalCny: total,
  lines: [{ currencyCode: 'CNY', balance: total, balanceCny: total, rate: 1 }],
});

it('选事业部后只剩专属账户，共用账户只在全公司里', async () => {
  (fundApi.balances as jest.Mock).mockResolvedValue({
    asOf: '2026-12-30',
    startDate: '2026-12-30',
    totalCny: 1110,
    accounts: [
      account(11, [1], 100),
      account(12, [2], 10),
      account(13, [1, 2], 500),
      account(14, [], 500),
    ],
  });
  await act(async () => {
    render(
      React.createElement(App, null, React.createElement(FundBalancesPage)),
    );
  });
  expect(screen.getByText('账户14')).toBeTruthy();
  expect(document.body.textContent).toContain('1,110.00');
  await act(async () => {
    fireEvent.click(screen.getByText('一部', { selector: '.ant-segmented *' }));
  });
  expect(screen.getByText('账户11')).toBeTruthy();
  for (const other of ['账户12', '账户13', '账户14'])
    expect(screen.queryByText(other)).toBeNull();
  expect(document.body.textContent).not.toContain('1,110.00');
});
