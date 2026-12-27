import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { AI_STATUS, followupApi } from '@/pages/sales/followup/service';
import { CoachModal } from './CoachModal';
import { COACH, chatApi } from './service';

type ChatCoach = import('./service').ChatCoach;

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
}));
jest.mock('@/pages/sales/followup/components', () => ({
  iso: (d: { format: (f: string) => string }) => d.format('YYYY-MM-DD'),
}));
jest.mock('@/pages/sales/followup/service', () => ({
  ...jest.requireActual('@/pages/sales/followup/service'),
  followupApi: {
    customerSummary: jest.fn(),
    extractResult: jest.fn(),
    record: jest.fn(),
    replyDraft: jest.fn(),
  },
}));
jest.mock('./service', () => ({
  ...jest.requireActual('./service'),
  chatApi: { coach: jest.fn(), retryCoach: jest.fn(), objectCoach: jest.fn() },
}));

const coach = (over: Partial<ChatCoach> = {}): ChatCoach => ({
  uploadId: 31,
  customerId: 5,
  customerName: 'Demo Pump',
  channel: 1,
  savedCount: 14,
  lastMineDate: '2026-12-28',
  status: COACH.DONE,
  visible: true,
  fix: {
    name: '守住价格',
    text: '先问对方的条件',
    better: 'Is it new?',
    quotes: [{ mine: true, at: '2026-12-28 10:55', text: 'OK, 106.' }],
  },
  reply: 'Is the offer for new units?',
  replyCn: '问清条件',
  extractTaskId: 90,
  confirmed: false,
  transcript: '聊天原文',
  ...over,
});
const extract = {
  taskId: 90,
  status: AI_STATUS.DONE,
  result: {
    summary: '客户嫌贵',
    situation: 2,
    blockerCode: 'PRICE',
    blockerName: '价格',
    nextActions: [{ text: '问清是不是全新', date: '2099-01-05' }],
    profileSuggestions: [],
  },
};
const onDone = jest.fn();
const onFull = jest.fn();
const show = async (c: ChatCoach) => {
  (chatApi.coach as jest.Mock).mockResolvedValue(c);
  render(
    React.createElement(
      App,
      null,
      React.createElement(CoachModal, {
        uploadId: 31,
        onClose: jest.fn(),
        onDone,
        onFull,
      }),
    ),
  );
  await act(async () => {});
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
    currentItems: [{ id: 7, board: 2, stageCode: 'S5', stageName: '报价反馈' }],
  });
  (followupApi.extractResult as jest.Mock).mockResolvedValue(extract);
  (followupApi.record as jest.Mock).mockResolvedValue({});
});

it('不改就确认：保存一条关联这次聊天的跟进', async () => {
  await show(coach());
  expect(screen.getByText('最该改：守住价格')).toBeTruthy();
  expect(screen.getByText('OK, 106.')).toBeTruthy();
  expect(screen.getByText('客户嫌贵')).toBeTruthy();
  await click(/确.*认/);
  expect(followupApi.record).toHaveBeenCalledWith(
    expect.objectContaining({
      customerId: 5,
      itemId: 7,
      chatUploadId: 31,
      aiTaskId: 90,
      blockerCode: 'PRICE',
      nextAction: '问清是不是全新',
      nextActionDate: '2099-01-05',
    }),
  );
  expect(onDone).toHaveBeenCalled();
});

it('点评只给负责人：不显示点评，英文和跟进照常', async () => {
  await show(coach({ visible: false, fix: undefined }));
  expect(screen.getByText('点评由负责人查看')).toBeTruthy();
  expect(screen.queryByText('这次聊得怎么样')).toBeNull();
  expect(screen.getByText('Is the offer for new units?')).toBeTruthy();
});

it('AI 没完成：可以重试，也可以自己填了确认', async () => {
  await show(
    coach({
      status: COACH.FAILED,
      fix: undefined,
      reply: '',
      extractTaskId: 0,
    }),
  );
  expect(screen.getByText(/点评没有完成/)).toBeTruthy();
  await click(/确.*认/);
  expect(screen.getByText('请写下一步要做什么')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('下一步'), {
    target: { value: '周三再问' },
  });
  await click(/确.*认/);
  expect(followupApi.record).toHaveBeenCalledWith(
    expect.objectContaining({ nextAction: '周三再问', chatUploadId: 31 }),
  );
  (chatApi.retryCoach as jest.Mock).mockResolvedValue(coach({ status: 1 }));
  await click(/重试/);
  expect(chatApi.retryCoach).toHaveBeenCalledWith(31);
});

it('重新生成英文不改动已填的下一步', async () => {
  await show(coach());
  fireEvent.change(screen.getByLabelText('下一步'), {
    target: { value: '周三再问' },
  });
  (followupApi.replyDraft as jest.Mock).mockResolvedValue({ reply: 'Second' });
  await click(/重新生成/);
  expect(followupApi.replyDraft).toHaveBeenCalledWith(
    expect.objectContaining({
      uploadId: 31,
      previous: ['Is the offer for new units?'],
    }),
  );
  expect(screen.getByText('Second')).toBeTruthy();
  expect(screen.getByText('2 / 2')).toBeTruthy();
  expect((screen.getByLabelText('下一步') as HTMLInputElement).value).toBe(
    '周三再问',
  );
});

it('改其他内容：带着聊天和已整理的结果打开整张表', async () => {
  await show(coach());
  await click('改其他内容');
  expect(onFull).toHaveBeenCalledWith(
    expect.objectContaining({
      customerId: 5,
      chat: expect.objectContaining({ uploadId: 31, aiTaskId: 90 }),
    }),
  );
});

it('说得不对：写了原因交给负责人', async () => {
  (chatApi.objectCoach as jest.Mock).mockResolvedValue(undefined);
  await show(coach());
  await click(/说得不对/);
  fireEvent.change(screen.getByLabelText('说明'), {
    target: { value: '105 是老价格' },
  });
  await click(/提.*交/);
  expect(chatApi.objectCoach).toHaveBeenCalledWith(31, '105 是老价格');
});

it('已经确认过：只能看，不再确认一次', async () => {
  await show(coach({ confirmed: true }));
  expect(screen.getByText('跟进已确认')).toBeTruthy();
  expect(screen.queryByLabelText('下一步')).toBeNull();
});
