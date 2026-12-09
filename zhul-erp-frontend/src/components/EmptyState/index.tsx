import { Button } from 'antd';
import dayjs from 'dayjs';
import {
  CircleCheck,
  Inbox,
  Info,
  Lock,
  SearchX,
  TriangleAlert,
} from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { isBizMessage, readableRequestMessage } from '@/utils/bizMessage';

/**
 * 空（首次使用）、无结果（筛选后）、默认视图已清空（待办都处理完了）、错误、无权限、业务限制（现在不能看或不能做）；
 * 加载中用骨架屏，不用这个组件
 */
export type EmptyKind =
  | 'empty'
  | 'noResult'
  | 'done'
  | 'error'
  | 'forbidden'
  | 'blocked';

const DEFAULTS: Record<EmptyKind, [React.ElementType, string]> = {
  empty: [Inbox, '暂无数据'],
  noResult: [SearchX, '没有符合条件的结果'],
  done: [CircleCheck, '都已处理'],
  error: [TriangleAlert, '加载失败'],
  forbidden: [Lock, '没有查看权限'],
  blocked: [Info, '现在不能操作'],
};

/**
 * 同一页搜索区的「重置」：MainCard 按配对的 FilterCard 提供（UI-117）。
 * 「无结果」没传 action 时自动给「清空筛选」，各页不用再各自传 onClear。
 */
export const FilterResetContext = React.createContext<(() => void) | undefined>(
  undefined,
);

/**
 * 数据视图的空状态（公共组件，规范「说明文字 · 数据视图的六种状态」，ui-redesign C4、S8）：
 * 居中的图标、一句话、可选的说明和下一步按钮。无结果时 action 给「清空筛选」，错误时给「重试」，
 * 无权限时 description 写明需要的权限。地方小（下拉、卡片里的小列表）用 compact，只占一行。
 * 全站表格没写 emptyText 时也用它（AppTheme 的 renderEmpty）；列表页用 listEmpty 按加载、筛选、出错自动选。
 * 尺寸照公共组件原型 G2：图标圆 64、图标 28，标题 16/600，图标到标题 16、标题到说明 4、说明到按钮 16。
 */
export const EmptyState: React.FC<{
  kind?: EmptyKind;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}> = ({ kind = 'empty', title, description, action: own, compact }) => {
  const { palette } = useAppTheme();
  const resetFilters = React.useContext(FilterResetContext);
  const action =
    own === undefined && kind === 'noResult' && resetFilters ? (
      <Button size={compact ? 'small' : undefined} onClick={resetFilters}>
        清空筛选
      </Button>
    ) : (
      own
    );
  const [Icon, text] = DEFAULTS[kind];
  const error = kind === 'error';
  const color = error ? palette.red : palette.mute;
  // 只有出错需要读屏立即播报；空、无结果每次出现都播报反而打扰
  const role = error ? 'alert' : undefined;
  if (compact) {
    return (
      <div
        role={role}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // 原因很长（后端原文、AI 失败原文）时按钮换到下一行，文字在抽屉、卡片里折行，不撑出横向滚动
          flexWrap: 'wrap',
          gap: 6,
          padding: '12px 8px',
          fontSize: 13,
          color: palette.mute,
          textAlign: 'center',
        }}
      >
        <Icon size={16} aria-hidden style={{ color, flex: 'none' }} />
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {title ?? text}
        </span>
        {action}
      </div>
    );
  }
  return (
    <div
      role={role}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '40px 16px',
        textAlign: 'center',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 64,
          height: 64,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          marginBottom: 16,
          background: error ? palette.redSoft : palette.neutralSoft,
          color,
        }}
      >
        <Icon size={28} />
      </span>
      {/* 没有空格的长串（链接、英文原文、长单号）也能折行，不撑出表格宽度（UI-139 harden）；overflow-wrap 会继承给里面的 AiFailReason 等 */}
      <span
        style={{
          fontSize: 16,
          fontWeight: 600,
          color: palette.ink,
          maxWidth: '100%',
          overflowWrap: 'anywhere',
        }}
      >
        {title ?? text}
      </span>
      {description && (
        <span
          style={{
            marginTop: 4,
            fontSize: 13,
            color: palette.mute,
            maxWidth: 360,
            overflowWrap: 'anywhere',
          }}
        >
          {description}
        </span>
      )}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
};

