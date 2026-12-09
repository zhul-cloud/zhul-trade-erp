import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { searchCustomers } from '@/services/zhul/masterdata';
import AfterSalesPage from './index';
import { AS_STATUS, afterSalesApi } from './service';

let mockSearch = '';
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useLocation: () => ({ pathname: '/sales/after-sales', search: '' }),
  useModel: () => ({ initialState: {} }),
  // 各用例可改 mockSearch 模拟从工作台带参数进来
  useSearchParams: () => [new URLSearchParams(mockSearch)],
}));
jest.mock('@/services/zhul/masterdata', () => ({ searchCustomers: jest.fn() }));
jest.mock('@/utils/dict', () => ({
  useDictTexts: (type: string) =>
    type === 'after_sales_reason'
      ? [
          { code: 'QUALITY', name: '产品质量' },
          { code: 'TRANSPORT', name: '运输包装' },
        ]
      : [],
}));
jest.mock('./dialogs', () => ({
  CreateAfterSalesModal: () => null,
  useOwnerOptions: () => [],
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  afterSalesApi: { page: jest.fn(), counts: jest.fn(), dueCount: jest.fn() },
}));

beforeEach(() => {
  mockSearch = '';
  jest.clearAllMocks();
  // 状态下拉的数量随列表返回（UI-139 第 8 批）：处理中 3、待客户确认 1、已结案 5
  (afterSalesApi.page as jest.Mock).mockResolvedValue({
    total: 0,
    records: [],
    statusCounts: { 1: 3, 2: 1, 3: 5 },
  });
  (afterSalesApi.counts as jest.Mock).mockResolvedValue({
    open: 3,
    waiting: 1,
    overdue: 2,
    dueSoon: 1,
    closedThisMonth: 4,
  });
  // 快捷筛选的数量按当前条件取：逾期 2，逾期或快到期 3
  (afterSalesApi.dueCount as jest.Mock).mockImplementation(
    (q: { overdue?: boolean }) => Promise.resolve(q.overdue ? 2 : 3),
  );
});

const lastQuery = () => {
  const calls = (afterSalesApi.page as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
};

/** audit UI-067：spec「售后管理页」的客户、原因筛选 */
it('按客户与原因筛选', async () => {
  (afterSalesApi.page as jest.Mock).mockResolvedValue({
    total: 0,
    records: [],
  });
  (afterSalesApi.counts as jest.Mock).mockResolvedValue({});
  (searchCustomers as jest.Mock).mockResolvedValue([
    { id: 5, name: 'Siam Automation' },
  ]);
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  await waitFor(() => expect(afterSalesApi.page).toHaveBeenCalled());

  // ui-redesign 7.1 起：原因在「更多筛选」里，选好后点「查询」生效
  fireEvent.click(screen.getByRole('button', { name: /更多筛选/ }));
  fireEvent.mouseDown(await screen.findByLabelText('原因'));
  fireEvent.click(await screen.findByText('产品质量'));
  fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({ reasonCode: 'QUALITY', page: 1 }),
  );

  const customer = screen.getByLabelText('客户');
  fireEvent.focus(customer);
  fireEvent.mouseDown(customer);
  fireEvent.click(await screen.findByText('Siam Automation'));
  fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({ customerId: 5, reasonCode: 'QUALITY' }),
  );
});

/** 工作台「售后要更新客户」带 overdue=1 和本人：只看逾期、状态放开、带负责人（audit UI-081） */
it('从工作台带 overdue 与负责人进来，重置回到未结案并清掉负责人', async () => {
  mockSearch = 'overdue=1&ownerId=7';
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({ overdue: true, ownerId: 7 }),
  );
  expect(lastQuery().status).toBeUndefined();
  expect(
    screen
      .getByRole('button', { name: /需要更新客户/ })
      .getAttribute('aria-pressed'),
  ).toBe('true');

  fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({
      statuses: [AS_STATUS.OPEN, AS_STATUS.WAITING],
    }),
  );
  expect(lastQuery().overdue).toBeUndefined();
  expect(lastQuery().ownerId).toBeUndefined();
});

it('两个快捷筛选互斥，打开时状态放开；数量为逾期加快到期', async () => {
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({
      statuses: [AS_STATUS.OPEN, AS_STATUS.WAITING],
    }),
  );
  const overdue = await screen.findByRole('button', {
    name: '需要更新客户 2',
  });
  const soon = screen.getByRole('button', { name: '已逾期或快到期 3' });

  fireEvent.click(overdue);
  await waitFor(() => expect(lastQuery()).toMatchObject({ overdue: true }));
  expect(lastQuery().status).toBeUndefined();

  fireEvent.click(soon);
  await waitFor(() => expect(lastQuery()).toMatchObject({ dueSoon: true }));
  expect(lastQuery().overdue).toBeUndefined();
  expect(overdue.getAttribute('aria-pressed')).toBe('false');
});

it('快捷筛选的数量跟当前条件走（不带状态），帮助写口径', async () => {
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  await screen.findByRole('button', { name: '需要更新客户 2' });
  fireEvent.change(screen.getByLabelText('关键词'), {
    target: { value: 'AS-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  await waitFor(() =>
    expect(afterSalesApi.dueCount).toHaveBeenCalledWith({
      keyword: 'AS-1',
      customerId: undefined,
      levelCode: undefined,
      reasonCode: undefined,
      ownerId: undefined,
      overdue: true,
    }),
  );
  const calls = (afterSalesApi.dueCount as jest.Mock).mock.calls;
  expect(calls.every(([q]) => q.status == null && q.statuses == null)).toBe(
    true,
  );
  expect(screen.getByRole('button', { name: '快捷筛选说明' })).toBeTruthy();
});

/** 第 7 批复审：数量只跟除状态外的条件走，切快捷筛选（会放开状态）不重取 */
it('切快捷筛选不重取快捷筛选的数量', async () => {
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  const overdue = await screen.findByRole('button', {
    name: '需要更新客户 2',
  });
  const before = (afterSalesApi.dueCount as jest.Mock).mock.calls.length;
  fireEvent.click(overdue);
  await waitFor(() => expect(lastQuery()).toMatchObject({ overdue: true }));
  expect((afterSalesApi.dueCount as jest.Mock).mock.calls.length).toBe(before);
});

/** UI-139 第 4 批：默认看未结案（处理中 + 待客户确认），逾期的待客户确认单不再被默认视图漏掉 */
it('默认按未结案多状态查询，选具体状态时只传 status', async () => {
  render(React.createElement(App, null, React.createElement(AfterSalesPage)));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({
      statuses: [AS_STATUS.OPEN, AS_STATUS.WAITING],
    }),
  );
  expect(lastQuery().status).toBeUndefined();
  expect(await screen.findByText('未结案 · 4')).toBeTruthy();

  fireEvent.mouseDown(screen.getByLabelText('状态'));
  // 每一项都带数量，已结案的也给（UI-139 第 8 批）
  expect(await screen.findByText('已结案 · 5')).toBeTruthy();
  fireEvent.click(await screen.findByText('待客户确认 · 1'));
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({ status: AS_STATUS.WAITING }),
  );
  expect(lastQuery().statuses).toBeUndefined();
});
