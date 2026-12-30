import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import MonthlyExpensePage from './index';
import { PAY_MODE } from './service';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: (p: { children: string }) => p.children,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/expenses/monthly', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const data = {
  month: '2026-12',
  sourceMonth: '2026-11',
  occurDate: '2026-12-31',
  canPay: true,
  categories: [
    { code: 'RENT', name: '房租' },
    { code: 'PLATFORM', name: '平台费' },
  ],
  rows: [
    {
      category: 'RENT',
      name: '12月份房租',
      payeeType: 4,
      payeeName: '示例房东',
      lastAmount: 1000.1,
      payMode: PAY_MODE.LATER,
    },
    { category: 'PLATFORM', payMode: PAY_MODE.LATER },
  ],
  registered: [],
  otherCount: 0,
  otherAmount: 0,
  amortized: [],
};
it('改金额后提交，按改后的金额登记并显示结果', async () => {
  const posted: { rows: { amount: number }[]; month: string }[] = [];
  (request as jest.Mock).mockImplementation(
    (url: string, opts?: { method?: string; data?: never }) => {
      if (url.endsWith('/expenses/monthly')) {
        if (opts?.method === 'POST') {
          posted.push(opts.data as never);
          return Promise.resolve({
            data: {
              month: '2026-12',
              total: 1200,
              expenses: [
                {
                  id: 1,
                  no: 'FE001',
                  name: '12月份房租',
                  amount: 1200,
                  proofMissing: false,
                },
              ],
              payments: [],
            },
          });
        }
        return Promise.resolve({ data });
      }
      return Promise.resolve({ data: [] });
    },
  );
  render(
    React.createElement(App, null, React.createElement(MonthlyExpensePage)),
  );
  const input = await screen.findByRole('spinbutton', {
    name: '12月份房租 金额',
  });
  fireEvent.change(input, { target: { value: '1200' } });
  fireEvent.click(screen.getByRole('button', { name: '提交 1 项' }));
  const dialog = await screen.findByRole('dialog');
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: /^提\s*交$/ }));
  });
  expect(posted[0].month).toBe('2026-12');
  expect(posted[0].rows).toHaveLength(1);
  expect(posted[0].rows[0].amount).toBe(1200);
  expect(await screen.findByText('FE001')).toBeTruthy();
});
