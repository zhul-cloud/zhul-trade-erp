import type React from 'react';
import type { Palette } from './palette';

/** 选中卡片内侧的第二道主题色线：画在边框里面，不占布局，也不会被父容器的 overflow 裁掉 */
export const choiceRing = (p: Palette) => `inset 0 0 0 1px ${p.link}`;

/**
 * 可选卡片（整张卡片点选，如单据类型、任务、连接、方案、弹窗里的方式选项）的边框与底色（R42 方案 B）：
 * 选中只换边框，2px 主题色（1px 边框加内侧 1px，内容不挪位），底色和未选中时一样。
 * 只换成主题色浅底时，冷色主题在浅色下读成灰、放在页面上和页面底几乎同色，深色下又是明显的主题色，两个模式不一致（2026-12-03 用户指出）。
 * bg：未选中和选中共用的底色，页面上默认卡片色，弹窗里的选项一般传 palette.inset；border：未选中的边框色。
 * 快捷筛选、选项胶囊、菜单、勾选的行这类小控件或列表项，选中仍用主题色浅底。
 */
export const choiceCard = (
  p: Palette,
  active: boolean,
  opts: { bg?: string; border?: string } = {},
): React.CSSProperties => ({
  background: opts.bg ?? p.card,
  border: `1px solid ${active ? p.link : (opts.border ?? p.hairline)}`,
  boxShadow: active ? choiceRing(p) : undefined,
});

/**
 * 表格「当前行」的类名（主从页里另一栏正在显示的那一行）：首格左侧 3px 主题色条、首格文字主题色，底色不变（R42 方案 C）。
 * 用法：`rowClassName={(r) => (r.id === currentId ? CURRENT_ROW : '')}`。不用 onRow 写行底色：固定列的单元格自带底色，会把它盖掉。
 * 勾选多行仍用表格自带的勾选；同一行有 rowAlert 时提醒色条优先
 */
export const CURRENT_ROW = 'zhul-row-current';

/**
 * 表格里分组下的子行（卡内浅灰底）。行底色要用类名交给全局样式（AppTheme），不在 onRow 里写 style：
 * 固定列的单元格自带底色，会把 tr 上的底色盖掉（lint:ui `row-bg`）
 */
export const SUB_ROW = 'zhul-row-sub';
