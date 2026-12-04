import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import PickOrderModal from './PickOrderModal';
import { refundApi } from './service';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn() },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  refundApi: { refundableOrders: jest.fn() },
}));

const refundableOrders = refundApi.refundableOrders as jest.Mock;

const order = (soId: number, refundable: number, received = 100) => ({
  soId,
  soNo: `SO2026110100${soId}`,
  customerName: 'ACME',
  currencyCode: 'USD',
  totalAmount: 100,
  received,
  refundable,
});

const renderModal = async (onPick = jest.fn()) => {
  await act(async () => {
    render(
      React.createElement(
        App,
        null,
        React.createElement(PickOrderModal, {
          open: true,
          onClose: () => undefined,
          onPick,
        }),
      ),
    );
  });
  return onPick;
};

const openSelect = async () => {
  await act(async () => {
    fireEvent.mouseDown(screen.getByRole('combobox'));
  });
};

beforeEach(() => refundableOrders.mockReset());

/** UI-139 第 5 批：可退订单由后端分页搜索，不再只从订单列表前 20 张里过滤 */
it('打开时取第 1 页可退订单，已退完的置灰写明', async () => {
  refundableOrders.mockResolvedValue({
    total: 2,
    records: [order(1, 70), order(2, 0)],
  });
  await renderModal();
  expect(refundableOrders).toHaveBeenCalledWith({
    keyword: undefined,
    page: 1,
    pageSize: 20,
  });
  await openSelect();
  expect(
    screen.getByText(/SO20261101001 · ACME · 可退 USD 70\.00/),
  ).toBeTruthy();
  const done = screen.getByText(/SO20261101002 · ACME · 已全部退款/);
  expect(done.closest('.ant-select-item-option-disabled')).not.toBeNull();
});

/** 复审：可退为 0 不一定是退完了，迁移订单只有收款状态、到账全是代收的，货款为 0，不能写「已全部退款」 */
it('已到账货款为 0 的写没有可退的货款并置灰，不写已全部退款', async () => {
  refundableOrders.mockResolvedValue({
    total: 1,
    records: [order(3, 0, 0)],
  });
  await renderModal();
  await openSelect();
  const none = screen.getByText(/SO20261101003 · ACME · 没有可退的货款/);
  expect(none.closest('.ant-select-item-option-disabled')).not.toBeNull();
  expect(screen.queryByText(/已全部退款/)).toBeNull();
});

it('输入关键词按后端搜索，选中后下一步带出订单', async () => {
  refundableOrders.mockResolvedValue({ total: 1, records: [order(1, 70)] });
  const onPick = await renderModal();
  await act(async () => {
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'AC' },
    });
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'ACME' },
    });
  });
  // 输入停下后才搜，连续输入只请求最后一次
  await waitFor(() =>
    expect(refundableOrders).toHaveBeenLastCalledWith({
      keyword: 'ACME',
      page: 1,
      pageSize: 20,
    }),
  );
  expect(refundableOrders).toHaveBeenCalledTimes(2);
  await openSelect();
  await act(async () => {
    fireEvent.click(screen.getByText(/SO20261101001 · ACME/));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
  });
  expect(onPick).toHaveBeenCalledWith(1);
});

it('还有下一页时提示已列出几张，滚到底加载下一页并追加', async () => {
  refundableOrders
    .mockResolvedValueOnce({
      total: 21,
      records: Array.from({ length: 20 }, (_, i) => order(i + 1, 10)),
    })
    .mockResolvedValueOnce({ total: 21, records: [order(21, 10)] });
  await renderModal();
  await openSelect();
  expect(screen.getByText('已列出 20 / 21 张，向下滚动加载更多')).toBeTruthy();
  const list = document.querySelector('.rc-virtual-list-holder') as HTMLElement;
  Object.defineProperty(list, 'scrollHeight', { value: 600 });
  Object.defineProperty(list, 'clientHeight', { value: 256 });
  await act(async () => {
    list.scrollTop = 344;
    fireEvent.scroll(list);
  });
  expect(refundableOrders).toHaveBeenLastCalledWith({
    keyword: undefined,
    page: 2,
    pageSize: 20,
  });
  expect(screen.queryByText(/已列出/)).toBeNull();
});
