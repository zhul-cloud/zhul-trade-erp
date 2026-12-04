import React from 'react';

/**
 * 把网址拆成可断行的几段：协议、域名和其后的「/」一段，之后在 / ? # & 后面断开。
 * 「https://」里的斜杠不拆，域名里的点和连字符也不拆。
 */
export const urlParts = (raw: string): string[] => {
  // 用户填的网址可能带首尾空格；协议可省略（//cdn.example.com/a）；域名后紧跟的「/」并进域名那一段
  const url = raw.trim();
  const head = /^(?:[a-z][\w+.-]*:)?\/\/[^/?#]*\/?/i.exec(url)?.[0] ?? '';
  const rest = url.slice(head.length);
  const parts = rest ? rest.split(/(?<=[/?#&])/) : [];
  return head ? [head, ...parts] : parts;
};

/**
 * 网址文字：只在路径分隔处换行（/ ? # & 之后），不用 word-break: break-all 把域名、单词从中间拆开。
 * 每段是一个行内块，整段放得下就不拆（域名里的连字符也不会成为断点）；
 * 某一段本身比容器还宽时才在段内断开（overflow-wrap: anywhere）。
 * 行内块之间读屏会多念一个停顿，放在链接里时给链接加 aria-label（完整网址）。
 */
const UrlText: React.FC<{
  children?: string | null;
  style?: React.CSSProperties;
}> = ({ children, style }) => (
  <span style={{ overflowWrap: 'anywhere', ...style }}>
    {urlParts(children ?? '').map((s, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: 同一网址拆出的段落，顺序不变
      <span key={i} style={{ display: 'inline-block', maxWidth: '100%' }}>
        {s}
      </span>
    ))}
  </span>
);

export default UrlText;
