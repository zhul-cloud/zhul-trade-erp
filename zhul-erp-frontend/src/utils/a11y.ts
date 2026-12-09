import type React from 'react';

/**
 * 只给读屏、不占版面的文字（如键盘排序后的位置播报、字段组的隐藏标题）。
 * 不能用 display: none / visibility: hidden，那样读屏也读不到。
 */
export const VISUALLY_HIDDEN: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};
