import { render, screen } from '@testing-library/react';
import React from 'react';
import { BlockView, previousHint } from './BlockWidget';

jest.mock('@umijs/max', () => ({ history: { push: jest.fn() } }));
// 国家清单取不到（测试里没有接口）：清单已就绪但找不到，按原文显示（UI-139 C7 后未就绪时显示占位）
jest.mock('@/pages/product/components/useCountries', () => ({
  useCountries: () => ({ find: () => undefined, ready: true }),
}));

/** 总经理工作台「客户 · 本月成交额」：客户列显示名称、国家 / 地区、主联系人 */
it('表格第一列是客户时按客户列显示', () => {
  render(
    React.createElement(BlockView, {
      block: {
        type: 'table',
        title: '客户 · 本月成交额',
        table: {
          columns: [
            { title: '客户', align: 'l' },
            { title: '成交额', align: 'r', format: 'money' },
            { title: '订单', align: 'r', format: 'count' },
          ],
          rows: [['Pacific Controls', 1200, 2]],
          customers: [
            { name: 'Pacific Controls', country: 'Australia', contact: 'Tom' },
          ],
        },
      },
    }),
  );
  expect(screen.getByText('Pacific Controls')).toBeTruthy();
  // 本分支的客户列（销售订单原型 A1）：国家 / 地区与主联系人在名称下面一行
  // 国家用公共组件 CountryText（国旗 + 国名），和联系人在同一行
  expect(screen.getByText('Australia').closest('div')?.textContent).toBe(
    'Australia · Tom',
  );
});

describe('数字卡第三行：算不出较上月时写上月（D59）', () => {
  it('有变化时不写上月；上月为 0 写上月的数；上月没有数据时写明；不比较的指标不写', () => {
    expect(
      previousHint({
        label: '毛利',
        compared: true,
        delta: 12.4,
        previous: 100,
      }),
    ).toBeUndefined();
    expect(
      previousHint({
        label: '实收回款',
        format: 'money',
        compared: true,
        delta: null,
        previous: 0,
      }),
    ).toBe('上月 CNY 0.00');
    expect(
      previousHint({
        label: '毛利率',
        format: 'percent',
        compared: true,
        previous: null,
      }),
    ).toBe('上月没有可比数据');
    expect(previousHint({ label: '待发货', value: 3 })).toBeUndefined();
  });

  it('按后端给的基准期写：月初前几天没有百分比时写「上月同期」（UI-139）', () => {
    expect(
      previousHint({
        label: '成交额',
        format: 'money',
        compared: true,
        delta: null,
        previous: 500,
        period: '上月同期',
      }),
    ).toBe('上月同期 CNY 500.00');
    expect(
      previousHint({
        label: '毛利率',
        format: 'percent',
        compared: true,
        previous: null,
        period: '上月同期',
      }),
    ).toBe('上月同期没有可比数据');
  });
});

/** 仓库看板（openspec warehouse-workbench）：待办只画后端给的项，点哪项去哪个列表 */
describe('待办块', () => {
  it('默认单列；打开 todoGrid 才按宽度分列', () => {
    const block = {
      type: 'todos' as const,
      todos: [
        {
          icon: 'camera',
          tone: 'blue' as const,
          title: '待拍摄',
          desc: '',
          count: 1,
          alert: false,
          link: '/warehouse/shoots',
        },
      ],
    };
    const { rerender } = render(React.createElement(BlockView, { block }));
    const grid = () =>
      screen.getByText('待拍摄').closest('button')
        ?.parentElement as HTMLElement;
    expect(grid().style.gridTemplateColumns).toBe('');
    rerender(React.createElement(BlockView, { block, todoGrid: true }));
    expect(grid().style.gridTemplateColumns).toContain('auto-fill');
  });

  it('只渲染返回的项；点击进入对应列表与状态；新图标都认识', () => {
    const { history } = jest.requireMock('@umijs/max');
    render(
      React.createElement(BlockView, {
        block: {
          type: 'todos',
          todos: [
            {
              icon: 'truck',
              tone: 'green',
              title: '待交货代',
              desc: '已打包，交国内快递发往货代',
              count: 1,
              alert: false,
              link: '/warehouse/outbounds?tab=packed',
            },
            {
              icon: 'clipboard',
              tone: 'orange',
              title: '退货待处理',
              desc: '已验收入库，在详情页处理去向',
              count: 0,
              alert: true,
              link: '/warehouse/returns?tab=received',
            },
          ],
        },
      }),
    );
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText('待收货')).toBeNull();
    screen.getByText('待交货代').closest('button')?.click();
    expect(history.push).toHaveBeenLastCalledWith(
      '/warehouse/outbounds?tab=packed',
    );
    screen.getByText('退货待处理').closest('button')?.click();
    expect(history.push).toHaveBeenLastCalledWith(
      '/warehouse/returns?tab=received',
    );
  });
});
