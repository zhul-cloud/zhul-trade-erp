import { Button, Dropdown, Tooltip } from 'antd';
import { Ellipsis } from 'lucide-react';
import React, { useState } from 'react';
import { type MoreAction, moreMenuItems } from '@/components/ListLayout';
import { IconButton } from '@/components/Shell/IconButton';

type Falsy = false | null | undefined | '' | 0;

export interface RowAction {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  /** 有值时按钮置灰，悬停显示原因 */
  disabledReason?: string;
}

/** 工作队列每行的主要动作：带文字的小按钮（如「登记发货」「寄出」「结算」） */
export interface RowPrimary {
  key: string;
  label: string;
  onClick: () => void;
  /** 主动作按钮只显示文字，不渲染图标；保留这个字段是为了同一个动作对象也能放进「更多」菜单 */
  icon?: React.ReactNode;
  loading?: boolean;
  /** 有值时按钮置灰，悬停显示原因 */
  disabledReason?: string;
}

const SIZE = 32;
/** 相邻点击目标至少隔 8（操作列 3 位时宽 136，同原型） */
const GAP = 8;
/** 单元格左右内边距（Table cellPaddingInline 12） */
const PADDING = 24;
/** 小号按钮：左右内边距 7、描边 1，字 14 */
const primaryWidth = (label: string) => 16 + label.length * 14;

/**
 * 操作列宽：按图标位数计算（每个 32、间距 8，加单元格内边距），「更多」也算一位。
 * 有带文字的主动作时传它的文字（多种文字时传最长的），宽度一并算上。
 * 和 tableScrollX 一起用，操作列不被截断、不遮住金额（ui-redesign S2）。
 */
export const rowActionsWidth = (slots: number, primaryLabel?: string) =>
  PADDING +
  slots * SIZE +
  Math.max(0, slots - 1) * GAP +
  (primaryLabel ? primaryWidth(primaryLabel) + (slots > 0 ? GAP : 0) : 0);

/**
 * 操作列在整张表都没有可用操作时隐藏（如没有编辑、删除权限）：
 * 传本列各项操作的权限，全为假时返回隐藏标记（antd 表格认 hidden，ProTable 认 hideInTable）。
 * 用法：`{ title: '操作', ...actionsColumnHidden(canEdit, canDelete), render }`
 */
export const actionsColumnHidden = (...allowed: unknown[]) => {
  const hidden = !allowed.some(Boolean);
  return { hidden, hideInTable: hidden };
};

/** 一个图标位：本行不适用时留空位，每行图标位置不变 */
const Slot: React.FC<{ action: RowAction | Falsy }> = ({ action: a }) =>
  a ? (
    <IconButton
      size={SIZE}
      label={a.disabledReason ? `${a.label}：${a.disabledReason}` : a.label}
      icon={a.icon}
      aria-disabled={!!a.disabledReason}
      onClick={() => {
        if (!a.disabledReason) a.onClick();
      }}
      style={
        a.disabledReason ? { opacity: 0.4, cursor: 'not-allowed' } : undefined
      }
    />
  ) : (
    <span aria-hidden style={{ width: SIZE, flex: 'none' }} />
  );

/** 主动作位：本行没有时按 slot 文字留出同宽空位 */
const PrimarySlot: React.FC<{ action: RowPrimary | Falsy; slot?: string }> = ({
  action: a,
  slot,
}) => {
  if (!a)
    return slot ? (
      <span aria-hidden style={{ width: primaryWidth(slot), flex: 'none' }} />
    ) : null;
  // 处理中只显示转圈、不显示文字：转圈占的宽度不另加，按钮宽度不变，后面的图标不挪位
  const btn = (
    // 主动作只写文字、不带图标：宽度按文字估算（primaryWidth），带图标会多出约 24 把操作列撑出横向滚动
    // （PI 列表 1366 下实测溢出 12，UI-139 第 7 批）；同一动作收进「更多」时菜单项照样带图标
    <Button
      size="small"
      loading={a.loading}
      aria-label={a.loading ? a.label : undefined}
      disabled={!!a.disabledReason}
      onClick={a.onClick}
      style={{ minWidth: primaryWidth(slot ?? a.label), flex: 'none' }}
    >
      {a.loading ? null : a.label}
    </Button>
  );
  // 置灰的按钮收不到悬停和焦点：套一层可聚焦的 span 让原因能显示，读屏念「动作：原因」（UI-139 第 6 批 N2，同 ReasonButton）
  return a.disabledReason ? (
    <Tooltip title={a.disabledReason} trigger={['hover', 'focus']}>
      <span
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 置灰按钮收不到焦点，外层 span 要能聚焦，键盘用户才能读到原因
        tabIndex={0}
        style={{ display: 'inline-flex', cursor: 'not-allowed' }}
      >
        {btn}
        <span className="zhul-sr-only">{a.disabledReason}</span>
      </span>
    </Tooltip>
  ) : (
    btn
  );
};

/**
 * 表格操作列（公共组件，规范「组件标准 · 表格」「操作列」，ui-redesign C5、S2、S6，UI-139 C9）：
 * - primary：工作队列每行的主要动作，用带文字的小按钮放在最前；列里有的行有、有的行没有时传 primarySlot（主动作文字），
 *   没有的行留出同宽空位，后面的图标位置不变。
 * - inline：最多 2 个常用图标。本行不能做的项写 disabledReason（置灰、悬停说原因），本行不适用的写假值留出空位，
 *   每行图标位置不变；没有权限的项写假值。
 * - more：其余收进「更多」，危险项排在菜单末尾、前面加分隔线；项可带 children 做二级菜单（同类项多于 3 个时收成一组，
 *   如「下载 ▸」各平台）；每项用 key 回调 onMore。本行没有可用的「更多」项时不显示「更多」。
 * - 整列都没有可用操作时用 actionsColumnHidden 隐藏操作列。
 */
export const RowActions: React.FC<{
  primary?: RowPrimary | Falsy;
  /** 本列主动作的文字：没有主动作的行按它留空位 */
  primarySlot?: string;
  inline?: (RowAction | Falsy)[];
  more?: (MoreAction | Falsy)[];
  onMore?: (key: string) => void;
  /** 「更多」按钮的名称，默认「更多」；一列里有多个时可带上对象，如「更多：订单状态」 */
  moreLabel?: string;
}> = ({
  primary,
  primarySlot,
  inline = [],
  more = [],
  onMore,
  moreLabel = '更多',
}) => {
  const [open, setOpen] = useState(false);
  const list = more.filter(Boolean) as MoreAction[];
  const menu = [
    ...list.filter((a) => !a.danger),
    ...list.filter((a) => a.danger),
  ];
  const items = moreMenuItems(menu);
  return (
    // 菜单弹层经 portal 渲染，点置灰项、分隔线时事件仍按 React 树冒泡：在这里统一拦住，不触发行点击
    <div
      style={{ display: 'flex', alignItems: 'center', gap: GAP }}
      onClick={(e) => e.stopPropagation()}
    >
      <PrimarySlot action={primary} slot={primarySlot} />
      {inline.length > 0 && <Slot action={inline[0]} />}
      {inline.length > 1 && <Slot action={inline[1]} />}
      {items.length > 0 && (
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          onOpenChange={setOpen}
          menu={{
            items,
            onClick: ({ key }) => onMore?.(key),
          }}
        >
          <IconButton
            size={SIZE}
            label={moreLabel}
            pressed={open}
            icon={<Ellipsis size={18} />}
          />
        </Dropdown>
      )}
    </div>
  );
};
