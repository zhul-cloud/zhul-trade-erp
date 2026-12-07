import { Button, Skeleton } from 'antd';
import { ChevronRight, RotateCw } from 'lucide-react';
import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { EmptyState } from '@/components/EmptyState';
import FitText from '@/components/FitText';
import { CardTitle, HelpTip, Panel } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { readBizError } from '@/pages/crm/opportunity/service';
import { useAppTheme } from '@/theme/AppTheme';
import {
  CHART_SERIES,
  METRIC_FAMILY,
  type MetricFamily,
} from '@/theme/palette';
import { useBoardUnit, WidgetEmptyContext } from '../layout';
import { workbenchApi } from '../service';

/**
 * 图标底块的色调（规范「图标底块」：12% 浅底配同色图标）。primary 为主题色；blue 是固定的蓝（图表系列色第一个），
 * 不随主题色变化——默认琥珀主题下主题色与警告色相近，「蓝」要和它们分得开（工作台原型 D1）。
 * 后端待办传的 tone 沿用 blue / green / orange / red / violet。
 */
export type Tone =
  | 'primary'
  | 'blue'
  | 'green'
  | 'orange'
  | 'red'
  | 'violet'
  | 'gray';

const BLUE = CHART_SERIES[0];

/** 色调 → [主色, 浅底] */
export const useTone = () => {
  const { palette, mode } = useAppTheme();
  return (tone: Tone): [string, string] =>
    (
      ({
        primary: [palette.link, palette.primarySoft],
        // 浅底：浅色 12%、深色 16%，同其他语义色
        blue: [BLUE, `${BLUE}${mode === 'light' ? '1F' : '29'}`],
        green: [palette.green, palette.greenSoft],
        orange: [palette.orange, palette.orangeSoft],
        red: [palette.red, palette.redSoft],
        violet: [palette.info, palette.infoSoft],
        gray: [palette.sub, palette.neutralSoft],
      }) as Record<Tone, [string, string]>
    )[tone];
};

/** 错误、警告色只在告警时用：数量为 0 时改中性（规范「图标底块」） */
export const alertTone = (tone: Tone, count?: number | null) =>
  (tone === 'red' || tone === 'orange') && !count ? 'gray' : tone;

export const IconChip: React.FC<{
  icon: React.ReactNode;
  tone: Tone;
  size?: number;
  round?: boolean;
}> = ({ icon, tone, size = 32, round }) => {
  const [color, soft] = useTone()(tone);
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: round ? '50%' : 8,
        background: soft,
        color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
      }}
    >
      {icon}
    </span>
  );
};

/** 看板组件的数据：自己加载，失败只影响自己 */
export function useWidgetData<T>(key: string) {
  const unit = useBoardUnit();
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    setData(undefined);
    try {
      setData(await workbenchApi.widget<T>(key, unit));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [key, unit]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);
  return { data, error, reload: load };
}

/**
 * 看板组件的外框（工作台原型 H1、ui-redesign D33）：标题行在卡外的页面底上（16/600，旁边是统计期间和口径帮助图标，
 * 右侧为说明或链接），下面是白卡；同一行的组件从同一条线开始、到同一条线结束（外框撑满行高）。
 * bare 为一组数字卡：不套白卡，每张数字卡自己浮起。加载中骨架、出错可重试，只影响本组件。
 */
