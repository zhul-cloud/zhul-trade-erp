import { history, useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
} from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { PencilLine, Plus, RotateCcw, Search, Sparkles } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import SourceNos from '@/components/DocFields/SourceNos';
import { ellipsisRender } from '@/components/EllipsisText';
import { hasFilter, tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  HeadHelp,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import {
  ListScopeSwitch,
  ListScopeTip,
  mineEmpty,
  useListScope,
} from '@/components/ListScope';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { PATHS as QUOTATION_PATHS } from '@/pages/quotation/components';
import { quotationApi } from '@/pages/quotation/service';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  DeadlineText,
  LevelPill,
  MigratedPill,
  Pill,
  Progress,
  StatusPill,
  useLevels,
} from '../shared/components';
import { PATHS, STATUS, STATUS_META } from '../shared/constants';
import {
  type CustomerInquiry,
  type InquiryQuery,
  inquiryApi,
  readBizError,
} from '../shared/service';
import { useAutoConfirmSetting } from './AutoConfirm';
import { ModelCell, ModelsModal, TagList } from './ModelCells';
import NewInquiryModal from './NewInquiryModal';

interface Filters {
  keyword?: string;
  status?: number;
  source?: number;
  ownerId?: number;
  customerType?: number;
  level?: number;
  range?: [Dayjs, Dayjs];
  /** 型号数、总数量范围：[最少, 最多]，留空表示不限 */
  itemCount?: NumberRange;
  totalQuantity?: NumberRange;
}

type NumberRange = [number | null | undefined, number | null | undefined];

interface Sort {
  field?: 'level' | 'totalItemCount' | 'totalQuantity';
  order?: 'asc' | 'desc';
}

/** 数字范围输入：最少 ~ 最多，任一端可留空 */
const RangeInput: React.FC<{
  value?: NumberRange;
  onChange?: (v: NumberRange) => void;
  label?: string;
}> = ({ value, onChange, label }) => (
  <Space.Compact style={{ width: '100%' }}>
    <InputNumber
      min={0}
      precision={0}
      placeholder="最少"
      aria-label={label ? `${label}最少` : undefined}
      style={{ width: '50%' }}
      value={value?.[0] ?? null}
      onChange={(v) => onChange?.([v, value?.[1]])}
    />
    <InputNumber
      min={0}
      precision={0}
      placeholder="最多"
      aria-label={label ? `${label}最多` : undefined}
      style={{ width: '50%' }}
      value={value?.[1] ?? null}
      onChange={(v) => onChange?.([value?.[0], v])}
    />
  </Space.Compact>
);

/**
 * 进页面时的筛选：询盘日期默认最近 3 个月；从询价统计跳转时用 URL 带的日期。
 * 从工作台待办进来带 status（待确认、可以报价）：只按状态筛，不限日期，与待办数字同口径。
 */
export const initialFilters = (): Filters => {
  const p = new URLSearchParams(window.location.search);
  const from = p.get('dateFrom');
  const to = p.get('dateTo');
  if (from && to) return { range: [dayjs(from), dayjs(to)] };
  const status = Number(p.get('status'));
  if (status > 0) return { status };
  // 供应链需求详情「去询价」带型号：按型号查全部询盘，不限日期（audit UI-088）
  const keyword = p.get('keyword')?.trim();
  if (keyword) return { keyword };
  return { range: recentRange() };
};

const toQuery = (
  f: Filters,
  urgentOnly: boolean,
  timeoutOnly: boolean,
  sort: Sort = {},
  todayOnly = false,
): InquiryQuery => ({
  keyword: f.keyword?.trim() || undefined,
  statusList: f.status ? [f.status] : undefined,
  source: f.source,
  ownerId: f.ownerId,
  customerType: f.customerType,
  level: f.level,
  // 快捷筛选「今日新增」：按询盘日期取今天，与统计同口径
  inquiryDateFrom: todayOnly
    ? dayjs().format('YYYY-MM-DD')
    : f.range?.[0]?.format('YYYY-MM-DD'),
  inquiryDateTo: todayOnly
    ? dayjs().format('YYYY-MM-DD')
    : f.range?.[1]?.format('YYYY-MM-DD'),
  urgentOnly: urgentOnly || undefined,
  timeoutOnly: timeoutOnly || undefined,
  minItemCount: f.itemCount?.[0] ?? undefined,
  maxItemCount: f.itemCount?.[1] ?? undefined,
  minTotalQuantity: f.totalQuantity?.[0] ?? undefined,
  maxTotalQuantity: f.totalQuantity?.[1] ?? undefined,
  sortField: sort.field,
  sortOrder: sort.field ? sort.order : undefined,
});

