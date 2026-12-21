import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { contactText, sopLine, TodayList } from './TodayList';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  Link: () => null,
  request: jest.fn(),
  useLocation: () => ({ pathname: '/sales/followup' }),
  useModel: () => ({ initialState: {} }),
}));
jest.mock('./components', () => ({
  Card: (p: { children?: unknown }) => p.children ?? null,
  CustomerLink: () => null,
  DueText: () => null,
  Pill: (p: { children?: unknown }) => p.children ?? null,
  SnoozeButton: () => null,
  StageTag: () => null,
  ValueCell: () => null,
}));
jest.mock('./QuickActions', () => ({
  QuickButton: () => null,
  StageAdjust: () => null,
}));

const h = React.createElement;

const props = {
  canRecord: true,
  picked: {},
  onPick: jest.fn(),
  onPickAll: jest.fn(),
  batchBar: () => null,
  onRecord: jest.fn(),
  onChanged: jest.fn(),
  onBrowse: jest.fn(),
  tools: h('input', { 'aria-label': '负责人' }),
};

describe('今日待办', () => {
  it('没有待办时仍显示搜索、负责人工具，主管可以换人看', () => {
    render(
      h(TodayList, {
        ...props,
        today: {
          overdue: [],
          today: [],
          handled: [],
          weekRemaining: 0,
          tomorrow: 3,
        },
      }),
    );
    expect(screen.getByText('今天的跟进都处理完了')).toBeTruthy();
    expect(screen.getByLabelText('负责人')).toBeTruthy();
  });
});

describe('SOP 建议行', () => {
  const item = (nextAction: string, sopHint?: string) => ({
    nextAction,
    sopHint,
  });
  it('和提醒文字相同时不重复显示，不同时显示', () => {
    expect(sopLine(item('跟进采购报价', '跟进采购报价'))).toBeUndefined();
    expect(sopLine(item('跟进采购报价', ' 跟进采购报价 '))).toBeUndefined();
    expect(sopLine(item('催客户付款', '跟进采购报价'))).toBe('跟进采购报价');
    expect(sopLine(item('催客户付款'))).toBeUndefined();
  });
});

describe('主联系人（feedback-1211）', () => {
  it('姓名加职位、只有姓名、没有姓名', () => {
    expect(
      contactText({ contactName: 'Maria Lopez', contactTitle: 'Buyer' }),
    ).toBe('Maria Lopez（Buyer）');
    expect(contactText({ contactName: 'John', contactTitle: ' ' })).toBe(
      'John',
    );
    expect(contactText({ contactName: '', contactTitle: 'CEO' })).toBe(
      undefined,
    );
  });

  it('卡片在国家后显示主联系人', () => {
    const board = {
      board: 2,
      stageCode: 'S4',
      stageName: '报价反馈',
      lead: { id: 1, board: 2, nextAction: '跟进报价' },
      items: [{ id: 1, board: 2, nextAction: '跟进报价' }],
    };
    render(
      h(TodayList, {
        ...props,
        today: {
          overdue: [],
          today: [
            {
              customerId: 1,
              customerName: 'ADORA',
              contactName: 'Maria Lopez',
              contactTitle: 'Buyer',
              overdueDays: 0,
              boards: [board],
            },
            {
              customerId: 2,
              customerName: 'KANSAI',
              overdueDays: 0,
              boards: [{ ...board, lead: { ...board.lead, id: 2 } }],
            },
          ],
          handled: [],
          weekRemaining: 0,
          tomorrow: 0,
        } as never,
      }),
    );
    expect(screen.getByText('Maria Lopez（Buyer）')).toBeTruthy();
    expect(screen.getAllByLabelText('主联系人')).toHaveLength(1);
  });
});

it('「…」里可以给这位客户上传聊天', () => {
  const onUploadChat = jest.fn();
  const item = { id: 1, board: 2, nextAction: '跟进报价' };
  render(
    h(TodayList, {
      ...props,
      onUploadChat,
      today: {
        overdue: [],
        today: [
          {
            customerId: 5,
            customerName: 'ADORA',
            overdueDays: 0,
            boards: [
              {
                board: 2,
                stageCode: 'S4',
                stageName: '已报价',
                lead: item,
                items: [item],
              },
            ],
          },
        ],
        handled: [],
        weekRemaining: 0,
        tomorrow: 0,
      } as never,
    }),
  );
  fireEvent.click(screen.getByLabelText('更多操作'));
  fireEvent.click(screen.getByRole('button', { name: '上传聊天' }));
  expect(onUploadChat).toHaveBeenCalledWith(5, 'ADORA');
});
