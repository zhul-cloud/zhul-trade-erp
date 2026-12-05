import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import dayjs from 'dayjs';
import React from 'react';
import { setToken } from '@/utils/tokenStore';
import { CopyText, useCopy } from './CopyText';
import { CountryText } from './CountryText';
import {
  EmptyState,
  hasFilter,
  listEmpty,
  renderEmpty,
  tableEmpty,
} from './EmptyState';
import { SelectionCount } from './ListLayout';
import { MetricTile } from './MetricCard';
import { ReasonButton } from './ReasonButton';
import { RowActions, rowActionsWidth } from './RowActions';
import { rowAlert } from './RowAlert';
import { formatShortTime, UserName } from './UserName';

const mockRequest = jest.fn();
jest.mock('@umijs/max', () => ({
  request: (...args: unknown[]) => mockRequest(...args),
  useLocation: () => ({ pathname: '/' }),
  useModel: () => ({ initialState: {} }),
}));

jest.mock('@/pages/product/components/useCountries', () => {
  const list = [
    { code: 'IN', nameEn: 'India', nameZh: '印度' },
    { code: 'DE', nameEn: 'Germany', nameZh: '德国' },
  ];
  return {
    useCountries: () => ({
      find: (v?: string) =>
        v
          ? list.find(
              (c) =>
                c.nameEn.toLowerCase() === v.toLowerCase() ||
                c.code.toLowerCase() === v.toLowerCase() ||
                c.nameZh === v,
            )
          : undefined,
    }),
  };
});

const h = React.createElement;

describe('国家', () => {
  it('国旗加中文名，英文名、代码、中文名都认', () => {
    const { container } = render(
      h(
        'div',
        null,
        h(CountryText, { value: 'India' }),
        h(CountryText, { value: 'de' }),
      ),
    );
    expect(screen.getByText('印度')).toBeTruthy();
    expect(screen.getByText('德国')).toBeTruthy();
    expect(container.querySelector('img[src="/flags/in.svg"]')).toBeTruthy();
    expect(container.querySelector('img[src="/flags/de.svg"]')).toBeTruthy();
  });

  it('清单里没有的原样显示、不画国旗，空值显示破折号', () => {
    const { container } = render(
      h(
        'div',
        null,
        h(CountryText, { value: 'Atlantis' }),
        h(CountryText, { value: '' }),
      ),
    );
    expect(screen.getByText('Atlantis')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('—')).toBeTruthy();
  });
});

describe('空状态', () => {
  it('四种情况各有默认文字，可带下一步', () => {
    render(
      h(
        'div',
        null,
        h(EmptyState, {
          kind: 'noResult',
          action: h('button', null, '清空筛选'),
        }),
        h(EmptyState, { kind: 'error' }),
        h(EmptyState, {
          kind: 'forbidden',
          description: '需要「应收管理」菜单权限',
        }),
      ),
    );
    expect(screen.getByText('没有符合条件的结果')).toBeTruthy();
    expect(screen.getByText('清空筛选')).toBeTruthy();
    expect(screen.getByText('加载失败')).toBeTruthy();
    expect(screen.getByText('需要「应收管理」菜单权限')).toBeTruthy();
  });

  it('全站默认：表格用完整空状态，下拉只占一行', () => {
    render(h('div', null, renderEmpty('Table'), renderEmpty('Select')));
    expect(screen.getAllByText('暂无数据')).toHaveLength(2);
  });
});

