import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { day, item, plan, review } from './fixtures';
import DailyReviewPage from './index';
import { ReviewPlans } from './ReviewPlans';
import { reviewApi } from './service';

type MyPlan = import('./service').MyPlan;

let mockAccess: Record<string, boolean> = {};
const mockUpload = jest.fn();
jest.mock('@umijs/max', () => ({
  request: jest.fn(),
  history: { push: jest.fn() },
  useAccess: () => mockAccess,
  useModel: () => ({ initialState: {} }),
  useLocation: () => ({ pathname: '/crm/daily-review' }),
}));
jest.mock('./service', () => ({
  reviewApi: Object.fromEntries(
    [
      'day',
      'detail',
      'refresh',
      'retryAi',
      'complete',
      'reopen',
      'decide',
      'undo',
      'judge',
      'addPlan',
      'updatePlan',
      'removePlan',
      'setting',
      'saveSetting',
      'myDay',
      'skip',
      'unskip',
      'saveWishes',
      'finish',
    ].map((k) => [k, jest.fn()]),
  ),
}));
jest.mock('@/components/Shell/MenuCount', () => ({
  refreshMenuCount: jest.fn(),
}));
jest.mock('@/pages/customer/chat/useChatUpload', () => ({
  useChatUpload: () => ({ start: mockUpload, node: null, open: false }),
}));
jest.mock('@/pages/customer/service', () => ({
  customerApi: {
    assignableOwners: jest
      .fn()
      .mockResolvedValue({ owners: [{ id: 8, name: '李四' }] }),
  },
}));
jest.mock('@/services/zhul/masterdata', () => ({
  searchCustomers: jest.fn().mockResolvedValue([]),
}));

const api = reviewApi as unknown as Record<string, jest.Mock>;

const show = async (d: object, r?: { conclusion: string }) => {
  api.day.mockResolvedValue(d);
  if (r) api.detail.mockResolvedValue(r);
  render(React.createElement(App, null, React.createElement(DailyReviewPage)));
  await waitFor(() => expect(api.day).toHaveBeenCalled());
  if (r) await screen.findByText(r.conclusion);
};
const click = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAccess = { 'crm:daily-review:setting': true };
  for (const f of Object.values(api)) f.mockResolvedValue(undefined);
});

