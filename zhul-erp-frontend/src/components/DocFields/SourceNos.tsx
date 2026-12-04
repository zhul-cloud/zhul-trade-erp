import { Link, useLocation } from '@umijs/max';
import { Popover } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 一个来源单据：编号与详情地址（没有可打开的页面时不传 href，只显示文字） */
export interface SourceRef {
  no?: string;
  href?: string;
}

/** 单号链接：墨色 600、悬停主题色下划线（D23、zhul-link-doc），页头说明行、表格、悬停列表一致（UI-117） */
const RefLink: React.FC<{ r: SourceRef & { no: string } }> = ({ r }) =>
  r.href ? (
    <Link
      to={r.href}
      className="zhul-link zhul-link-doc"
      style={{ whiteSpace: 'nowrap' }}
    >
      {r.no}
    </Link>
  ) : (
    <span style={{ whiteSpace: 'nowrap' }}>{r.no}</span>
  );

/**
 * 来源单号（spec system/navigation「来源单号」）。
 * - inline：详情页表头说明行，「来源单号 A、B」全部列出
 * - cell：列表单元格，一个显示单号，多个显示「A 等 N 个」，悬停列出全部
 * 没有来源时：cell 显示 empty，默认「—」；inline 传了 empty（如「手动创建」）时写「来源单号 手动创建」，
 * 没传时什么都不渲染，不写空的「来源单号 —」（UI-139 C14）。说明行里前后的「 · 」由调用处用 hasSourceNo 判断后拼接。
 */
const SourceNos: React.FC<{
  refs: SourceRef[];
  mode?: 'inline' | 'cell';
  empty?: React.ReactNode;
}> = ({ refs, mode = 'cell', empty }) => {
  const { palette } = useAppTheme();
  const list = refs.filter((r): r is SourceRef & { no: string } => !!r.no);
  if (mode === 'inline') {
    if (list.length === 0 && empty === undefined) return null;
    return (
      <span>
        <span style={{ color: palette.mute }}>来源单号 </span>
        {list.length === 0
          ? empty
          : list.map((r, i) => (
              <React.Fragment key={`${r.no}-${r.href ?? ''}`}>
                {i > 0 && '、'}
                <RefLink r={r} />
              </React.Fragment>
            ))}
      </span>
    );
  }
  if (list.length === 0)
    return <span style={{ color: palette.mute }}>{empty ?? '—'}</span>;
  if (list.length === 1) return <RefLink r={list[0]} />;
  return (
    <Popover
      title={`来源单号（${list.length}）`}
      content={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {list.map((r) => (
            <RefLink key={`${r.no}-${r.href ?? ''}`} r={r} />
          ))}
        </div>
      }
    >
      {/* 按项换行：列宽放不下时「等 N 个」整体换到第二行，不撑出单元格（UI-139 第 3 批 1366 实测付款单溢出） */}
      <span>
        <RefLink r={list[0]} />{' '}
        <span style={{ color: palette.sub, whiteSpace: 'nowrap' }}>
          等 {list.length} 个
        </span>
      </span>
    </Popover>
  );
};

/** 是否有可显示的来源单号：页头说明行据此决定写不写来源单号和它后面的「 · 」 */
export const hasSourceNo = (refs: SourceRef[]) => refs.some((r) => !!r.no);

/**
 * 没有详情页的单据（供应商发货单、入库单、出库单）：打开所在列表并按单号筛好。
 * 列表页用 useUrlFilter 读出 keyword 与 tab 作为初始筛选。
 */
export const listHref = (path: string, no: string, tab?: string) =>
  `${path}?${new URLSearchParams(tab ? { keyword: no, tab } : { keyword: no })}`;

/**
 * 从供应商详情「在列表中打开」：打开列表并按供应商筛好（UI-139 第 4 批，原型 R46 方案 B）。
 * 列表页用 useUrlFilter 读出 supplierId，作为初始筛选显示在筛选区、可清掉；带供应商来时看全部日期。
 */
export const supplierListHref = (
  path: string,
  supplierId: number,
  tab?: string,
) =>
  `${path}?${new URLSearchParams(
    tab
      ? { supplierId: String(supplierId), tab }
      : { supplierId: String(supplierId) },
  )}`;

export const useUrlFilter = () => {
  const params = new URLSearchParams(useLocation().search);
  const supplierId = Number(params.get('supplierId'));
  return {
    keyword: params.get('keyword') ?? '',
    tab: params.get('tab'),
    supplierId:
      Number.isInteger(supplierId) && supplierId > 0 ? supplierId : undefined,
  };
};

export default SourceNos;