describe('操作列', () => {
  it('最多两个图标，不适用的留空位；危险项排到「更多」末尾', async () => {
    const onMore = jest.fn();
    const onView = jest.fn();
    const { container } = render(
      h(
        App,
        null,
        h(RowActions, {
          inline: [
            false,
            { key: 'view', label: '查看', icon: 'V', onClick: onView },
            { key: 'x', label: '第三个', icon: 'X', onClick: jest.fn() },
          ],
          more: [
            { key: 'del', label: '删除', danger: true },
            { key: 'copy', label: '复制' },
            false,
          ],
          onMore,
        }),
      ),
    );
    expect(screen.queryByLabelText('第三个')).toBeNull();
    expect(container.querySelector('span[aria-hidden]')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('查看'));
    expect(onView).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('更多'));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['复制', '删除']);
    fireEvent.click(items[1]);
    expect(onMore).toHaveBeenCalledWith('del');
  });

  it('置灰的操作不触发，悬停名称带原因', () => {
    const onClick = jest.fn();
    render(
      h(RowActions, {
        inline: [
          {
            key: 'e',
            label: '编辑',
            icon: 'E',
            onClick,
            disabledReason: '已结算',
          },
        ],
      }),
    );
    fireEvent.click(screen.getByLabelText('编辑：已结算'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('列宽按图标位数算', () => {
    // 原型：3 位时操作列宽 136
    expect(rowActionsWidth(3)).toBe(136);
    expect(rowActionsWidth(1)).toBe(56);
  });
});

describe('人名与时间', () => {
  it('系统写入显示「系统」，账号换成姓名，查不到显示账号；同一轮只查一次', async () => {
    mockRequest.mockResolvedValue({ data: { wangmin: '王敏' } });
    render(
      h(
        'div',
        null,
        h('span', null, h(UserName, { value: 'sys' })),
        h('span', null, h(UserName, { value: 'wangmin' })),
        h('span', null, h(UserName, { value: 'wangmin' })),
        h('span', null, h(UserName, { value: 'ghost@example.com' })),
      ),
    );
    expect(screen.getByText('系统')).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getAllByText('王敏')).toHaveLength(2);
    expect(screen.getByText('ghost@example.com')).toBeTruthy();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequest.mock.calls[0][1].params.usernames).toBe(
      'wangmin,ghost@example.com',
    );
  });

  it('请求失败先显示账号、下次挂载再查；换登录后清空缓存重新查', async () => {
    mockRequest.mockReset();
    mockRequest.mockRejectedValueOnce(new Error('503'));
    const first = render(h('span', null, h(UserName, { value: 'zhaolei' })));
    expect(await screen.findByText('zhaolei')).toBeTruthy();
    first.unmount();
    mockRequest.mockResolvedValue({ data: { zhaolei: '赵磊' } });
    render(h('span', null, h(UserName, { value: 'zhaolei' })));
    expect(await screen.findByText('赵磊')).toBeTruthy();
    expect(mockRequest).toHaveBeenCalledTimes(2);
    mockRequest.mockResolvedValue({ data: { zhaolei: '赵磊（新租户）' } });
    act(() => {
      setToken('t', false);
    });
    expect(await screen.findByText('赵磊（新租户）')).toBeTruthy();
  });

  it('短时间：当年写月日时分，跨年写日期', () => {
    const y = dayjs().year();
    expect(formatShortTime(`${y}-11-21 10:20:30`)).toBe('11-21 10:20');
    expect(formatShortTime('2020-11-21 10:20:30')).toBe('2020-11-21');
    expect(formatShortTime(null)).toBe('—');
  });
});

describe('行内提醒', () => {
  it('有提醒才加色条样式，原有的行属性一起返回', () => {
    expect(rowAlert('error')).toEqual({ className: 'zhul-row-alert-error' });
    expect(rowAlert(false)).toEqual({});
    const onClick = jest.fn();
    expect(rowAlert('warning', { onClick, className: 'x' })).toEqual({
      onClick,
      className: 'x zhul-row-alert-warning',
    });
    expect(rowAlert(null, { onClick })).toEqual({ onClick });
  });
});

describe('列表空状态', () => {
  it('加载中显示骨架行、不显示文字；出错给重试；有筛选给清空筛选；否则用首次为空的说明', () => {
    const onRetry = jest.fn();
    const onClear = jest.fn();
    const { container, rerender } = render(
      h('div', null, listEmpty({ loading: true })),
    );
    expect(container.textContent).toBe('');
    // 首次加载画 5 行骨架（S17、R23 方案 B）
    expect(
      screen.getByRole('status', { name: '加载中' }).childElementCount,
    ).toBe(5);
    rerender(h('div', null, listEmpty({ error: true, onRetry })));
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
    rerender(
      h('div', null, listEmpty({ filtered: true, noun: '订单', onClear })),
    );
    expect(screen.getByText('没有符合条件的订单')).toBeTruthy();
    fireEvent.click(screen.getByText('清空筛选'));
    expect(onClear).toHaveBeenCalled();
    rerender(h('div', null, listEmpty({ empty: { title: '还没有订单' } })));
    expect(screen.getByText('还没有订单')).toBeTruthy();
  });
});

