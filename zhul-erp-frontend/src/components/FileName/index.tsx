import type React from 'react';

/** 超过这么多字时省略中间：保留开头和带扩展名的结尾，最多两行能放下 */
const MAX = 30;
const TAIL = 10;

/** 文件名太长时省略中间，扩展名和结尾的编号留着（照片名多是「IMG_日期_序号.jpg」，区别在结尾） */
export const shortFileName = (name: string, max = MAX) =>
  name.length <= max
    ? name
    : `${name.slice(0, max - TAIL - 1)}…${name.slice(-TAIL)}`;

/**
 * 附件格子下的文件名（公共组件）：最多两行，长的省略中间、保留扩展名，悬停看全名。
 * 窄格子（缩略图宽 60–120）里不要再写单行省略，否则只剩「IMG_2026…」分不清是哪张（UI-131）。
 */
const FileName: React.FC<{
  name?: string | null;
  style?: React.CSSProperties;
}> = ({ name, style }) => {
  const full = name ?? '';
  return (
    <span
      title={full}
      style={{
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
        overflowWrap: 'anywhere',
        lineHeight: '16px',
        fontSize: 12,
        ...style,
      }}
    >
      {shortFileName(full)}
    </span>
  );
};

export default FileName;
