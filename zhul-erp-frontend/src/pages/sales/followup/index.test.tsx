import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import FollowupPage from './index';
import { followupApi } from './service';

let mockAccess: Record<string, boolean> = { 'crm:followup:record': true };
let mockParams = new URLSearchParams();
const mockSetSearch = jest.fn();
const mockResume = jest.fn();
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/sales/followup', search: '' }),
  useModel: () => ({ initialState: {} }),
  useSearchParams: () => [mockParams, mockSetSearch],
}));
jest.mock('@/pages/customer/chat/useChatUpload', () => ({
  useChatUpload: () => ({
    start: jest.fn(),
    resume: mockResume,
    open: false,
    node: null,
  }),
}));
jest.mock('@/pages/customer/chat/Gaps', () => ({
  MyChatGaps: () => require('react').createElement('div', null, '待补聊天名单'),
}));
jest.mock('@/pages/crm/review/ReviewPlans', () => ({
  ReviewPlans: () => null,
}));
let mockDay: { on: boolean; plans: unknown[] } = { on: false, plans: [] };
jest.mock('@/pages/crm/review/useMyDay', () => ({
  useMyDay: () => ({ day: mockDay, reload: jest.fn() }),
}));
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({ options: [] }),
}));
jest.mock('@/services/zhul/users', () => ({
  getUserOptions: jest.fn(() => Promise.resolve([])),
}));
jest.mock('./AccountPanel', () => ({ AccountInquiryModal: () => null }));
jest.mock('./Batch', () => ({
  BatchBar: () => null,
  BatchFollowupModal: () => null,
  usePicks: () => ({
    list: [],
    picked: new Set(),
    clear: () => undefined,
    toggle: () => undefined,
    replace: () => undefined,
  }),
}));
jest.mock('./BattleCard', () => () => null);
jest.mock('./boardStyle', () => ({ VIEW_TODAY: 0 }));
jest.mock('./components', () => ({
  iso: () => '2026-12-28',
  Card: (p: { children?: unknown }) => p.children ?? null,
  NurtureModal: () => null,
}));
jest.mock('./DevelopPanel', () => ({
  ConvertOpportunityModal: () => null,
  NewProspectModal: () => null,
  StopDevelopModal: () => null,
}));
jest.mock('./FlowChain', () => ({
  FlowChain: (p: { focus?: { left: number; others: number } }) =>
    p.focus
      ? require('react').createElement(
          'div',
          null,
          `重点 ${p.focus.left} 其他 ${p.focus.others}`,
        )
      : null,
}));
jest.mock('./FollowupTable', () => ({
  FollowupTable: () => null,
  StageBar: () => null,
  stageItem: () => undefined,
}));
jest.mock('./QuickActions', () => ({ QuickBatchModal: () => null }));
jest.mock(
  './RecordFollowupModal',
  () => (p: { open: boolean }) =>
    p.open ? require('react').createElement('div', null, '记跟进弹窗') : null,
);
jest.mock('./TeamView', () => () => null);
jest.mock('./TodayList', () => ({
  TodayList: (p: { others?: boolean; today?: { overdue: unknown[] } }) =>
    require('react').createElement(
      'div',
      null,
      `${p.others ? '其他到期' : '全部到期'} ${p.today?.overdue.length}`,
    ),
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  followupApi: {
    overview: jest.fn(),
    today: jest.fn(),
    items: jest.fn(),
    groups: jest.fn(),
  },
}));

const page = (active: boolean) =>
  React.createElement(
    App,
    null,
    React.createElement(
      PaneContext.Provider,
      { value: { entryKey: 'fu', active } },
      React.createElement(FollowupPage),
    ),
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = new URLSearchParams();
  mockDay = { on: false, plans: [] };
  mockAccess = { 'crm:followup:record': true };
  (followupApi.overview as jest.Mock).mockResolvedValue({ boards: [] });
  (followupApi.today as jest.Mock).mockResolvedValue({
    overdue: [],
    today: [],
    handled: [],
    weekRemaining: 0,
    tomorrow: 0,
  });
});

/** audit UI-055：从售后单等页面返回客户跟进时重新取数，记跟进弹窗开着时不刷新 */
it('返回时重新取今日待办与计数，弹窗开着时不刷新', async () => {
  const view = render(page(true));
  await act(async () => {});
  expect(followupApi.overview).toHaveBeenCalledTimes(1);
  expect(followupApi.today).toHaveBeenCalledTimes(1);

  view.rerender(page(false));
  await act(async () => view.rerender(page(true)));
  expect(followupApi.overview).toHaveBeenCalledTimes(2);
  expect(followupApi.today).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole('button', { name: /记一次跟进/ }));
  expect(screen.getByText('记跟进弹窗')).toBeTruthy();
  view.rerender(page(false));
  await act(async () => view.rerender(page(true)));
  expect(followupApi.overview).toHaveBeenCalledTimes(2);
});

it('站内通知带上传编号进来：打开那次上传，并从地址里去掉编号', async () => {
  mockParams = new URLSearchParams('chatUpload=31');
  await act(async () => {
    render(page(true));
  });
  expect(mockResume).toHaveBeenCalledWith(31);
  expect(mockSetSearch.mock.calls[0][0].has('chatUpload')).toBe(false);
});

it('今日待办末尾有自己的待补聊天', async () => {
  await act(async () => {
    render(page(true));
  });
  expect(screen.getByText('待补聊天名单')).toBeTruthy();
});

it('没有记跟进权限时不显示待补聊天', async () => {
  mockAccess = {};
  await act(async () => {
    render(page(true));
  });
  expect(screen.queryByText('待补聊天名单')).toBeNull();
});

describe('今天重点', () => {
  const overdue = [{ customerId: 5 }, { customerId: 6 }, { customerId: 7 }];
  beforeEach(() => {
    (followupApi.today as jest.Mock).mockResolvedValue({
      overdue,
      today: [],
      handled: [],
      weekRemaining: 0,
      tomorrow: 0,
    });
  });

  it('没有打开的人：全部到期照旧显示，记一次跟进仍是主按钮', async () => {
    await act(async () => {
      render(page(true));
    });
    expect(screen.getByText('全部到期 3')).toBeTruthy();
    expect(screen.queryByRole('region', { name: '今天重点' })).toBeNull();
    expect(
      screen.getByRole('button', { name: /记一次跟进/ }).className,
    ).toContain('ant-btn-primary');
  });

  it('打开的人：重点在最上面，其他到期不含重点客户，主按钮让给上传聊天', async () => {
    mockDay = {
      on: true,
      plans: [
        {
          id: 1,
          type: 3,
          typeName: '跟进客户',
          content: '',
          customers: [{ id: 5, name: 'Demo Pump' }],
          planDate: '2026-12-28',
          dayNo: 1,
          joined: false,
          done: false,
          basis: '',
          hint: '',
          canFinish: false,
          focus: {
            source: 2,
            reason: '4 天没跟进',
            overdue: false,
            oral: false,
          },
        },
      ],
    };
    await act(async () => {
      render(page(true));
    });
    expect(screen.getByText('1 位，做了 0 位')).toBeTruthy();
    expect(screen.getByText('重点 1 其他 2')).toBeTruthy();
    expect(screen.getByText('其他到期 2')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /记一次跟进/ }).className,
    ).not.toContain('ant-btn-primary');
    expect(
      screen.getByRole('button', { name: /上传聊天/ }).className,
    ).toContain('ant-btn-primary');
  });
});
