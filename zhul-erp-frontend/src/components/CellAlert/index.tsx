import { CircleAlert, TriangleAlert } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 单元格里的提醒：图标 + 12 号警告色（或错误色）文字，不用 24 高的标签、也不写纯彩色文字
 * （用户决定 1，2026-12-03：统一规范「警告不用纯文字」与 D75「单元格提醒用 12 号文字」）。
 * 琥珀主题下橙色纯文字和链接色几乎一样，加图标后才看得出是提醒、不是链接。
 * - tone="warning"（默认）：需要留意（未设置、未处理、还差几张），三角感叹号；
 * - tone="error"：逾期、超时，圆形感叹号。
 * 用法：`<CellAlert>未处理</CellAlert>`、`<CellAlert tone="error">已逾期 3 天 · 11-18</CellAlert>`。
 * 只用在表格单元格、行内这类小地方；详情页、卡片顶部的整条提示仍用 antd Alert，说明文字用 Callout。
 */
export const CellAlert: React.FC<{
  tone?: 'warning' | 'error';
  /** 悬停提示（补充原因）。只放补充说明，数量、金额这类数据要直接显示，键盘和触屏看不到悬停 */
  title?: string;
  children: React.ReactNode;
}> = ({ tone = 'warning', title, children }) => {
  const { palette } = useAppTheme();
  const Icon = tone === 'error' ? CircleAlert : TriangleAlert;
  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 12,
        lineHeight: '18px',
        // 12 号常规字重：错误用深一档的红（UI-139 复打决定 2），警告的橙本来就是深档
        color: tone === 'error' ? palette.redInk : palette.orange,
      }}
    >
      <Icon size={12} aria-hidden style={{ flex: 'none' }} />
      <span>{children}</span>
    </span>
  );
};

export default CellAlert;