/** 业务拒绝里仍该重试的：数据刚变化（请刷新后重试）、依赖的服务出错；「解析失败的询盘」这类状态名里的失败不算 */
const RETRYABLE = /稍后|重试|再试|超时|中断|失败(?=$|[，。：:；])/;

/**
 * 按后端的提示分辨：记录不存在、业务还没就绪（如「还没结账」）、没有权限、业务限制（如「客户在公海，认领后才能操作」），
 * 重试没有意义，不给「重试」；其余（网络、服务出错）才是「加载失败」加「重试」（检查表 #20，UI-117、UI-127）
 */
export const classifyError = (message: string): EmptyKind => {
  if (/无权|没有权限|权限不足/.test(message)) return 'forbidden';
  if (
    /不存在|已删除|找不到|还没|尚未|未结账|未开始|^(这个|该).{0,8}没有/.test(
      message,
    )
  )
    return 'empty';
  if (isBizMessage(message) && !RETRYABLE.test(message)) return 'blocked';
  return 'error';
};

/**
 * 取数失败（公共组件，规范「说明文字 · 数据视图的六种状态」）：网络、服务出错写原因加「重试」；
 * 不存在、未就绪、无权限、业务限制按各自的状态显示原因，不给重试，action 是能去处理的下一步。
 * 列表表格里用 listEmpty({ error, onRetry })，整块区域用 ErrorHint（pages/product/components/EmptyHint）。
 */
export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  action?: React.ReactNode;
  compact?: boolean;
}> = ({ message: raw, onRetry, action, compact }) => {
  // 静默请求断网、超时时 readBizError 之外拿到的英文报错，也按中文说法显示、按说法分类（UI-139 harden）
  const message = readableRequestMessage(raw);
  const kind = classifyError(message);
  return kind === 'error' ? (
    <EmptyState
      kind="error"
      compact={compact}
      // 一行版没有说明的位置，原因直接作标题
      title={compact ? message : undefined}
      description={message}
      action={
        onRetry && (
          <Button size={compact ? 'small' : undefined} onClick={onRetry}>
            重试
          </Button>
        )
      }
    />
  ) : (
    <EmptyState kind={kind} compact={compact} title={message} action={action} />
  );
};

/** 骨架行里各列灰条的宽度（按行交替，避免整齐得像真数据） */
const SKELETON_BARS = [
  ['72%', '48%', '56%', '64%'],
  ['60%', '40%', '44%', '52%'],
];

/**
 * 表格首次加载（表里还没有行）的骨架行（ui-redesign S17、对比图 R23 方案 B）：和真实行同高的灰条，
 * 数据回来时原位替换、页面不跳。300ms 后才显示，快的请求不闪；表格里有骨架时不再叠 antd 的转圈
 * （两条都在 global.less 的「列表加载」）。compact：详情、卡片里的小表格，两行 44 高
 */
