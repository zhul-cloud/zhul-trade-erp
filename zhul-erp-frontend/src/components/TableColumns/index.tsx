import type { CheckboxProps } from 'antd';
import type { ColumnType } from 'antd/es/table';
import React from 'react';
import EllipsisText from '@/components/EllipsisText';

/**
 * 公共列（UI-139 C10）：人名、日期、对方三种列的宽度与截断写法统一在这里，页面不再各写一个宽度。
 * - 人名、日期：定宽且不小于最小宽度，单行不折行，放不下时省略、悬停看全文。
 * - 对方（客户、供应商、收款方）和页面的主名称列：不写 width，吃表格剩余的宽度；
 *   放不下时按 minWidth 计入 tableScrollX 与列设置的宽度，表格横向滚动。
 * 规范见 ui-design-patterns「列表页统一规范」第 5 条；lint:ui `person-width` 拦人名列宽小于 110，`date-width` 拦日期列宽小于 120。
 */

/** 人名列最小宽度：五个字的姓名一行放得下 */
export const PERSON_WIDTH = 110;
/**
 * 日期列（yyyy-MM-dd）最小宽度：Windows 下 14 号日期实测约 89 宽，加左右内边距 24 是 113；
 * 原来的 110 在付款、费用、收款单里截成「2026-11-…」，取 120 留余量（UI-139 第 6 批 C10）
 */
export const DATE_WIDTH = 120;
/** 对方列默认最小宽度：「深圳捷运国际物流有限公司」这类十来个字的名称在 1366 下能看全 */
export const PARTY_MIN_WIDTH = 180;

type Render<T> = (value: any, record: T, index: number) => React.ReactNode;
/** 行类型只从使用处（表格列数组的类型）推断，不从 dataIndex 这类参数推断 */
type Base<T> = Omit<ColumnType<NoInfer<T>>, 'render' | 'width' | 'minWidth'> & {
  render?: Render<NoInfer<T>>;
};

/**
 * 吃剩余宽度的列：不写 width，表格比各列宽度之和宽时，多出的宽度给这一列（antd 把剩余宽度分给没写宽度的列）；
 * minWidth 是放不下时的宽度（tableScrollX、列设置都按它计）。一张表只留一列这样写。
 */
export const fillWidth = (minWidth: number) => ({ minWidth });

/** 单行省略：空值显示「—」，被截断时悬停看全文 */
const oneLine = (node: React.ReactNode) => <EllipsisText text={node} />;

/**
 * 人名列（业务员、负责人、操作人、采购员等）：宽度不小于 110，单行省略；render 返回的内容同样单行显示。
 */
export const personColumn = <T,>({
  width,
  render,
  ...col
}: Base<T> & { width?: number }): ColumnType<T> =>
  ({
    ...col,
    width: Math.max(width ?? PERSON_WIDTH, PERSON_WIDTH),
    render: (v, r, i) => oneLine(render ? render(v, r, i) : v),
  }) as ColumnType<T>;

/** 日期列（到账日期、报销日期等）：宽度不小于 120，不折行；render 可返回格式化后的文字 */
export const dateColumn = <T,>({
  width,
  render,
  ...col
}: Base<T> & { width?: number }): ColumnType<T> =>
  ({
    ...col,
    width: Math.max(width ?? DATE_WIDTH, DATE_WIDTH),
    render: (v, r, i) => oneLine(render ? render(v, r, i) : v),
  }) as ColumnType<T>;

/**
 * 对方列（客户、供应商、采购对象、收款方）与主名称列（费用名称、配置名称等）：吃剩余宽度，最小 minWidth。
 * 没写 render 时单行省略、悬停看全称；写了 render 的（如两行的 CustomerCell）由 render 自己处理省略。
 */
export const partyColumn = <T,>({
  minWidth = PARTY_MIN_WIDTH,
  render,
  ...col
}: Base<T> & { minWidth?: number }): ColumnType<T> =>
  ({
    ...col,
    ...fillWidth(minWidth),
    render: (v, r, i) => (render ? render(v, r, i) : oneLine(v)),
  }) as ColumnType<T>;

type SelectionCheckbox = Partial<
  Omit<CheckboxProps, 'checked' | 'defaultChecked'>
>;

/**
 * 勾选列的读屏名称（UI-139 第 6 批 N2）：antd 把全选框的名称写死为英文「Select all」，不跟 locale；
 * 行勾选框没有名称，读屏只念「复选框」。展开到 rowSelection 里：
 * `rowSelection={{ ...selectionLabels((r) => r.soNo, (r) => ({ disabled: !r.ok })), selectedRowKeys, onChange }}`
 * 第二个参数是原来的 getCheckboxProps（禁用等），名称会合并进去。lint:ui `selection-label` 检查。
 */
export const selectionLabels = <T,>(
  rowName: (record: T) => string | number | null | undefined,
  getCheckboxProps?: (record: T) => SelectionCheckbox,
) => ({
  getTitleCheckboxProps: () =>
    ({ 'aria-label': '全选本页' }) as SelectionCheckbox,
  getCheckboxProps: (record: T) =>
    ({
      ...getCheckboxProps?.(record),
      'aria-label': `选择 ${rowName(record) ?? ''}`.trim(),
    }) as SelectionCheckbox,
});
