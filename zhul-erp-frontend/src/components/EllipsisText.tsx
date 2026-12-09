import { Tooltip } from 'antd';
import React, { useRef, useState } from 'react';

/**
 * 单行显示，放不下时以省略号结尾；只有真的被截断时，鼠标移上去才用提示显示完整内容。
 * 用于表格单元格、卡片里的长文本，避免低分辨率下换行把行撑高（audit UI-041）。
 * lines 大于 1 时最多显示这么多行，超出的以省略号结尾（设置页的长文本值最多两行，UI-139 第 8 批）。
 */
const EllipsisText: React.FC<{
  text?: React.ReactNode;
  /** 提示里显示的完整内容，默认与 text 相同 */
  tip?: React.ReactNode;
  style?: React.CSSProperties;
  /** 最多几行，默认 1 */
  lines?: number;
}> = ({ text, tip, style, lines = 1 }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  if (text === undefined || text === null || text === '') return <>—</>;
  return (
    <Tooltip
      title={tip ?? text}
      placement="topLeft"
      open={open}
      // 每次要打开时再量一次：没被截断就不弹
      onOpenChange={(next) => {
        const el = ref.current;
        const cut =
          !!el &&
          (lines > 1
            ? el.scrollHeight > el.clientHeight
            : el.scrollWidth > el.clientWidth);
        setOpen(next && cut);
      }}
    >
      <span
        ref={ref}
        style={{
          maxWidth: '100%',
          overflow: 'hidden',
          ...(lines > 1
            ? {
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: lines,
                overflowWrap: 'anywhere',
                // 显式允许折行：外层带不折行的样式（如数字列的 .num）时多行模式会失效，长值被硬截掉
                whiteSpace: 'normal',
              }
            : {
                display: 'block',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }),
          ...style,
        }}
      >
        {text}
      </span>
    </Tooltip>
  );
};

export default EllipsisText;

/** 纯文本列：单行省略，截断时悬停显示全文 */
export const ellipsisRender = (v?: React.ReactNode) => (
  <EllipsisText text={v} />
);
