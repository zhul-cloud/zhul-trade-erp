import { useAccess } from '@umijs/max';
import { Button } from 'antd';
import React, { useCallback, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { type Scope, ScopeSwitch } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 列表的「我的 / 全部」（2026-12-17 反馈第 8 条）：商机、客户、询盘、报价、形式发票、销售订单、采购订单共用。
 * - 能看到别人数据的人才显示切换；数据范围只有本人的，列表本来就只有自己的。
 * - 默认：自己做这类单据的人（有新建订单权限）看「我的」，其他人（如财务）看「全部」；切换后按人按页记住。
 * - 从工作台、统计带条件跳进来时本次看「全部」，与来处的数字同口径，不改已记住的选择。
 * - 在「我的」里按完整单号或客户编码查时，结果含数据范围内的全部数据，不改切换（openspec feedback-1229）。
 * 「我的」由后端按地址参数收窄（DataScopeResolver），列表、状态数量、页头指标一起变。
 */

const DUTY_PERMISSION = {
  SALES: 'sales:order:create',
  PURCHASE: 'purchase:order:create',
} as const;

/** 只是带着新建意图跳进来的参数，不算筛选条件 */
const NOT_FILTER = ['newForCustomer', 'newContent'];

export const jumpedWithFilter = (search: string) =>
  [...new URLSearchParams(search).keys()].some((k) => !NOT_FILTER.includes(k));

/** 完整单号：租户前缀（可无，2–4 位字母）+ 类型 + 8 位日期 + 至少 3 位流水；客户编码如 CUS06521 */
const FULL_NO = /^[A-Z]{2,7}20\d{2}(?:0[1-9]|1[0-2])\d{2}\d{3,}$/i;
const CUSTOMER_CODE = /^CUS\d{5,}$/i;
export const isFullNo = (keyword?: string) => {
  const k = keyword?.trim() ?? '';
  return FULL_NO.test(k) || CUSTOMER_CODE.test(k);
};

/** 按人按页记住；读写失败（隐私模式等）时用默认值 */
const storageKey = (page: string) => {
  let user = '';
  try {
    const u = JSON.parse(localStorage.getItem('zhul_user') ?? '{}');
    user = `${u?.tenantName ?? ''}/${u?.userid ?? ''}`;
  } catch {
    // 用户信息读不出来时按匿名记
  }
  return `zhul_list_scope:${user}:${page}`;
};

const readSaved = (page: string): Scope | undefined => {
  try {
    const v = localStorage.getItem(storageKey(page));
    return v === 'mine' || v === 'all' ? v : undefined;
  } catch {
    return undefined;
  }
};

export interface ListScope {
  canSwitch: boolean;
  mine: boolean;
  /** 列表取数用：「我的」里按完整单号查时为 false，查数据范围内的全部 */
  listMine: boolean;
  set: (scope: Scope) => void;
  /** 「我的」没有结果时，同样条件在「全部」里的条数；有结果或本来就看全部时为 0 */
  allTotal: number;
  /** 列表取数后调用：「我的」为空时按同样条件数一次「全部」 */
  countAll: (
    total: number,
    fetchAll: () => Promise<{ total: number }>,
  ) => Promise<void>;
}

export const useListScope = (
  page: string,
  duty: keyof typeof DUTY_PERMISSION,
  /** 当前查询的关键词（或客户编码） */
  keyword?: string,
): ListScope => {
  const access = useAccess() as Record<string, boolean>;
  const canSwitch = !!access.seesOthers;
  const [scope, setScope] = useState<Scope>(() => {
    if (jumpedWithFilter(window.location.search)) return 'all';
    return readSaved(page) ?? (access[DUTY_PERMISSION[duty]] ? 'mine' : 'all');
  });
  const [allTotal, setAllTotal] = useState(0);
  const mine = canSwitch && scope === 'mine';
  const listMine = mine && !isFullNo(keyword);

  const set = useCallback(
    (v: Scope) => {
      setScope(v);
      try {
        localStorage.setItem(storageKey(page), v);
      } catch {
        // 存不下就只在本次生效
      }
    },
    [page],
  );
  const countAll = useCallback(
    async (total: number, fetchAll: () => Promise<{ total: number }>) => {
      if (!listMine || total > 0) {
        setAllTotal(0);
        return;
      }
      setAllTotal(
        await fetchAll().then(
          (r) => r.total,
          () => 0,
        ),
      );
    },
    [listMine],
  );
  return { canSwitch, mine, listMine, set, allTotal, countAll };
};

/** 页头右侧的切换，放在主按钮之前；不能切换时不显示 */
export const ListScopeSwitch: React.FC<{
  scope: ListScope;
  /** 切换时页面要做的：清掉负责人筛选、回到第 1 页 */
  onSwitch: () => void;
}> = ({ scope, onSwitch }) =>
  scope.canSwitch ? (
    <ScopeSwitch
      value={scope.mine ? 'mine' : 'all'}
      onChange={(v) => {
        scope.set(v);
        onSwitch();
      }}
    />
  ) : null;

/** 「我的」里按完整单号查时，写在列表上方的说明（MainCard 的 left） */
export const ListScopeTip: React.FC<{ scope: ListScope }> = ({ scope }) => {
  const { palette } = useAppTheme();
  return scope.mine && !scope.listMine ? (
    <span style={{ fontSize: 13, color: palette.sub }}>
      按单号查找，已包含全部
    </span>
  ) : null;
};

/** 「我的」没有、「全部」里有时的空状态；其余情况返回 undefined，用页面原来的写法 */
export const mineEmpty = (o: {
  scope: ListScope;
  loading: boolean;
  /** 对象名，如「销售订单」 */
  noun: string;
  unit: string;
  /** 没有任何筛选条件 */
  noFilter: boolean;
  onSwitch: () => void;
}): React.ReactNode | undefined => {
  if (o.loading || !o.scope.mine || !o.scope.allTotal) return undefined;
  return (
    <EmptyState
      title={
        o.noFilter ? `你名下还没有${o.noun}` : `你名下没有符合条件的${o.noun}`
      }
      description={`「全部」里有 ${o.scope.allTotal} ${o.unit}`}
      action={
        <Button
          onClick={() => {
            o.scope.set('all');
            o.onSwitch();
          }}
        >
          看全部
        </Button>
      }
    />
  );
};
