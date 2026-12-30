import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { ConvertOrderModal } from './dialogs';
import { NotifyPurchaseModal } from './purchaseHold';

const mockCalls: { url: string; data?: Record<string, unknown> }[] = [];
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn((url: string, o?: { data?: Record<string, unknown> }) => {
    mockCalls.push({ url, data: o?.data });
    return Promise.resolve({ data: { id: 9, soNo: 'SO9' } });
  }),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/', search: '' }),
  useModel: () => ({ initialState: {} }),
  Link: (p: { children: unknown }) => p.children,
}));
beforeEach(() => {
  mockCalls.length = 0;
});

const pi = (receiptStatus: number) =>
  ({
    id: 1,
    piNo: 'PI1',
    currencyCode: 'USD',
    currentVersionNo: 1,
    receiptStatus,
    receivedAmount: 0,
    receipts: [],
    version: { totalAmount: 100 },
  }) as any;
const convert = (receiptStatus: number) => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(ConvertOrderModal, {
        open: true,
        pi: pi(receiptStatus),
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    ),
  );
  return screen.getByRole('button', { name: '转成订单' }) as HTMLButtonElement;
};
const sent = () => mockCalls.find((c) => c.url.endsWith('/convert'))?.data;

it('客户没付款：两个选项都不默认，选「暂不采购」即可转', async () => {
  const ok = convert(1);
  expect(ok.disabled).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: /暂不采购/ }));
  expect(ok.disabled).toBe(false);
  fireEvent.click(ok);
  await waitFor(() =>
    expect(sent()).toMatchObject({ purchaseHold: true, payLater: false }),
  );
});

it('选「先采购后收款」要写原因', async () => {
  const ok = convert(1);
  fireEvent.click(screen.getByRole('radio', { name: /先采购后收款/ }));
  expect(ok.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('先采购的原因'), {
    target: { value: '老客户' },
  });
  fireEvent.click(ok);
  await waitFor(() =>
    expect(sent()).toMatchObject({
      purchaseHold: false,
      payLater: true,
      payLaterReason: '老客户',
    }),
  );
});

it('通知采购要写原因', async () => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(NotifyPurchaseModal, {
        order: { id: 9, soNo: 'SO9', models: 3, purchasers: ['李四'] },
        onClose: () => undefined,
        onDone: () => undefined,
      }),
    ),
  );
  expect(
    screen.getByText('3 个型号会进入采购需求，并通知采购员 李四'),
  ).toBeTruthy();
  const ok = screen.getByRole('button', {
    name: '通知采购',
  }) as HTMLButtonElement;
  expect(ok.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('先采购的原因'), {
    target: { value: '货期紧' },
  });
  fireEvent.click(ok);
  await waitFor(() =>
    expect(
      mockCalls.find((c) => c.url.endsWith('/9/notify-purchase'))?.data,
    ).toEqual({ reason: '货期紧' }),
  );
});
