import { Button, DatePicker, Segmented, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useEffect, useState } from 'react';
import { EmptyState, tableEmpty } from '@/components/EmptyState';

/**
 * 统计期间（UI-139 C4，用户决定 2）：
 * - 统计页（销售、商机、询价、砍价、利润统计）用 StatsRangeFilter：快捷期间统一为「当月 / 上个月 / 近半年」加自定义，默认当月；
 *   期间内没有数据时空态用 statsEmpty，给「看上个月」「看近半年」出口（月初当月常为空）。
 * - 流水类列表（库存流水等）默认近 30 天：日期范围用 recentDays(30)，RangePicker 的 presets 用 RANGE_PRESETS。
 */
export type RangePreset =
  | 'today'
  | 'yesterday'
  | 'week'
  | 'month'
  | 'lastMonth'
  | 'halfYear'
  | 'custom';

const LABELS: Record<RangePreset, string> = {
  today: '今天',
  yesterday: '昨天',
  week: '近 7 天',
  month: '当月',
  lastMonth: '上个月',
  halfYear: '近半年',
  custom: '自定义',
};

/** 统计页统一的快捷期间（各统计页不再各配一套）；今天、昨天、近 7 天只用于从工作台带过来的区间，显示为自定义 */
export const STATS_PRESETS: RangePreset[] = ['month', 'lastMonth', 'halfYear'];

/** 近半年：含当月在内的 6 个自然月 */
export const presetRange = (p: RangePreset): [Dayjs, Dayjs] => {
  const today = dayjs().startOf('day');
  switch (p) {
    case 'today':
      return [today, today];
    case 'yesterday':
      return [today.subtract(1, 'day'), today.subtract(1, 'day')];
    case 'week':
      return [today.subtract(6, 'day'), today];
    case 'lastMonth': {
      const last = today.subtract(1, 'month');
      return [last.startOf('month'), last.endOf('month').startOf('day')];
    }
    case 'halfYear':
      return [today.subtract(5, 'month').startOf('month'), today];
    default:
      return [today.startOf('month'), today];
  }
};

/** 最近 N 天（含今天）：流水类列表的默认期间 */
export const recentDays = (days: number): [Dayjs, Dayjs] => {
  const today = dayjs().startOf('day');
  return [today.subtract(days - 1, 'day'), today];
};

/** 流水类列表的日期范围快捷项（RangePicker 的 presets）：点的时候才算，跨天不过期 */
export const RANGE_PRESETS: {
  label: string;
  value: () => [Dayjs, Dayjs];
}[] = [
  { label: '近 30 天', value: () => recentDays(30) },
  { label: '当月', value: () => presetRange('month') },
  { label: '上个月', value: () => presetRange('lastMonth') },
  { label: '近半年', value: () => presetRange('halfYear') },
];

export const matchPreset = (
  range: [Dayjs, Dayjs],
  presets: RangePreset[] = STATS_PRESETS,
): RangePreset =>
  presets.find((p) => {
    const [a, b] = presetRange(p);
    return range[0].isSame(a, 'day') && range[1].isSame(b, 'day');
  }) ?? 'custom';

const StatsRangeFilter: React.FC<{
  value: [Dayjs, Dayjs];
  onChange: (range: [Dayjs, Dayjs]) => void;
}> = ({ value, onChange }) => {
  // 选中哪个快捷期间跟着 value 走（空态里点「看上个月」时也能对上）；只有点了「自定义」又没改日期时保持自定义
  const matched = matchPreset(value);
  const key = `${value[0].format('YYYY-MM-DD')}~${value[1].format('YYYY-MM-DD')}`;
  const [customAt, setCustomAt] = useState<string>();
  useEffect(() => {
    if (customAt && customAt !== key) setCustomAt(undefined);
  }, [key, customAt]);
  const preset: RangePreset = customAt === key ? 'custom' : matched;
  // 快捷期间与日期范围排一行（搜索条件区一行，ui-redesign D22）
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Segmented<RangePreset>
        aria-label="统计期间"
        value={preset}
        options={[...STATS_PRESETS, 'custom' as const].map((p) => ({
          value: p,
          label: LABELS[p],
        }))}
        onChange={(p) => {
          if (p === 'custom') setCustomAt(key);
          else onChange(presetRange(p));
        }}
      />
      <DatePicker.RangePicker
        value={value}
        allowClear={false}
        aria-label="统计期间"
        disabledDate={(d) => d.isAfter(dayjs(), 'day')}
        onChange={(v) => {
          if (v?.[0] && v[1]) onChange([v[0], v[1]]);
        }}
      />
    </div>
  );
};

/** 空态里给哪些期间：当前不是的「上个月」「近半年」 */
const periodOffers = (value: [Dayjs, Dayjs]) => {
  const current = matchPreset(value);
  return (['lastMonth', 'halfYear'] as const).filter((p) => p !== current);
};

/**
 * 统计页空态的出口：没选上个月就给「看上个月」，没选近半年就给「看近半年」；
 * 月初默认当月常常没有数据，不能只写一句「没有数据」让人以为系统坏了（UI-139 C4）
 */
export const PeriodEmptyActions: React.FC<{
  value: [Dayjs, Dayjs];
  onChange: (range: [Dayjs, Dayjs]) => void;
}> = ({ value, onChange }) => {
  const offers = periodOffers(value);
  if (!offers.length) return null;
  return (
    <Space size={8}>
      {offers.map((p) => (
        <Button key={p} onClick={() => onChange(presetRange(p))}>
          看{LABELS[p]}
        </Button>
      ))}
    </Space>
  );
};

/** 统计页表格的空态：加载中骨架，没有数据时一句结论加期间出口（替代 tableEmpty('这段时间没有…')） */
export const statsEmpty = (
  title: string,
  loading: boolean | undefined,
  value: [Dayjs, Dayjs],
  onChange: (range: [Dayjs, Dayjs]) => void,
  compact?: boolean,
) =>
  tableEmpty(
    <EmptyState
      compact={compact}
      title={title}
      action={
        periodOffers(value).length > 0 ? (
          <PeriodEmptyActions value={value} onChange={onChange} />
        ) : undefined
      }
    />,
    loading,
  );

export default StatsRangeFilter;
