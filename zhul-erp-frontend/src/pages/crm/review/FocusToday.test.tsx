import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { chatApi } from '@/pages/customer/chat/service';
import { followupApi } from '@/pages/sales/followup/service';
import { FocusToday } from './FocusToday';
import { plan } from './fixtures';
import { reviewApi } from './service';

type MyPlan = import('./service').MyPlan;
type PlanFocus = import('./service').PlanFocus;

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
}));
jest.mock('@/pages/sales/followup/boardStyle', () => ({}));
jest.mock('@/pages/sales/followup/components', () => ({
  iso: (d: { format: (f: string) => string }) => d.format('YYYY-MM-DD'),
}));
jest.mock('@/pages/sales/followup/service', () => ({
  ...jest.requireActual('@/pages/sales/followup/service'),
  followupApi: {
    customerSummary: jest.fn(),
    record: jest.fn(),
    replyDraft: jest.fn(),
  },
}));
jest.mock('@/pages/customer/chat/service', () => ({
  ...jest.requireActual('@/pages/customer/chat/service'),
  chatApi: { retryCoach: jest.fn() },
}));
jest.mock('./service', () => ({
  reviewApi: { skip: jest.fn(), unskip: jest.fn(), finish: jest.fn() },
}));

const focus = (over: Partial<PlanFocus> = {}): PlanFocus => ({
  source: 2,
  reason: '4 天没跟进',
  overdue: false,
  oral: false,
  how: '先问目标价',
  ...over,
});
const one = (over: Partial<MyPlan> = {}, f: Partial<PlanFocus> = {}) =>
  plan({ dayNo: 1, content: '', focus: focus(f), ...over });

const props = {
  others: 12,
  canRecord: true,
  onReload: jest.fn(),
  onRecord: jest.fn(),
  onUploadChat: jest.fn(),
  onOpenCoach: jest.fn(),
};
const show = async (plans: MyPlan[]) => {
  render(
    React.createElement(
      App,
      null,
      React.createElement(FocusToday, { ...props, plans }),
    ),
  );
  await act(async () => {});
};
const click = async (name: RegExp | string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  (followupApi.customerSummary as jest.Mock).mockResolvedValue({
    currentItems: [],
  });
});

it('没有重点客户、都做完了：各写一句', async () => {
  await show([]);
  expect(screen.getByText('今天没有重点客户')).toBeTruthy();
  expect(screen.getByText('可以处理其他到期的 12 位')).toBeTruthy();
});

it('都做完了', async () => {
  await show([
    one({ done: true, basis: '10:42 发出报价单' }, { evidenceType: 2 }),
  ]);
  expect(screen.getByText('今天的重点都做完了')).toBeTruthy();
});

it('要做的显示原因和怎么聊，做完的显示凭据', async () => {
  await show([
    one(),
    one(
      {
        id: 2,
        done: true,
        basis: '10:42 发出报价单',
        customers: [{ id: 6, name: 'Delta' }],
      },
      { evidenceType: 2 },
    ),
  ]);
  expect(screen.getByText('2 位，做了 1 位')).toBeTruthy();
  expect(screen.getByText('4 天没跟进')).toBeTruthy();
  expect(screen.getByText('先问目标价')).toBeTruthy();
  expect(screen.getByText('有单据')).toBeTruthy();
  await click(/上传聊天/);
  expect(props.onUploadChat).toHaveBeenCalledWith(5, 'Demo Pump');
});

it('点评的几种状态：正在写、待确认、没完成', async () => {
  const coach = (status: number, id: number) =>
    one(
      { id, done: true, basis: '2 条聊天' },
      { evidenceType: 1, coach: { uploadId: id, status, confirmed: false } },
    );
  await show([coach(1, 31), coach(2, 32), coach(3, 33)]);
  expect(screen.getByText('聊天已保存，正在写点评和回复')).toBeTruthy();
  await click('看结果');
  expect(props.onOpenCoach).toHaveBeenCalledWith(32);
  await click(/重试/);
  expect(chatApi.retryCoach).toHaveBeenCalledWith(33);
});

