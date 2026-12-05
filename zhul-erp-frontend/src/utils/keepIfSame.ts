/**
 * 条件没变时沿用旧对象：`setQuery((q) => keepIfSame(q, next))`。
 * 筛选卡即查（用户决定 5）时，下拉自己改了状态、FilterCard 又调一次「查询」，查询函数每次都新建条件对象的话，
 * 取数会按新对象重跑一遍；条件逐项相同就返回旧对象，React 不重渲染、不重复取数。只比一层（值为基本类型的条件）。
 */
export const keepIfSame = <T extends object>(prev: T, next: T): T => {
  const a = prev as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (!Object.is(a[k], b[k])) return next;
  return prev;
};
