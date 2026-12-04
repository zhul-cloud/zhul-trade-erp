import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import React from 'react';
import { moreMenuItems } from '@/components/ListLayout';
import { actionsColumnHidden, RowActions, rowActionsWidth } from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  useLocation: () => ({ pathname: '/demo' }),
  useModel: () => ({ initialState: {} }),
}));

// 有 jest.mock 时 JSX 里的 React 会被当作没用到而去掉，同 ListLayout 测试用 createElement
const h = React.createElement;
const icon = h('span', null, 'i');

describe('操作列 RowActions（UI-139 C9）', () => {
  it('列宽：图标位数不变时与原来一致，带文字的主动作按字数加宽', () => {
    expect(rowActionsWidth(1)).toBe(56);
    expect(rowActionsWidth(3)).toBe(136);
    // 主动作「结算」：小号按钮 16 + 2 字 × 14
    expect(rowActionsWidth(0, '结算')).toBe(68);
    // 「结账」+ 2 个图标：主动作与图标之间再隔 8
    expect(rowActionsWidth(2, '结账')).toBe(148);
  });

  it('不传 primary 时和原来一样：只有图标，假值留出空位', () => {
    const { container } = render(
      h(RowActions, {
        inline: [
          false,
          { key: 'view', label: '查看', icon, onClick: jest.fn() },
        ],
      }),
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    // 第一位是 32 宽的空位，「查看」在第二位
    const first = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(first.getAttribute('aria-hidden')).toBe('true');
    expect(first.style.width).toBe('32px');
  });

  it('工作队列的主动作是带文字的按钮，点击回调；点操作列不触发行点击', () => {
    const onClick = jest.fn();
    const onRow = jest.fn();
    render(
      h(
        'div',
        { onClick: onRow },
        h(RowActions, { primary: { key: 'ship', label: '登记发货', onClick } }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: '登记发货' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();
  });

  it('主动作不能做时置灰，点击不回调', () => {
    const onClick = jest.fn();
    render(
      h(RowActions, {
        primary: {
          key: 'close',
          label: '结账',
          onClick,
          disabledReason: '先结上个月',
        },
      }),
    );
    // 测试里没有应用级 ConfigProvider，antd 会在两个汉字间插空格（应用里已关掉 autoInsertSpace）
    const btn = screen.getByRole('button', { name: /结\s*账/ });
    expect(btn.hasAttribute('disabled')).toBe(true);
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('主动作处理中只显示转圈，按钮仍按文字宽度占位（不挤动后面的图标）', () => {
    render(
      h(RowActions, {
        primary: {
          key: 'submit',
          label: '标为已提交',
          loading: true,
          onClick: jest.fn(),
        },
        primarySlot: '标为已提交',
      }),
    );
    const btn = screen.getByRole('button', { name: '标为已提交' });
    expect(btn.textContent).toBe('');
    // 小号按钮 16 + 5 字 × 14
    expect(btn.style.minWidth).toBe('86px');
  });

  it('本行没有主动作时按 primarySlot 留出同宽空位，后面的图标位置不变', () => {
    const { container } = render(
      h(RowActions, {
        primary: false,
        primarySlot: '结账',
        inline: [{ key: 'view', label: '查看', icon, onClick: jest.fn() }],
      }),
    );
    const first = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(first.getAttribute('aria-hidden')).toBe('true');
    expect(first.style.width).toBe('44px');
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('「更多」的下级全是假值时整组不显示；都不显示时没有「更多」按钮', () => {
    render(
      h(RowActions, {
        more: [{ key: 'dl', label: '下载', children: [false, undefined] }],
      }),
    );
    expect(screen.queryByRole('button', { name: '更多' })).toBeNull();
  });

  it('「更多」里点可用项回传 key', async () => {
    const onMore = jest.fn();
    render(
      h(
        App,
        null,
        h(RowActions, {
          more: [
            { key: 'delete', label: '删除', danger: true },
            { key: 'records', label: '上传记录' },
          ],
          onMore,
        }),
      ),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '更多' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByText('上传记录'));
    });
    expect(onMore).toHaveBeenCalledWith('records');
  });
});

describe('「更多」二级菜单 moreMenuItems', () => {
  it('带 children 的项变成下级菜单，下级里的假值略过', () => {
    const items = moreMenuItems([
      {
        key: 'dl',
        label: '下载',
        children: [{ key: 'dl:amazon', label: 'Amazon' }, false],
      },
      { key: 'records', label: '上传记录' },
    ]);
    expect(items).toHaveLength(2);
    const group = items[0] as { key: string; children: { key: string }[] };
    expect(group.key).toBe('dl');
    expect(group.children.map((c) => c.key)).toEqual(['dl:amazon']);
  });

  it('下级全是假值的组不出现，危险项前的分隔线照常', () => {
    const items = moreMenuItems([
      { key: 'dl', label: '下载', children: [false] },
      { key: 'edit', label: '编辑' },
      { key: 'delete', label: '删除', danger: true },
    ]);
    expect(
      items.map((i) => (i as { key?: string; type?: string }).key ?? 'divider'),
    ).toEqual(['edit', 'divider', 'delete']);
  });
});

describe('actionsColumnHidden', () => {
  it('各项权限全为假时隐藏整列（antd 表格认 hidden，ProTable 认 hideInTable）', () => {
    expect(actionsColumnHidden(false, undefined, 0)).toEqual({
      hidden: true,
      hideInTable: true,
    });
    expect(actionsColumnHidden(false, true)).toEqual({
      hidden: false,
      hideInTable: false,
    });
  });
});
