import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import dayjs from 'dayjs';
import React from 'react';
import { costAdjustApi } from '../costingService';
import CostAdjustmentsPage from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  request: jest.fn(),
  useLocation: () => ({ pathname: '/finance/cost-adjustments', search: '' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('../costingService', () => ({
  ...jest.requireActual('../costingService'),
  costAdjustApi: { page: jest.fn(), summary: jest.fn(), export: jest.fn() },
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