describe('列表空状态：原因、默认视图为空（UI-139 C5、C6）', () => {
  it('error 传后端原因：显示原因和重试；不存在、无权限的原因不给重试', () => {
    const onRetry = jest.fn();
    const { rerender } = render(
      h(
        'div',
        null,
        listEmpty({ error: '服务器没有响应，请稍后重试', onRetry }),
      ),
    );
    expect(screen.getByText('服务器没有响应，请稍后重试')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(onRetry).toHaveBeenCalled();
    rerender(h('div', null, listEmpty({ error: '没有权限查看', onRetry })));
    expect(screen.getByText('没有权限查看')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /重\s*试/ })).toBeNull();
  });

  it('无结果可再带一个下一步去处（UI-139 第 7 批）：放在「清空筛选」前', () => {
    const onClear = jest.fn();
    render(
      h(
        'div',
        null,
        listEmpty({
          filtered: true,
          keyword: 'HG-SN52',
          noun: '询价记录',
          onClear,
          filteredAction: h('button', { type: 'button' }, '发起询价'),
        }),
      ),
    );
    expect(screen.getByText('没有符合条件的询价记录')).toBeTruthy();
    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual(['发起询价', '清空筛选']);
  });

  it('默认视图为空：写结论并给「查看全部」，可再带一个下一步；出错优先', () => {
    const onShowAll = jest.fn();
    const { rerender } = render(
      h(
        'div',
        null,
        listEmpty({
          filtered: true,
          done: {
            title: '退货都已入库',
            onShowAll,
            action: h('button', { type: 'button' }, '看待处理 · 2'),
          },
        }),
      ),
    );
    expect(screen.getByText('退货都已入库')).toBeTruthy();
    expect(screen.getByText('看待处理 · 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查看全部' }));
    expect(onShowAll).toHaveBeenCalled();
    rerender(
      h(
        'div',
        null,
        listEmpty({
          error: '网络连接失败',
          done: { title: '退货都已入库', onShowAll },
        }),
      ),
    );
    expect(screen.queryByText('退货都已入库')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('断网、网关报错的英文原文换成中文；网关 403 不说成没权限，照常给重试（UI-139 harden）', () => {
    const onRetry = jest.fn();
    const { rerender } = render(
      h('div', null, listEmpty({ error: 'Network Error', onRetry })),
    );
    expect(screen.queryByText('Network Error')).toBeNull();
    expect(screen.getByText('服务器没有响应，请稍后重试')).toBeTruthy();
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeTruthy();
    rerender(
      h(
        'div',
        null,
        listEmpty({ error: 'Request failed with status code 403', onRetry }),
      ),
    );
    expect(screen.queryByText('无权限访问')).toBeNull();
    expect(screen.getByText('请求失败（HTTP 403），请稍后重试')).toBeTruthy();
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeTruthy();
  });

  it('长原因折行，不撑出横向滚动；一行版按钮放不下时换行（UI-139 harden）', () => {
    const long = `订阅调用失败：${'x'.repeat(200)}`;
    const { rerender } = render(
      h('div', null, listEmpty({ error: long, onRetry: jest.fn() })),
    );
    expect((screen.getByText(long) as HTMLElement).style.overflowWrap).toBe(
      'anywhere',
    );
    rerender(
      h(
        'div',
        null,
        listEmpty({ compact: true, error: long, onRetry: jest.fn() }),
      ),
    );
    const text = screen.getByText(long) as HTMLElement;
    expect(text.style.overflowWrap).toBe('anywhere');
    expect((text.parentElement as HTMLElement).style.flexWrap).toBe('wrap');
  });

  it('hasFilter：空值、空串、空数组、false 不算条件', () => {
    expect(hasFilter({ a: undefined, b: '', c: [], d: false, e: null })).toBe(
      false,
    );
    expect(hasFilter({ status: 0 })).toBe(true);
    expect(hasFilter({ keyword: 'x' })).toBe(true);
    expect(hasFilter({ ids: [1] })).toBe(true);
  });

  it('hasFilter：和默认条件相同的不算筛选，日期按天比（UI-139 第 6 批）', () => {
    const range = [dayjs('2026-11-05'), dayjs('2026-12-05')];
    const defaults = { status: 1, range };
    expect(hasFilter({ status: 1, range }, defaults)).toBe(false);
    expect(
      hasFilter(
        {
          status: '1',
          range: [dayjs('2026-11-05 10:00'), dayjs('2026-12-05')],
        },
        defaults,
      ),
    ).toBe(false);
    expect(hasFilter({ status: 2, range }, defaults)).toBe(true);
    expect(hasFilter({ status: 1, range, keyword: 'x' }, defaults)).toBe(true);
    // 默认有状态、用户切到「全部」：空值不算筛选
    expect(hasFilter({ status: undefined }, defaults)).toBe(false);
  });

  it('无结果的说明按生效的条件写：有关键词才提关键词（UI-139 第 6 批）', () => {
    const { rerender } = render(
      h('div', null, listEmpty({ filtered: true, noun: '账单' })),
    );
    expect(screen.getByText('换个条件，或清空筛选再看')).toBeTruthy();
    expect(screen.queryByText(/关键词/)).toBeNull();
    rerender(
      h(
        'div',
        null,
        listEmpty({ filtered: true, noun: '账单', keyword: ' SH001 ' }),
      ),
    );
    expect(
      screen.getByText('没有找到「SH001」，换个关键词或清空筛选再看'),
    ).toBeTruthy();
  });

  it('done 为 false 时按筛选、首次为空处理；compact 只占一行', () => {
    const { rerender } = render(
      h('div', null, listEmpty({ done: false, noun: '账单', filtered: true })),
    );
    expect(screen.getByText('没有符合条件的账单')).toBeTruthy();
    rerender(
      h(
        'div',
        null,
        listEmpty({ compact: true, empty: { title: '没有关联订单型号' } }),
      ),
    );
    expect(screen.getByText('没有关联订单型号')).toBeTruthy();
    rerender(h('div', null, listEmpty({ compact: true, loading: true })));
    expect(
      screen.getByRole('status', { name: '加载中' }).childElementCount,
    ).toBe(2);
  });
});

describe('表格空状态 tableEmpty', () => {
  it('加载中显示骨架行；一句话按「，」「；」拆成标题与说明；提到筛选的为无结果', () => {
    const { container, rerender } = render(
      h('div', null, tableEmpty('没有符合条件的订单，换个筛选条件试试', true)),
    );
    expect(container.textContent).toBe('');
    expect(screen.getByRole('status', { name: '加载中' })).toBeTruthy();
    // 小表格（compact）两行
    rerender(h('div', null, tableEmpty('暂无', { spinning: true }, true)));
    expect(
      screen.getByRole('status', { name: '加载中' }).childElementCount,
    ).toBe(2);
    rerender(
      h('div', null, tableEmpty('没有符合条件的订单，换个筛选条件试试', false)),
    );
    expect(screen.getByText('没有符合条件的订单')).toBeTruthy();
    expect(screen.getByText('换个筛选条件试试')).toBeTruthy();
    const custom = h('span', null, '自定义空状态');
    rerender(h('div', null, tableEmpty(custom, { spinning: false })));
    expect(screen.getByText('自定义空状态')).toBeTruthy();
  });
});

describe('SelectionCount', () => {
  it('显示已选数量与量词，点「取消选择」清空', () => {
    const onClear = jest.fn();
    render(
      h(SelectionCount, {
        count: 3,
        unit: '张',
        extra: h('span', null, '客户 A'),
        onClear,
      }),
    );
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('客户 A')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '取消选择' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

/**
 * 子元素按 createElement 的第三个参数传，不写 children 属性（Biome noChildrenProp）；
 * 本文件的编译不允许把导入的名字当类型用，所以这里只用断言
 */
const copyText = (text: string | null, child: unknown) =>
  React.createElement(
    CopyText,
    { text } as { text: string | null; children: never },
    child as never,
  );

describe('CopyText 悬停复制（D27）', () => {
  it('点复制写入剪贴板、提示，且不触发外层点击', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const onRow = jest.fn();
    render(
      React.createElement(
        App,
        null,
        React.createElement(
          'div',
          { onClick: onRow },
          copyText(
            'SO20261126001',
            React.createElement('span', null, 'SO20261126001'),
          ),
        ),
      ),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: '复制 SO20261126001' }),
      );
    });
    expect(writeText).toHaveBeenCalledWith('SO20261126001');
    expect(onRow).not.toHaveBeenCalled();
    expect(await screen.findByText('已复制 SO20261126001')).toBeTruthy();
  });

  it('没有原文时只显示内容', () => {
    render(
      React.createElement(
        App,
        null,
        copyText(null, React.createElement('span', null, '草稿采购订单')),
      ),
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('MetricTile 紧凑数字块', () => {
  it('数值 600 字重，副文字显示', () => {
    render(
      React.createElement(MetricTile, {
        label: '获得评价',
        value: 0,
        sub: '邀请 0 · 婉拒 0',
      }),
    );
    expect(screen.getByText('0').style.fontWeight).toBe('600');
    expect(screen.getByText('邀请 0 · 婉拒 0')).toBeTruthy();
  });
});

describe('useCopy「复制全部」', () => {
  it('复制原文，提示用概括说法', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const CopyAll = () => {
      const copy = useCopy();
      return React.createElement(
        'button',
        { type: 'button', onClick: () => copy('a, b, c', '3 个关键词') },
        '复制全部',
      );
    };
    render(React.createElement(App, null, React.createElement(CopyAll)));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '复制全部' }));
    });
    expect(writeText).toHaveBeenCalledWith('a, b, c');
    expect(await screen.findByText('已复制 3 个关键词')).toBeTruthy();
  });
});

