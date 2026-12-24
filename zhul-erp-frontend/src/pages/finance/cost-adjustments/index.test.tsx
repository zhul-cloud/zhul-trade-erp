import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import dayjs from 'dayjs';
import React from 'react';
import { costAdjustApi } from '../costingService';
import CostAdjustmentsPage from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  request: jest.fn(),
  useAccess: () => ({ 'inventory:cost-adjust:confirm': true }),
  useLocation: () => ({ pathname: '/finance/cost-adjustments', search: '' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('../costingService', () => ({
  ...jest.requireActual('../costingService'),
  costAdjustApi: {
    page: jest.fn(),
    summary: jest.fn(),
    export: jest.fn(),
    confirm: jest.fn(),
  },
}));

const lastQuery = () => {
  const calls = (costAdjustApi.page as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
};

beforeEach(() => {
  jest.clearAllMocks();
  (costAdjustApi.page as jest.Mock).mockResolvedValue({
    total: 0,
    records: [],
  });
  (costAdjustApi.summary as jest.Mock).mockResolvedValue({
    month: dayjs().format('YYYY-MM'),
    stockAmount: 0,
    cogsAmount: 0,
    otherAmount: 0,
    count: 0,
    countByReason: {},
  });
});

/** 用户决定 2、UI-139 第 4 批：成本调整默认近 30 天，空态给「查看全部时间」 */
it('默认按近 30 天的调整日期查，空态可以看全部时间', async () => {
  render(
    React.createElement(App, null, React.createElement(CostAdjustmentsPage)),
  );
  await waitFor(() => expect(costAdjustApi.page).toHaveBeenCalled());
  expect(lastQuery()).toMatchObject({
    dateFrom: dayjs().subtract(29, 'day').format('YYYY-MM-DD'),
    dateTo: dayjs().format('YYYY-MM-DD'),
  });
  expect(lastQuery().month).toBeUndefined();

  fireEvent.click(await screen.findByRole('button', { name: /查看全部时间/ }));
  await waitFor(() => expect(lastQuery().dateFrom).toBeUndefined());
  expect(lastQuery().dateTo).toBeUndefined();
  expect(await screen.findByText('还没有成本调整')).toBeTruthy();
});

/** 在日期框里输入并回车 */
const typeDate = (input: HTMLElement, value: string) => {
  fireEvent.mouseDown(input);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
};

/** 所属月份和调整日期互斥：选早于 30 天的月份，按这个月的首末两天查，不再叠加默认的近 30 天 */
it('选了所属月份按这个月查，改日期范围清掉月份', async () => {
  render(
    React.createElement(App, null, React.createElement(CostAdjustmentsPage)),
  );
  await waitFor(() => expect(costAdjustApi.page).toHaveBeenCalled());

  const month = dayjs().subtract(3, 'month');
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /更多筛选/ }));
  });
  const monthInput = document.getElementById('ca-month') as HTMLElement;
  await act(async () => {
    typeDate(monthInput, month.format('YYYY-MM'));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  });
  await waitFor(() =>
    expect(lastQuery()).toMatchObject({
      month: month.format('YYYY-MM'),
      dateFrom: month.startOf('month').format('YYYY-MM-DD'),
      dateTo: month.endOf('month').format('YYYY-MM-DD'),
    }),
  );
  expect(lastQuery().dateFrom).not.toBe(
    dayjs().subtract(29, 'day').format('YYYY-MM-DD'),
  );

  // 反过来：改了调整日期，所属月份清空
  const from = document.getElementById('ca-range') as HTMLElement;
  await act(async () => {
    typeDate(from, dayjs().subtract(10, 'day').format('YYYY-MM-DD'));
  });
  const to = from
    .closest('.ant-picker')
    ?.querySelectorAll('input')[1] as HTMLElement;
  await act(async () => {
    typeDate(to, dayjs().format('YYYY-MM-DD'));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
  });
  await waitFor(() => expect(lastQuery().month).toBeUndefined());
  expect(lastQuery()).toMatchObject({
    dateFrom: dayjs().subtract(10, 'day').format('YYYY-MM-DD'),
    dateTo: dayjs().format('YYYY-MM-DD'),
  });
});

/** UI-139 第 7 批复审：拆分三列默认收起，调整合计第二行写调到了哪里，只列非 0 项 */
it('调整合计第二行写拆分，只列非 0 项', async () => {
  (costAdjustApi.page as jest.Mock).mockResolvedValue({
    total: 1,
    records: [
      {
        id: 1,
        adjustNo: 'CA10001',
        adjustDate: dayjs().format('YYYY-MM-DD'),
        periodMonth: dayjs().format('YYYY-MM'),
        reason: 1,
        reasonName: '采购价调整',
        batchCount: 1,
        firstModel: 'HG-SN52',
        stockAmount: 3.5,
        cogsAmount: -1.2,
        otherAmount: 0,
        totalAmount: 2.3,
      },
    ],
  });
  render(
    React.createElement(App, null, React.createElement(CostAdjustmentsPage)),
  );
  expect(await screen.findByText('在库 +3.50 · 销售 -1.20')).toBeTruthy();
  expect(screen.queryByText(/其他 /)).toBeNull();
});

const pendingAdjust = {
  id: 9,
  adjustNo: 'CA20261207002',
  adjustDate: '2026-12-07',
  periodMonth: '2026-12',
  reason: 4,
  reasonName: '采购订单费用',
  batchCount: 3,
  stockAmount: -592.1,
  cogsAmount: 0,
  otherAmount: 0,
  totalAmount: -592.1,
  maxChangePercent: 8.65,
  status: 1,
  statusName: '待确认',
};

/** openspec fx-difference-confirm：待确认期间有出入库时，先显示最新数字，再确认一次才生效 */
it('确认待确认的调整单，数字更新过要再确认一次', async () => {
  (costAdjustApi.page as jest.Mock).mockResolvedValue({
    total: 1,
    records: [pendingAdjust],
    statusCounts: { 1: 1, 2: 3 },
  });
  const fresh = { ...pendingAdjust, stockAmount: -500, cogsAmount: -92.1 };
  (costAdjustApi.confirm as jest.Mock)
    .mockResolvedValueOnce(fresh)
    .mockResolvedValueOnce({ ...fresh, status: 2 });
  render(
    React.createElement(App, null, React.createElement(CostAdjustmentsPage)),
  );
  fireEvent.click(await screen.findByRole('button', { name: /确\s?认$/ }));
  const ok = within(await screen.findByRole('dialog')).getByRole('button', {
    name: /^确\s?认$/,
  });
  fireEvent.click(ok);
  expect(await screen.findByText(/数字已更新，请再确认一次/)).toBeTruthy();
  fireEvent.click(ok);
  await waitFor(() => expect(costAdjustApi.confirm).toHaveBeenCalledTimes(2));
  expect((costAdjustApi.confirm as jest.Mock).mock.calls[1]).toEqual([
    9,
    { stockAmount: -500, cogsAmount: -92.1, otherAmount: 0, note: undefined },
  ]);
  await waitFor(() => expect(costAdjustApi.page).toHaveBeenCalledTimes(2));
});
