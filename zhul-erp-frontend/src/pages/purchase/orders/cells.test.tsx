import { render, screen } from '@testing-library/react';
import React from 'react';
import { PoStatusCell } from './cells';

jest.mock('@umijs/max', () => ({
  history: { push: jest.fn() },
  request: jest.fn(),
}));

const row = (p: Record<string, unknown>) =>
  ({
    id: 1,
    status: 2,
    statusName: '已下单',
    createTime: '2026-12-01 10:00:00',
    supplierId: 1,
    itemCount: 1,
    totalQuantity: 500,
    missingPriceCount: 0,
    currencyCode: 'CNY',
    totalAmount: 0,
    totalAmountCny: 0,
    shipProgress: 'PARTIAL',
    shipProgressName: '部分发货',
    shippedQty: 120,
    totalQty: 500,
    ...p,
  }) as never;

/** UI-139 第 7 批复审：第二行压短成「已发 x/y」，逾期再接「逾期 N 天」，可换行不溢出 */
describe('采购订单状态第二行', () => {
  it('不逾期只写已发件数', () => {
    render(React.createElement(PoStatusCell, { row: row({}) }));
    expect(screen.getByText('已发 120/500')).toBeTruthy();
    expect(screen.queryByText(/逾期/)).toBeNull();
  });
  it('逾期时接「逾期 N 天」，整行允许换行', () => {
    render(
      React.createElement(PoStatusCell, { row: row({ overdueDays: 12 }) }),
    );
    const qty = screen.getByText('已发 120/500');
    expect(screen.getByText('逾期 12 天')).toBeTruthy();
    const line = qty.parentElement as HTMLElement;
    expect(line.style.flexWrap).toBe('wrap');
    expect(line.style.whiteSpace).not.toBe('nowrap');
  });
});
