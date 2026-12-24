import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, DatePicker, Form, Input, Select, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Download, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import SourceNos from '@/components/DocFields/SourceNos';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { RANGE_PRESETS, recentDays } from '@/components/StatsRangeFilter';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { FilterCard } from '@/pages/warehouse/inventoryParts';
import { docHref } from '@/pages/warehouse/inventoryService';
import { readBizError } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  AdjustStatusPill,
  ConfirmAdjustModal,
  ReasonPill,
  SignedMoney,
} from '../costingParts';
import {
  CA_CANCELLED,
  CA_PENDING,
  CA_REASONS,
  CA_STATUS,
  type CostAdjust,
  type CostAdjustSummary,
  caPath,
  costAdjustApi,
} from '../costingService';

/** 带正负号的金额，不着色（次要行用） */
const signed = (v: number) =>
  `${v > 0 ? '+' : '-'}${formatAmount(Math.abs(v), 'CNY').replace(/^CNY\s/, '')}`;

/** 调整合计第二行：调到了哪里，只列非 0 项，如「在库 +3.50 · 销售 -1.20」 */
const splitText = (
  r: Pick<CostAdjust, 'stockAmount' | 'cogsAmount' | 'otherAmount'>,
) =>
  (
    [
      ['在库', r.stockAmount],
      ['销售', r.cogsAmount],
      ['其他', r.otherAmount],
    ] as const
  )
    .filter(([, v]) => Number(v) !== 0)
    .map(([k, v]) => `${k} ${signed(Number(v))}`)
    .join(' · ');

interface Filters {
  keyword?: string;
  /** 调整日期范围；null 为全部时间 */
  range: [Dayjs, Dayjs] | null;
  month?: string;
  reason?: number;
  status?: number;
  cogsOnly?: boolean;
}

const thisMonth = () => dayjs().format('YYYY-MM');

/** 流水类列表默认看近 30 天（用户决定 2，UI-139 第 4 批；后端按调整日期查） */
const defaultRange = () => recentDays(30);

/** 所属月份的首末两天：调整单的所属月份就是调整日期所在月，两个条件互斥，选了月份就按这个月的日期查 */
const monthRange = (month: Dayjs): [Dayjs, Dayjs] => [
  month.startOf('month'),
  month.endOf('month'),
];

const isDefaultRange = (range?: [Dayjs, Dayjs] | null) => {
  if (!range) return false;
  const [a, b] = defaultRange();
  return range[0].isSame(a, 'day') && range[1].isSame(b, 'day');
};

/** 帮助文字：help-texts.md「成本调整」 */
export const HELP = {
  page: '批次成本变化时系统自动生成，不能手工新建或修改。合计达到金额上限，或单位成本变化达到比例上限的，确认后才生效；上限在「系统设置」里改',
  keyword: '可搜：调整单号、来源单号、型号、批次号',
  stock: '进库存金额',
} as const;