interface Stats {
  sourcing: number;
  ready: number;
  pendingConfirm: number;
  today: number;
}

/** 快捷筛选 */
const QUICK_TODAY = 'today';
const QUICK_URGENT = 'urgent';
const QUICK_TIMEOUT = 'timeout';

/** 帮助文字：help-texts.md「询盘管理列表」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  keyword:
    '可搜：询盘编号、客户名称或联系人、型号（规范化后匹配）。包含匹配，整段文字一起匹配',
  inquiryDate: '默认最近 3 个月，清空后看全部',
  models:
    '显示第一个型号。\n「共 N 个」是询盘里有几个不同的型号，不是件数，也不是询价任务数\n（一个询价任务可能包含多个型号）',
  quantity:
    '所有型号的数量直接相加（不区分单位）。\n和型号数一起判断询盘价值：多型号、多数量的询盘通常更值得优先跟进',
} as const;

const CustomerInquiryPage: React.FC = () => {
  const { options: sourceOptions, labelOf: sourceLabel } =
    useDictOptions(DICT_SOURCE_CHANNEL);
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm<Filters>();
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [timeoutOnly, setTimeoutOnly] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const scope = useListScope('customer-inquiry', 'SALES', filters.keyword);
  const { mine, listMine, countAll } = scope;
  const [sort, setSort] = useState<Sort>({});
  const { levelOptions } = useLevels();
  const [rows, setRows] = useState<CustomerInquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<Stats | null>(null);
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [presetCustomer, setPresetCustomer] = useState<number>();
  const [presetContent, setPresetContent] = useState<string>();
  const [busyId, setBusyId] = useState<number>();
  const [viewing, setViewing] = useState<CustomerInquiry>();
  const autoConfirm = useAutoConfirmSetting();
  const canQuote = !!(useAccess() as Record<string, boolean>).quotationList;
  /**
   * 可报价的行直接「去报价」，按整张询盘建报价单（UI-139 第 6 批 C9）。只在「可报价」时出现，相当于详情页「型号都已回价」那一支；
   * 列表里没有型号明细，不走详情页「有型号还在询价时先选型号」的弹窗，万一还有在询价的，提示回价后再报
   */
  const goQuote = async (r: CustomerInquiry) => {
    setBusyId(r.id);
    try {
      const q = await quotationApi.create({ inquiryIds: [r.id] });
      if (q.pendingItemCount) {
        message.info(`还有 ${q.pendingItemCount} 个型号在询价，回价后可以再报`);
      }
      history.push(QUOTATION_PATHS.detail(q.id));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusyId(undefined);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = toQuery(filters, urgentOnly, timeoutOnly, sort, todayOnly);
      const res = await inquiryApi.page({ ...q, page, pageSize }, listMine);
      await countAll(res.total, () =>
        inquiryApi.page({ ...q, page: 1, pageSize: 1 }),
      );
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [
    filters,
    urgentOnly,
    timeoutOnly,
    todayOnly,
    sort,
    page,
    pageSize,
    listMine,
    countAll,
  ]);

  // 统计跟当前筛选条件走；状态、只看超时由各卡片自己定，否则点了一张卡片其余都变 0
  const loadStats = useCallback(async () => {
    const base = toQuery({ ...filters, status: undefined }, urgentOnly, false);
    const count = (q: InquiryQuery) =>
      inquiryApi
        .page({ ...base, ...q, page: 1, pageSize: 1 }, listMine)
        .then((r) => r.total);
    const today = dayjs().format('YYYY-MM-DD');
    try {
      const [sourcing, readyCount, pendingConfirm, todayCount] =
        await Promise.all([
          count({ statusList: [STATUS.SOURCING] }),
          count({ statusList: [STATUS.READY] }),
          count({ statusList: [STATUS.PENDING_CONFIRM] }),
          count({ inquiryDateFrom: today, inquiryDateTo: today }),
        ]);
      setStats({
        sourcing,
        ready: readyCount,
        pendingConfirm,
        today: todayCount,
      });
    } catch {
      setStats(null);
    }
  }, [filters, urgentOnly, listMine]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    getUserOptions({ duty: 'SALES', history: true })
      .then((res) => {
        setOwners(res.map((u) => ({ value: u.id, label: u.name })));
      })
      .catch(() => setOwners([]));
  }, []);

  // 从别处带着新建意图跳过来，直接打开新建弹窗：商机查重提示带 ?newForCustomer=客户ID（选好客户），
  // 询价记录按型号搜不到带 ?newContent=品牌 型号（填进询盘内容，UI-139 第 7 批）。
  // 按参数监听，标签页已打开时再跳过来也生效
  const presetParam = searchParams.get('newForCustomer');
  const contentParam = searchParams.get('newContent');
  useEffect(() => {
    if (!presetParam && !contentParam) return;
    setPresetCustomer(Number(presetParam) || undefined);
    setPresetContent(contentParam || undefined);
    setNewOpen(true);
    searchParams.delete('newForCustomer');
    searchParams.delete('newContent');
    setSearchParams(searchParams, { replace: true });
  }, [presetParam, contentParam]);

  /** 页头和空态的「新建」：不带上一次跳转预选的客户和内容 */
  const openNew = () => {
    setPresetCustomer(undefined);
    setPresetContent(undefined);
    setNewOpen(true);
  };

  /** 切换「我的 / 全部」：「我的」里没有负责人筛选，一并清掉 */
  const onScopeSwitch = () => {
    form.setFieldValue('ownerId', undefined);
    setFilters((f) => ({ ...f, ownerId: undefined }));
    setPage(1);
  };

  const applyFilters = () => {
    setPage(1);
    setFilters(form.getFieldsValue());
  };

  const run = async (
    id: number,
    fn: () => Promise<unknown>,
    ok: string,
    then?: () => void,
  ) => {
    setBusyId(id);
    try {
      await fn();
      message.success(ok);
      if (then) then();
      else {
        load();
        loadStats();
      }
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusyId(undefined);
    }
  };

  const sortOrderOf = (field: Sort['field']) =>
    sort.field === field
      ? sort.order === 'asc'
        ? ('ascend' as const)
        : ('descend' as const)
      : null;

  const sub = (text: React.ReactNode, color: string = palette.mute) => (
    <div style={{ fontSize: 12, color }}>{text}</div>
  );

  const columns: TableColumnsType<CustomerInquiry> = [
    {
      title: '询盘编号 · 询盘日期',
      dataIndex: 'inquiryCode',
      width: 180,
      fixed: 'left',
      render: (v, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(`${PATHS.inquiries}/${r.id}`)}
            >
              {v}
            </button>
          </CopyText>
          {(r.urgent || r.migrated) && (
            <div style={{ marginTop: 4, display: 'flex', gap: 4 }}>
              {r.urgent && <Pill tone="red">紧急</Pill>}
              <MigratedPill migrated={r.migrated} />
            </div>
          )}
          {sub(r.inquiryDate ?? '—')}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      width: 240,
      render: (v, r) => (
        <CustomerCell
          name={v}
          country={r.customerCountry}
          type={r.customerType}
          contact={r.customerContact}
          // 看全部时业务员写在第二行：单独一列 1366 宽放不下（12-18 反馈）
          extra={!mine && r.ownerName && `负责人 ${r.ownerName}`}
        />
      ),
    },
    {
      // 只有「再下一单」生成的询盘有来源单号，默认收在列设置里（openspec feedback-1211）
      title: '来源单号',
      dataIndex: 'sourceInquiryCode',
      width: 160,
      render: (v: string | undefined, r) => (
        <SourceNos
          refs={
            v
              ? [
                  {
                    no: v,
                    href: r.sourceInquiryId
                      ? `${PATHS.inquiries}/${r.sourceInquiryId}`
                      : undefined,
                  },
                ]
              : []
          }
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (v, r) => (
        <span
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            gap: 4,
            alignItems: 'flex-start',
          }}
        >
          <StatusPill status={v} />
          {r.needsReview && <Pill tone="orange">型号待核实</Pill>}
        </span>
      ),
    },
    {
      title: '回价进度',
      key: 'quoteProgress',
      width: 190,
      render: (_, r) => {
        if (r.status === STATUS.PARSE_FAILED)
          return sub('AI 没有返回结果', palette.redInk);
        if (r.status === STATUS.PENDING_PARSE)
          return sub(
            r.sourceInquiryCode ? '等待确认型号' : '等待解析或手动录入',
          );
        if (r.status === STATUS.PARSING) return sub('解析完成后显示');
        if (r.status === STATUS.PENDING_CONFIRM)
          return sub('确认型号后开始询价');
        if (!r.totalItemCount)
          return <span style={{ color: palette.mute }}>—</span>;
        return (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Progress
              done={r.pricedItemCount}
              total={r.totalItemCount}
              width={80}
            />
            {r.timeoutTaskCount > 0 && (
              <Pill tone="red">超时 {r.timeoutTaskCount}</Pill>
            )}
          </span>
        );
      },
    },
    {
      title: '报价截止',
      dataIndex: 'quoteDeadline',
      width: 110,
      render: (v, r) => <DeadlineText date={v} status={r.status} />,
    },
    {
      title: '等级',
      dataIndex: 'level',
      width: 90,
      render: (v) => <LevelPill value={v} />,
      sorter: true,
      sortDirections: ['descend', 'ascend'],
      sortOrder: sortOrderOf('level'),
    },
    // lint-ui-ignore num-align: 格子里是首个型号带件数，按型号列左对齐
    {
      title: <HeadHelp title="型号" help={HELP.models} />,
      dataIndex: 'totalItemCount',
      width: 200,
      render: (_, r) => {
        // 未解析、解析失败，或没录型号就取消的询盘没有型号
        if (
          r.status <= STATUS.PARSE_FAILED &&
          r.status !== STATUS.PENDING_CONFIRM
        )
          return '—';
        return (
          <span
            style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
          >
            <ModelCell r={r} onView={setViewing} />
            {r.status === STATUS.PENDING_CONFIRM &&
              r.firstModel &&
              sub('AI 识别，待确认')}
          </span>
        );
      },
      sorter: true,
      sortDirections: ['descend', 'ascend'],
      showSorterTooltip: { target: 'sorter-icon' },
      sortOrder: sortOrderOf('totalItemCount'),
    },
    {
      title: <HeadHelp title="总数量" help={HELP.quantity} />,
      dataIndex: 'totalQuantity',
      width: 110,
      align: 'right',
      render: (v, r) => {
        if (r.status <= STATUS.PARSE_FAILED || !r.totalItemCount) return '—';
        if (r.status === STATUS.PENDING_CONFIRM)
          return (
            <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
              <span>{v}</span>
              {sub('AI 识别，待确认')}
            </span>
          );
        return v;
      },
      sorter: true,
      sortDirections: ['descend', 'ascend'],
      showSorterTooltip: { target: 'sorter-icon' },
      sortOrder: sortOrderOf('totalQuantity'),
    },
    {
      title: '品牌',
      key: 'brands',
      width: 160,
      render: (_, r) => <TagList values={r.brands} label="品牌" />,
    },
    {
      title: '品类',
      key: 'categories',
      width: 160,
      render: (_, r) => <TagList values={r.categories} label="品类" />,
    },
    {
      title: '来源',
      dataIndex: 'source',
      width: 130,
      render: (v) => (
        <span style={{ whiteSpace: 'nowrap' }}>{sourceLabel(v)}</span>
      ),
    },
    ...(mine
      ? []
      : [
          {
            title: '负责人',
            dataIndex: 'ownerName',
            width: 110,
            render: (v?: string) => ellipsisRender(v || '—'),
          },
        ]),
    ...auditColumns<CustomerInquiry>(),
    {
      title: '操作',
      key: 'actions',
      // 两种行取宽者：解析、手动录入两个图标位（96），或「去确认」一个文字按钮（82）
      width: Math.max(rowActionsWidth(2), rowActionsWidth(0, '去确认')),
      fixed: 'right',
      render: (_, r) => {
        const busy = busyId === r.id;
        // 再下一单的询盘没有原文可解析：只给「去确认」，同待确认的行
        if (r.status === STATUS.PENDING_PARSE && r.sourceInquiryCode)
          return (
            <RowActions
              primary={{
                key: 'confirm',
                label: '去确认',
                onClick: () =>
                  history.push(`${PATHS.inquiries}/${r.id}/confirm`),
              }}
            />
          );
        if (
          r.status === STATUS.PENDING_PARSE ||
          r.status === STATUS.PARSE_FAILED
        ) {
          const pending = r.status === STATUS.PENDING_PARSE;
          return (
            <RowActions
              inline={[
                {
                  key: 'parse',
                  label: pending ? 'AI 解析' : '重新解析',
                  icon: pending ? (
                    <Sparkles size={18} />
                  ) : (
                    <RotateCcw size={18} />
                  ),
                  disabledReason: busy ? '正在处理' : undefined,
                  onClick: () =>
                    run(
                      r.id,
                      () =>
                        pending
                          ? inquiryApi.startParse(r.id)
                          : inquiryApi.retryParse(r.id),
                      '已开始 AI 解析，完成后状态会变为待确认',
                    ),
                },
                // 手动录入只打开确认页，不改状态；确认时才离开待解析 / 解析失败
                {
                  key: 'manual',
                  label: '手动录入',
                  icon: <PencilLine size={18} />,
                  disabledReason: busy ? '正在处理' : undefined,
                  onClick: () =>
                    history.push(`${PATHS.inquiries}/${r.id}/confirm`),
                },
              ]}
            />
          );
        }
        // 可报价的行：工作队列的主动作「去报价」写成带文字的按钮，不藏进详情页（UI-139 第 6 批 C9）
        if (r.status === STATUS.READY && canQuote)
          return (
            <RowActions
              primary={{
                key: 'quote',
                label: '去报价',
                loading: busy,
                onClick: () => goQuote(r),
              }}
            />
          );
        // 待确认的行只有一个要做的事：带文字的主动作「去确认」（UI-139 第 4 批）。
        // 其余状态没有行内动作，询盘编号本身能点进详情，不再放和它重复的「查看」（用户决定 4）
        if (r.status !== STATUS.PENDING_CONFIRM) return null;
        return (
          <RowActions
            primary={{
              key: 'confirm',
              label: '去确认',
              onClick: () => history.push(`${PATHS.inquiries}/${r.id}/confirm`),
            }}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('inquiry-customer-inquiry', columns, {
    hidden: [
      '来源单号',
      '报价截止',
      '等级',
      '总数量',
      '品牌',
      '品类',
      '来源',
      '负责人',
    ],
  });

  // 更多筛选里的等级、型号数、总数量也算条件，否则筛空时显示成首次使用的引导（UI-139 第 6 批）
  const noFilter =
    !filters.keyword &&
    !filters.status &&
    !filters.level &&
    !hasFilter({ i: filters.itemCount, q: filters.totalQuantity }) &&
    !filters.source &&
    !filters.ownerId &&
    !filters.customerType &&
    !filters.range &&
    !urgentOnly &&
    !timeoutOnly &&
    !todayOnly;

  const scopeEmpty = mineEmpty({
    scope,
    loading,
    noun: '询盘',
    unit: '张',
    noFilter,
    onSwitch: onScopeSwitch,
  });

  /** 搜索条件里的下拉：标签在上，读屏名称与标签相同 */
  const select = (
    name: keyof Filters,
    label: string,
    options: { value: string | number; label: string }[],
    extra?: React.ComponentProps<typeof Select>,
  ) => (
    <FilterField label={label}>
      <Form.Item name={name} noStyle>
        <Select
          allowClear
          placeholder="全部"
          aria-label={label}
          options={options}
          {...extra}
        />
      </Form.Item>
    </FilterField>
  );

  /** 下拉选项后面带数量（统计卡片并入状态下拉，stat-cards.md） */
  const counts: Record<number, number | undefined> = {
    [STATUS.SOURCING]: stats?.sourcing,
    [STATUS.READY]: stats?.ready,
    [STATUS.PENDING_CONFIRM]: stats?.pendingConfirm,
  };

  const moreCount = [
    filters.level,
    filters.source,
    filters.ownerId,
    filters.customerType,
    filters.itemCount?.some((x) => x != null) || undefined,
    filters.totalQuantity?.some((x) => x != null) || undefined,
  ].filter(Boolean).length;

  return (
    <div>
      <PageHeader
        summary={[autoConfirm]}
        extra={
          <>
            <ListScopeSwitch scope={scope} onSwitch={onScopeSwitch} />
            <Button type="primary" icon={<Plus size={18} />} onClick={openNew}>
              新建询盘单
            </Button>
          </>
        }
      />

      <Form form={form} initialValues={initialFilters()} component={false}>
        <FilterCard
          instant
          onSearch={applyFilters}
          onReset={() => {
            // 恢复默认：最近 3 个月；看得到哪些询盘由数据权限决定
            const defaults: Filters = {
              range: recentRange(),
              status: undefined,
            };
            form.resetFields();
            form.setFieldsValue(defaults);
            setUrgentOnly(false);
            setTimeoutOnly(false);
            setTodayOnly(false);
            setPage(1);
            setSort({});
            setFilters(defaults);
          }}
          // 列宽 110：关键词、状态、询盘日期排一行
          minColumn={110}
          moreCount={moreCount}
          more={
            <>
              {select('level', '询盘等级', levelOptions)}
              {select('source', '来源', sourceOptions)}
              {!mine &&
                select('ownerId', '负责人', owners, {
                  showSearch: { optionFilterProp: 'label' },
                })}
              {select('customerType', '新老客户', [
                { value: 1, label: '新客户' },
                { value: 2, label: '老客户' },
              ])}
              <FilterField label="型号数" span={2}>
                <Form.Item name="itemCount" noStyle>
                  <RangeInput label="型号数" />
                </Form.Item>
              </FilterField>
              <FilterField label="总数量" span={2}>
                <Form.Item name="totalQuantity" noStyle>
                  <RangeInput label="总数量" />
                </Form.Item>
              </FilterField>
            </>
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="询盘编号、客户、型号"
                aria-label="关键词"
                onPressEnter={applyFilters}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                options={Object.entries(STATUS_META).map(([k, v]) => ({
                  value: Number(k),
                  label: v.label,
                  count: counts[Number(k)],
                }))}
              />
            </Form.Item>
          </FilterField>
          <FilterField
            label="询盘日期"
            span={2}
            help={HELP.inquiryDate}
            htmlFor="inquiry-date"
          >
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                id={{ start: 'inquiry-date' }}
                style={{ width: '100%' }}
                // 「今日新增」打开时日期固定取今天，日期框置灰，避免看起来还按这里的范围查
                disabled={todayOnly}
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>

      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !loading && rows.length === 0 && noFilter && !scopeEmpty ? (
        <MainCard>
          <EmptyHint
            title="还没有询盘单"
            description="把客户发来的文字、截图或 Excel 交给 AI 解析，几十秒就能拆好给采购。"
            actionText="新建询盘单"
            onAction={openNew}
          />
        </MainCard>
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          left={<ListScopeTip scope={scope} />}
          unit="张"
          loading={loading}
          quick={
            <QuickFilters
              options={[
                {
                  value: QUICK_TODAY,
                  label: '今日新增',
                  count: stats?.today,
                },
                { value: QUICK_URGENT, label: '紧急' },
                { value: QUICK_TIMEOUT, label: '有超时任务' },
              ]}
              value={[
                ...(todayOnly ? [QUICK_TODAY] : []),
                ...(urgentOnly ? [QUICK_URGENT] : []),
                ...(timeoutOnly ? [QUICK_TIMEOUT] : []),
              ]}
              onChange={(v) => {
                setTodayOnly(v.includes(QUICK_TODAY));
                setUrgentOnly(v.includes(QUICK_URGENT));
                setTimeoutOnly(v.includes(QUICK_TIMEOUT));
                setPage(1);
              }}
            />
          }
        >
          <Table<CustomerInquiry>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            onChange={(_, __, sorter, extra) => {
              // 翻页也会触发 onChange：只处理排序，否则会把页码重置回 1
              if (extra.action !== 'sort') return;
              const s = Array.isArray(sorter) ? sorter[0] : sorter;
              const field = s?.order ? (s.field as Sort['field']) : undefined;
              setSort(
                field
                  ? { field, order: s.order === 'ascend' ? 'asc' : 'desc' }
                  : {},
              );
              setPage(1);
            }}
            locale={{
              emptyText:
                scopeEmpty ??
                tableEmpty(
                  filters.keyword
                    ? `没有符合条件的询盘，没有找到「${filters.keyword}」，换个关键词或清空筛选再看`
                    : '没有符合条件的询盘，换个条件或清空筛选再看',
                  loading,
                ),
            }}
            pagination={{
              ...PAGER_STYLE,
              current: page,
              pageSize,
              total,
              onChange: (p, s) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}

      <ModelsModal target={viewing} onClose={() => setViewing(undefined)} />
      <NewInquiryModal
        open={newOpen}
        presetCustomerId={presetCustomer}
        presetContent={presetContent}
        onClose={() => setNewOpen(false)}
        onCreated={async (created, startParse) => {
          setNewOpen(false);
          if (startParse) {
            await run(
              created.id,
              () => inquiryApi.startParse(created.id),
              `${created.inquiryCode} 已提交，AI 正在解析`,
            );
          } else {
            message.success(
              `${created.inquiryCode} 已保存，可以 AI 解析或手动录入`,
            );
            load();
            loadStats();
          }
        }}
      />
    </div>
  );
};

export default CustomerInquiryPage;
