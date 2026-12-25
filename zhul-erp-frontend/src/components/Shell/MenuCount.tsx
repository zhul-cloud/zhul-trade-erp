import { request } from '@umijs/max';
import React, { useSyncExternalStore } from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 侧栏菜单右侧的待处理数量（原型 S1：线索管理）。数量放在这里统一取，1 分钟取一次；
 * 页面处理完一条后调 refreshMenuCount，数字立刻跟着变。取不到时不显示，不打扰。
 */
const SOURCES: Record<string, () => Promise<number>> = {
  '/crm/leads': () =>
    request<{ data: { total: number } }>('/api/v1/crm/leads/pending-count', {
      method: 'GET',
      skipErrorHandler: true,
    }).then((r) => r.data.total),
  // 每日复盘：主持人还没完成的份数，业务员为 0
  '/crm/daily-review': () =>
    request<{ data: { total: number } }>(
      '/api/v1/daily-reviews/pending-count',
      {
        method: 'GET',
        skipErrorHandler: true,
      },
    ).then((r) => r.data.total),
};
const POLL_MS = 60_000;

const counts = new Map<string, number>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

const load = async (path: string) => {
  try {
    counts.set(path, await SOURCES[path]());
  } catch {
    counts.delete(path);
  }
  for (const l of listeners) l();
};

/** 页面处理完后立刻更新数量 */
export const refreshMenuCount = (path: string) => load(path);

const subscribe = (path: string) => (l: () => void) => {
  listeners.add(l);
  if (listeners.size === 1) {
    load(path);
    timer = setInterval(() => {
      if (!document.hidden) load(path);
    }, POLL_MS);
  }
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) clearInterval(timer);
  };
};

const Count: React.FC<{ path: string }> = ({ path }) => {
  const { palette } = useAppTheme();
  const n = useSyncExternalStore(
    React.useMemo(() => subscribe(path), [path]),
    () => counts.get(path) ?? 0,
  );
  if (n === 0) return null;
  return (
    <span
      className="num"
      style={{
        position: 'absolute',
        insetInlineEnd: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        minWidth: 20,
        height: 20,
        padding: '0 6px',
        borderRadius: 999,
        background: palette.red,
        color: palette.card,
        fontSize: 12,
        fontWeight: 600,
        lineHeight: '20px',
        textAlign: 'center',
      }}
    >
      <span className="zhul-sr-only">待处理 </span>
      {n > 99 ? '99+' : n}
    </span>
  );
};

/** 有数量来源的菜单才显示 */
export const MenuCount: React.FC<{ path: string }> = ({ path }) =>
  SOURCES[path] ? <Count path={path} /> : null;
