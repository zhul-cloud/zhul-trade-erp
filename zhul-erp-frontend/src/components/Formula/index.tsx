import React from 'react';
import { HelpTip, SummaryBar, type SummaryItem } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { type FormulaOp, OpMark } from './op';

export { type FormulaOp, OpMark } from './op';

/**
 * 算式的一项（ui-design-patterns「汇总数字按算式排」）。最后一项是结论：字号最大、加粗。
 */
export interface FormulaItem {
  key?: string;
  label: string;
  /**
   * 数值：有 currency 时传数字，按 formatAmount 显示（CNY 1,200.00、USD -12.30）；
   * 也可以传已排好的节点（如利润色的金额）。数据还没回来时传 undefined，显示次要色「—」
   */
  value: React.ReactNode;
  currency?: string;
  /** 带正负号显示（调整额、变化量）：CNY +3.50 / CNY -3.50，0 为 CNY 0.00 */
  signed?: boolean;
  /** 本项前面的运算符；第一项不写。减号写半角「-」，显示成「−」 */
  op?: FormulaOp;
  /** 口径：名称旁的帮助图标 */
  help?: React.ReactNode;
  /** 数值旁的一行小字（tiles 在数值下，inline 在数值后） */
  sub?: React.ReactNode;
  /**
   * 数值颜色（利润色、涨跌色）；不写为正文色。传原色 palette.red / green / info 即可：
   * 常规字重的位置（参考数、inline 非结论项、strip 参考数）由组件换成深一档的 redInk / greenInk / infoInk
   * （复打决定 2，lint:ui status-ink 追不进组件属性，在这里统一处理，UI-139 第 7 批复审）
   */
  color?: string;
  /**
   * 估算数（未结汇部分按估算汇率折的人民币）：次要色、不加粗；名称写「预计…」，运算符用「≈」
   * （规范「估算的折合数」）
   */
  estimate?: boolean;
}

/** 带正负号的金额：CNY +12.00 / CNY -3.50，符号贴数字、放在币种后面（规范「负号」） */
export const signedAmount = (v: number, currency: string) => {
  const n = Number(v);
  const text = formatAmount(Math.abs(n), currency).replace(`${currency} `, '');
  return `${currency} ${n > 0 ? '+' : n < 0 ? '-' : ''}${text}`;
};

const itemValue = (it: FormulaItem): React.ReactNode => {
  if (it.value == null) return null;
  if (
    it.currency &&
    (typeof it.value === 'number' || typeof it.value === 'string')
  )
    return it.signed
      ? signedAmount(Number(it.value), it.currency)
      : formatAmount(it.value, it.currency);
  return it.value;
};

const keyOf = (it: FormulaItem) => it.key ?? it.label;

/** 常规字重（400）位置的数值色：状态原色换成深一档的 Ink，其他颜色原样（复打决定 2） */
const useInk = () => {
  const { palette } = useAppTheme();
  return (c?: string) =>
    c === palette.red
      ? palette.redInk
      : c === palette.green
        ? palette.greenInk
        : c === palette.info
          ? palette.infoInk
          : c;
};

/** 数据未到：次要色「—」，读屏念「暂无数值」（与汇总条一致） */
const Pending: React.FC = () => {
  const { palette } = useAppTheme();
  return (
    <span style={{ color: palette.mute, fontWeight: 400 }}>
      <span aria-hidden>—</span>
      <span className="zhul-sr-only">暂无数值</span>
    </span>
  );
};

const Label: React.FC<{ it: FormulaItem; size: number }> = ({ it, size }) => {
  const { palette } = useAppTheme();
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: size,
        color: palette.sub,
        whiteSpace: 'nowrap',
      }}
    >
      {it.label}
      {it.help && <HelpTip title={it.help} heading={it.label} />}
    </span>
  );
};

