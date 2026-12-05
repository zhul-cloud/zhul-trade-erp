import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { HeadHelp } from '@/components/ListLayout';
import {
  arrange,
  autoFill,
  colId,
  colLabel,
  keepAbsent,
  nextAvail,
  useColumnSettings,
  usedWidth,
} from './index';

const cols = [
  { title: '单号', dataIndex: 'no', fixed: 'left' as const },
  { title: '客户', dataIndex: 'customer' },
  { title: '型号', key: 'qty' },
  { title: '品牌', key: 'brands' },
  { title: '创建', key: 'create' },
  { title: '更新', key: 'update' },
  { title: '操作', key: 'actions', fixed: 'right' as const },
];
const EMPTY = { order: [], shown: [], hidden: [] };
const shown = (cs: object[]) =>
  (cs as { hidden?: boolean }[])
    .filter((c) => !c.hidden)
    .map((c) => colId(c as never));

describe('列设置 arrange', () => {
  it('默认收起「创建」「更新」和页面指定的列，固定列始终显示', () => {
    const r = arrange(cols, EMPTY, ['create', 'update', 'brands']);
    expect(shown(r)).toEqual(['no', 'customer', 'qty', 'actions']);
    expect(r).toHaveLength(cols.length);
  });

  it('用户打开默认收起的列、收起默认显示的列', () => {
    const r = arrange(cols, { order: [], shown: ['update'], hidden: ['qty'] }, [
      'create',
      'update',
    ]);
    expect(shown(r)).toEqual(['no', 'customer', 'brands', 'update', 'actions']);
  });

  it('按保存的顺序排，固定列位置不变；新加的列按原位置插入', () => {
    const r = arrange(
      cols,
      {
        order: ['brands', 'customer', 'gone', 'create', 'update'],
        shown: [],
        hidden: [],
      },
      [],
    );
    expect(r.map((c) => colId(c))).toEqual([
      'no',
      'brands',
      'qty',
      'customer',
      'create',
      'update',
      'actions',
    ]);
  });

  it('列名取字符串标题或 HeadHelp 的 title', () => {
    expect(colLabel({ title: '客户' })).toBe('客户');
    expect(
      colLabel({ title: <HeadHelp title="毛利" help="说明" />, key: 'profit' }),
    ).toBe('毛利');
    // 其他元素取其中的文字，帮助图标的说明不算；取不到文字才用列标识
    expect(
      colLabel({
        title: (
          <span>
            状态
            <HeadHelp title="" help="说明文字" />
          </span>
        ),
        key: 'status',
      }),
    ).toBe('状态');
    expect(
      colLabel({
        title: (
          <span>
            <button type="button">询盘</button>
            <span>/</span>
            <button type="button">成交</button>
          </span>
        ),
        key: 'heat',
      }),
    ).toBe('询盘/成交');
    expect(colLabel({ title: <span />, key: 'k' })).toBe('k');
  });
});

describe('列设置 arrange 补充', () => {
  it('第一列没固定在左也始终显示、不参与排序', () => {
    const plain = [
      { title: '客户名称', dataIndex: 'name' },
      { title: '国家', dataIndex: 'country' },
      { title: '编码', dataIndex: 'code' },
    ];
    const r = arrange(
      plain,
      { order: ['code', 'name', 'country'], shown: [], hidden: ['name'] },
      [],
    );
    expect(r.map((c) => colId(c))).toEqual(['name', 'code', 'country']);
    expect(shown(r)).toContain('name');
  });

  it('保存的顺序有重复时不丢列', () => {
    const r = arrange(
      cols,
      { order: ['qty', 'qty', 'customer'], shown: [], hidden: [] },
      [],
    );
    expect(r).toHaveLength(cols.length);
    expect(new Set(r.map((c) => colId(c))).size).toBe(cols.length);
  });
});

describe('useColumnSettings', () => {
  afterEach(() => localStorage.clear());

  const Demo: React.FC = () => {
    const s = useColumnSettings('demo', cols, { hidden: ['品牌'] });
    return (
      <div>
        {s.settings}
        <ul>
          {s.columns
            .filter((c) => !(c as { hidden?: boolean }).hidden)
            .map((c) => (
              <li key={String(colId(c))}>{String(c.title)}</li>
            ))}
        </ul>
      </div>
    );
  };
  const visible = () =>
    screen.getAllByRole('listitem').map((li) => li.textContent);

  it('勾选后显示并记住，恢复默认后清掉', async () => {
    const { unmount } = render(<Demo />);
    expect(visible()).toEqual(['单号', '客户', '型号', '操作']);
    const btn = screen.getByRole('button', { name: /列设置/ });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(await screen.findByRole('checkbox', { name: '品牌' }));
    expect(visible()).toContain('品牌');
    unmount();
    render(<Demo />);
    expect(visible()).toContain('品牌');
    fireEvent.click(screen.getByRole('button', { name: /列设置/ }));
    fireEvent.click(await screen.findByRole('button', { name: '恢复默认' }));
    expect(visible()).toEqual(['单号', '客户', '型号', '操作']);
    expect(
      Object.keys(localStorage).filter((k) => k.startsWith('zhul_cols')),
    ).toEqual([]);
  });

  it('换了存储标识（如跟进页切板块）读新标识的设置，不沿用上一个', async () => {
    const Two: React.FC<{ id: string }> = ({ id }) => {
      const s = useColumnSettings(id, cols, { hidden: ['品牌'] });
      return (
        <div>
          {s.settings}
          <ul>
            {s.columns
              .filter((c) => !(c as { hidden?: boolean }).hidden)
              .map((c) => (
                <li key={String(colId(c))}>{String(c.title)}</li>
              ))}
          </ul>
        </div>
      );
    };
    const { rerender } = render(<Two id="board-a" />);
    fireEvent.click(screen.getByRole('button', { name: /列设置/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '品牌' }));
    expect(visible()).toContain('品牌');
    rerender(<Two id="board-b" />);
    expect(visible()).not.toContain('品牌');
    rerender(<Two id="board-a" />);
    expect(visible()).toContain('品牌');
  });

  it('hidden 写了不存在的列名：开发期报错，写对的不报（UI-139 C11）', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const Bad: React.FC<{ hidden: string[] }> = ({ hidden }) => {
      useColumnSettings('demo-bad', cols, { hidden });
      return null;
    };
    const { rerender } = render(<Bad hidden={['品牌', '登记来源']} />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain('登记来源');
    expect(String(spy.mock.calls[0][0])).not.toContain('品牌、');
    spy.mockClear();
    // 列标识、列名都算存在
    rerender(<Bad hidden={['brands', '型号']} />);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('默认收起的列可以随数据、页签变化（UI-139 C11）', () => {
    const Dyn: React.FC<{ empty: boolean }> = ({ empty }) => {
      const s = useColumnSettings('demo-dyn', cols, {
        hidden: empty ? ['品牌'] : [],
      });
      return (
        <ul>
          {s.columns
            .filter((c) => !(c as { hidden?: boolean }).hidden)
            .map((c) => (
              <li key={String(colId(c))}>{String(c.title)}</li>
            ))}
        </ul>
      );
    };
    const { rerender } = render(<Dyn empty />);
    expect(visible()).not.toContain('品牌');
    rerender(<Dyn empty={false} />);
    expect(visible()).toContain('品牌');
  });

  it('只剩一列可设置的列时不能再收起', async () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole('button', { name: /列设置/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '客户' }));
    const qty = screen.getByRole('checkbox', { name: '型号' });
    expect((qty as HTMLInputElement).disabled).toBe(true);
  });
});