/** 财务管理 → 成本调整（spec finance/inventory-cost「成本调整页」，原型 C1）：批次成本变化时系统生成，只读 */
const CostAdjustmentsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  // 默认看近 30 天（用户决定 2）：月初默认当月几乎总是空表；所属月份收进「更多筛选」
  const [filters, setFilters] = useState<Filters>(() => ({
    range: defaultRange(),
  }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<CostAdjust[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<CostAdjustSummary>();
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState<StatusCounts>();
  const [confirming, setConfirming] = useState<CostAdjust>();
  const access = useAccess() as Record<string, boolean>;
  const canConfirm = !!access['inventory:cost-adjust:confirm'];
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string>();

  const queryKey = JSON.stringify({
    keyword: filters.keyword?.trim() || undefined,
    dateFrom: filters.range?.[0].format('YYYY-MM-DD'),
    dateTo: filters.range?.[1].format('YYYY-MM-DD'),
    month: filters.month,
    reason: filters.reason,
    status: filters.status,
    cogsOnly: filters.cogsOnly || undefined,
  });
  const summaryMonth = filters.month ?? thisMonth();
  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [res, sum] = await Promise.all([
        costAdjustApi.page({ ...JSON.parse(queryKey), page, pageSize }),
        costAdjustApi.summary(summaryMonth),
      ]);
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
      setSummary(sum);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [queryKey, summaryMonth, page, pageSize]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const sub = (t: React.ReactNode) => (
    <div style={{ fontSize: 12, color: palette.mute }}>{t}</div>
  );
  const monthLabel = summaryMonth === thisMonth() ? '本月' : summaryMonth;

  const columns: TableColumnsType<CostAdjust> = [
    {
      title: '调整单号 · 调整日期',
      dataIndex: 'adjustNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={caPath(r.id)}>{v}</Link>
          </CopyText>
          {sub(r.adjustDate)}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) => <AdjustStatusPill status={v} />,
    },
    {
      title: '所属月份',
      dataIndex: 'periodMonth',
      width: 90,
      // 待确认的按确认当天归月，还没定；已取消的不进任何月份
      render: (v: string, r) =>
        r.status === CA_PENDING ? (
          <span style={{ color: palette.mute }}>确认后定</span>
        ) : r.status === CA_CANCELLED ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          v
        ),
    },
    {
      title: '触发原因',
      dataIndex: 'reasonName',
      width: 120,
      render: (v: string, r) => <ReasonPill reason={r.reason} name={v} />,
    },
    {
      title: '来源单号',
      dataIndex: 'sourceDocNo',
      width: 170,
      render: (v: string | undefined, r) => (
        <SourceNos
          refs={
            v ? [{ no: v, href: docHref(r.sourceDocType, r.sourceDocId) }] : []
          }
        />
      ),
    },
    {
      title: '型号 · 批次',
      dataIndex: 'firstModel',
      width: 200,
      render: (v: string, r) => (
        <div>
          <b
            style={{
              color: palette.ink,
            }}
          >
            {v || '—'}
          </b>
          {r.batchCount > 1
            ? sub(
                <>
                  共 {r.batchCount} 个批次 · <Link to={caPath(r.id)}>查看</Link>
                </>,
              )
            : sub('1 个批次')}
        </div>
      ),
    },
    {
      title: '单位成本变化',
      align: 'right' as const,
      dataIndex: 'maxChangePercent',
      width: 120,
      render: (v?: number) =>
        v == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <span className="num">{Number(v).toFixed(2)}%</span>
        ),
    },
    {
      title: '在库调整',
      align: 'right' as const,
      dataIndex: 'stockAmount',
      width: 110,
      render: (v: number) => <SignedMoney value={v} />,
    },
    {
      title: '销售成本调整',
      align: 'right' as const,
      dataIndex: 'cogsAmount',
      width: 120,
      render: (v: number) => <SignedMoney value={v} />,
    },
    {
      title: '其他出库调整',
      align: 'right' as const,
      dataIndex: 'otherAmount',
      width: 120,
      render: (v: number) => <SignedMoney value={v} />,
    },
    ...auditColumns<CostAdjust>(),
    // 成本调整单由系统生成，行上没有可做的动作；操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
    {
      // 结论列固定在右（UI-139 第 7 批）：与详情页「合计」同一字段；第二行写调到了哪里（只列非 0 项），
      // 三项拆分各占一列会让默认列超出 1035，拆分列默认收进「列」
      title: '调整合计',
      align: 'right' as const,
      dataIndex: 'totalAmount',
      width: 210,
      fixed: 'right' as const,
      render: (v: number, r) => {
        const split = splitText(r);
        return (
          <div>
            <b>
              <SignedMoney value={v} />
            </b>
            {split && sub(split)}
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(0, '确认'),
      fixed: 'right' as const,
      ...actionsColumnHidden(canConfirm),
      render: (_, r) => (
        <RowActions
          primarySlot="确认"
          primary={
            r.status === CA_PENDING && {
              key: 'confirm',
              label: '确认',
              onClick: () => setConfirming(r),
            }
          }
        />
      ),
    },
  ];
  // 拆分三列、所属月份、单位成本变化收进「列」，1366 宽默认不横向滚动；屏幕更宽时自动补上
  const columnsSet = useColumnSettings('finance-cost-adjustments', columns, {
    hidden: [
      '所属月份',
      '单位成本变化',
      '在库调整',
      '销售成本调整',
      '其他出库调整',
    ],
  });

  const parsed = JSON.parse(queryKey);
  // 默认视图：近 30 天、没有别的条件
  const defaultView =
    !hasFilter({ ...filters, range: undefined }) &&
    isDefaultRange(filters.range);
  const resetFilters = () => {
    form.resetFields();
    form.setFieldsValue({ range: defaultRange() });
    setFilters({ range: defaultRange() });
    setPage(1);
  };
  const reasonText = Object.entries(summary?.countByReason ?? {})
    .map(([k, n]) => `${k} ${n}`)
    .join(' · ');

  const doExport = async () => {
    setExporting(true);
    try {
      await costAdjustApi.export(parsed);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        help={HELP.page}
        summary={[
          {
            key: 'stock',
            label: `${monthLabel}在库调整`,
            help: HELP.stock,
            value: <SignedMoney value={summary?.stockAmount} yuan />,
          },
          {
            key: 'cogs',
            label: `${monthLabel}销售成本调整`,
            value: summary ? (
              <SignedMoney value={summary.cogsAmount} yuan />
            ) : undefined,
          },
          {
            key: 'count',
            label: `${monthLabel}调整单`,
            value: summary ? `${summary.count} 张` : undefined,
            sub: reasonText || '没有调整',
          },
          ...(summary?.pendingCount
            ? [
                {
                  key: 'pending',
                  label: '待确认，未计入',
                  value: (
                    <Button
                      type="link"
                      style={{ padding: 0, height: 'auto' }}
                      onClick={() => {
                        // 以前月份留下的也要列出来，不限日期
                        form.resetFields();
                        form.setFieldsValue({ range: null, status: 1 });
                        setFilters({ range: null, status: 1 });
                        setPage(1);
                      }}
                    >
                      {summary.pendingCount} 张
                    </Button>
                  ),
                  sub: (
                    <>
                      合计 <SignedMoney value={summary.pendingAmount} yuan />
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />
      <FilterCard
        instant
        form={form}
        initialValues={{ range: filters.range }}
        onSearch={(v) => {
          const month = v.month as Dayjs | undefined;
          // 选了所属月份时，调整日期换成这个月的首末两天，否则会和默认的近 30 天叠加成空表
          let range = v.range as [Dayjs, Dayjs] | null | undefined;
          if (month) {
            range = monthRange(month);
            form.setFieldsValue({ range });
          }
          setFilters((f) => ({
            keyword: v.keyword as string | undefined,
            range: range?.[0] && range[1] ? range : null,
            reason: v.reason as number | undefined,
            status: v.status as number | undefined,
            month: month ? month.format('YYYY-MM') : undefined,
            cogsOnly: f.cogsOnly,
          }));
          setPage(1);
        }}
        onReset={() => {
          // 重置回近 30 天，不回到全部时间
          form.setFieldsValue({ range: defaultRange() });
          setFilters({ range: defaultRange() });
          setPage(1);
        }}
        moreCount={(filters.month ? 1 : 0) + (filters.reason != null ? 1 : 0)}
        more={
          <>
            <FilterField label="触发原因">
              <Form.Item name="reason" noStyle>
                <Select
                  allowClear
                  placeholder="全部"
                  aria-label="触发原因"
                  options={CA_REASONS.map((r) => ({
                    value: r.value,
                    label: r.label,
                  }))}
                />
              </Form.Item>
            </FilterField>
            <FilterField label="所属月份" htmlFor="ca-month">
              <Form.Item name="month" noStyle>
                <DatePicker
                  id="ca-month"
                  picker="month"
                  placeholder="全部月份"
                  style={{ width: '100%' }}
                  onChange={(m: Dayjs | null) => {
                    if (m) form.setFieldsValue({ range: monthRange(m) });
                  }}
                />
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
              placeholder="调整单号、来源单号、型号"
              aria-label="关键词"
              onPressEnter={() => form.submit()}
            />
          </Form.Item>
        </FilterField>
        <FilterField label="状态">
          <Form.Item name="status" noStyle>
            <StatusSelect<number>
              options={CA_STATUS.map((s) => ({
                value: s.value,
                label: s.label,
                count: counts?.[s.value],
              }))}
            />
          </Form.Item>
        </FilterField>
        <FilterField label="调整日期" span={2} htmlFor="ca-range">
          <Form.Item name="range" noStyle>
            <DatePicker.RangePicker
              id={{ start: 'ca-range' }}
              style={{ width: '100%' }}
              presets={RANGE_PRESETS}
              // 改了日期范围就不再按所属月份查（两者互斥）
              onChange={() => form.setFieldsValue({ month: undefined })}
            />
          </Form.Item>
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          unit="张"
          loading={loading}
          quick={
            // 原「销售成本调整」卡片是条件类，改为快捷筛选；胶囊只写名称，金额在页头汇总（UI-139 C15）
            <QuickFilters
              options={[{ value: 'cogs', label: '只看有销售成本调整' }]}
              value={filters.cogsOnly ? ['cogs'] : []}
              onChange={(v) => {
                setFilters((f) => ({ ...f, cogsOnly: v.length > 0 }));
                setPage(1);
              }}
            />
          }
          right={
            <Button
              type="text"
              icon={<Download size="1em" />}
              style={{ color: palette.link }}
              loading={exporting}
              disabled={total === 0}
              onClick={doExport}
            >
              导出
            </Button>
          }
        >
          <Table<CostAdjust>
            rowKey="id"
            loading={loading}
            columns={columnsSet.columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 默认视图（近 30 天、没有别的条件）为空：给「查看全部时间」；「清空筛选」回到近 30 天，不回到同一个空视图
              emptyText: listEmpty({
                loading,
                noun: '成本调整',
                filtered: !defaultView && hasFilter(filters),
                onClear: resetFilters,
                empty: filters.range
                  ? {
                      title: '近 30 天没有成本调整',
                      action: (
                        <Button
                          onClick={() => {
                            form.setFieldsValue({ range: null });
                            setFilters((f) => ({ ...f, range: null }));
                            setPage(1);
                          }}
                        >
                          查看全部时间
                        </Button>
                      ),
                    }
                  : { title: '还没有成本调整' },
              }),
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
      <ConfirmAdjustModal
        data={confirming}
        onClose={() => setConfirming(undefined)}
        onDone={load}
      />
    </div>
  );
};

export default CostAdjustmentsPage;