export const WidgetCard: React.FC<{
  title: string;
  /** 统计期间，标题旁显示，如「本月」「截至今天」 */
  period?: string;
  /** 口径说明，放进帮助图标 */
  help?: string;
  /** 标题行右侧的说明（如「共 16 件」「4 项正常 · 截至 16:40」），dot 为前面的状态圆点颜色 */
  note?: React.ReactNode;
  dot?: string;
  extra?: React.ReactNode;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  /** 不套白卡（数字卡组） */
  bare?: boolean;
  /** 白卡左右内边距收窄到 12（列表行自带内边距时） */
  inset?: boolean;
  /**
   * 整块没有数据时的一行空态（用户决定 4，UI-139 第 6 批）：一句话 + 可选的下一步链接。
   * 给了就不画大卡，折成一行，并通知看板按「空」档重新装行；部分有数据时不要给。
   */
  empty?: { text: string; action?: React.ReactNode } | false;
  children?: React.ReactNode;
}> = ({
  title,
  period,
  help,
  note,
  dot,
  extra,
  loading,
  error,
  onRetry,
  bare,
  inset,
  empty,
  children,
}) => {
  const { palette } = useAppTheme();
  // 整块为空时通知看板折成一行；加载中保持上一次的结果，不在空和有数据之间来回跳（只有出错恢复原档）
  const report = useContext(WidgetEmptyContext);
  const reportRef = useRef(report);
  reportRef.current = report;
  const isEmpty = !!empty && !loading && !error;
  useEffect(() => {
    if (error) reportRef.current?.(false);
    else if (!loading) reportRef.current?.(isEmpty);
  }, [isEmpty, loading, error]);
  useEffect(() => () => reportRef.current?.(false), []);
  // 空组件刷新（含从别的页面回到工作台）时仍按一行空态显示上一次的文字，等数据回来再决定要不要展开，
  // 不先撑成两行骨架再缩回；出错照旧走原档（复审，UI-139 第 6 批）
  type EmptyLine = Exclude<typeof empty, false | undefined>;
  const lastEmpty = useRef<EmptyLine | undefined>(undefined);
  useEffect(() => {
    if (!loading || error)
      lastEmpty.current = error ? undefined : empty || undefined;
  });
  const held = loading && !error ? lastEmpty.current : undefined;
  const shownEmpty = empty || held;
  const head = (
    // 标题行固定 24 高、不折行：右侧说明太长时单行省略，同一行组件的卡片仍从同一条线开始
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        height: 24,
        minWidth: 0,
        whiteSpace: 'nowrap',
      }}
    >
      <CardTitle>{title}</CardTitle>
      {period && (
        <span style={{ fontSize: 13, color: palette.mute }}>{period}</span>
      )}
      {help && <HelpTip title={help} heading={title} />}
      <span style={{ flex: 1 }} />
      {note && (
        <span
          className="num"
          title={typeof note === 'string' ? note : undefined}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            fontSize: 12,
            color: palette.mute,
          }}
        >
          {dot && (
            <span
              aria-hidden
              style={{
                width: 6,
                height: 6,
                flex: 'none',
                borderRadius: 3,
                background: dot,
              }}
            />
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {note}
          </span>
        </span>
      )}
      {extra}
    </div>
  );
  // 加载、出错时外框和正常时同高（规范「档位固定」）：骨架只画两行，出错用一行的空状态
  const status = error ? (
    <div
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <EmptyState
        compact
        kind="error"
        title={`加载失败：${error}`}
        action={
          <Button size="small" icon={<RotateCw size={14} />} onClick={onRetry}>
            重试
          </Button>
        }
      />
    </div>
  ) : loading && !held ? (
    <Skeleton active title={false} paragraph={{ rows: 2 }} />
  ) : null;
  return (
    <section
      aria-label={title}
      style={{
        height: '100%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {head}
      {shownEmpty && !status ? (
        <Panel
          as="div"
          style={{ padding: '4px 20px' }}
          aria-busy={held ? true : undefined}
        >
          <EmptyState
            compact
            title={shownEmpty.text}
            action={shownEmpty.action}
          />
        </Panel>
      ) : bare && !status ? (
        <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
      ) : (
        <Panel
          as="div"
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: inset && !status ? '20px 12px' : 20,
          }}
        >
          {status ?? children}
        </Panel>
      )}
    </section>
  );
};

/** 卡片右上角的「查看全部 >」一类链接：次要色，悬停才着色（工作台原型 H1，同 D23 的单号） */
export const MoreLink: React.FC<{
  onClick: () => void;
  children: React.ReactNode;
}> = ({ onClick, children }) => (
  <button
    type="button"
    className="zhul-link zhul-link-quiet"
    onClick={onClick}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 2,
      fontSize: 13,
    }}
  >
    {children}
    <ChevronRight size={14} aria-hidden />
  </button>
);