it('上传的是以前的聊天：说明不算做了', async () => {
  await show([one({}, { oldChatDay: '2026-12-22' })]);
  expect(screen.getByText(/12-22 发的。今天还没联系，不算做了/)).toBeTruthy();
  expect(screen.getByRole('button', { name: /再传聊天/ })).toBeTruthy();
});

it('今天不联系：不选原因不能提交，选了就保存', async () => {
  await show([one()]);
  await click('今天不联系');
  await click(/确.*定/);
  expect(reviewApi.skip).not.toHaveBeenCalled();
  expect(screen.getByText('请选择原因')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('radio', { name: '今天来不及' }));
  });
  await click(/确.*定/);
  expect(reviewApi.skip).toHaveBeenCalledWith(1, { reason: 3 });
  expect(props.onReload).toHaveBeenCalled();
});

it('电话沟通：要写客户原话', async () => {
  await show([one()]);
  await click(/电话沟通/);
  await click(/保.*存/);
  expect(screen.getByText('请写客户怎么说的')).toBeTruthy();
  expect(followupApi.record).not.toHaveBeenCalled();
});

it('电话沟通：阶段问题要多填时带着内容打开整张表', async () => {
  (followupApi.customerSummary as jest.Mock).mockResolvedValue({
    currentItems: [{ id: 9, board: 3, stageCode: 'F6', stageName: '运输中' }],
  });
  await show([one()]);
  await click(/电话沟通/);
  fireEvent.change(screen.getByLabelText('客户原话怎么说'), {
    target: { value: '周四收货' },
  });
  await click('继续填');
  expect(props.onRecord).toHaveBeenCalledWith(
    expect.objectContaining({
      customerId: 5,
      draft: expect.objectContaining({ channel: 3, words: '周四收货' }),
    }),
  );
});

describe('写一条英文消息', () => {
  const draft = followupApi.replyDraft as jest.Mock;
  it('打开就写；重新生成带上想说的和已有版本，可以切回上一条', async () => {
    draft.mockResolvedValueOnce({ reply: 'First version', intent: '第一条' });
    await show([one()]);
    await click(/写一条英文消息/);
    expect(draft).toHaveBeenCalledTimes(1);
    draft.mockResolvedValueOnce({ reply: 'Second version', intent: '第二条' });
    fireEvent.change(screen.getByLabelText('想补充什么'), {
      target: { value: '质保 12 个月' },
    });
    await click(/重新生成/);
    expect(draft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        customerId: 5,
        note: '质保 12 个月',
        previous: ['First version'],
      }),
    );
    expect(screen.getByText('Second version')).toBeTruthy();
    await click('上一条');
    expect(screen.getByText('First version')).toBeTruthy();
  });

  it('失败时保留原来的和填写的内容', async () => {
    draft.mockResolvedValueOnce({ reply: 'First version' });
    await show([one()]);
    await click(/写一条英文消息/);
    draft.mockRejectedValueOnce(new Error('超时'));
    const note = screen.getByLabelText('想补充什么') as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: '包邮' } });
    await click(/重新生成/);
    expect(screen.getByText('没有生成出来，请再试一次')).toBeTruthy();
    expect(screen.getByText('First version')).toBeTruthy();
    expect(note.value).toBe('包邮');
  });

  it('有方括号时先补上再复制', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    draft.mockResolvedValueOnce({ reply: 'New, with [warranty].' });
    await show([one()]);
    await click(/写一条英文消息/);
    await click(/^复制|copy 复制/);
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByText('还有 1 处没补上')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('warranty'), {
      target: { value: '12-month warranty' },
    });
    await click('补上并复制');
    expect(writeText).toHaveBeenCalledWith('New, with 12-month warranty.');
  });
});
