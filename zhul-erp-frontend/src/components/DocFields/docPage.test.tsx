import { render, screen } from '@testing-library/react';
import React from 'react';
import { DocColumns, RelatedDocsCard, StageNote } from './DocPage';

jest.mock('@umijs/max', () => ({
  Link: (p: { to: string; children: unknown }) =>
    require('react').createElement('a', { href: p.to }, p.children),
}));

const h = React.createElement;

/** UI-139 C14：关联单据没有内容时整卡隐藏，不写「暂无」占位 */
describe('RelatedDocsCard', () => {
  it('没有单号的行不显示；全都没有时整卡不渲染', () => {
    const { container } = render(
      h(RelatedDocsCard, {
        docs: [{ label: '采购订单' }, { label: '售后单', no: '' }],
      }),
    );
    expect(container.innerHTML).toBe('');
    expect(screen.queryByText('暂无')).toBeNull();
    expect(screen.queryByText('关联单据')).toBeNull();
  });

  it('有单据时列出类型、单号、状态，能点进详情', () => {
    render(
      h(RelatedDocsCard, {
        docs: [
          {
            label: '采购订单',
            no: 'PO20261118001',
            href: '/purchase/orders/1',
            statusName: '部分发货',
          },
          { label: '售后单' },
        ],
      }),
    );
    expect(screen.getByText('关联单据')).toBeTruthy();
    expect(screen.getByText('部分发货')).toBeTruthy();
    expect(
      screen.getByText('PO20261118001').closest('a')?.getAttribute('href'),
    ).toBe('/purchase/orders/1');
    expect(screen.queryByText('售后单')).toBeNull();
  });
});

/** 用户决定 7：断点写在全局样式（容器查询），组件只负责结构 */
describe('DocColumns', () => {
  it('有侧栏时主栏、侧栏放进两栏栅格，外层是容器', () => {
    const { container } = render(
      h(DocColumns, {
        side: h('div', null, '侧栏'),
        children: h('div', null, '主栏'),
      }),
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe('zhul-doc-cols');
    const grid = outer.firstElementChild as HTMLElement;
    expect(grid.className).toBe('zhul-doc-cols-grid');
    expect(grid.children).toHaveLength(2);
    expect(grid.children[0].textContent).toBe('主栏');
    expect(grid.children[1].textContent).toBe('侧栏');
  });

  it('没有侧栏（如采购订单草稿）时只排主栏，不留空的侧栏', () => {
    const { container } = render(
      h(DocColumns, { side: false, children: h('div', null, '主栏') }),
    );
    const grid = (container.firstElementChild as HTMLElement)
      .firstElementChild as HTMLElement;
    expect(grid.className).toBe('');
    expect(grid.children).toHaveLength(1);
  });
});

it('StageNote 写当前卡在哪一步', () => {
  render(h(StageNote, null, '已随 SH20261119001 出运'));
  expect(screen.getByText('已随 SH20261119001 出运')).toBeTruthy();
});
