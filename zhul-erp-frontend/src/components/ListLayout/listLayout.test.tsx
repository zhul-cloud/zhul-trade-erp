import { act, fireEvent, render, screen } from '@testing-library/react';
import { App, Checkbox, DatePicker, Input, Space, Table, Tooltip } from 'antd';
import React, { useState } from 'react';
import {
  FILTER_CELL,
  FilterCard,
  FilterField,
  HeadHelp,
  HelpTip,
  MainCard,
  MoreActions,
  PageHeader,
  QuickFilters,
  Section,
  SummaryBar,
  ViewTabs,
} from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  useLocation: () => ({ pathname: '/sales/orders' }),
  useModel: () => ({
    initialState: {
      menuTree: [
        {
          name: '销售管理',
          type: 1,
          children: [{ name: '销售订单', type: 2, path: '/sales/orders' }],
        },
      ],
    },
  }),
}));

const h = React.createElement;

describe('汇总行', () => {
  it('金额按币种显示', () => {
    render(
      h(SummaryBar, {
        items: [
          { label: '本月实收人民币', value: 386420, currency: 'CNY' },
          { label: '美元在途', value: '12860.5', currency: 'USD' },
          { label: '本月订单', value: 26 },
        ],
      }),
    );
    expect(screen.getByText('CNY 386,420.00')).toBeTruthy();
    expect(screen.getByText('USD 12,860.50')).toBeTruthy();
    expect(screen.getByText('26')).toBeTruthy();
  });

  it('数据未到（value 为 undefined）显示「—」，不先显示 0；副文字也先不显示（UI-139 C7）', () => {
    const { rerender } = render(
      h(SummaryBar, {
        items: [
          { label: '付款合计', value: undefined, currency: 'CNY' },
          { label: '应收未收', value: null, sub: '0 个客户' },
        ],
      }),
    );
    expect(screen.queryByText(/0\.00/)).toBeNull();
    expect(screen.queryByText('0 个客户')).toBeNull();
    // 读屏读「暂无数值」，不读「加载中」：失败后也是这个占位（UI-139 harden）
    expect(screen.getAllByText('暂无数值')).toHaveLength(2);
    expect(screen.queryByRole('status', { name: '加载中' })).toBeNull();
    rerender(
      h(SummaryBar, {
        items: [
          { label: '付款合计', value: 8000, currency: 'CNY' },
          { label: '应收未收', value: 0, sub: '0 个客户' },
        ],
      }),
    );
    expect(screen.getByText('CNY 8,000.00')).toBeTruthy();
    expect(screen.getByText('0 个客户')).toBeTruthy();
    expect(screen.queryByText('暂无数值')).toBeNull();
  });

  it('口径写在帮助图标里', () => {
    render(
      h(SummaryBar, {
        items: [{ label: '进行中', value: 18, help: '未完成也未取消的订单' }],
      }),
    );
    expect(
      screen.getByRole('button', { description: '未完成也未取消的订单' }),
    ).toBeTruthy();
  });

  it('3 个及以上：白卡一行「名称 + 数值」，副文字收进帮助图标（R35，UI-117）', () => {
    render(
      h(SummaryBar, {
        items: [
          {
            label: '本月实收人民币',
            value: 386420,
            currency: 'CNY',
            sub: '线上 CNY 120,800.00 · 线下 CNY 265,620.00',
          },
          { label: '进行中', value: 18 },
          { label: '本月订单', value: 26 },
        ],
      }),
    );
    expect(screen.getByRole('region', { name: '汇总' })).toBeTruthy();
    expect(screen.getByText('CNY 386,420.00')).toBeTruthy();
    // 副文字不再占一行，只在帮助图标里
    expect(
      screen.queryByText('线上 CNY 120,800.00 · 线下 CNY 265,620.00'),
    ).toBeNull();
    expect(
      screen.getByRole('button', {
        name: '线上 CNY 120,800.00 · 线下 CNY 265,620.00',
      }),
    ).toBeTruthy();
  });

  it('1–2 个：一行紧凑指标，不成白卡，副文字不隐藏', () => {
    render(
      h(SummaryBar, {
        items: [
          {
            label: '待付款合计',
            value: 1200,
            currency: 'CNY',
            sub: '3 张',
            subHideable: true,
          },
        ],
      }),
    );
    expect(screen.queryByRole('region', { name: '汇总' })).toBeNull();
    expect(screen.getByText('CNY 1,200.00')).toBeTruthy();
    expect(screen.getByText('3 张')).toBeTruthy();
  });
});

