import { Camera, FileText } from 'lucide-react';
import React from 'react';
import { Pill } from '@/pages/inquiry/shared/components';
import { PLATFORM_META } from '@/pages/product/products/cards/SeoCard';
import { useAppTheme } from '@/theme/AppTheme';
import { textOn } from '@/theme/palette';
import type { ListingTab, ListingTask, SheetFilter } from './service';

export const TABS: {
  key: ListingTab;
  label: string;
  tone: Tone;
  empty: string;
}[] = [
  { key: 'all', label: '全部', tone: 'gray', empty: '还没有发品任务' },
  {
    key: 'pending',
    label: '待发布',
    tone: 'orange',
    empty:
      '没有待发布的商品；资料核对、某个平台的营销内容写完后，会自动生成这个平台的发品任务',
  },
  {
    key: 'need',
    label: '资料待补',
    tone: 'gray',
    empty:
      '没有资料待补的商品；视频审核通过后，资料或营销内容还没齐的平台会在这里',
  },
  {
    key: 'verify',
    label: '待核实',
    tone: 'orange',
    empty: '没有待核实的商品；执行人提交发布结果后，在这里核实',
  },
  {
    key: 'unconfirmed',
    label: '待确认上线',
    tone: 'cyan',
    empty: '没有待确认上线的商品；自动发布到独立站后，在这里确认线上页面',
  },
  {
    key: 'updated',
    label: '内容有更新',
    tone: 'orange',
    empty: '已发布的商品营销内容都没有更新',
  },
  {
    key: 'replace',
    label: '待替换素材',
    tone: 'violet',
    empty: '没有需要替换参考素材的商品',
  },
  {
    key: 'published',
    label: '已发布',
    tone: 'green',
    empty: '还没有全部发完的商品',
  },
  {
    key: 'cancelled',
    label: '已取消',
    tone: 'mute',
    empty: '没有全部取消的商品',
  },
];

export type Tone =
  | 'gray'
  | 'accent'
  | 'cyan'
  | 'orange'
  | 'violet'
  | 'green'
  | 'red'
  | 'mute';

/** 待发布任务的发品单进度（openspec listing-sheet）；没有发品单的平台不用它 */
const sheetState = (task: ListingTask): [Tone, string] | undefined => {
  if (task.status !== 1) return undefined;
  if (task.sheetMode === 'level1') return ['gray', '品类待改'];
  if (task.sheetMode === 'pending') return ['gray', '类目待补'];
  if (task.sheetMode !== 'ready') return undefined;
  if (task.sheetProblem) return ['red', '有问题'];
  switch (task.sheetStatus) {
    case 1:
      return [
        'red',
        task.sheetMissing ? `待完善 · 缺 ${task.sheetMissing}` : '待完善',
      ];
    case 2:
      return ['orange', '待审核'];
    case 3:
      return task.claimedByName
        ? ['cyan', '发布中']
        : ['accent', '已审核 · 待领取'];
    default:
      return ['gray', '未开始'];
  }
};

/** 有发品单、还没提交的任务：能填写、审核 */
export const hasSheet = (task: ListingTask) =>
  task.status === 1 && task.sheetMode === 'ready';

export const SHEET_FILTERS: { value: SheetFilter; label: string }[] = [
  { value: 'ready', label: '可用发品单' },
  { value: 'none', label: '未开始' },
  { value: 'incomplete', label: '待完善' },
  { value: 'review', label: '待审核' },
  { value: 'approved', label: '待领取' },
  { value: 'claimed', label: '发布中' },
  { value: 'problem', label: '有问题' },
];

/** 一个任务的状态与提醒：列表标签、详情页平台切换共用 */
export const taskState = (task: ListingTask): [Tone, string] =>
  sheetState(task) ??
  (task.status === 7
    ? ['orange', '待核实']
    : task.status === 6
      ? ['gray', '资料待补']
      : task.status === 1
        ? task.needMedia
          ? ['orange', '素材待补']
          : ['accent', '待发布']
        : task.status === 4
          ? ['cyan', '发布中']
          : task.status === 5
            ? ['cyan', '已上线待确认']
            : task.status === 2
              ? task.contentUpdated
                ? ['orange', '内容有更新']
                : task.needReplace
                  ? ['violet', '待替换素材']
                  : ['green', '已发布']
              : ['mute', '已取消']);

/** 平台简称；独立站带站点名（「独立站 · 站点名」） */
export const platformShort = (task: ListingTask) =>
  task.platform === 'site'
    ? task.platformLabel
    : (PLATFORM_META[task.platform]?.short ?? task.platformLabel);

/** 各平台标签：平台简称 + 这个平台的状态或提醒；平台单独成列时 bare 只写状态 */
export const PlatformTaskChip: React.FC<{
  task: ListingTask;
  bare?: boolean;
}> = ({ task, bare }) => {
  const [tone, text] = taskState(task);
  return (
    <Pill tone={tone}>{bare ? text : `${platformShort(task)} ${text}`}</Pill>
  );
};

/** 一格里能完整放下的标签字数，超过就分开写，状态不被省略 */
const CHIP_CHARS = 9;

/**
 * 多个平台放一格：状态相同的合成一个标签，行高不被撑开。
 * 独立站只写「独立站」，几个站点状态不同时才写站点名；完整名称放悬停提示
 */
export const PlatformTaskChips: React.FC<{ tasks: ListingTask[] }> = ({
  tasks,
}) => {
  if (tasks.length === 0) return <>—</>;
  const sites = tasks.filter((t) => t.platform === 'site').length;
  const names = (g: ListingTask[]) => [
    ...new Set(
      g.map((t) =>
        t.platform === 'site' &&
        g.filter((x) => x.platform === 'site').length === sites
          ? '独立站'
          : platformShort(t),
      ),
    ),
  ];
  const groups = new Map<string, ListingTask[]>();
  for (const t of tasks) {
    const key = taskState(t).join();
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', minWidth: 0 }}>
      {[...groups.values()].flatMap((g) => {
        const [tone, text] = taskState(g[0]);
        const all = names(g);
        const parts =
          all.join('').length + text.length > CHIP_CHARS
            ? all
            : [all.join('、')];
        const full = `${g.map(platformShort).join('、')}：${text}`;
        return parts.map((name) => (
          <Pill key={`${g[0].id}${name}`} tone={tone} title={full}>
            {`${name} ${text}`}
          </Pill>
        ));
      })}
    </span>
  );
};

/** 发品方式选项：实拍发品（有通过的视频）、型号发品 */
export const MODES = [
  {
    value: 'video',
    label: '实拍发品',
    desc: '有已通过的视频任务：实拍图 + 视频',
  },
  {
    value: 'model',
    label: '型号发品',
    desc: '没有视频任务，素材用参考素材或待补',
  },
] as const;

/**
 * 发品方式标签：两类没有好坏之分，用主题色深浅（规范「层级与表面」），
 * 实拍发品用图表色实底，型号发品用图表色浅底
 */
export const ModeTag: React.FC<{ video: boolean }> = ({ video }) => {
  const { palette } = useAppTheme();
  const bg = video ? palette.chart : palette.chartSoft;
  const Icon = video ? Camera : FileText;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        height: 24,
        padding: '0 8px',
        borderRadius: 4,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        background: bg,
        color: video ? textOn(bg) : palette.ink,
      }}
    >
      <Icon size={12} />
      {video ? '实拍发品' : '型号发品'}
    </span>
  );
};