/**
 * 卡内的数字小块（白卡里混排数字与列表、图表时用；整组只有数字时用浮起的 MetricCard，规范「工作台」）：
 * 卡内凹格——中性浅底、无边框无阴影、圆角 8、内边距 16，数值 20/600；图标按指标家族着色（ui-redesign D2）。
 */
export const Metric: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  hintColor?: string;
  icon?: React.ReactNode;
  family?: MetricFamily;
  onClick?: () => void;
}> = ({ label, value, hint, hintColor, icon, family = 'blue', onClick }) => {
  const { palette, mode } = useAppTheme();
  const [hover, setHover] = useState(false);
  const [color, soft] = METRIC_FAMILY[mode][family];
  const body = (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 13,
          color: palette.mute,
        }}
      >
        {icon && (
          <span
            aria-hidden
            style={{
              width: 24,
              height: 24,
              flex: 'none',
              borderRadius: 6,
              display: 'grid',
              placeItems: 'center',
              background: soft,
              color,
            }}
          >
            {icon}
          </span>
        )}
        {label}
        {onClick && (
          <ChevronRight
            size={14}
            aria-hidden
            style={{ color: hover ? palette.ink : palette.mute }}
          />
        )}
      </div>
      {/* 卡片变窄时自动缩小字号，金额不溢出、不截断 */}
      <FitText
        size={20}
        min={16}
        style={{
          fontWeight: 600,
          color: palette.ink,
          fontVariantNumeric: 'tabular-nums',
          margin: '8px 0 4px',
        }}
      >
        {value}
      </FitText>
      {hint !== undefined && (
        <div style={{ fontSize: 12, color: hintColor ?? palette.mute }}>
          {hint}
        </div>
      )}
    </>
  );
  const style: React.CSSProperties = {
    // 半行卡片放不下时两两换行，金额不被拆成两行
    flex: '1 1 190px',
    minWidth: 0,
    padding: 16,
    border: 'none',
    borderRadius: 8,
    // 悬停加深一档：inset 改浅后与 hover 几乎同色，悬停反馈会消失（D38 复审）
    background: onClick && hover ? palette.neutralSoft : palette.inset,
    transition: 'background .2s',
    textAlign: 'left',
    font: 'inherit',
  };
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ ...style, cursor: 'pointer' }}
    >
      {body}
    </button>
  ) : (
    <div style={style}>{body}</div>
  );
};

const ONE_LINE: React.CSSProperties = {
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

/**
 * 待办行（原型 H3）：图标、名称、说明、数量与右箭头，行高 52；
 * 点击进入对应列表。悬停浅底；错误、警告色的图标在数量为 0 时为中性色。
 */
export const TodoItem: React.FC<{
  icon: React.ReactNode;
  tone: Tone;
  title: string;
  desc: string;
  count: number;
  alert?: boolean;
  onClick: () => void;
}> = ({ icon, tone, title, desc, count, alert, onClick }) => {
  const { palette } = useAppTheme();
  const [hover, setHover] = useState(false);
  const shown = alertTone(tone, count);
  const [color] = useTone()(shown);
  return (
    // 行高 52、不画分隔线，悬停浅底（工作台原型 H3：5 行正好放进 M 档的卡）
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        minHeight: 52,
        padding: '0 8px',
        border: 'none',
        borderRadius: 8,
        background: hover ? palette.hover : 'transparent',
        transition: 'background .2s',
        cursor: 'pointer',
        textAlign: 'left',
        font: 'inherit',
      }}
    >
      <IconChip icon={icon} tone={shown} size={38} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...ONE_LINE, fontWeight: 600, color: palette.ink }}>
          {title}
        </span>
        <span style={{ ...ONE_LINE, fontSize: 12, color: palette.mute }}>
          {desc}
        </span>
      </span>
      <span
        style={{
          fontSize: 20,
          fontWeight: 600,
          color: count > 0 && alert ? color : palette.ink,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {count}
      </span>
      <ChevronRight size={16} aria-hidden style={{ color: palette.mute }} />
    </button>
  );
};
