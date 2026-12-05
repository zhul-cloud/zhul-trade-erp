import { render, screen } from '@testing-library/react';
import React from 'react';
import { tableScrollX } from '@/utils/tableScroll';
import {
  DATE_WIDTH,
  dateColumn,
  fillWidth,
  PARTY_MIN_WIDTH,
  PERSON_WIDTH,
  partyColumn,
  personColumn,
  selectionLabels,
} from './index';

jest.mock('@umijs/max', () => ({
  request: jest.fn(() => Promise.resolve({ data: { u1: '张三' } })),
}));

// 带 jest.mock 的测试文件不写 JSX（同 sharedComponents.test）
const h = React.createElement;
type Row = { owner?: string; date?: string; payee?: string };
const cell = (
  // 测试转译不去掉导入的类型，这里不引用外部类型
  c: { render?: (v: unknown, r: Row, i: number) => any },
  v: unknown,
  r: Row = {},
) => render(h('div', null, c.render?.(v, r, 0)));

describe('公共列 TableColumns（UI-139 C10）', () => {
  it('人名列宽度不小于 110，写得更宽的保留', () => {
    expect(
      personColumn<Row>({ title: '业务员', dataIndex: 'owner' }).width,
    ).toBe(PERSON_WIDTH);
    expect(
      personColumn<Row>({ title: '业务员', dataIndex: 'owner', width: 90 })
        .width,
    ).toBe(PERSON_WIDTH);
    expect(
      personColumn<Row>({ title: '业务员', dataIndex: 'owner', width: 140 })
        .width,
    ).toBe(140);
  });

  it('人名列单行省略，空值显示「—」，其余属性原样带上', () => {
    const c = personColumn<Row>({
      title: '负责人',
      dataIndex: 'owner',
      sorter: true,
    });
    expect(c.title).toBe('负责人');
    expect(c.dataIndex).toBe('owner');
    expect(c.sorter).toBe(true);
    const { container } = cell(c, '测试管理员');
    const span = container.querySelector('span') as HTMLElement;
    expect(span.textContent).toBe('测试管理员');
    expect(span.style.whiteSpace).toBe('nowrap');
    expect(span.style.textOverflow).toBe('ellipsis');
    const empty = cell(c, undefined);
    expect(empty.container.textContent).toBe('—');
  });

  it('人名列 render 的内容同样单行显示', () => {
    const c = personColumn<Row>({
      title: '负责人',
      dataIndex: 'owner',
      render: (v: string) => v || '未分配',
    });
    cell(c, '');
    expect(screen.getByText('未分配').style.whiteSpace).toBe('nowrap');
  });

  it('日期列宽度不小于 120（完整日期放得下），不折行', () => {
    const c = dateColumn<Row>({ title: '到账日期', dataIndex: 'date' });
    expect(c.width).toBe(DATE_WIDTH);
    cell(c, '2026-12-02');
    expect(screen.getByText('2026-12-02').style.whiteSpace).toBe('nowrap');
  });

  it('对方列不写宽度、吃剩余宽度，按 minWidth 计入表格总宽', () => {
    const c = partyColumn<Row>({ title: '收款方', dataIndex: 'payee' });
    expect(c.width).toBeUndefined();
    expect(c.minWidth).toBe(PARTY_MIN_WIDTH);
    expect(
      tableScrollX([
        { width: 150 },
        partyColumn<Row>({ title: '收款方', minWidth: 160 }),
      ]),
    ).toBe(310);
    cell(c, '深圳捷运国际物流有限公司');
    expect(
      screen.getByText('深圳捷运国际物流有限公司').style.textOverflow,
    ).toBe('ellipsis');
  });

  it('对方列写了 render 时由 render 自己排版', () => {
    const c = partyColumn<Row>({
      title: '客户',
      render: (_, r) => h('b', { 'data-testid': 'custom' }, r.payee),
    });
    cell(c, undefined, { payee: 'ACME' });
    expect(screen.getByTestId('custom').textContent).toBe('ACME');
  });

  it('fillWidth 只给最小宽度，不写 width', () => {
    expect(fillWidth(200)).toEqual({ minWidth: 200 });
  });
});

describe('selectionLabels：勾选列的中文读屏名（UI-139 第 6 批 N2）', () => {
  type R = { no: string; ok: boolean };
  it('全选框读「全选本页」，行勾选框读「选择 单号」，并保留原来的禁用', () => {
    const s = selectionLabels<R>(
      (r) => r.no,
      (r) => ({ disabled: !r.ok }),
    );
    expect(s.getTitleCheckboxProps()).toEqual({ 'aria-label': '全选本页' });
    expect(s.getCheckboxProps({ no: 'SO1', ok: false })).toEqual({
      disabled: true,
      'aria-label': '选择 SO1',
    });
  });
  it('没有原来的 getCheckboxProps、名称为空时也不出错', () => {
    const s = selectionLabels<R>(() => undefined);
    expect(s.getCheckboxProps({ no: '', ok: true })).toEqual({
      'aria-label': '选择',
    });
  });
});