describe('每日复盘', () => {
  it('负责人看到五步、要处理的客户和计划卡；加到明天带好内容', async () => {
    await show(day(), review());
    for (const t of [
      '检查承诺',
      '查看成果',
      '推进大单',
      '跟进新客',
      '点评聊天',
    ])
      expect(screen.getByRole('heading', { name: t })).toBeTruthy();
    expect(screen.getByText('1 位客户要推进')).toBeTruthy();
    expect(screen.getByText('USD 1,200.00')).toBeTruthy();
    expect(screen.getByText('单独看')).toBeTruthy();
    await click(screen.getByRole('button', { name: '加到明天' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('问付款安排')).toBeTruthy();
    await click(within(dialog).getByRole('button', { name: '加到明天' }));
    await waitFor(() =>
      expect(api.addPlan).toHaveBeenCalledWith(1, {
        type: 2,
        content: '问付款安排',
        customerIds: [5],
        planDate: '2026-12-28',
        itemId: 100,
      }),
    );
  });

  it('还有没处理的先提醒；直接完成后看下一位', async () => {
    await show(day(), review());
    await click(screen.getByRole('button', { name: '完成，看下一位' }));
    await screen.findAllByText('还有 1 条没处理，直接完成吗');
    expect(api.complete).not.toHaveBeenCalled();
    await click(screen.getByRole('button', { name: '直接完成' }));
    await waitFor(() => expect(api.complete).toHaveBeenCalledWith(1));
    await waitFor(() => expect(api.detail).toHaveBeenCalledWith(2));
  });

  it('已经放进计划的不算没处理，直接完成', async () => {
    await show(day(), review({ items: [item({ planned: true })] }));
    expect(screen.getByText('没有待处理的')).toBeTruthy();
    await click(screen.getByRole('button', { name: '只完成这份' }));
    await waitFor(() => expect(api.complete).toHaveBeenCalledWith(1));
  });

  it('计划满 3 件时不再打开弹窗', async () => {
    const plans = [1, 2, 3].map((id) => ({
      id,
      type: 5,
      typeName: '其他',
      content: `事项${id}`,
      customerIds: [],
      planDate: '2026-12-28',
      dayNo: 1,
      itemId: 0,
      draft: false,
    }));
    await show(day(), review({ plans }));
    await click(screen.getByRole('button', { name: '加到明天' }));
    expect(await screen.findByText('最多 3 件，请先删掉一件')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('每一步先显示 3 条，其余展开再看', async () => {
    const items = [1, 2, 3, 4, 5].map((id) => item({ id }));
    await show(day(), review({ items }));
    expect(screen.getAllByRole('button', { name: '加到明天' })).toHaveLength(3);
    await click(screen.getByRole('button', { name: /还有 2 位/ }));
    expect(screen.getAllByRole('button', { name: '加到明天' })).toHaveLength(5);
  });

  it('检查承诺：没做的可以顺延，判断不了的由负责人确认', async () => {
    const commitment = {
      type: 5,
      content: '整理样品',
      customerIds: [],
      planDate: '2026-12-25',
      dayNo: 2,
      basis: '',
      judgedByUser: false,
    };
    await show(
      day(),
      review({
        items: [
          item({
            id: 1,
            step: 1,
            evidence: { commitment: { ...commitment, result: 'UNDONE' } },
          }),
          item({
            id: 2,
            step: 1,
            evidence: { commitment: { ...commitment, result: 'PENDING' } },
          }),
        ],
      }),
    );
    expect(screen.getAllByText('第 2 天')).toHaveLength(2);
    await click(screen.getByRole('button', { name: '顺 延' }));
    expect(api.decide).toHaveBeenCalledWith(1, 'POSTPONE');
    await waitFor(() => expect(api.detail).toHaveBeenCalledTimes(2));
    await click(screen.getByRole('button', { name: '做 了' }));
    expect(api.judge).toHaveBeenCalledWith(2, true);
  });

  it('AI 点评：显示原文；判断不对时写说明', async () => {
    await show(
      day(),
      review({
        items: [
          item({
            step: 5,
            reason: 'CHAT_REVIEW',
            evidence: {
              chat: {
                checks: [
                  {
                    key: 'ANSWER',
                    name: '回答了客户的问题',
                    result: 'NO',
                    quotes: [
                      {
                        mine: false,
                        at: '2026-12-25 10:20',
                        text: 'Is it new?',
                      },
                    ],
                  },
                ],
                advice: '先回答成色',
                reply: 'Yes, brand new.',
              },
            },
          }),
        ],
      }),
    );
    expect(screen.getByText('1 位聊得有问题')).toBeTruthy();
    expect(screen.getByText('Is it new?')).toBeTruthy();
    expect(screen.getByText('Yes, brand new.')).toBeTruthy();
    expect(screen.getByText('聊天由业务员上传，可能不完整')).toBeTruthy();
    await click(screen.getByRole('button', { name: '不 对' }));
    fireEvent.change(screen.getByRole('textbox', { name: '说明' }), {
      target: { value: '后面电话说了' },
    });
    await click(screen.getByRole('button', { name: '保 存' }));
    expect(api.decide).toHaveBeenCalledWith(100, 'WRONG', {
      note: '后面电话说了',
    });
  });

  it('AI 没完成可以重试，不影响前四步', async () => {
    const r = review({ aiStatus: 3 });
    r.stats.chats.customerIds = [5];
    await show(day(), r);
    expect(screen.getByText('AI 检查没有完成')).toBeTruthy();
    await click(screen.getByRole('button', { name: /重试/ }));
    expect(api.retryAi).toHaveBeenCalledWith(1);
  });

  it('操作失败时说明原因并重新读取', async () => {
    await show(day(), review());
    api.complete.mockRejectedValue({
      info: { code: 'REVIEW_COMPLETED', message: '张三已完成这份复盘' },
      response: {
        data: { code: 'REVIEW_COMPLETED', message: '张三已完成这份复盘' },
      },
    });
    await click(screen.getByRole('button', { name: '完成，看下一位' }));
    await click(await screen.findByRole('button', { name: '直接完成' }));
    await waitFor(() => expect(api.detail).toHaveBeenCalledTimes(2));
  });

  it('业务员只看自己的：没有人员卡和操作，计划在完成后显示，缺聊天可以上传', async () => {
    mockAccess = { 'crm:followup:record': true };
    await show(
      day({ host: false, people: [day().people[0]] }),
      review({
        editable: false,
        plansHidden: true,
        items: [
          item({}),
          item({
            id: 2,
            step: 5,
            reason: 'CHAT_MISSING',
            customerId: 0,
            evidence: { customerIds: [5] },
          }),
        ],
      }),
    );
    expect(screen.getByText('负责人完成复盘后显示')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '加到明天' })).toBeNull();
    expect(screen.queryByRole('button', { name: /完成/ })).toBeNull();
    expect(screen.queryByText('条待处理')).toBeNull();
    await click(screen.getByRole('button', { name: /上传聊天/ }));
    await click(await screen.findByRole('menuitem', { name: 'Demo Pump' }));
    expect(mockUpload).toHaveBeenCalledWith(5, 'Demo Pump');
  });

  it('还没有人参加时去设置；都完成后显示小结', async () => {
    await show(day({ hasMembers: false, people: [] }));
    expect(await screen.findByText('先选谁参加复盘')).toBeTruthy();
    expect(screen.getByRole('button', { name: '去设置' })).toBeTruthy();
  });

  it('参加的人都完成后显示小结，写明不含单独看的', async () => {
    await show(
      day({
        summary: [
          {
            ownerId: 11,
            name: '王一',
            commitmentDone: 1,
            commitmentTotal: 2,
            newOrders: 1,
            newOpportunities: 3,
            plans: 2,
          },
        ],
      }),
      review({ status: 2, editable: false, canReopen: true }),
    );
    expect(screen.getByText('做了 1 / 2')).toBeTruthy();
    expect(screen.getByText('不含单独看的赵二')).toBeTruthy();
    await click(screen.getByRole('button', { name: '重新打开' }));
    expect(api.reopen).toHaveBeenCalledWith(1);
  });

  it('设置：改参加方式后保存', async () => {
    api.setting.mockResolvedValue({
      cutoffTime: '17:30',
      reviewDays: [1, 2, 3, 4, 5],
      quoteThreshold: 5000,
      quoteIdleDays: 2,
      piIdleDays: 2,
      observeDays: 7,
      chatReviewTo: 1,
      users: [
        {
          id: 11,
          name: '王一',
          deptName: '销售部',
          mode: 0,
          focusOn: false,
        },
      ],
    });
    await show(day({ hasMembers: false, people: [] }));
    await click(await screen.findByRole('button', { name: '去设置' }));
    await click(await screen.findByText('参加'));
    expect(screen.getByText('1 人参加')).toBeTruthy();
    await click(screen.getByRole('switch', { name: '王一的今天重点' }));
    await click(screen.getByText('也给业务员'));
    await click(screen.getByRole('button', { name: '保 存' }));
    await waitFor(() =>
      expect(api.saveSetting).toHaveBeenCalledWith({
        cutoffTime: '17:30',
        reviewDays: [1, 2, 3, 4, 5],
        quoteThreshold: 5000,
        quoteIdleDays: 2,
        piIdleDays: 2,
        observeDays: 7,
        chatReviewTo: 2,
        members: [{ userId: 11, mode: 1, focusOn: true }],
      }),
    );
  });
});

describe('复盘安排', () => {
  const onRecord = jest.fn();
  const mount = async (plans: MyPlan[]) => {
    const r = render(
      React.createElement(
        App,
        null,
        React.createElement(ReviewPlans, {
          plans,
          onReload: jest.fn(),
          canRecord: true,
          onRecord,
          onUploadChat: mockUpload,
        }),
      ),
    );
    await act(async () => undefined);
    return r;
  };

  it('没有安排时不显示', async () => {
    await mount([]);
    expect(screen.queryByText('复盘安排')).toBeNull();
  });

  it('按类型给操作：记跟进、上传聊天、做完了', async () => {
    await mount([
      plan({}),
      plan({ id: 2, type: 4, typeName: '补聊天', content: '补聊天' }),
      plan({
        id: 3,
        type: 5,
        typeName: '其他',
        content: '整理样品',
        customers: [],
        canFinish: true,
      }),
      plan({ id: 4, content: '已经报价', done: true, basis: '报价单已发' }),
    ]);
    expect(screen.getByText('张三 安排，还有 3 件')).toBeTruthy();
    await click(screen.getByRole('button', { name: '记跟进' }));
    expect(onRecord).toHaveBeenCalledWith({
      customerId: 5,
      customerName: 'Demo Pump',
    });
    await click(screen.getByRole('button', { name: /上传聊天/ }));
    expect(mockUpload).toHaveBeenCalledWith(5, 'Demo Pump');
    await click(screen.getByRole('button', { name: '做完了' }));
    expect(api.finish).toHaveBeenCalledWith(3);
    expect(screen.queryByText('已经报价')).toBeNull();
    await click(screen.getByRole('button', { name: /已完成 1 件/ }));
    expect(screen.getByText('已经报价')).toBeTruthy();
  });
});

describe('打开了今天重点的复盘', () => {
  const commitment = (over: object) => ({
    type: 3,
    content: '跟进 Demo Pump',
    customerIds: [5],
    planDate: '2026-12-25',
    dayNo: 1,
    result: 'UNDONE' as const,
    basis: '',
    judgedByUser: false,
    ...over,
  });
  const wish = {
    id: 70,
    type: 3,
    typeName: '跟进客户',
    content: '客户答应明天给目标价',
    customerIds: [5],
    planDate: '2026-12-28',
    dayNo: 1,
    itemId: 0,
    draft: false,
  };

  it('检查承诺：标谁定的和凭据，系统挑的没做不用选顺延', async () => {
    const one = (id: number, over: object) =>
      item({
        id,
        step: 1,
        customerId: 0,
        reason: 'COMMITMENT',
        evidence: { commitment: commitment(over) },
      });
    await show(
      day(),
      review({
        focus: true,
        talks: [],
        items: [
          one(1, { source: 1, oral: true, basis: '16:58 快速跟进' }),
          one(2, { source: 2, daily: true, skipText: '今天来不及' }),
          one(3, {
            result: 'DONE',
            source: 3,
            evidenceType: 1,
            evidenceId: 31,
            basis: '14 条聊天',
          }),
        ],
      }),
    );
    expect(screen.getByText('3 位，做了 1 位，2 位没做')).toBeTruthy();
    expect(screen.getByText('没有特别要谈的')).toBeTruthy();
    expect(screen.getByText('负责人定的')).toBeTruthy();
    expect(screen.getByText('系统挑的')).toBeTruthy();
    expect(screen.getByText('自己提的')).toBeTruthy();
    expect(screen.getByText('只有口头记录')).toBeTruthy();
    expect(screen.getByText('没做：今天来不及')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /顺\s*延/ })).toHaveLength(1);
    await click(screen.getByRole('button', { name: '看聊天' }));
    expect(jest.requireMock('@umijs/max').history.push).toHaveBeenCalledWith(
      '/customer/list/5?chat=31',
    );
  });

  it('最该谈：反复没做到的点开看原话', async () => {
    await show(
      day(),
      review({
        focus: true,
        items: [],
        talks: [
          {
            kind: 'CHECK',
            text: '守住价格：2 位客户没做到',
            customerIds: [5],
            quotes: [
              {
                customerId: 5,
                quotes: [
                  { mine: true, at: '2026-12-25 10:55', text: 'OK, 106.' },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(screen.queryByText('OK, 106.')).toBeNull();
    await click(screen.getByRole('button', { name: '看依据' }));
    expect(screen.getByText('OK, 106.')).toBeTruthy();
  });

  it('负责人把业务员想跟的一键加入计划', async () => {
    await show(day(), review({ focus: true, items: [], wishes: [wish] }));
    const panel = screen.getByRole('complementary', { name: '王一想跟' });
    await click(within(panel).getByRole('button', { name: /加入计划/ }));
    expect(api.addPlan).toHaveBeenCalledWith(1, {
      type: 3,
      content: '客户答应明天给目标价',
      customerIds: [5],
      planDate: '2026-12-28',
    });
  });

  it('业务员：点评写由负责人查看，能撤回想跟的客户', async () => {
    await show(
      day({ host: false }),
      review({
        focus: true,
        editable: false,
        plansHidden: true,
        chatsToHost: true,
        canWish: true,
        items: [],
        wishes: [wish],
      }),
    );
    expect(screen.getByText('由负责人查看')).toBeTruthy();
    await click(screen.getByRole('button', { name: '删除：Demo Pump' }));
    expect(api.saveWishes).toHaveBeenCalledWith(1, []);
  });
});