describe('搜索条件区', () => {
  it('更多筛选显示生效数量，点开后显示其余条件', () => {
    render(
      h(
        App,
        null,
        h(FilterCard, {
          onSearch: jest.fn(),
          onReset: jest.fn(),
          more: h(FilterField, { label: '品牌', children: h('input', null) }),
          moreCount: 2,
          children: h(FilterField, {
            label: '关键词',
            span: 2,
            children: h('input', null),
          }),
        }),
      ),
    );
    const btn = screen.getByRole('button', { name: /更多筛选/ });
    expect(btn.textContent).toContain('· 2');
    const hidden = () =>
      (screen.getByText('品牌').closest('[id]') as HTMLElement).style.display;
    expect(hidden()).toBe('none');
    expect(btn.getAttribute('aria-controls')).toBeTruthy();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(hidden()).toBe('contents');
    fireEvent.click(btn);
    expect(hidden()).toBe('none');
  });

  it('没有生效的更多条件时不显示数量；没有更多条件时不显示按钮', () => {
    const { rerender } = render(
      h(
        App,
        null,
        h(FilterCard, {
          onSearch: jest.fn(),
          onReset: jest.fn(),
          more: h('span', null, 'x'),
          moreCount: 0,
          children: null,
        }),
      ),
    );
    expect(
      screen.getByRole('button', { name: /更多筛选/ }).textContent,
    ).not.toContain('·');
    rerender(
      h(
        App,
        null,
        h(FilterCard, {
          onSearch: jest.fn(),
          onReset: jest.fn(),
          children: null,
        }),
      ),
    );
    expect(screen.queryByRole('button', { name: /更多筛选/ })).toBeNull();
  });

  it('重置、查询各自回调', () => {
    const onSearch = jest.fn();
    const onReset = jest.fn();
    render(h(App, null, h(FilterCard, { onSearch, onReset, children: null })));
    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledTimes(1);
  });
});

