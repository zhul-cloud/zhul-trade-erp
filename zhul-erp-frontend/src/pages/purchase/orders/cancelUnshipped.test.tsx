import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { poApi } from '../service';
import CancelUnshippedModal, { totalAfterCancel } from './CancelUnshippedModal';

jest.mock('@umijs/max', () => ({ request: jest.fn() }));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  poApi: { paid: jest.fn(), cancelUnshipped: jest.fn() },
}));

const po = {
  id: 5,
  currencyCode: 'CNY',
  totalAmount: 13630,
  invoiceRequired: false,
  taxPoint: 0,
  items: [
    {
      id: 1,
      model: '6AV2128-3KB06-0AX0',
      quantity: 1,
      shippedQty: 0,
      unshippedQty: 1,
      unitPrice: 8000,
      soReducedQuantity: 1,
    },
    {
      id: 2,
      model: '6ES7155-6AU01-0BN0',
      quantity: 4,
      shippedQty: 4,
      unshippedQty: 0,
      unitPrice: 800,
    },
    {
      id: 3,
      model: '6ES7131-6BH01-0BA0',
      quantity: 1,
      shippedQty: 1,
      unshippedQty: 0,
      unitPrice: 2800,
    },
  ],
  fees: [{ id: 1, feeName: '优惠', feeType: 2, amount: 370 }],
};
const onDone = jest.fn();
const open = (data: unknown = po) =>
  render(
    React.createElement(
      App,
      null,
      React.createElement(CancelUnshippedModal, {
        open: true,
        po: data as never,
        onClose: jest.fn(),
        onDone,
      }),
    ),
  );
const paid = (method: number) =>
  (poApi.paid as jest.Mock).mockResolvedValue({
    paidAmount: 13630,
    companyPaid: method === 1,
    advancePaid: method === 2,
  });
const ok = () => screen.getByRole('button', { name: /取消型号/ });

beforeEach(() => jest.clearAllMocks());

it('默认带出来源订单减少的数量，算出新合计与供应商欠款，提交', async () => {
  paid(1);
  (poApi.cancelUnshipped as jest.Mock).mockResolvedValue(po);
  open();
  expect(
    await screen.findByText('CNY 8,000.00', { selector: 'b' }),
  ).toBeTruthy();
  expect(screen.getByText('CNY 13,630.00 → CNY 5,630.00')).toBeTruthy();
  expect(screen.getByText(/应付单会标「待退款」/)).toBeTruthy();
  expect(screen.getAllByText('已全部发货')).toHaveLength(2);
  fireEvent.click(ok());
  expect(await screen.findByText('请填写取消原因')).toBeTruthy();
  expect(poApi.cancelUnshipped).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('取消原因'), {
    target: { value: '供应商缺货' },
  });
  fireEvent.click(ok());
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(poApi.cancelUnshipped).toHaveBeenCalledWith(5, {
    items: [{ itemId: 1, quantity: 1 }],
    reason: '供应商缺货',
  });
});

it('员工垫付时写明由垫付人登记已收到退款', async () => {
  paid(2);
  open();
  expect(await screen.findByText(/由垫付人登记「已收到退款」/)).toBeTruthy();
});

it('折价接收冲减过应付：欠款按冲减后的应付算，和应付单一致', async () => {
  (poApi.paid as jest.Mock).mockResolvedValue({
    paidAmount: 13580,
    payableAmount: 13580,
    companyPaid: true,
    advancePaid: false,
  });
  open();
  expect(await screen.findByText('折价、退货冲减')).toBeTruthy();
  // 13580 − (5630 − 50) = 8000
  expect(screen.getByText('CNY 8,000.00', { selector: 'b' })).toBeTruthy();
});

it('没付款时不显示已付款与欠款', async () => {
  (poApi.paid as jest.Mock).mockResolvedValue({
    paidAmount: 0,
    companyPaid: false,
    advancePaid: false,
  });
  open();
  await screen.findByText('CNY 0.00', { selector: 'b' });
  expect(screen.queryByText('供应商欠款')).toBeNull();
});

it('全部型号都取消时不提交', async () => {
  paid(1);
  open({ ...po, items: [po.items[0]] });
  // 应付减到 0，已付全部成为欠款：两行同额
  expect(
    await screen.findAllByText('CNY 13,630.00', { selector: 'b' }),
  ).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('取消原因'), {
    target: { value: '供应商缺货' },
  });
  fireEvent.click(ok());
  expect(await screen.findByText(/请用「取消采购订单」/)).toBeTruthy();
  expect(poApi.cancelUnshipped).not.toHaveBeenCalled();
});

it('用欠款抵扣付的：写明欠款留着抵下一笔', async () => {
  (poApi.paid as jest.Mock).mockResolvedValue({
    paidAmount: 13630,
    companyPaid: false,
    advancePaid: false,
  });
  open();
  expect(await screen.findByText(/可以抵扣这个供应商的下一笔/)).toBeTruthy();
});

it('已付金额没取到时不能提交，重试后保留已填的原因', async () => {
  (poApi.paid as jest.Mock).mockRejectedValueOnce(new Error('网络异常'));
  open();
  await screen.findByText(/已付金额没能加载/);
  expect((ok() as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('取消原因'), {
    target: { value: '供应商缺货' },
  });
  paid(1);
  fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
  await waitFor(() => expect((ok() as HTMLButtonElement).disabled).toBe(false));
  expect((screen.getByLabelText('取消原因') as HTMLInputElement).value).toBe(
    '供应商缺货',
  );
});

it('少发还没处理的数量不能在这里取消', async () => {
  paid(1);
  open({
    ...po,
    items: [
      { ...po.items[0], soReducedQuantity: 0 },
      { ...po.items[1], shippedQty: 3, unshippedQty: 1, pendingShortQty: 1 },
    ],
  });
  expect(await screen.findByText('少发待处理')).toBeTruthy();
  expect(screen.getByText('1 个少发，请在到货差异里处理')).toBeTruthy();
});

it('剩余货款不够抵优惠时就地提示', async () => {
  paid(1);
  open({
    ...po,
    fees: [{ id: 1, feeName: '优惠', feeType: 2, amount: 6500 }],
  });
  // 应付减到 0，已付全部成为欠款：两行同额
  expect(
    await screen.findAllByText('CNY 13,630.00', { selector: 'b' }),
  ).toHaveLength(2);
  fireEvent.click(ok());
  expect(await screen.findByText(/剩余货款不够抵优惠/)).toBeTruthy();
});

it('开票成本跟着货款变；填过开票金额的按比例减，已开票的不变', () => {
  const tax = { ...po, invoiceRequired: true, taxPoint: 10, fees: [] };
  expect(totalAfterCancel(tax as never, { 1: 1 })).toBe(6600);
  expect(
    totalAfterCancel({ ...tax, invoiceAmount: 7000 } as never, { 1: 1 }),
  ).toBe(6300);
  expect(
    totalAfterCancel(
      { ...tax, invoiceAmount: 7000, invoiceStatus: 2 } as never,
      { 1: 1 },
    ),
  ).toBe(6700);
});