export const TableSkeleton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { palette } = useAppTheme();
  const rows = compact ? 2 : 5;
  const bar = (width: string, height = 12) => (
    <span
      className="zhul-skeleton-bar"
      style={{
        display: 'block',
        width,
        height,
        borderRadius: 4,
        background: palette.neutralSoft,
      }}
    />
  );
  return (
    <div
      className="zhul-table-skeleton"
      role="status"
      aria-label="加载中"
      style={{ textAlign: 'left' }}
    >
      {Array.from({ length: rows }, (_, i) => {
        const w = SKELETON_BARS[i % 2];
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: 固定行数的占位，没有数据标识
            key={i}
            style={{
              height: compact ? 44 : 60,
              display: 'grid',
              gridTemplateColumns: compact ? '1fr' : '3fr 3fr 2fr 2fr',
              gap: 24,
              alignItems: 'center',
              borderBottom:
                i < rows - 1 ? `1px solid ${palette.hairline}` : undefined,
            }}
          >
            {compact ? (
              bar(w[0])
            ) : (
              <>
                <span style={{ display: 'grid', gap: 8 }}>
                  {bar(w[0])}
                  {bar(w[1], 10)}
                </span>
                <span style={{ display: 'grid', gap: 8 }}>
                  {bar(w[2])}
                  {bar(w[3], 10)}
                </span>
                {bar(w[1])}
                <span style={{ display: 'grid', justifyItems: 'end' }}>
                  {bar(w[0])}
                </span>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * 列表表格的空状态（给 Table 的 locale.emptyText），按情况选写法（规范「说明文字 · 数据视图的六种状态」，UI-139 C5、C6）：
 * - 加载中：骨架行（TableSkeleton，不在转圈下面闪「暂无数据」）；
 * - 出错：error 传后端原因（readBizError(e).message），显示原因加「重试」；只传 true 时写「网络或服务出错」；
 * - 默认视图为空（默认只看待办，待办都处理完了）：done 写「…都已处理」，自动给「查看全部」，不让人以为数据丢了；
 *   页面只在当前条件等于默认条件时传 done；
 * - 有筛选条件：「没有符合条件的…」加「清空筛选」；filtered 用 hasFilter(条件, 默认条件) 算，默认条件不算筛选；
 *   说明按生效的条件写：传了 keyword（当前关键词）才提「换个关键词」，否则写「换个条件」（UI-139 第 6 批更正：原来没有关键词框的页面也写「换个关键词」）；
 * - 否则为首次为空：empty 写原因，有能做的操作时 action 放按钮（如「新建运费账单」，用默认按钮，页头已有主按钮）。
 * 用法：`locale={{ emptyText: listEmpty({ loading, error, onRetry: load, done: isDefault && {…}, filtered, noun: '订单', empty: {…} }) }}`
 */
export const listEmpty = (o: {
  loading?: boolean;
  error?: boolean | string;
  filtered?: boolean;
  /** 当前生效的关键词：有值时说明写「没有找到「…」」并提示换个关键词 */
  keyword?: string;
  onRetry?: () => void;
  onClear?: () => void;
  /**
   * 无结果时的下一步去处，放在「清空筛选」前（UI-139 第 7 批）：如询价记录按型号搜不到时「发起询价」。
   * 只放真能做的事，按权限传；没有就不传
   */
  filteredAction?: React.ReactNode;
  /** 无结果时的对象名，如「订单」→「没有符合条件的订单」 */
  noun?: string;
  /** 默认视图为空：title 写「…都已处理」一类的结论，onShowAll 切到全部；action 放在「查看全部」前面（如「去看待处理」） */
  done?:
    | {
        title: React.ReactNode;
        description?: React.ReactNode;
        onShowAll: () => void;
        action?: React.ReactNode;
      }
    | false;
  empty?: {
    title?: React.ReactNode;
    description?: React.ReactNode;
    action?: React.ReactNode;
  };
  /** 详情、抽屉里的小表格：一行版 */
  compact?: boolean;
}): React.ReactNode => {
  if (o.loading) return <TableSkeleton compact={o.compact} />;
  if (typeof o.error === 'string' && o.error) {
    return (
      <ErrorState message={o.error} onRetry={o.onRetry} compact={o.compact} />
    );
  }
  if (o.error) {
    return (
      <EmptyState
        kind="error"
        compact={o.compact}
        description="网络或服务出错，筛选条件已保留"
        action={
          o.onRetry && (
            <Button size={o.compact ? 'small' : undefined} onClick={o.onRetry}>
              重试
            </Button>
          )
        }
      />
    );
  }
  if (o.done) {
    return (
      <EmptyState
        kind="done"
        compact={o.compact}
        title={o.done.title}
        description={o.done.description}
        action={
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            {o.done.action}
            <Button onClick={o.done.onShowAll}>查看全部</Button>
          </div>
        }
      />
    );
  }
  if (o.filtered) {
    return (
      <EmptyState
        kind="noResult"
        compact={o.compact}
        title={o.noun ? `没有符合条件的${o.noun}` : undefined}
        description={filteredHint(o.keyword)}
        action={
          o.filteredAction ? (
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              {o.filteredAction}
              {o.onClear && <Button onClick={o.onClear}>清空筛选</Button>}
            </div>
          ) : (
            o.onClear && <Button onClick={o.onClear}>清空筛选</Button>
          )
        }
      />
    );
  }
  return <EmptyState compact={o.compact} {...o.empty} />;
};

/** 无结果时的说明：有关键词才提关键词，没有关键词框或没填时写「换个条件」 */
export const filteredHint = (keyword?: string) => {
  const kw = keyword?.trim();
  return kw
    ? `没有找到「${kw}」，换个关键词或清空筛选再看`
    : '换个条件，或清空筛选再看';
};

/** 空值：null、空串、false、空数组，以及每项都空的数组（数字范围两头都没填的 [null, null]） */
const blank = (v: unknown): boolean =>
  v == null || v === '' || v === false || (Array.isArray(v) && v.every(blank));

/** 两个条件值是否相同：日期按天比，数组逐项比，其余按值比（地址栏带来的 '1' 和 1 算相同） */
const sameValue = (a: unknown, b: unknown): boolean => {
  if (blank(a) && blank(b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (dayjs.isDayjs(a) && dayjs.isDayjs(b)) return a.isSame(b, 'day');
  if (a == null || b == null) return false;
  return String(a) === String(b);
};

/**
 * 搜索条件里有没有生效的条件（listEmpty 的 filtered 用）：有任一项不是空值、空串、空数组、false。
 * defaults 传默认条件（默认只看待寄出、默认近 30 天等）：和默认值相同的不算筛选（UI-139 第 6 批：
 * 默认视图为空时显示「没有符合条件的…」，点「清空筛选」又回到同样的默认条件，画面不变）。
 * 默认视图为空（待办都处理完了）的写法由页面传给 done。
 */
export const hasFilter = (filters: object, defaults: object = {}) =>
  Object.entries(filters).some(
    ([k, v]) =>
      !blank(v) && !sameValue(v, (defaults as Record<string, unknown>)[k]),
  );

/** 给 ConfigProvider 的 renderEmpty：表格、列表用完整空状态，下拉等小地方用一行 */
export const renderEmpty = (componentName?: string) =>
  componentName === 'Table' || componentName === 'List' ? (
    <EmptyState />
  ) : (
    <EmptyState compact />
  );

/**
 * 列表表格的空状态（Table 的 locale.emptyText）：加载中显示骨架行（TableSkeleton，不在转圈下面闪「暂无数据」）；
 * 页面写的一句话按内容配图标——提到筛选、条件的为「无结果」，其余为「还没有数据」；页面自己画的空状态原样显示。
 * compact：详情、卡片、抽屉里的小表格用一行版（图标 + 一句话），不占 160 高。
 */
export const tableEmpty = (
  content: React.ReactNode,
  loading?: boolean | { spinning?: boolean },
  compact?: boolean,
): React.ReactNode => {
  const busy = typeof loading === 'object' ? loading?.spinning : loading;
  if (busy) return <TableSkeleton compact={compact} />;
  if (typeof content === 'string') {
    // 一句话里有「；」「，」时，前半句作标题、后半句作说明（如「没有符合条件的订单」+「换个筛选条件试试」）
    const cut = content.search(/[；，]/);
    const title = cut > 0 ? content.slice(0, cut) : content;
    const description = cut > 0 ? content.slice(cut + 1) : undefined;
    const kind = /符合|筛选|条件|搜不到|没找到|没有找到/.test(content)
      ? 'noResult'
      : 'empty';
    return compact ? (
      <EmptyState compact kind={kind} title={content} />
    ) : (
      <EmptyState kind={kind} title={title} description={description} />
    );
  }
  return content;
};