describe('宽屏自动补列 autoFill', () => {
  const wide = [
    { title: '单号', dataIndex: 'no', fixed: 'left' as const, width: 170 },
    { title: '客户', dataIndex: 'customer', width: 200 },
    { title: '型号', key: 'qty', width: 190 },
    { title: '品牌', key: 'brands', width: 160 },
    { title: '创建', key: 'create', width: 120 },
    { title: '更新', key: 'update', width: 120 },
    { title: '操作', key: 'actions', fixed: 'right' as const, width: 96 },
  ];
  const defaults = ['qty', 'brands', 'create', 'update'];
  const base = arrange(wide, EMPTY, defaults);

  it('放得下就按列顺序补，「创建」「更新」最后补，放不下的不补', () => {
    const r = autoFill(base, EMPTY, defaults, 300);
    expect([...r.auto]).toEqual(['qty']);
    expect(shown(r.columns)).toEqual(['no', 'customer', 'qty', 'actions']);
    expect([...autoFill(base, EMPTY, defaults, 700).auto]).toEqual([
      'qty',
      'brands',
      'create',
      'update',
    ]);
  });

  it('吃剩余宽度的列（没写 width）按 minWidth 计宽（UI-139 C10）', () => {
    const fill = [
      { title: '单号', dataIndex: 'no', fixed: 'left' as const, width: 170 },
      { title: '客户', dataIndex: 'customer', minWidth: 180 },
      { title: '品牌', key: 'brands', minWidth: 300 },
    ];
    const b = arrange(fill, EMPTY, ['brands']);
    // 空余 299 放不下最小宽 300 的列，300 正好放下
    expect(autoFill(b, EMPTY, ['brands'], 299).auto.size).toBe(0);
    expect([...autoFill(b, EMPTY, ['brands'], 300).auto]).toEqual(['brands']);
  });

  it('只补不减：没有空余时保持默认，用户手动关掉的不补', () => {
    expect(autoFill(base, EMPTY, defaults, 0).auto.size).toBe(0);
    const off = { order: [], shown: [], hidden: ['qty'] };
    expect([
      ...autoFill(arrange(wide, off, defaults), off, defaults, 200).auto,
    ]).toEqual(['brands']);
  });

  it('竖向滚动条出现、消失引起的几像素变化不来回补列', () => {
    expect(nextAvail(0, 1075)).toBe(1075);
    expect(nextAvail(1075, 1067)).toBe(1067);
    expect(nextAvail(1067, 1075)).toBe(1067);
    expect(nextAvail(1067, 1360)).toBe(1360);
  });
});

describe('usedWidth：已显示列的宽度', () => {
  it('hideInTable 的列（没有权限时收起的操作列）不计宽度，宽屏才会补列（UI-139 第 6 批）', () => {
    const list = [
      { title: '品牌', key: 'brand', width: 340 },
      { title: '别名', key: 'alias', width: 200, hidden: true },
      { title: '操作', key: 'actions', width: 136, hideInTable: true },
    ];
    expect(usedWidth(list)).toBe(340);
    const filled = autoFill(list, EMPTY, ['alias'], 600 - usedWidth(list));
    expect([...filled.auto]).toEqual(['alias']);
  });
});

describe('keepAbsent：拖动排序不丢当前没显示的列', () => {
  it('没显示的列按原来的前一列放回', () => {
    // 已保存 a b x c，当前页签没有 x，把 c 拖到最前
    expect(keepAbsent(['c', 'a', 'b'], ['a', 'b', 'x', 'c'])).toEqual([
      'c',
      'a',
      'b',
      'x',
    ]);
  });

  it('原来排在最前的放回最前；没保存过顺序时原样', () => {
    expect(keepAbsent(['b', 'a'], ['x', 'a', 'b'])).toEqual(['x', 'b', 'a']);
    expect(keepAbsent(['b', 'a'], [])).toEqual(['b', 'a']);
  });
});
