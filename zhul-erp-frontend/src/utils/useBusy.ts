import { useRef, useState } from 'react';

/**
 * 弹窗提交时的加载状态：`const [busy, run] = useBusy()`，
 * `confirmLoading={busy} onOk={run(async () => { … })}`；进行中再点不会重复提交。
 */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = (fn: () => Promise<unknown>) => async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return [busy, run] as const;
}
