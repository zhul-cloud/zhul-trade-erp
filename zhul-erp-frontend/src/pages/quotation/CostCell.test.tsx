import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { CostCell, costChangeText } from './CostCell';

type QuotationItem = import('./service').QuotationItem;
type SaveQuotationItem = import('./service').SaveQuotationItem;

jest.mock('@umijs/max', () => ({
  request: jest.fn().mockResolvedValue({ code: 0, data: [] }),
  useModel: () => ({ initialState: {} }),
  history: { push: jest.fn() },
}));
jest.mock('@/pages/inquiry/shared/components', () => ({
  useQuoteDicts: () => ({
    conditionLabel: (v: number) => ['', '全新原装', '二手'][v],
    leadTimeLabel: (v: number) => ['', '现货', '1-2周'][v],
  }),
}));

const src = (cost: number | null, now = 460, itemCondition = 2) =>
  ({
    id: 1,
    model: 'M1',
    costPrice: cost,
    noStock: cost == null,
    itemCondition: 1,
    conditionName: '全新原装',
    leadTime: 1,
    hints: [],
    newCost: {
      costQuoteId: 20,
      costPrice: now,
      itemCondition,
      conditionName: ['', '全新原装', '二手'][itemCondition],
      leadTime: 2,
      hints: [],
    },
  }) as unknown as QuotationItem;
const show = (s: QuotationItem, d: Partial<SaveQuotationItem> = {}) => {
  const onTake = jest.fn();
  const onUndo = jest.fn();
  render(
    React.createElement(CostCell, {
      src: s,
      draft: { id: 1, leadTime: 1, ...d } as SaveQuotationItem,
      onTake,
      onUndo,
    }),
  );
  return { onTake, onUndo };
};

it('有新成本价：写新价和会一起变的货况、货期，点「取用」才取用', () => {
  const { onTake } = show(src(520));
  expect(screen.getByText('CNY 460.00')).toBeTruthy();
  expect(screen.getByText('全新原装 → 二手')).toBeTruthy();
  expect(screen.getByText('现货 → 1-2周')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /取用 M1/ }));
  expect(onTake).toHaveBeenCalledTimes(1);
});

it('价格没变时写「成本价不变」，仍可以取用', () => {
  show(src(460, 460, 1));
  expect(screen.getByText('成本价不变')).toBeTruthy();
  expect(screen.queryByText(/全新原装/)).toBeNull();
  expect(screen.getByRole('button', { name: /取用 M1/ })).toBeTruthy();
});

it('取用后写原价、保留货况和货期的变化，可以撤销', () => {
  const { onUndo } = show(src(520), { costQuoteId: 20, leadTime: 2 });
  expect(screen.getByText('全新原装 → 二手')).toBeTruthy();
  expect(screen.getByText('现货 → 1-2周')).toBeTruthy();
  expect(screen.getByText(/^原 /).textContent).toContain('CNY 520.00');
  fireEvent.click(screen.getByRole('button', { name: /撤销取用/ }));
  expect(onUndo).toHaveBeenCalledTimes(1);
});

it('已发送版本的提示文字', () => {
  expect(costChangeText(src(520, 460, 1))).toBe('CNY 520.00 → CNY 460.00');
  expect(costChangeText(src(520))).toBe(
    'CNY 520.00 → CNY 460.00（全新原装 → 二手）',
  );
  expect(costChangeText(src(null))).toBe('无货 → CNY 460.00');
  expect(costChangeText(src(460, 460, 1))).toBe(
    '更新了回价，成本价 CNY 460.00 不变',
  );
});
