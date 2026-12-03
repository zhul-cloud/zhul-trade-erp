import { useCallback, useRef } from 'react';

/**
 * 弹窗、抽屉打开时按对象取数用（audit UI-054 / UI-056）：effect 清理时 cancel()，
 * 之后用 live() 包着的请求无论成功还是失败都不再回调，上一个对象迟到的响应不会覆盖当前对象。
 *
 * useEffect(() => {
 *   if (!open) return undefined;
 *   const { live, cancel } = liveRequests();
 *   live(api.detail(id)).then(setData);
 *   return cancel;
 * }, [open, id]);
 */
export const liveRequests = () => {
  let alive = true;
  return {
    live: <T>(request: Promise<T>) =>
      new Promise<T>((resolve, reject) => {
        request.then(
          (value) => {
            if (alive) resolve(value);
          },
          (error) => {
            if (alive) reject(error);
          },
        );
      }),
    cancel: () => {
      alive = false;
    },
  };
};

/**
 * 列表取数只认最后一次请求（UI-139 harden）：加载中又切了筛选、翻页，连点「重试」，或从别的页面返回时重新取数，
 * 先发的请求可能后到，把刚查出的结果、错误态冲掉，还把加载状态提前关掉。每次取数开头调一次，拿到的函数
 * 在写结果、写错误、关加载前判断：不是最后一次就什么都不写（lint:ui `list-race`）。
 *
 * const latest = useLatestRequest();
 * const load = useCallback(async () => {
 *   const current = latest();
 *   setLoading(true);
 *   try {
 *     const res = await api.page(q);
 *     if (!current()) return;
 *     setRows(res.records);
 *   } catch (e) {
 *     if (current()) setError(readBizError(e).message);
 *   } finally {
 *     if (current()) setLoading(false);
 *   }
 * }, [q, latest]);
 */
export const useLatestRequest = () => {
  const seq = useRef(0);
  return useCallback(() => {
    seq.current += 1;
    const mine = seq.current;
    return () => seq.current === mine;
  }, []);
};
