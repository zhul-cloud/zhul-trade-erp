import { act, fireEvent, render, screen } from '@testing-library/react';
import { request } from '@umijs/max';
import { App } from 'antd';
import React from 'react';
import { AddItemsModal } from './AddItemsModal';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/sales/pi/1', search: '' }),
  useModel: () => ({ initialState: {} }),
}));

const api = request as jest.Mock;
const quotation = (id: number, ...models: [number, string][]) => ({
  quotationId: id,
  quotationNo: `QT-${id}`,
  status: 2,
  statusName: '已发送',
  currencyCode: 'USD',
  totalAmount: 100,
  items: models.map(([itemId, model]) => ({
    quotationItemId: itemId,
    model,
    brand: 'Siemens',
    quantity: 2,
    unitPrice: 10,
  })),
  fees: [],
});
const pi = {
  id: 9,
  customerId: 5,
  customerName: 'ACME',
  currencyCode: 'USD',
  version: { items: [{ quotationItemId: 1 }] },
};
const PAGES: Record<string, object> = {
  '|1': {
    total: 12,
    records: [quotation(1, [1, 'A-IN-PI'], [2, 'A-FREE'])],
  },
  '|2': { total: 12, records: [quotation(2, [3, 'B-FREE'])] },
  'C|1': { total: 1, records: [quotation(3, [4, 'C-FREE'])] },
};
let fail = false;
const added = jest.fn();
const closed = jest.fn();

const show = async () => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(AddItemsModal, {
        pi: pi as never,
        open: true,
        onClose: closed,
        onAdded: added,
      }),
    ),
  );
};
const box = (model: string) =>
  screen.getByRole('checkbox', {
    name: new RegExp(model),
  }) as HTMLInputElement;

beforeEach(() => {
  fail = false;
  added.mockReset();
  closed.mockReset();
  api.mockReset();
  api.mockImplementation(
    (
      url: string,
      opts?: { params?: { keyword?: string; page: number }; data?: unknown },
    ) => {
      if (url.endsWith('/items')) return Promise.resolve({ data: { id: 9 } });
      if (fail) return Promise.reject(new Error('服务器开小差了'));
      const key = `${opts?.params?.keyword ?? ''}|${opts?.params?.page}`;
      return Promise.resolve({ data: PAGES[key] ?? { total: 0, records: [] } });
    },
  );
});

it('翻页、换搜索词时已选保留，可以移除，一次添加', async () => {
  await show();
  expect(await screen.findByText('A-FREE')).toBeTruthy();
  expect(box('A-IN-PI').disabled).toBe(true);
  expect(screen.getByText('已在这张 PI 中')).toBeTruthy();
  fireEvent.click(box('A-FREE'));
  await act(async () => fireEvent.click(screen.getByTitle('2')));
  expect(await screen.findByText('B-FREE')).toBeTruthy();
  fireEvent.click(box('B-FREE'));

  // 换搜索词回到第 1 页
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'C' } });
  expect(await screen.findByText('1 张 USD 报价单含「C」')).toBeTruthy();
  // 命中的字包在 <mark> 里，读出的名称中间可能有空格
  fireEvent.click(box('C ?-FREE'));
  fireEvent.click(screen.getByRole('button', { name: '已选 3 个型号' }));
  expect(screen.getByText('A-FREE')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '移除 A-FREE' }));
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: '添加 2 个型号' })),
  );
  const call = api.mock.calls.find(([u]) => u.endsWith('/items'));
  expect(call?.[1].data).toEqual({
    items: [{ quotationItemId: 3 }, { quotationItemId: 4 }],
  });
  expect(added).toHaveBeenCalledWith({ id: 9 });
});

it('搜不到时写明关键词，可以清除搜索', async () => {
  await show();
  await screen.findByText('A-FREE');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ZZZ' } });
  expect(await screen.findByText('没有含「ZZZ」的 USD 报价单')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '清除搜索' }));
  expect(await screen.findByText('A-FREE')).toBeTruthy();
});

it('已选了型号时关闭先确认，没选直接关', async () => {
  await show();
  await screen.findByText('A-FREE');
  fireEvent.click(box('A-FREE'));
  fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
  expect(
    (await screen.findAllByText('放弃已选的 1 个型号？')).length,
  ).toBeGreaterThan(0);
  expect(closed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '继续选择' }));
  fireEvent.click(box('A-FREE'));
  fireEvent.click(screen.getAllByRole('button', { name: /取\s*消/ })[0]);
  expect(closed).toHaveBeenCalledTimes(1);
});

it('加载失败可以重试', async () => {
  fail = true;
  await show();
  expect(await screen.findByText(/报价单没能加载/)).toBeTruthy();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
  expect(await screen.findByText('A-FREE')).toBeTruthy();
});
