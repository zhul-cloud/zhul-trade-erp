import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import OpportunityPage from './index';
import { opportunityApi } from './service';

jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn() },
  useAccess: () => ({}),
  useModel: () => ({ initialState: {} }),
  useLocation: () => ({ pathname: '/crm/opportunity' }),
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  opportunityApi: {
    stages: jest.fn().mockResolvedValue([]),
    page: jest.fn().mockResolvedValue({ records: [], total: 0 }),
    summary: jest.fn().mockResolvedValue({
      todayNew: 1,
      todayInvalid: 0,
      weekNew: 1,
      lastWeekNew: 0,
      firstStageStale: 0,
      monthNew: 1,
      monthValid: 1,
    }),
  },
}));
jest.mock('./RegisterDrawer', () => () => null);
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/utils/dict', () => ({
  DICT_SOURCE_CHANNEL: 'source_channel',
  useDictOptions: () => ({ options: [], labelOf: () => '' }),
}));

const page = opportunityApi.page as jest.Mock;
const summary = opportunityApi.summary as jest.Mock;
const h = React.createElement;

const Pane = ({ active }: { active: boolean }) =>
  h(PaneContext.Provider, { value: { active } }, h(OpportunityPage));

/** audit UI-055#2：从其他页面返回保活的商机列表时，表格和顶部统计卡片一起刷新 */
it('返回列表时统计卡片与表格一起重新取数', async () => {
  const view = render(h(Pane, { active: true }));
  await waitFor(() => expect(summary).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(page).toHaveBeenCalledTimes(1));
  view.rerender(h(Pane, { active: false }));
  view.rerender(h(Pane, { active: true }));
  await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(summary).toHaveBeenCalledTimes(2));
});

/** UI-139 第 7 批：阶段下拉按「进行中 / 已结束」分组，只写名称、不写阶段编码，数量取列表返回的各阶段条数 */
it('阶段下拉分组显示名称与数量，整组为组内之和', async () => {
  (opportunityApi.stages as jest.Mock).mockResolvedValueOnce([
    {
      code: 'S1',
      name: '新商机',
      category: 1,
      countsAsValid: false,
      sortOrder: 10,
    },
    {
      code: 'S2',
      name: '需求确认',
      category: 1,
      countsAsValid: false,
      sortOrder: 20,
    },
    {
      code: 'WON',
      name: '赢单',
      category: 2,
      countsAsValid: true,
      sortOrder: 80,
    },
  ]);
  page.mockResolvedValue({
    records: [],
    total: 0,
    // 整组合计由后端给：已结束含阶段配置里已删除的历史阶段（OLD），组内各项相加对不上
    statusCounts: { S1: 2, S2: 1, OLD: 1, ACTIVE: 3, CLOSED: 1 },
  });
  const view = render(h(Pane, { active: true }));
  await waitFor(() => expect(page).toHaveBeenCalled());
  const box = await view.findByRole('combobox', { name: '阶段' });
  await act(async () => {
    fireEvent.mouseDown(box);
  });
  await waitFor(() =>
    expect(
      Array.from(
        document.querySelectorAll('.ant-select-item-option-content'),
      ).map((el) => el.textContent),
    ).toEqual([
      '全部',
      '全部进行中 · 3',
      '新商机 · 2',
      '需求确认 · 1',
      '全部已结束 · 1',
      '赢单',
    ]),
  );
  expect(
    Array.from(document.querySelectorAll('.ant-select-item-group')).map(
      (el) => el.textContent,
    ),
  ).toEqual(['进行中', '已结束']);
});

/** lead-intake：线索自动建的商机允许没有国家，列表标出来提醒补 */
it('没有国家的商机标「国家待补」', async () => {
  page.mockResolvedValue({
    records: [
      {
        id: 1,
        opportunityCode: 'OP20261217003',
        customerId: 50,
        customerName: 'Marco Ruiz',
        country: '',
        stageCode: 'S1',
        stageName: '新商机',
        stageCategory: 1,
      },
    ],
    total: 1,
  });
  const view = render(h(Pane, { active: true }));
  expect(await view.findByText('国家待补')).toBeTruthy();
});
