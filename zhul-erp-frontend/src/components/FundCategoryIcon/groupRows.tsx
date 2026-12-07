import type { TableColumnsType } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { FUND_CATEGORY_NAMES } from '@/utils/fundAccount';
import FundCategoryIcon from '.';

/** 一张表里按平台、个人、公司分组时的分组行（资金账户、资金余额共用） */
export interface FundGroupRow {
  fundGroup: number;
  key: string;
  count: number;
  /** 分组行右侧，如「小计 CNY 1,234.00」 */
  extra?: React.ReactNode;
}

export const isFundGroup = (r: object): r is FundGroupRow => 'fundGroup' in r;

export const fundGroupRow = (
  category: number,
  count: number,
  extra?: React.ReactNode,
): FundGroupRow => ({ fundGroup: category, key: `g${category}`, count, extra });

const GroupHead: React.FC<{ row: FundGroupRow }> = ({ row }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <FundCategoryIcon category={row.fundGroup} size={20} />
      <span style={{ fontWeight: 600, color: palette.ink }}>
        {FUND_CATEGORY_NAMES[row.fundGroup]}
      </span>
      <span className="num" style={{ color: palette.mute }}>
        {row.count}
      </span>
      {row.extra && (
        <span style={{ marginLeft: 'auto', fontSize: 13, color: palette.mute }}>
          {row.extra}
        </span>
      )}
    </div>
  );
};

/**
 * 把普通列包成「带分组行」的列：分组行横跨所有可见列，其余行照原样渲染。
 * 原来每类一张卡片、各带一遍表头，1366 宽首屏只放得下 3 个账户（2026-12-07 UI 评审，用户确认改为一张表）。
 */
export function withFundGroups<T extends object>(
  columns: TableColumnsType<T>,
): TableColumnsType<T | FundGroupRow> {
  const visible = columns.filter((c) => !c.hidden);
  const span = visible.length;
  const first = visible[0];
  return columns.map((c) => {
    const col = c as Record<string, unknown> & {
      onCell?: (r: T, i?: number) => object;
      render?: (v: unknown, r: T, i: number) => React.ReactNode;
      dataIndex?: string;
    };
    return {
      ...c,
      onCell: (r: T | FundGroupRow, i?: number) =>
        isFundGroup(r)
          ? { colSpan: c === first ? span : 0 }
          : (col.onCell?.(r, i) ?? {}),
      render: (v: unknown, r: T | FundGroupRow, i: number) => {
        if (isFundGroup(r)) return c === first ? <GroupHead row={r} /> : null;
        if (col.render) return col.render(v, r, i);
        return v as React.ReactNode;
      },
    };
  }) as TableColumnsType<T | FundGroupRow>;
}
