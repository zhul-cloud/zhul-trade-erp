import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { BatchModal, batchTotal } from './BatchModal';

const draft = {
  currencyCode: 'CNY',
  goods: 41800,
  fees: 120,
  feeName: '运费',
  hasFees: true,
  invoiceRequired: false,
  taxPoint: 0,
  invoiceAmount: null,
};
const lines = [
  { itemId: 1, model: 'A-1', soNo: 'SO1', quantity: 10, unitPrice: 980 },
  { itemId: 2, model: 'B-1', soNo: 'SO2', quantity: 100, unitPrice: 320 },
];
const show = (models: number, onConfirm = jest.fn(() => Promise.resolve())) => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(BatchModal, {
        lines,
        models,
        draft,
        supplierName: '示例供应商',
        defaultShipDate: '2099-01-05',
        onClose: () => undefined,
        onConfirm,
      }),
    ),
  );
  return onConfirm;
};
const ok = () =>
  screen.getByRole('button', { name: /^下\s*单$/ }) as HTMLButtonElement;

it('合计：费用只在勾选时计入，开票金额按货款比例拆', () => {
  const l = [{ unitPrice: 100, take: 3 }];
  expect(batchTotal(l, draft, false)).toBe(300);
  expect(batchTotal(l, draft, true)).toBe(420);
  const invoiced = { ...draft, goods: 1000, invoiceRequired: true };
  expect(
    batchTotal(l, { ...invoiced, taxPoint: 10, invoiceAmount: 2000 }, false),
  ).toBe(batchTotal(l, { ...invoiced, taxPoint: 20 }, false));
});

it('可以只下一部分数量，费用默认留在草稿', async () => {
  const onConfirm = show(4);
  expect(screen.getByText('CNY 41,800.00')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('B-1 这次下单'), {
    target: { value: '60' },
  });
  expect(screen.getByText('CNY 29,000.00')).toBeTruthy();
  fireEvent.click(ok());
  await waitFor(() =>
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [
          { itemId: 1, quantity: 10 },
          { itemId: 2, quantity: 60 },
        ],
        withFees: false,
        expectedShipDate: '2099-01-05',
      }),
    ),
  );
});

it('数量清空时不能下单；全部选全等于整单下单，费用一起', () => {
  show(2);
  expect(screen.getByText(/这张草稿整单下单/)).toBeTruthy();
  expect(screen.getByText('CNY 41,920.00')).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.change(screen.getByLabelText('A-1 这次下单'), {
    target: { value: '' },
  });
  expect(ok().disabled).toBe(true);
});
