import { TrendingDown, TrendingUp } from 'lucide-react';
import React, { useMemo } from 'react';
import { useAppTheme } from './AppTheme';
import type { Palette } from './palette';
import { type DeltaPref, useDeltaPref } from './store';

/**
 * 涨跌颜色（spec interface-style「涨跌颜色可选」）：只按方向着色，用于较上期、差额这类增减变化；
 * 每人在主题设置里选涨红跌绿（默认）或涨绿跌红。利润类数字不用它（用下面的 useProfitColor，低于红线为警告色），逾期等告警始终为错误色。
 * 零值和空值不算涨也不算跌，用正文色。
 */
export function deltaColors(p: Palette, pref: DeltaPref) {
  const up = pref === 'redUp' ? p.red : p.green;
  const down = pref === 'redUp' ? p.green : p.red;
  return {
    up,
    down,
    /** 按数值正负取色：正为涨色，负为跌色，零或空为正文色 */
    of: (v: number | null | undefined) =>
      v == null || v === 0 ? p.sub : v > 0 ? up : down,
  };
}

export const useDeltaColor = () => {
  const { palette } = useAppTheme();
  const pref = useDeltaPref();
  return useMemo(() => deltaColors(palette, pref), [palette, pref]);
};

/**
 * 利润类数字（毛利、净利润、毛利率、预计盈亏）的颜色（用户决定 5，2026-12-03）：
 * 正常不着色（返回 undefined，跟随所在位置的正文色），低于红线用警告色，负数用错误色；
 * 不用涨跌色——原来报价单的毛利率固定绿色、PI 用涨跌色（默认涨红），正利润显示成红色像出了错。
 * 不受个人「涨红跌绿」设置影响；增减变化（较上期、成本调整差额）仍用 useDeltaColor。
 * 用法：`style={{ color: profitColor(palette, r.netProfit, { below: r.belowFloor }) }}`。
 */
export function profitColor(
  p: Palette,
  v: number | null | undefined,
  opts?: { below?: boolean },
): string | undefined {
  if (v != null && v < 0) return p.red;
  if (opts?.below) return p.orange;
  return undefined;
}

/** 组件里取利润颜色：`const profitOf = useProfitColor(); profitOf(v, { below })` */
export const useProfitColor = () => {
  const { palette } = useAppTheme();
  return useMemo(
    () => (v: number | null | undefined, opts?: { below?: boolean }) =>
      profitColor(palette, v, opts),
    [palette],
  );
};

/** 「较上期」这类变化：按方向着色并配上下箭头；没有变化时只显示文字 */
export const DeltaText: React.FC<{
  value: number | null | undefined;
  children?: React.ReactNode;
}> = ({ value, children }) => {
  const { of } = useDeltaColor();
  const Icon =
    value && value > 0 ? TrendingUp : value && value < 0 ? TrendingDown : null;
  return (
    <span
      className="num"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        color: of(value),
      }}
    >
      {Icon && <Icon size={14} aria-hidden />}
      {children}
    </span>
  );
};
