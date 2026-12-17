import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

let mockAccess: Record<string, boolean> = {};
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/sales/orders', search: '' }),
}));

import { scopedUrl } from '@/utils/listScope';
import { jumpedWithFilter, ListScopeSwitch, mineEmpty, useListScope } from '.';

const onSwitch = jest.fn();
const Demo = ({ all = 0 }: { all?: number }) => {
  const scope = useListScope('sales-orders', 'SALES');
  const h = React.createElement;
  return h(
    'div',
    null,
    h(ListScopeSwitch, { scope, onSwitch }),
    h('output', null, scope.mine ? 'mine' : 'all'),
    h(
      'button',
      {
        type: 'button',
        onClick: () => scope.countAll(0, async () => ({ total: all })),
      },
      '取数',
    ),
    mineEmpty({
      scope,
      loading: false,
      noun: '销售订单',
      unit: '张',
      noFilter: true,
      onSwitch,
    }),
  );
};
const current = () => screen.getByRole('status').textContent;

beforeEach(() => {
  localStorage.clear();
  onSwitch.mockClear();
  window.history.replaceState(null, '', '/sales/orders');
  mockAccess = { seesOthers: true, 'sales:order:create': true };
});

it('业务员与主管默认看「我的」，切换后记住', () => {
  const { unmount } = render(React.createElement(Demo));
  expect(current()).toBe('mine');
  fireEvent.click(screen.getByText('全部'));
  expect(current()).toBe('all');
  expect(onSwitch).toHaveBeenCalledTimes(1);
  unmount();
  render(React.createElement(Demo));
  expect(current()).toBe('all');
});

it('自己不建单的人（如财务）默认看「全部」', () => {
  mockAccess = { seesOthers: true };
  render(React.createElement(Demo));
  expect(current()).toBe('all');
});

it('数据范围只有本人的不显示切换，也不带参数', () => {
  mockAccess = { 'sales:order:create': true };
  render(React.createElement(Demo));
  expect(screen.queryByText('我的')).toBeNull();
  expect(current()).toBe('all');
});

it('带筛选条件跳进来时本次看「全部」，不改记住的选择', () => {
  window.history.replaceState(null, '', '/sales/orders?dateFrom=2026-12-01');
  render(React.createElement(Demo));
  expect(current()).toBe('all');
  expect(localStorage.length).toBe(0);
  expect(jumpedWithFilter('?newForCustomer=3')).toBe(false);
});

it('名下没有、全部里有时给「看全部」', async () => {
  render(React.createElement(Demo, { all: 35 }));
  expect(screen.queryByText('你名下还没有销售订单')).toBeNull();
  await act(async () => {
    fireEvent.click(screen.getByText('取数'));
  });
  expect(screen.getByText('你名下还没有销售订单')).toBeTruthy();
  expect(screen.getByText('「全部」里有 35 张')).toBeTruthy();
  fireEvent.click(screen.getByText('看全部'));
  expect(current()).toBe('all');
});

it('接口地址', () => {
  expect(scopedUrl('/a/page', true)).toBe('/a/page?dataScope=mine');
  expect(scopedUrl('/a/page', false)).toBe('/a/page');
});
