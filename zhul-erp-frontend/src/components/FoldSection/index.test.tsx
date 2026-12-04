import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { FoldSection } from './index';

jest.mock('@umijs/max', () => ({
  useLocation: () => ({ pathname: '/' }),
  useModel: () => ({ initialState: {} }),
}));

const h = React.createElement;
const body = h('span', null, '仓库地址');

describe('FoldSection', () => {
  it('默认收起：只显示标题和状态说明，点开后显示内容、说明隐藏', () => {
    render(
      h(FoldSection, { title: '技术配置', summary: '已配置', children: body }),
    );
    const btn = screen.getByRole('button', { name: '技术配置' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    // 收起时内容不挂载，不能指向不存在的 id
    expect(btn.getAttribute('aria-controls')).toBeNull();
    expect(screen.getByText('已配置')).toBeTruthy();
    expect(screen.queryByText('仓库地址')).toBeNull();

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(
      btn.getAttribute('aria-controls') ?? '',
    );
    expect(panel?.textContent).toBe('仓库地址');
    expect(screen.getByText('仓库地址')).toBeTruthy();
    expect(screen.queryByText('已配置')).toBeNull();
  });

  it('defaultOpen 时一开始就展开，再点收起', () => {
    render(
      h(FoldSection, {
        title: '技术配置',
        summary: '未配置',
        defaultOpen: true,
        children: body,
      }),
    );
    expect(screen.getByText('仓库地址')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '技术配置' }));
    expect(screen.queryByText('仓库地址')).toBeNull();
    expect(screen.getByText('未配置')).toBeTruthy();
  });

  it('传 open 时由页面控制：从外面展开，点标题回调 onOpenChange', () => {
    const onOpenChange = jest.fn();
    const { rerender } = render(
      h(FoldSection, {
        title: '技术配置',
        open: false,
        onOpenChange,
        children: body,
      }),
    );
    expect(screen.queryByText('仓库地址')).toBeNull();
    rerender(
      h(FoldSection, {
        title: '技术配置',
        open: true,
        onOpenChange,
        children: body,
      }),
    );
    expect(screen.getByText('仓库地址')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '技术配置' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