/** 参考数（不进算式、但值得看）：算式下一行小字，名称次要色、数值正文色 */
const Refs: React.FC<{ refs?: FormulaItem[]; footer?: React.ReactNode }> = ({
  refs,
  footer,
}) => {
  const { palette } = useAppTheme();
  const ink = useInk();
  if (!refs?.length && !footer) return null;
  return (
    <div
      style={{
        marginTop: 12,
        fontSize: 13,
        color: palette.sub,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px 12px',
      }}
    >
      {refs?.map((it) => (
        <span
          key={keyOf(it)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <Label it={it} size={13} />
          <span
            className="num"
            // lint-ui-ignore status-ink: ink() 把状态原色换成 Ink，lint 顺着找到的 palette.red 是映射的键
            style={{
              color: it.estimate ? palette.sub : (ink(it.color) ?? palette.ink),
            }}
          >
            {itemValue(it) ?? <Pending />}
          </span>
          {it.sub && (
            <span style={{ fontSize: 12, color: palette.mute }}>{it.sub}</span>
          )}
        </span>
      ))}
      {footer}
    </div>
  );
};

/**
 * 公共算式（UI-139 第 7 批，规范「汇总数字按算式排」）：几个有加减关系的数按「A − B = C」排，
 * 运算符写在两项之间，结论放最后、字号最大、加粗；每项带币种，负数和正负号按金额显示规范。
 * - `inline`：一行文字，放进 InfoGrid 的一格或「金额构成」的一行（结汇、应付、收款部分结汇、付款）
 * - `tiles`：每项一张小卡片，结论卡用凹格浅底（库存月结、成本调整）
 * - `strip`：列表页头下方的白卡汇总条（经营统计）；列表页优先在 PageHeader 的 summary 里给各项写 op，效果相同
 * 不进算式、但值得看的数放 `refs`：inline、tiles 在算式下一行小字，strip 在算式右边竖线隔开、次要色
 * （写了 color 或 estimate 的照样生效，各变体一致）。
 * 每个等号都要按后端的实际算法成立；有舍入、只能近似的一步用「≈」。
 */
const Formula: React.FC<{
  items: FormulaItem[];
  variant?: 'inline' | 'tiles' | 'strip';
  refs?: FormulaItem[];
  /** 参考行末尾的其他内容（如核对提醒），只用于 inline、tiles */
  footer?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ items, variant = 'inline', refs, footer, style }) => {
  const { palette } = useAppTheme();
  const ink = useInk();
  const last = items.length - 1;

  if (variant === 'strip') {
    const summary: SummaryItem[] = [
      ...items.map((it) => ({
        key: keyOf(it),
        label: it.label,
        help: it.help,
        value:
          it.value == null ? undefined : it.color || it.estimate ? (
            <span
              style={{
                color: it.estimate ? palette.sub : it.color,
                fontWeight: it.estimate ? 400 : undefined,
              }}
            >
              {itemValue(it)}
            </span>
          ) : (
            itemValue(it)
          ),
        sub: it.sub,
        op: it.op,
      })),
      // 参考数是常规字重：写了 color 的换成 Ink，估算数用次要色
      ...(refs ?? []).map((it) => ({
        key: keyOf(it),
        label: it.label,
        help: it.help,
        value:
          it.value == null ? undefined : it.color && !it.estimate ? (
            <span
              // lint-ui-ignore status-ink: ink() 把状态原色换成 Ink，lint 顺着找到的 palette.red 是映射的键
              style={{ color: ink(it.color) }}
            >
              {itemValue(it)}
            </span>
          ) : (
            itemValue(it)
          ),
        sub: it.sub,
      })),
    ];
    return <SummaryBar items={summary} />;
  }

  if (variant === 'tiles')
    return (
      <div style={style}>
        <div
          data-formula
          // 各卡等高（结论卡数字 20 号更高），运算符在卡间垂直居中
          style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}
        >
          {items.map((it, i) => {
            const result = i === last;
            const v = itemValue(it);
            return (
              <React.Fragment key={keyOf(it)}>
                {it.op && i > 0 && <OpMark op={it.op} size={16} />}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: `1px solid ${result ? 'transparent' : palette.hairline}`,
                    background: result ? palette.inset : undefined,
                    borderRadius: 12,
                    padding: '12px 14px',
                  }}
                >
                  <Label it={it} size={12} />
                  <div
                    className="num"
                    style={{
                      fontSize: result ? 20 : 16,
                      lineHeight: result ? '28px' : '24px',
                      fontWeight: it.estimate ? 400 : 600,
                      color: it.estimate
                        ? palette.sub
                        : (it.color ?? palette.ink),
                      marginTop: 4,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={typeof v === 'string' ? v : undefined}
                  >
                    {v ?? <Pending />}
                  </div>
                  {it.sub && (
                    <div
                      style={{
                        fontSize: 12,
                        color: palette.mute,
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {it.sub}
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <Refs refs={refs} footer={footer} />
      </div>
    );

  return (
    <div style={style}>
      <div
        data-formula
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 8,
          rowGap: 4,
        }}
      >
        {items.map((it, i) => {
          const result = i === last;
          return (
            <React.Fragment key={keyOf(it)}>
              {it.op && i > 0 && <OpMark op={it.op} />}
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'baseline',
                  gap: 4,
                  whiteSpace: 'nowrap',
                }}
              >
                <Label it={it} size={13} />
                <span
                  className="num"
                  style={{
                    fontSize: result ? 16 : 14,
                    fontWeight: result && !it.estimate ? 600 : 400,
                    color: it.estimate
                      ? palette.sub
                      : ((result ? it.color : ink(it.color)) ?? palette.ink),
                  }}
                >
                  {itemValue(it) ?? <Pending />}
                </span>
                {it.sub && (
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    {it.sub}
                  </span>
                )}
              </span>
            </React.Fragment>
          );
        })}
      </div>
      <Refs refs={refs} footer={footer} />
    </div>
  );
};

export default Formula;
