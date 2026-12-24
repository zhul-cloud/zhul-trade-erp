import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { AdjustModal, WithdrawModal } from './CreditModals';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/finance/credits', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

/** BUS-057：启用事业部时，从页面顶部手工调整必须选事业部，不能落到无事业部账户 */
it('启用事业部时手工调整不选事业部不能提交', async () => {
  const adjusted: unknown[] = [];
  (request as jest.Mock).mockImplementation(
    (url: string, opts?: { data?: unknown }) => {
      if (url.includes('/system/business-units')) {
        return Promise.resolve({
          data: { enabled: true, units: [{ id: 7, name: '阿里国际站' }] },
        });
      }
      if (url.includes('/page')) {
        return Promise.resolve({
          data: { records: [{ id: 1, name: 'ACME' }], total: 1 },
        });
      }
      if (url.endsWith('/adjust')) {
        adjusted.push(opts?.data);
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    },
  );
  render(
    React.createElement(
      App,
      null,
      React.createElement(AdjustModal, {
        open: true,
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    ),
  );
  await screen.findByText('事业部');
  const [customerSelect] = screen.getAllByRole('combobox');
  await act(async () => {
    fireEvent.focus(customerSelect);
    fireEvent.mouseDown(customerSelect);
  });
  await act(async () => {
    fireEvent.click(await screen.findByText('ACME'));
  });
  fireEvent.change(screen.getByLabelText('调整金额'), {
    target: { value: '100' },
  });
  fireEvent.change(screen.getByLabelText('人民币价值'), {
    target: { value: '715' },
  });
  fireEvent.change(screen.getByPlaceholderText(/请说明为什么调整/), {
    target: { value: '旧 ERP 余额迁移' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '增加 USD 100.00' }));
  });
  expect(adjusted).toHaveLength(0);
  expect(await screen.findByText('请选择事业部')).toBeTruthy();
});

/** UI-139 第 5 批：手工调整用「增加 / 减少」选方向，金额只录正数，按钮写明方向和金额 */
it('选减少时提交方向 2 和正数金额，人民币价值不填', async () => {
  const adjusted: unknown[] = [];
  (request as jest.Mock).mockImplementation(
    (url: string, opts?: { data?: unknown }) => {
      if (url.includes('/system/business-units')) {
        return Promise.resolve({ data: { enabled: false, units: [] } });
      }
      if (url.endsWith('/adjust')) {
        adjusted.push(opts?.data);
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    },
  );
  render(
    React.createElement(
      App,
      null,
      React.createElement(AdjustModal, {
        open: true,
        account: {
          customerId: 1,
          customerName: 'ACME',
          currencyCode: 'USD',
          available: 300,
        } as never,
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    ),
  );
  await act(async () => {
    fireEvent.click(await screen.findByText('减少'));
  });
  expect(
    (screen.getByLabelText('人民币价值') as HTMLInputElement).disabled,
  ).toBe(true);
  expect(screen.getByText('可用余额 USD 300.00')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('调整金额'), {
    target: { value: '400' },
  });
  fireEvent.change(screen.getByPlaceholderText(/请说明为什么调整/), {
    target: { value: '更正' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '减少 USD 400.00' }));
  });
  expect(adjusted).toHaveLength(0);
  expect(screen.getByText('最多能减少 USD 300.00')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('调整金额'), {
    target: { value: '100' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '减少 USD 100.00' }));
  });
  expect(adjusted).toEqual([
    expect.objectContaining({
      customerId: 1,
      currencyCode: 'USD',
      direction: 2,
      amount: 100,
      amountCny: undefined,
    }),
  ]);
});

/** openspec feedback-1223：余额来自平台收款的退款时，转给客户前提醒先作废再原路退回 */
it.each([
  [1, true],
  [0, false],
])('平台退款转入 %i 张时，转给客户的提醒显示为 %s', async (n, shown) => {
  (request as jest.Mock).mockImplementation((url: string) =>
    Promise.resolve({
      data: url.endsWith('/platform-refunds')
        ? Array.from({ length: n }, () => ({
            refundId: 1,
            refundNo: 'TK20261223001',
            soId: 2,
            soNo: 'SO1',
            currencyCode: 'USD',
            amount: 200,
          }))
        : [],
    }),
  );
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(WithdrawModal, {
          open: true,
          account: {
            customerId: 1,
            customerName: 'ACME',
            currencyCode: 'USD',
            available: 300,
            availableCny: 2100,
            occupied: 0,
            occupiers: [],
          } as never,
          onClose: () => undefined,
          onDone: () => undefined,
        }),
      ),
    );
  });
  expect(!!screen.queryByText('TK20261223001')).toBe(shown);
  expect(!!screen.queryByText(/建议先作废退款单/)).toBe(shown);
});
