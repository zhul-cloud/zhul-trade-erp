import { Button, Dropdown } from 'antd';
import {
  ChevronDown,
  Inbox,
  Landmark,
  type LucideIcon,
  Plus,
  Store,
  Upload,
} from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/** 收款的四种登记方式：上传水单、认领到账、登记平台收款、登记到账 */
export type ReceiptMethod = 'slip' | 'claim' | 'platform' | 'confirm';

/** 当前用户能用的登记方式（页面按 sales:pi:* 权限码和单据能否收款传入） */
export type ReceiptPerms = Partial<Record<ReceiptMethod, boolean>>;

/**
 * 按权限码算出能用的登记方式（PI、手动销售订单共用 sales:pi:* 这 4 个权限码）。
 * 本单不能登记收款时（PI 已作废、已关闭，来自 PI 的销售订单、已取消的订单）receivable 传 false，一个入口都不露。
 */
export const receiptPermsOf = (
  access: Record<string, boolean | undefined>,
  receivable: boolean,
): ReceiptPerms =>
  receivable
    ? {
        slip: access['sales:pi:receipt-slip'],
        claim: access['sales:pi:claim-receipt'],
        platform: access['sales:pi:platform-receipt'],
        confirm: access['sales:pi:receipt-confirm'],
      }
    : {};

interface MethodDef {
  key: ReceiptMethod;
  label: string;
  Icon: LucideIcon;
}

const METHODS: MethodDef[] = [
  { key: 'slip', label: '上传水单', Icon: Upload },
  { key: 'claim', label: '认领到账', Icon: Inbox },
  { key: 'platform', label: '登记平台收款', Icon: Store },
  { key: 'confirm', label: '登记到账', Icon: Landmark },
];

/**
 * 按角色露 1 个常用入口（原型 R53 方案 B，2026-12-09 用户决定 1）：能确认到账的（财务）露「登记到账」，
 * 否则能上传水单的（业务员）露「上传水单」，两样都没有时露第一个有权限的；其余有权限的收进「其他方式」。
 */
export const receiptEntries = (perms: ReceiptPerms) => {
  const allowed = METHODS.filter((m) => perms[m.key]);
  const main =
    allowed.find((m) => m.key === 'confirm') ??
    allowed.find((m) => m.key === 'slip') ??
    allowed[0];
  return { main, others: allowed.filter((m) => m !== main) };
};

const menuOf = (list: MethodDef[], onPick: (m: ReceiptMethod) => void) => ({
  items: list.map((m) => ({
    key: m.key,
    label: m.label,
    icon: <m.Icon size={16} />,
  })),
  onClick: ({ key }: { key: string }) => onPick(key as ReceiptMethod),
});

/**
 * 收款卡的登记入口（PI、手动销售订单共用）：剩余大于 0 时露 1 个入口，其余只剩一项时直接作为第二个按钮，
 * 多于一项时收进「其他方式」下拉（不做只有一项的下拉）。剩余为 0 时不显示，补登从 ReceiptRecordsHead 进。
 * 卡内都是次按钮，页头的主按钮才是这一页的主操作（UI-139 C8）。
 */
export const ReceiptEntry: React.FC<{
  perms: ReceiptPerms;
  /** 剩余未收金额；不大于 0 时不显示入口 */
  remaining: number;
  onPick: (m: ReceiptMethod) => void;
  style?: React.CSSProperties;
}> = ({ perms, remaining, onPick, style }) => {
  const { main, others } = receiptEntries(perms);
  if (!main || !(remaining > 0)) return null;
  const [other] = others;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', ...style }}>
      <Button icon={<main.Icon size="1em" />} onClick={() => onPick(main.key)}>
        {main.label}
      </Button>
      {others.length === 1 ? (
        <Button
          icon={<other.Icon size="1em" />}
          onClick={() => onPick(other.key)}
        >
          {other.label}
        </Button>
      ) : others.length > 1 ? (
        <Dropdown menu={menuOf(others, onPick)} trigger={['click']}>
          {/* antd 的 Dropdown 不给触发器加 aria-haspopup，读屏要知道点了会展开菜单 */}
          <Button aria-haspopup="menu">
            其他方式 <ChevronDown size={14} aria-hidden />
          </Button>
        </Dropdown>
      ) : null}
    </div>
  );
};

/**
 * 收款卡的「收款记录 N」小标题。剩余为 0（已全部到账或多收）且有登记权限时，右侧放文字按钮「补登收款」：
 * 只有一种方式时直接打开，多种时下拉列出有权限的方式；多收的部分由各登记弹窗提示「将记为预收」。
 */
export const ReceiptRecordsHead: React.FC<{
  count: number;
  perms: ReceiptPerms;
  remaining: number;
  onPick: (m: ReceiptMethod) => void;
}> = ({ count, perms, remaining, onPick }) => {
  const { palette } = useAppTheme();
  const { main, others } = receiptEntries(perms);
  const all = main ? [main, ...others] : [];
  const backfill = all.length > 0 && !(remaining > 0);
  const trigger = (onClick?: () => void) => (
    <button
      type="button"
      // 多种方式时是下拉触发器（onClick 为空），告诉读屏会展开菜单
      aria-haspopup={onClick ? undefined : 'menu'}
      className="zhul-link"
      style={{ marginLeft: 'auto', fontSize: 13 }}
      onClick={onClick}
    >
      <Plus size="1em" /> 补登收款
    </button>
  );
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
        borderTop: `1px solid ${palette.hairline}`,
        paddingTop: 12,
        fontSize: 13,
      }}
    >
      <b style={{ color: palette.ink }}>收款记录</b>
      <span style={{ color: palette.mute }}>{count}</span>
      {backfill &&
        (all.length === 1 ? (
          trigger(() => onPick(all[0].key))
        ) : (
          <Dropdown
            menu={menuOf(all, onPick)}
            trigger={['click']}
            placement="bottomRight"
          >
            {trigger()}
          </Dropdown>
        ))}
    </div>
  );
};
