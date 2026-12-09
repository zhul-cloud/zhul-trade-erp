import { render, screen } from '@testing-library/react';
import React from 'react';
import DuplicateRefundAlert from './DuplicateRefundAlert';

jest.mock('@umijs/max', () => ({
  Link: ({ children }: { children?: unknown }) => children,
}));

/** UI-139 第 7 批 N7：同订单已有退款或进行中的申请时，写明单号与金额 */
describe('DuplicateRefundAlert', () => {
  it('列出已有退款单和进行中的申请', () => {
    render(
      React.createElement(DuplicateRefundAlert, {
        refunds: [
          {
            id: 1,
            no: 'TK20261128001',
            amount: 18.5,
            date: '2026-11-28',
            reasonName: '质量问题',
          },
        ],
        requests: [
          { id: 2, no: 'RA20261201001', amount: 10, statusName: '待财务处理' },
        ],
        currency: 'USD',
        verb: '执行',
      }),
    );
    expect(
      screen.getByText(
        '这张订单已有退款单 1 张、进行中的退款申请 1 张，确认不是同一笔再执行',
      ),
    ).toBeTruthy();
    expect(screen.getByText('TK20261128001')).toBeTruthy();
    expect(screen.getByText(/质量问题 · 2026-11-28/)).toBeTruthy();
    expect(screen.getByText('RA20261201001')).toBeTruthy();
    expect(screen.getByText(/待财务处理/)).toBeTruthy();
  });

  it('退款单在同一 PI 的旧订单上时写出订单号', () => {
    render(
      React.createElement(DuplicateRefundAlert, {
        refunds: [
          { id: 1, no: 'TK1', amount: 5, soNo: 'SO-OLD' },
          { id: 2, no: 'TK2', amount: 6, soNo: 'SO-NEW' },
        ],
        currency: 'USD',
        soNo: 'SO-NEW',
        verb: '登记',
      }),
    );
    expect(
      screen.getByText(
        '这张订单（含同一 PI 的旧订单）已有退款单 2 张，确认不是同一笔再登记',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/订单 SO-OLD/)).toBeTruthy();
    expect(screen.queryByText(/订单 SO-NEW/)).toBeNull();
  });

  it('没有已有记录时不显示', () => {
    const { container } = render(
      React.createElement(DuplicateRefundAlert, {
        refunds: [],
        currency: 'USD',
        verb: '提交',
      }),
    );
    expect(container.innerHTML).toBe('');
  });
});