describe('快捷筛选', () => {
  const Demo = () => {
    const [v, setV] = useState<string[]>([]);
    return h(QuickFilters, {
      options: [
        { value: 'negative', label: '毛利为负' },
        { value: 'unassigned', label: '未指定采购员' },
      ],
      value: v,
      onChange: setV,
    });
  };

  it('点一下选中，再点取消，可多选', () => {
    render(h(Demo));
    const a = screen.getByRole('button', { name: '毛利为负' });
    const b = screen.getByRole('button', { name: '未指定采购员' });
    expect(a.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(a);
    fireEvent.click(b);
    expect(a.getAttribute('aria-pressed')).toBe('true');
    expect(b.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(a);
    expect(a.getAttribute('aria-pressed')).toBe('false');
    expect(b.getAttribute('aria-pressed')).toBe('true');
  });

  it('结果数：第一次加载不闪「共 0 条」，之后重新查询保留，不让快捷筛选跳动', () => {
    const card = (loading: boolean) =>
      h(MainCard, { count: 0, loading, quick: h('span', null, '筛选') });
    const { rerender } = render(card(true));
    expect(screen.queryByText('共 0 条')).toBeNull();
    rerender(card(false));
    expect(screen.getByText('共 0 条')).toBeTruthy();
    rerender(card(true));
    expect(screen.getByText('共 0 条')).toBeTruthy();
  });

  it('结果数上万时带千分位（UI-139 harden）', () => {
    render(h(MainCard, { count: 1234567, unit: '张' }));
    expect(screen.getByText('共 1,234,567 张')).toBeTruthy();
  });
});

describe('帮助图标', () => {
  it('鼠标悬停时弹出说明', async () => {
    jest.useFakeTimers();
    try {
      render(h(HelpTip, { title: '按销售日期统计' }));
      fireEvent.mouseEnter(
        screen.getByRole('button', { description: '按销售日期统计' }),
      );
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByRole('tooltip').textContent).toContain(
        '按销售日期统计',
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('是可聚焦的按钮：键盘聚焦时弹出说明，按 Esc 收起（UI-139 第 6 批）', async () => {
    jest.useFakeTimers();
    try {
      render(h(HelpTip, { title: '按销售日期统计' }));
      const btn = screen.getByRole('button', { description: '按销售日期统计' });
      expect(btn.tagName).toBe('BUTTON');
      expect(btn.getAttribute('type')).toBe('button');
      fireEvent.focus(btn);
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByRole('tooltip').textContent).toContain(
        '按销售日期统计',
      );
      fireEvent.keyDown(btn, { key: 'Escape' });
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(
        document.querySelector('.ant-tooltip:not(.ant-tooltip-hidden)'),
      ).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('可排序列的表头帮助：按 Enter、空格不触发排序，表头自己按 Enter 照常排序（UI-139 第 6 批复审）', () => {
    const onChange = jest.fn();
    render(
      h(Table, {
        rowKey: 'id',
        dataSource: [{ id: 1, profit: 10 }],
        onChange,
        columns: [
          {
            key: 'profit',
            dataIndex: 'profit',
            sorter: true,
            title: h(HeadHelp, { title: '毛利', help: '按人民币折算' }),
          },
        ],
      }),
    );
    const btn = screen.getByRole('button', { name: '毛利说明' });
    // antd 表头按 keyCode 判断 Enter
    fireEvent.keyDown(btn, { key: 'Enter', keyCode: 13 });
    fireEvent.keyDown(btn, { key: ' ', keyCode: 32 });
    fireEvent.click(btn);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(btn.closest('th') as HTMLElement, {
      key: 'Enter',
      keyCode: 13,
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('页头与分区', () => {
  it('列表页的页头不传标题时取当前页面的菜单名称', () => {
    render(h(PageHeader, {}));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      '销售订单',
    );
  });

  it('页头显示标题和主操作；分区显示标题、帮助和右侧操作', () => {
    render(
      h(
        'div',
        null,
        h(PageHeader, {
          title: '销售订单',
          extra: h('button', null, '新建销售订单'),
        }),
        h(Section, {
          title: '订单毛利',
          help: '收入减实际成本',
          extra: h('button', null, '编辑'),
          children: h('p', null, '内容'),
        }),
      ),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: '销售订单' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: '订单毛利' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { description: '收入减实际成本' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '编辑' })).toBeTruthy();
  });

  it('页头指标 1–2 个写在标题同一行，3 个及以上在页头下方成白卡（D69）', () => {
    const { unmount } = render(
      h(PageHeader, {
        title: '售后管理',
        summary: [{ label: '本月结案', value: 0 }],
      }),
    );
    const heading = screen.getByRole('heading', { level: 1 });
    // 和标题同一行（同一个父元素里）
    expect(heading.parentElement?.textContent).toContain('本月结案');
    expect(screen.queryByRole('region', { name: '汇总' })).toBeNull();
    unmount();
    render(
      h(PageHeader, {
        title: '报价管理',
        summary: [
          { label: '本月成交', value: 1 },
          { label: '本月平均毛利率', value: '—' },
          { label: '本月低于红线', value: 0 },
        ],
      }),
    );
    expect(
      screen.getByRole('heading', { level: 1 }).parentElement?.textContent,
    ).not.toContain('本月成交');
    expect(screen.getByRole('region', { name: '汇总' }).textContent).toContain(
      '本月低于红线',
    );
  });
});

describe('更多操作', () => {
  it('没有可显示的操作时不渲染「更多」按钮', () => {
    render(
      h(MoreActions, { items: [false, undefined, ''], onClick: jest.fn() }),
    );
    expect(screen.queryByRole('button', { name: '更多操作' })).toBeNull();
  });

  it('点开菜单：不可用的操作置灰并写明原因，可用的点击后回传 key', async () => {
    const onClick = jest.fn();
    render(
      h(
        App,
        null,
        h(MoreActions, {
          items: [
            { key: 'unclaim', label: '取消认领' },
            {
              key: 'void',
              label: '作废',
              danger: true,
              disabledReason: '已结汇，请先作废结汇单 JH001',
            },
          ],
          onClick,
        }),
      ),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    });
    const voidItem = (
      await screen.findByText('已结汇，请先作废结汇单 JH001')
    ).closest('li') as HTMLElement;
    expect(voidItem.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      fireEvent.click(voidItem);
    });
    expect(onClick).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByText('取消认领'));
    });
    expect(onClick).toHaveBeenCalledWith('unclaim');
  });
});

it('更多菜单：危险操作前有普通操作时，用分隔线隔开', async () => {
  render(
    h(
      App,
      null,
      h(MoreActions, {
        items: [
          { key: 'unclaim', label: '取消认领' },
          { key: 'void', label: '作废', danger: true },
        ],
        onClick: jest.fn(),
      }),
    ),
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  });
  await screen.findByText('作废');
  const menu = document.querySelector('.ant-dropdown-menu') as HTMLElement;
  const kinds = [...menu.children].map((li) =>
    li.classList.contains('ant-dropdown-menu-item-divider')
      ? '—'
      : li.textContent,
  );
  expect(kinds).toEqual(['取消认领', '—', '作废']);
});

it('统计页的搜索条件区不传查询、重置时不显示这两个按钮', () => {
  render(
    h(FilterCard, {
      children: h(FilterField, {
        label: '统计期间',
        children: h('input', { 'aria-label': '统计期间' }),
      }),
    }),
  );
  expect(screen.getByRole('region', { name: '搜索条件' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /查\s*询/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /重\s*置/ })).toBeNull();
});

describe('更多筛选的条件胶囊', () => {
  const Page = (props: {
    onSearch: (kw: string, code: string) => void;
    name: string;
    extra?: ReturnType<typeof h>;
  }) => {
    const [kw, setKw] = useState('');
    const [code, setCode] = useState('');
    return h(
      'div',
      null,
      h(FilterCard, {
        onSearch: () => props.onSearch(kw, code),
        more: h(FilterField, {
          label: '编码',
          children: h(Input, {
            'aria-label': `${props.name}编码`,
            value: code,
            onChange: (e: { target: { value: string } }) =>
              setCode(e.target.value),
          }),
        }),
        children: h(
          React.Fragment,
          null,
          h(FilterField, {
            label: '关键词',
            children: h(Input, {
              'aria-label': `${props.name}关键词`,
              value: kw,
              onChange: (e: { target: { value: string } }) =>
                setKw(e.target.value),
            }),
          }),
          props.extra,
        ),
      }),
      h(MainCard, { children: h('div', null, '表格') }),
    );
  };
  const toggleMore = (i = 0) =>
    fireEvent.click(screen.getAllByRole('button', { name: /更多筛选/ })[i]);
  const query = (i = 0) =>
    fireEvent.click(screen.getAllByRole('button', { name: /查\s*询/ })[i]);

  it('改了没查询不出胶囊；查询后收起显示，点 × 清空文本框并用新值查询', async () => {
    const onSearch = jest.fn();
    render(h(App, null, h(Page, { onSearch, name: '' })));
    toggleMore();
    fireEvent.change(screen.getByLabelText('编码'), {
      target: { value: 'A1' },
    });
    toggleMore();
    expect(screen.queryByText('编码：A1')).toBeNull();
    query();
    expect(await screen.findByText('编码：A1')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('关键词'), {
      target: { value: 'kw' },
    });
    onSearch.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '去掉条件 编码：A1' }));
    await act(async () => {});
    expect(screen.queryByText('编码：A1')).toBeNull();
    // 用最新的关键词，不回到加胶囊时的旧值
    expect(onSearch).toHaveBeenLastCalledWith('kw', '');
  });

  it('文本框里回车算查询、记下胶囊；下拉里回车只是选中选项，不出胶囊', async () => {
    // 模拟下拉里的输入框（antd Select 的搜索框在 .ant-select 里）
    const extra = h(
      'div',
      { className: 'ant-select' },
      h('input', { 'aria-label': '下拉' }),
    );
    render(h(App, null, h(Page, { onSearch: () => {}, name: '', extra })));
    toggleMore();
    fireEvent.change(screen.getByLabelText('编码'), {
      target: { value: 'A1' },
    });
    fireEvent.keyDown(screen.getByLabelText('下拉'), { key: 'Enter' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    toggleMore();
    expect(screen.queryByText('编码：A1')).toBeNull();
    toggleMore();
    fireEvent.keyDown(screen.getByLabelText('编码'), { key: 'Enter' });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    toggleMore();
    expect(await screen.findByText('编码：A1')).toBeTruthy();
  });

  it('自定义选择器挂了 chipText：收起后按名称出胶囊，点 × 调它的 onChange 清空再查询（UI-139 第 4 批）', async () => {
    // 模拟供应商选择：值是 ID，名称由 chipText 查出来
    const Picker = (p: { value?: number; onChange: (v?: number) => void }) =>
      h(
        'button',
        { type: 'button', onClick: () => p.onChange(12) },
        `选择 ${p.value ?? ''}`,
      );
    Object.assign(Picker, {
      chipText: (v: unknown) => (v === 12 ? '华芯电子' : ''),
    });
    const onSearch = jest.fn();
    const Wrap = () => {
      const [id, setId] = useState<number>();
      return h(
        'div',
        null,
        h(FilterCard, {
          onSearch: () => onSearch(id),
          more: h(FilterField, {
            label: '供应商',
            children: h(Picker, { value: id, onChange: setId }),
          }),
          children: h(FilterField, {
            label: '关键词',
            children: h(Input, { 'aria-label': '关键词' }),
          }),
        }),
        h(MainCard, { children: h('div', null, '表格') }),
      );
    };
    render(h(App, null, h(Wrap)));
    toggleMore();
    fireEvent.click(screen.getByRole('button', { name: /选择/ }));
    query();
    toggleMore();
    expect(await screen.findByText('供应商：华芯电子')).toBeTruthy();
    onSearch.mockClear();
    fireEvent.click(
      screen.getByRole('button', { name: '去掉条件 供应商：华芯电子' }),
    );
    await act(async () => {});
    expect(screen.queryByText('供应商：华芯电子')).toBeNull();
    expect(onSearch).toHaveBeenLastCalledWith(undefined);
  });

  it('同一页两组搜索条件区和主卡互不串', async () => {
    render(
      h(
        App,
        null,
        h('div', null, h(Page, { onSearch: () => {}, name: '甲' })),
        h('div', null, h(Page, { onSearch: () => {}, name: '乙' })),
      ),
    );
    toggleMore(1);
    fireEvent.change(screen.getByLabelText('乙编码'), {
      target: { value: 'B2' },
    });
    query(1);
    toggleMore(1);
    expect(await screen.findAllByText('编码：B2')).toHaveLength(1);
    const cards = document.querySelectorAll('[data-zhul-filter]');
    expect(cards[1].parentElement?.textContent).toContain('编码：B2');
    expect(cards[0].parentElement?.textContent).not.toContain('编码：B2');
  });
});

it('名称作前缀后，文本框不再重复名称、不写「全部」；关键词的搜索范围保留', () => {
  render(
    h(App, null, [
      h(FilterCard, {
        key: 'f',
        onSearch: () => {},
        children: [
          h(FilterField, {
            key: 'a',
            label: '客户编码',
            children: h(Input, { 'aria-label': 'a', placeholder: '客户编码' }),
          }),
          h(FilterField, {
            key: 'b',
            label: '主要联系人',
            children: h(Input, {
              'aria-label': 'b',
              placeholder: '联系人姓名',
            }),
          }),
          h(FilterField, {
            key: 'c',
            label: '角色编码',
            children: h(Input, { 'aria-label': 'c', placeholder: '全部' }),
          }),
          h(FilterField, {
            key: 'd',
            label: '关键词',
            children: h(Input, {
              'aria-label': 'd',
              placeholder: '客户、订单编号',
            }),
          }),
        ],
      }),
    ]),
  );
  for (const k of ['a', 'b', 'c'])
    expect(screen.getByLabelText(k).getAttribute('placeholder')).toBeNull();
  expect(screen.getByLabelText('d').getAttribute('placeholder')).toBe(
    '客户、订单编号',
  );
});

it('主卡里的「无结果」空状态自动给「清空筛选」，点了调用同一页搜索区的重置（UI-117）', async () => {
  const onReset = jest.fn();
  const { EmptyState } = jest.requireActual('@/components/EmptyState');
  const Page = () => {
    const [n, setN] = useState(0);
    return h('div', null, [
      h(FilterCard, {
        key: 'f',
        onSearch: () => undefined,
        onReset,
        children: h(Input, { 'aria-label': 'kw' }),
      }),
      h(
        MainCard,
        { key: 'm', count: n },
        // 取数完成后重新渲染（模拟查询结果到达），空状态才出现
        n === 0
          ? h('button', { type: 'button', onClick: () => setN(1) }, '查')
          : h(EmptyState, { kind: 'noResult' }),
      ),
    ]);
  };
  render(h(App, null, h(Page)));
  await act(async () => {
    fireEvent.click(screen.getByText('查'));
  });
  fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
  expect(onReset).toHaveBeenCalledTimes(1);
});

it('「无结果」在第一次渲染就出现时也有「清空筛选」，点了调用最新的重置（UI-139 第 6 批：应收点了没变化）', () => {
  const { EmptyState } = jest.requireActual('@/components/EmptyState');
  const first = jest.fn();
  const second = jest.fn();
  const Page = ({ onReset }: { onReset: () => void }) =>
    h('div', null, [
      h(FilterCard, {
        key: 'f',
        onSearch: () => undefined,
        onReset,
        children: h(Input, { 'aria-label': 'kw' }),
      }),
      h(MainCard, { key: 'm', count: 0 }, h(EmptyState, { kind: 'noResult' })),
    ]);
  const { rerender } = render(h(App, null, h(Page, { onReset: first })));
  rerender(h(App, null, h(Page, { onReset: second })));
  fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
});

describe('即查（2026-12-05 用户决定 5）', () => {
  const Page = ({ withKeyword }: { withKeyword: boolean }) => {
    const [ok, setOk] = useState<boolean>(false);
    const [applied, setApplied] = useState('');
    return h('div', null, [
      h(FilterCard, {
        key: 'f',
        instant: true,
        // 读的是页面重渲染后的新值，不是旧闭包
        onSearch: () => setApplied(`ok=${ok}`),
        onReset: () => setOk(false),
        children: [
          withKeyword &&
            h(FilterField, {
              key: 'k',
              label: '关键词',
              span: 2,
              children: h(Input, { 'aria-label': 'kw' }),
            }),
          h(FilterField, {
            key: 'c',
            label: '只看可用',
            children: h(Checkbox, {
              checked: ok,
              onChange: (e: { target: { checked: boolean } }) =>
                setOk(e.target.checked),
            }),
          }),
        ],
      }),
      h('output', { key: 'o' }, applied),
    ]);
  };

  it('复选、下拉改了就用新值查，不等「查询」', () => {
    render(h(App, null, h(Page, { withKeyword: true })));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('ok=true')).toBeTruthy();
  });

  it('有关键词时保留「查询」；全是选中即查的条件时只留「重置」', () => {
    const { rerender } = render(h(App, null, h(Page, { withKeyword: true })));
    expect(screen.getByRole('button', { name: /查\s*询/ })).toBeTruthy();
    rerender(h(App, null, h(Page, { withKeyword: false })));
    expect(screen.queryByRole('button', { name: /查\s*询/ })).toBeNull();
    expect(screen.getByRole('button', { name: /重\s*置/ })).toBeTruthy();
  });

  it('穿过 Space、Tooltip：带说明的复选框也即查，不因它留下「查询」（UI-139 第 6 批复审）', () => {
    const onSearch = jest.fn();
    render(
      h(
        App,
        null,
        h(FilterCard, {
          instant: true,
          onSearch,
          children: h(FilterField, {
            label: '图片视频',
            children: h(
              Space,
              null,
              h(
                Tooltip,
                { title: '已设主图的商品' },
                h(Checkbox, null, '有图'),
              ),
            ),
          }),
        }),
      ),
    );
    expect(screen.queryByRole('button', { name: /查\s*询/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('没写 instant 的筛选卡照旧：改了不查，点「查询」才查', () => {
    const onSearch = jest.fn();
    render(
      h(
        App,
        null,
        h(FilterCard, {
          onSearch,
          children: h(FilterField, {
            label: '只看可用',
            children: h(Checkbox, null, '只看可用'),
          }),
        }),
      ),
    );
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onSearch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });
});

describe('工作队列显示 0（2026-12-05 用户决定 7）', () => {
  it('快捷筛选：queue 时 0 也写，其余 0 不写', () => {
    const opts = [{ value: 'today', label: '今天', count: 0 }];
    const { rerender } = render(
      h(QuickFilters, { options: opts, value: [], onChange: () => undefined }),
    );
    expect(screen.getByRole('button').textContent).toBe('今天');
    rerender(
      h(QuickFilters, {
        options: opts,
        value: [],
        onChange: () => undefined,
        queue: true,
      }),
    );
    expect(screen.getByRole('button').textContent).toBe('今天 0');
  });

  it('视图页签：queue 时 0 也写，数量没取到时只写名称', () => {
    const items = [
      { key: 'a', label: '待认领', count: 0 },
      { key: 'b', label: '待处理' },
    ];
    const { rerender } = render(
      h(ViewTabs, { items, activeKey: 'a', onChange: () => undefined }),
    );
    expect(screen.getByRole('tab', { name: '待认领' })).toBeTruthy();
    rerender(
      h(ViewTabs, {
        items,
        activeKey: 'a',
        onChange: () => undefined,
        queue: true,
      }),
    );
    expect(screen.getByRole('tab', { name: '待认领 0' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: '待处理' })).toBeTruthy();
  });
});

it('没有配对搜索区时，「无结果」不出现清空按钮', () => {
  const { EmptyState } = jest.requireActual('@/components/EmptyState');
  render(h(MainCard, { count: 0 }, h(EmptyState, { kind: 'noResult' })));
  expect(screen.queryByRole('button', { name: '清空筛选' })).toBeNull();
});

describe('搜索条件区的栅格（UI-139 C12）', () => {
  // 条件放进 Fragment 作 children（FilterCard 的 children 必填）
  const card = (
    onSearch: (() => void) | undefined,
    ...fields: ReturnType<typeof h>[]
  ) =>
    h(FilterCard, {
      onSearch,
      children: h(React.Fragment, null, ...fields),
    });
  it('一行模式排成固定最小宽度的栅格：关键词、日期范围占 2 格，带时间的日期范围占 3 格，其余 1 格', () => {
    const { container } = render(
      card(
        () => undefined,
        h(FilterField, {
          label: '关键词',
          span: 2,
          children: h(Input, { 'aria-label': '关键词' }),
        }),
        h(FilterField, {
          label: '日期',
          children: h(DatePicker.RangePicker, null),
        }),
        h(FilterField, {
          label: '时间',
          children: h(DatePicker.RangePicker, { showTime: true }),
        }),
        h(FilterField, {
          label: '状态',
          children: h(Input, { 'aria-label': '状态' }),
        }),
      ),
    );
    const grid = container.querySelector<HTMLElement>(
      '[data-zhul-filter-grid]',
    );
    expect(grid?.style.display).toBe('grid');
    expect(grid?.style.gridTemplateColumns).toBe(
      `repeat(auto-fill, minmax(${FILTER_CELL}px, 1fr))`,
    );
    const cells = Array.from(grid?.children ?? []) as HTMLElement[];
    expect(cells.map((c) => c.style.gridColumn)).toEqual([
      'span 2',
      'span 2',
      'span 3',
      '',
    ]);
  });

  it('复选框组按内容占格、文字不折行（商品档案「有图片 有视频」）', () => {
    const { container } = render(
      card(
        undefined,
        h(FilterField, {
          label: '图片视频',
          children: h(
            Space,
            null,
            h(Checkbox, null, '有图片'),
            h(Checkbox, null, '有视频'),
          ),
        }),
      ),
    );
    const cell = container.querySelector<HTMLElement>(
      '[data-zhul-filter-grid] > div',
    );
    const inner = cell?.firstElementChild as HTMLElement;
    expect(inner.style.whiteSpace).toBe('nowrap');
    expect(inner.style.width).toBe('max-content');
    // 按量出的内容宽度占格（测试环境量不出宽度，只看写成了格数）
    expect(cell?.style.gridColumn).toMatch(/^span \d$/);
    expect(screen.getByText('图片视频')).toBeTruthy();
  });

  it('关键词框（KeywordInput）不放名称，帮助图标放进框内右侧', () => {
    const { KeywordInput } = jest.requireActual('@/components/FilterInputs');
    render(
      card(
        undefined,
        h(FilterField, {
          label: '关键词',
          span: 2,
          help: '可搜：单号、客户、型号',
          children: h(KeywordInput, { placeholder: '单号、型号' }),
        }),
      ),
    );
    const input = screen.getByRole('textbox', { name: '关键词' });
    // 名称不作前缀，提示保留
    expect(input.getAttribute('placeholder')).toBe('单号、型号');
    expect(screen.queryByText('关键词')).toBeNull();
    // 帮助图标在输入框的外壳里
    const wrapper = input.closest('.ant-input-affix-wrapper');
    expect(wrapper?.querySelector('[aria-label]')).toBeTruthy();
  });
});

describe('HelpTip 按长短选气泡或说明卡（R43 方案 C）', () => {
  const hover = async () => {
    await act(async () => {
      fireEvent.mouseEnter(screen.getByRole('button'));
      await new Promise((r) => setTimeout(r, 300));
    });
  };

  it('一句话的短说明用深色气泡，不出说明卡', async () => {
    render(h(HelpTip, { title: '没有规则时使用', heading: '默认运输天数' }));
    await hover();
    expect(document.querySelector('.zhul-help-card')).toBeNull();
    expect(screen.getByRole('tooltip').textContent).toContain('没有规则时使用');
  });

  it('长说明用白底说明卡，带小标题', async () => {
    const long =
      '货从供应商所在省份发到福州仓库要几天；登记发货时按这里估算预计到货日期，线上店铺没有地址时按快递公司默认。';
    render(h(HelpTip, { title: long, heading: '快递时效' }));
    await hover();
    const card = document.querySelector('.zhul-help-card');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('快递时效');
  });

  it('分段的说明即使字少也用说明卡', async () => {
    render(
      h(HelpTip, {
        title: h(React.Fragment, null, '一句话', h('div', null, '第二段')),
      }),
    );
    await hover();
    expect(document.querySelector('.zhul-help-card')).not.toBeNull();
  });
});
