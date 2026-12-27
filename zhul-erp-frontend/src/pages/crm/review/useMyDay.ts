import { useCallback, useEffect, useRef, useState } from 'react';
import { readBizError } from '@/pages/crm/opportunity/service';
import { type MyDay, reviewApi } from './service';

const POLL_MS = 5000;
/** 等这么多次还没好就不再查，刷新或返回页面时再取 */
const POLL_MAX = 60;
const COACH_RUNNING = 1;

/** 今日待办最上面的安排；点评还在写时隔几秒看一次 */
export const useMyDay = (enabled: boolean, reloadKey: unknown) => {
  const [day, setDay] = useState<MyDay>();
  const [error, setError] = useState<string>();
  const seq = useRef(0);
  const load = useCallback(() => {
    const n = ++seq.current;
    reviewApi
      .myDay()
      .then((r) => {
        if (n !== seq.current) return;
        setDay(r);
        setError(undefined);
      })
      .catch((e) => n === seq.current && setError(readBizError(e).message));
  }, []);
  // reloadKey 变化表示要重新取
  // reloadKey 只用来触发
  useEffect(() => {
    if (enabled) load();
  }, [enabled, reloadKey, load]);

  const running = !!day?.plans.some(
    (p) => p.focus?.coach?.status === COACH_RUNNING,
  );
  useEffect(() => {
    if (!enabled || !running) return;
    let times = 0;
    const t = setInterval(() => {
      if (document.hidden) return;
      if (++times > POLL_MAX) clearInterval(t);
      else load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [enabled, running, load]);

  return { day: enabled ? day : undefined, error, reload: load };
};
