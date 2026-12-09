import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { poApi } from '../service';
import PurchaseOrderList from './index';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  request: jest.fn(() => Promise.resolve({ data: [] })),
  useAccess: () => ({}),
  useLocation: () => ({ pathname: '/purchase/orders', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [new URLSearchParams()],
  Link: (p: { children: unknown }) => p.children,
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([])),
}));
jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  poApi: {
    ...jest.requireActual('../service').poApi,
    page: jest.fn(),
    stats: jest.fn(),
  },
}));

const lastQuery = () => (poApi.page as jest.Mock).mock.calls.at(-1)?.[0];

/** 增量 purchase-order：快捷筛选「逾期未发」只按这一个条件查，取消后回到默认的最近 3 个月 */
it('点「逾期未发」只按发货进度查，再点一次回到默认条件', async () => {
  (poApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
  (poApi.stats as jest.Mock).mockResolvedValue({
    monthOrderedCny: 0,
    monthOrderedCount: 0,
    monthBargain: 0,
    monthBargainRate: null,
    drafts: 0,
    pendingShip: 2,
    overdueShip: 1,
    staleDrafts: 0,
    orderCancelled: 0,
  });
  render(
    React.createElement(App, null, React.createElement(PurchaseOrderList)),
  );
  await waitFor(() => expect(lastQuery()?.orderFrom).toBeTruthy());

  const quick = await screen.findByRole('button', { name: /逾期未发 1/ });
  await act(async () => {
    fireEvent.click(quick);
  });
  await waitFor(() => expect(lastQuery()?.shipProgress).toBe('OVERDUE'));
  expect(lastQuery()?.orderFrom).toBeUndefined();
  expect(quick.getAttribute('aria-pressed')).toBe('true');
  // 搜索条件卡片的显示也清空：日期框为空
  const dates = () =>
    [
      ...document.querySelectorAll<HTMLInputElement>('.ant-picker-range input'),
    ].map((i) => i.value);
  expect(dates()).toEqual(['', '']);

  await act(async () => {
    fireEvent.click(quick);
  });
  await waitFor(() => expect(lastQuery()?.shipProgress).toBeUndefined());
  expect(lastQuery()?.orderFrom).toBeTruthy();
  expect(dates().every(Boolean)).toBe(true);
});

/** 点表头：antd 可排序列的表头格整格可点 */
const clickHeader = async (title: string) => {
  const th = [
    ...document.querySelectorAll('th.ant-table-column-has-sorters'),
  ].find((el) => el.textContent?.includes(title));
  if (!th) throw new Error(`找不到表头 ${title}`);
  await act(async () => {
    fireEvent.click(th);
  });
};

/**
 * 用户决定 8（2026-12-09，UI-139 第 8 批）：「逾期未发」默认按预计发货从早到晚；
 * 快捷筛选、重置、更多筛选的发货进度三条路径进出逾期视图，排序都回到该视图的默认
 */
describe('进出「逾期未发」视图时排序回到该视图的默认', () => {
  beforeEach(() => {
    (poApi.page as jest.Mock).mockReset();
    (poApi.page as jest.Mock).mockResolvedValue({ total: 0, records: [] });
    (poApi.stats as jest.Mock).mockResolvedValue({
      monthOrderedCny: 0,
      monthOrderedCount: 0,
      monthBargain: 0,
      monthBargainRate: null,
      drafts: 0,
      pendingShip: 2,
      overdueShip: 1,
      staleDrafts: 0,
      orderCancelled: 0,
    });
  });

  const renderList = async () => {
    render(
      React.createElement(App, null, React.createElement(PurchaseOrderList)),
    );
    await waitFor(() => expect(lastQuery()?.orderFrom).toBeTruthy());
    return screen.findByRole('button', { name: /逾期未发 1/ });
  };

  it('快捷筛选进出：进入按预计发货正序，退出不带排序', async () => {
    const quick = await renderList();
    // 默认视图里先点过表头，进入逾期视图也不沿用
    await clickHeader('合计 · 付款');
    await waitFor(() => expect(lastQuery()?.sortField).toBe('totalAmount'));

    await act(async () => {
      fireEvent.click(quick);
    });
    await waitFor(() => expect(lastQuery()?.shipProgress).toBe('OVERDUE'));
    expect(lastQuery()?.sortField).toBe('expectedShipDate');
    expect(lastQuery()?.sortOrder).toBe('ascend');

    // 逾期视图里点表头以用户为准
    await clickHeader('合计 · 付款');
    await waitFor(() => expect(lastQuery()?.sortField).toBe('totalAmount'));

    await act(async () => {
      fireEvent.click(quick);
    });
    await waitFor(() => expect(lastQuery()?.shipProgress).toBeUndefined());
    expect(lastQuery()?.sortField).toBeUndefined();
    expect(lastQuery()?.sortOrder).toBeUndefined();
  });

  it('逾期视图里改过排序后点「重置」，回到默认视图不带排序', async () => {
    const quick = await renderList();
    await act(async () => {
      fireEvent.click(quick);
    });
    await waitFor(() => expect(lastQuery()?.shipProgress).toBe('OVERDUE'));
    // 预计发货正序再点一次变倒序
    await clickHeader('预计发货');
    await waitFor(() => expect(lastQuery()?.sortOrder).toBe('descend'));
    expect(lastQuery()?.sortField).toBe('expectedShipDate');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
    });
    await waitFor(() => expect(lastQuery()?.shipProgress).toBeUndefined());
    expect(lastQuery()?.orderFrom).toBeTruthy();
    expect(lastQuery()?.sortField).toBeUndefined();
    expect(lastQuery()?.sortOrder).toBeUndefined();
  });

  it('从「更多筛选 → 发货进度」进入逾期视图，不沿用默认视图里点过的排序', async () => {
    await renderList();
    await clickHeader('合计 · 付款');
    await waitFor(() => expect(lastQuery()?.sortField).toBe('totalAmount'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /更多筛选/ }));
    });
    const ship = screen.getByRole('combobox', { name: '发货进度' });
    await act(async () => {
      fireEvent.mouseDown(ship);
    });
    const option = [
      ...document.querySelectorAll('.ant-select-item-option-content'),
    ].find((el) => el.textContent === '逾期未发');
    if (!option) throw new Error('找不到「逾期未发」选项');
    await act(async () => {
      fireEvent.click(option);
    });
    await waitFor(() => expect(lastQuery()?.shipProgress).toBe('OVERDUE'));
    expect(lastQuery()?.sortField).toBe('expectedShipDate');
    expect(lastQuery()?.sortOrder).toBe('ascend');
  });
});
