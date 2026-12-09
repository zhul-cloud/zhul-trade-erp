import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 文字里有没有这个关键词：去掉首尾空格、不区分大小写；关键词为空算没有 */
export const hasKeyword = (text?: string | null, keyword?: string): boolean => {
  const kw = keyword?.trim().toLowerCase();
  return !!kw && !!text && text.toLowerCase().includes(kw);
};

/**
 * 搜索命中高亮（公共组件，UI-139 第 8 批）：把文字里每一处关键词（不区分大小写）用主题色浅底标出，
 * 文字颜色不变（主题色浅底表示「搜索命中」，规范「层级与表面」D42）。没有关键词或没命中时原样输出。
 * 系统配置、菜单管理、新建报价选询盘共用，页面里不再各写一份 `<mark>`（lint:ui `search-highlight`）。
 */
export const HighlightText: React.FC<{ text: string; keyword?: string }> = ({
  text,
  keyword,
}) => {
  const { palette } = useAppTheme();
  const kw = keyword?.trim().toLowerCase();
  if (!kw || !text) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(kw);
  while (at >= 0) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark
        key={at}
        style={{
          background: palette.primarySoft, // lint-ui-ignore primary-soft: 搜索命中高亮（D42 列明的选中类用法）
          color: 'inherit',
          padding: '0 1px',
          borderRadius: 3,
        }}
      >
        {text.slice(at, at + kw.length)}
      </mark>,
    );
    from = at + kw.length;
    at = lower.indexOf(kw, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
};

export default HighlightText;
