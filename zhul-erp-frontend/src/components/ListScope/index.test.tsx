import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

let mockAccess: Record<string, boolean> = {};
jest.mock('@umijs/max', () => ({
  history: { push: jest.fn(), listen: jest.fn() },
  useAccess: () => mockAccess,
  useLocation: () => ({ pathname: '/sales/orders', search: '' }),
}));

import { scopedUrl } from '@/utils/listScope';
import {
  isFullNo,
  jumpedWithFilter,
  ListScopeSwitch,
  ListScopeTip,
  mineEmpty,
  useListScope,
} from '.';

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

describe('按完整单号查找（feedback-1229）', () => {
  it.each([
    'PO20261223004',
    'so20261204002',
    ' PI20261204002 ',
    'QT202612230012',
    'OPP20261223001',
    'ZLPI20261204002',
    'ABCDSO20261204002',
    'CUS06521',
  ])('%s 是完整编号', (no) => {
    expect(isFullNo(no)).toBe(true);
  });
  it.each([
    undefined,
    '',
    '1223004',
    'PO2026122300',
    'PO20261323004',
    'PO20261223',
    '6AV2128-3KB06-0AX0',
    '6ES72151AG400XB0',
    'CUS0652',
    '20261223004',
  ])('%s 不是完整编号', (no) => {
    expect(isFullNo(no)).toBe(false);
  });

  const Search = ({ keyword }: { keyword?: string }) => {
    const scope = useListScope('sales-orders', 'SALES', keyword);
    return React.createElement(
      'div',
      null,
      React.createElement(ListScopeTip, { scope }),
      React.createElement(
        'output',
        null,
        `${scope.mine ? 'mine' : 'all'}/${scope.listMine ? 'mine' : 'all'}`,
      ),
    );
  };

  it('「我的」里查完整单号时取全部并说明，清空后恢复，不改记住的选择', () => {
    const { rerender } = render(
      React.createElement(Search, { keyword: 'SO20261204002' }),
    );
    expect(current()).toBe('mine/all');
    expect(screen.getByText('按单号查找，已包含全部')).toBeTruthy();
    expect(localStorage.length).toBe(0);
    rerender(React.createElement(Search, { keyword: '1204002' }));
    expect(current()).toBe('mine/mine');
    expect(screen.queryByText('按单号查找，已包含全部')).toBeNull();
    rerender(React.createElement(Search, {}));
    expect(current()).toBe('mine/mine');
  });

  it('只能看自己数据的人没有切换，也不显示说明', () => {
    mockAccess = { 'sales:order:create': true };
    render(React.createElement(Search, { keyword: 'SO20261204002' }));
    expect(current()).toBe('all/all');
    expect(screen.queryByText('按单号查找，已包含全部')).toBeNull();
  });
});
