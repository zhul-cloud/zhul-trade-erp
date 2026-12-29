import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { orderApi } from '../service';
import { PartialCancelModal, PartialCancelRecords } from './partialCancel';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  orderApi: {
    partialCancelReasons: jest.fn(),
    partialCancelPreview: jest.fn(),
    partialCancel: jest.fn(),
  },
}));

const refund = (id: number, reason: string, available = 1370) => ({
  id,
  refundNo: `TK2026120900${id}`,
  refundDate: '2026-12-09',
  reason,
  reasonName: '少发',
  methodName: '转客户余额',
  amount: available,
  available,
});
const mockPreview = (refunds: ReturnType<typeof refund>[]) =>
  (orderApi.partialCancelPreview as jest.Mock).mockImplementation(
    (_: number, body: { refundIds?: number[] }) => {
      const picked = refunds.filter((r) => body.refundIds?.includes(r.id));
      const offset = Math.min(
        1370,
        picked.reduce((n, r) => n + r.available, 0),
      );
      return Promise.resolve({
        currencyCode: 'USD',
        itemAmountBefore: 2695.33,
        itemAmountAfter: 1325.33,
        discountBefore: 0,
        discountAfter: 0,
        totalBefore: 2695.33,
        totalAfter: 1325.33,
        received: 2695.33,
        overpaidAfter: 1370 - offset,
        refundOffset: offset,
        refunds,
        items: [
          {
            itemId: 1,
            model: '6AV2128-3KB06-0AX0',
            quantity: 1,
            quantityBefore: 1,
            quantityAfter: 0,
            amount: 1370,
            tracked: false,
            unplaced: 0,
            drafts: [],
            held: 0,
            ordered: [],
            untracked: 1,
          },
        ],
      });
    },
  );

const order = {
  id: 9,
  soNo: 'SO20261204002',
  currencyCode: 'USD',
  items: [
    {
      id: 1,
      model: '6AV2128-3KB06-0AX0',
      quantity: 1,
      unitPrice: 1370,
      cancelledQuantity: 0,
      cancellableQty: 1,
      outboundQty: 0,
    },
    {
      id: 2,
      model: '6ES7155-6AU01-0BN0',
      quantity: 4,
      unitPrice: 150,
      cancelledQuantity: 0,
      cancellableQty: 4,
      outboundQty: 0,
    },
  ],
};

const toConfirm = async () => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(PartialCancelModal, {
        order: order as never,
        open: true,
        onClose: jest.fn(),
        onDone: jest.fn(),
      }),
    ),
  );
  fireEvent.change(screen.getAllByRole('spinbutton')[0], {
    target: { value: '1' },
  });
  await waitFor(() => expect(orderApi.partialCancelReasons).toHaveBeenCalled());
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: /下一步/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
};

beforeEach(() => {
  jest.clearAllMocks();
  (orderApi.partialCancelReasons as jest.Mock).mockResolvedValue({
    OUT_OF_STOCK: '供应商缺货',
  });
  (orderApi.partialCancel as jest.Mock).mockResolvedValue(order);
});

it('只有一张少发退款时默认勾选，提交带上退款单', async () => {
  mockPreview([refund(1, 'SHORT')]);
  await toConfirm();
  const box = (await screen.findByRole('checkbox', {
    name: /TK20261209001/,
  })) as HTMLInputElement;
  await waitFor(() => expect(box.checked).toBe(true));
  expect(screen.getByText('抵扣后待处理多收')).toBeTruthy();
  expect(screen.queryByText(/这张订单已退过/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '部分取消' }));
  await waitFor(() => expect(orderApi.partialCancel).toHaveBeenCalled());
  expect(
    (orderApi.partialCancel as jest.Mock).mock.calls[0][1].refundIds,
  ).toEqual([1]);
});

it('取消勾选后提醒可能重复退款', async () => {
  mockPreview([refund(1, 'SHORT')]);
  await toConfirm();
  const box = await screen.findByRole('checkbox', { name: /TK20261209001/ });
  await waitFor(() => expect((box as HTMLInputElement).checked).toBe(true));
  fireEvent.click(box);
  expect(
    await screen.findByText(/这张订单已退过 USD 1,370.00.*避免重复退款/),
  ).toBeTruthy();
});

it('连续勾选两张、后一张预览失败：勾选退回到当前清单对应的退款', async () => {
  const refunds = [refund(1, 'SHORT', 500), refund(2, 'SHORT', 870)];
  mockPreview(refunds);
  await toConfirm();
  await screen.findByRole('checkbox', { name: /TK20261209001/ });
  (orderApi.partialCancelPreview as jest.Mock).mockRejectedValue(
    new Error('网络错误'),
  );
  const boxes = () => screen.getAllByRole('checkbox') as HTMLInputElement[];
  fireEvent.click(boxes()[0]);
  fireEvent.click(boxes()[1]);
  await waitFor(() =>
    expect(boxes().map((b) => b.checked)).toEqual([false, false]),
  );
});

it.each([
  ['其他原因的退款', [refund(1, 'QUALITY')]],
  ['有两张退款', [refund(1, 'SHORT', 500), refund(2, 'SHORT', 870)]],
])('%s不默认勾选', async (_, refunds) => {
  mockPreview(refunds);
  await toConfirm();
  await screen.findByRole('checkbox', { name: /TK20261209001/ });
  for (const c of screen.getAllByRole('checkbox'))
    expect((c as HTMLInputElement).checked).toBe(false);
});

it('预览没回来就返回上一步或关闭，迟到的结果不跳到确认页', async () => {
  let done: (v: unknown) => void = () => undefined;
  (orderApi.partialCancelPreview as jest.Mock).mockReturnValue(
    new Promise((r) => {
      done = r;
    }),
  );
  const modal = (open: boolean) =>
    React.createElement(
      App,
      null,
      React.createElement(PartialCancelModal, {
        order: order as never,
        open,
        onClose: jest.fn(),
        onDone: jest.fn(),
      }),
    );
  const r = render(modal(true));
  fireEvent.change(screen.getAllByRole('spinbutton')[0], {
    target: { value: '1' },
  });
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: /下一步/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
  r.rerender(modal(false));
  r.rerender(modal(true));
  await act(async () => {
    done({ items: [], refunds: [] });
  });
  expect(screen.queryByText('确认部分取消')).toBeNull();
});

it('没有可抵的退款时不显示这一块', async () => {
  mockPreview([]);
  await toConfirm();
  await screen.findByText(/采购与库存会这样处理/);
  expect(screen.queryByText('抵扣已有退款')).toBeNull();
});

it('取消记录写明抵扣了多少退款', () => {
  render(
    React.createElement(PartialCancelRecords, {
      order: {
        currencyCode: 'USD',
        partialCancels: [
          {
            id: 1,
            model: '6AV2128-3KB06-0AX0',
            quantity: 1,
            amount: 1370,
            reasonName: '供应商缺货',
            result: '只改订单',
            refundOffset: 1370,
            createTime: '2026-12-29T10:00:00',
          },
        ],
      },
    } as never),
  );
  expect(screen.getByText(/抵扣已有退款 USD 1,370.00/)).toBeTruthy();
});