describe('ReasonButton 置灰写原因（UI-139 C8）', () => {
  it('有原因时置灰、外层可聚焦，读屏能读到原因，点击不触发', () => {
    const onClick = jest.fn();
    const { container } = render(
      React.createElement(
        ReasonButton,
        {
          type: 'primary',
          disabledReason: '还没有入库的货',
          onClick,
        } as never,
        '发货通知',
      ),
    );
    const btn = screen.getByRole('button', { name: /发货通知/ });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
    const wrap = container.querySelector('span[tabindex="0"]');
    expect(wrap).toBeTruthy();
    expect(wrap?.textContent).toContain('还没有入库的货');
  });

  it('没有原因时就是普通按钮', () => {
    const onClick = jest.fn();
    const { container } = render(
      React.createElement(ReasonButton, { onClick } as never, '发货通知'),
    );
    const btn = screen.getByRole('button', { name: '发货通知' });
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('放进弹窗页脚时和相邻按钮保持 8px 间距（外层 span 让 antd 的 .ant-btn + .ant-btn 失效，靠全局样式补上）', () => {
    const { container } = render(
      React.createElement(
        'div',
        { className: 'ant-modal-footer' },
        React.createElement(
          'button',
          { type: 'button', className: 'ant-btn' },
          '取消',
        ),
        React.createElement(
          ReasonButton,
          { type: 'primary', disabledReason: '先勾选' } as never,
          '生成草稿 PI',
        ),
      ),
    );
    const wrap = container.querySelector(
      '.ant-modal-footer > .zhul-reason-btn',
    );
    expect(wrap?.previousElementSibling?.classList.contains('ant-btn')).toBe(
      true,
    );
    const css = readFileSync(join(__dirname, '../theme/AppTheme.tsx'), 'utf8');
    expect(css).toContain('.ant-modal-footer > .ant-btn + .zhul-reason-btn');
    expect(css).toContain('.ant-modal-footer > .zhul-reason-btn + .ant-btn');
  });
});
