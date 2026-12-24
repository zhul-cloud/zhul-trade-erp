import { Info } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 说明框：卡片、弹窗里的一段说明或待处理提示，中性浅底（卡内凹格）、无边框，左侧一个图标。
 * 主题色浅底只表示「选中」，说明文字不用它（ui-redesign D42，lint:ui `primary-soft`）。
 * - tone="neutral"（默认）：普通说明，灰色图标；
 * - tone="action"：需要用户处理的提示（如「N 条待确认」），图标用主题色，右侧可放操作（extra）。
 * - onPage：直接放在页面底上（不在白卡、弹窗里）时传，改成白卡底（`zhul-card`），否则中性浅底和页面底几乎同色。
 * 需要警告、报错时用 antd Alert（规范「提示条」），不用这个组件；页面里不再手写「浅灰底 + Info 图标」的说明条。
 */
export const Callout: React.FC<{
  tone?: 'neutral' | 'action';
  /** 默认信息图标；传 null 不显示 */
  icon?: React.ReactNode;
  /** 右侧操作，如按钮、勾选框 */
  extra?: React.ReactNode;
  style?: React.CSSProperties;
  /** 状态类提示传 status，读屏会播报 */
  role?: 'status';
  /** 直接放在页面底上时传：白卡底 */
  onPage?: boolean;
  children: React.ReactNode;
}> = ({ tone = 'neutral', icon, extra, style, role, onPage, children }) => {
  const { palette } = useAppTheme();
  const mark = icon === undefined ? <Info size="1em" /> : icon;
  return (
    <div
      role={role}
      className={onPage ? 'zhul-card' : undefined}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 14px',
        borderRadius: 10,
        // 页面上的用 zhul-card 的卡片底与阴影（深色描边）
        background: onPage ? undefined : palette.inset,
        color: palette.sub,
        fontSize: 13,
        lineHeight: 1.6,
        ...style,
      }}
    >
      {/* 图标和文字作为一组，单行时与右侧操作居中对齐 */}
      <div
        style={{
          display: 'flex',
          gap: 10,
          flex: 1,
          minWidth: 0,
          alignSelf: 'center',
        }}
      >
        {mark && (
          <span
            style={{
              display: 'inline-flex',
              flex: 'none',
              marginTop: '0.3em',
              color: tone === 'action' ? palette.link : palette.mute,
            }}
          >
            {mark}
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      </div>
      {extra && (
        <div style={{ flex: 'none', alignSelf: 'center' }}>{extra}</div>
      )}
    </div>
  );
};

/** 挡住主按钮的一张单据 */
export interface DocBlocker {
  key: string;
  /** 单据名 + 单号，如「退货入库单 RR20261201001」 */
  doc: string;
  /** 卡在哪：对方单据的状态或还要做的事，如「待验收」「还有数量没处理去向」 */
  state?: string;
  /** 点单据名进去办（一般是打开那张单据的详情页）；不传时只写文字 */
  onOpen?: () => void;
  /** 能在本页办的动作，如出运单上直发货的「确认实收」 */
  action?: { label: string; onClick: () => void };
}

/**
 * 主按钮因下游单据没办完而做不了时，页头下方的一条提醒（规范「单据页统一规范 · 页头」，2026-12-04 用户决定）：
 * 「{step}前先办完：单据名 单号（卡在哪）、…」，每张单据可点进去办；主按钮同时用 ReasonButton 写一句原因。
 * 没有阻塞单据时不渲染。直接放在页面底上（页头和两栏之间），所以用白卡底（onPage）。
 */
export const BlockerCallout: React.FC<{
  /** 被挡住的那一步，与主按钮同名，如「结案」「执行」「登记出运」 */
  step: string;
  blockers: DocBlocker[];
  style?: React.CSSProperties;
}> = ({ step, blockers, style }) => {
  const { palette } = useAppTheme();
  if (blockers.length === 0) return null;
  // 有本页动作时一项里字多，改用分号分开
  const sep = blockers.some((b) => b.action) ? '；' : '、';
  return (
    <Callout
      tone="action"
      role="status"
      onPage
      style={{ marginBottom: 16, color: palette.ink, ...style }}
    >
      {step}前先办完：
      {blockers.map((b, i) => (
        <React.Fragment key={b.key}>
          {i > 0 && sep}
          {b.onOpen ? (
            <button
              type="button"
              className="zhul-link zhul-link-doc"
              onClick={b.onOpen}
            >
              {b.doc}
            </button>
          ) : (
            <b>{b.doc}</b>
          )}
          {b.state && <span style={{ color: palette.sub }}>（{b.state}）</span>}
          {b.action && (
            <button
              type="button"
              className="zhul-link"
              style={{ marginLeft: 8 }}
              onClick={b.action.onClick}
            >
              {b.action.label}
            </button>
          )}
        </React.Fragment>
      ))}
    </Callout>
  );
};

export default Callout;
