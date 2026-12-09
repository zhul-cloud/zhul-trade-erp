import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 算式里的运算符。调用方写半角「-」，显示成数学减号「−」：「−」只用于算式里的运算符，
 * 数值的负号仍写半角「-」（ui-design-patterns「金额显示规范 · 负号」，lint:ui minus-sign）。
 * 「≈」用于有舍入、只能近似的一步（结汇金额 × 汇率）或估算的结论（未结汇部分按估算汇率）。
 */
export type FormulaOp = '+' | '-' | '×' | '=' | '≈';

const GLYPH: Record<FormulaOp, string> = {
  '+': '+',
  // lint-ui-ignore minus-sign: 算式运算符的显示字形，不是数值的负号
  '-': '−',
  '×': '×',
  '=': '=',
  '≈': '≈',
};

/** 读屏念中文，不念符号名 */
const READ: Record<FormulaOp, string> = {
  '+': '加',
  '-': '减',
  '×': '乘',
  '=': '等于',
  '≈': '约等于',
};

/** 运算符：次要色，两边由外层间距留白；读屏念「加」「减」「等于」 */
export const OpMark: React.FC<{ op: FormulaOp; size?: number }> = ({
  op,
  size = 14,
}) => {
  const { palette } = useAppTheme();
  return (
    <span
      data-op={op}
      style={{
        flex: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        color: palette.mute,
        fontSize: size,
      }}
    >
      <span aria-hidden>{GLYPH[op]}</span>
      <span className="zhul-sr-only">{READ[op]}</span>
    </span>
  );
};
