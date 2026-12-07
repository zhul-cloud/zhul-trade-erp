import React, { useId, useState } from 'react';
import { useAppTheme } from '@/theme/AppTheme';

type Rules<K extends string> = Partial<
  Record<K, string | false | null | undefined>
>;

/**
 * 不用 antd Form 的弹窗做必填校验：错误显示在字段下方，不弹全局提示。
 * 传入每个字段当前的错误（没有错误传 false）；点提交调 validate()，
 * 有错误时显示全部错误并把焦点移到第一个，之后随输入实时消失。
 */
export function useFieldErrors<K extends string>(
  rules: Rules<K>,
  /** 弹窗的 open 或编辑对象：变化时清掉上次的错误 */
  resetKey?: unknown,
) {
  const { palette } = useAppTheme();
  const id = useId();
  const [tried, setTried] = useState(false);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setTried(false);
  }
  const errorOf = (k: K) => (tried && rules[k]) || undefined;

  return {
    validate: () => {
      const ok = !Object.values(rules).some(Boolean);
      setTried(!ok);
      if (!ok) setTimeout(() => focusFirstError(id));
      return ok;
    },
    status: (k: K) => (errorOf(k) ? ('error' as const) : undefined),
    error: (k: K) =>
      errorOf(k) ? (
        <div
          role="alert"
          data-field-error={id}
          style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
        >
          {errorOf(k)}
        </div>
      ) : null,
  };
}

function focusFirstError(id: string) {
  const el = document.querySelector(`[data-field-error="${id}"]`);
  if (!el) return;
  el.scrollIntoView?.({ block: 'center' });
  el.parentElement
    ?.querySelector<HTMLElement>('input, textarea, button')
    ?.focus({ preventScroll: true });
}
