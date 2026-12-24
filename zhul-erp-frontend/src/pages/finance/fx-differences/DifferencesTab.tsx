import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, DatePicker, Form, Input, Select, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Search, TriangleAlert } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import SourceNos from '@/components/DocFields/SourceNos';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  QuickFilters,
  SelectionCount,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { selectionLabels } from '@/components/TableColumns';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import { DOC_PATHS } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import {
  UnitPill,
  unitFilterOptions,
  useBusinessUnits,
} from '@/utils/businessUnit';
import { formatAmount, formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { differenceApi, type FxDifference } from '../fx-settlements/service';
import {
  ConfirmDifferenceModal,
  DIFF_PENDING,
  DIFF_STATUS,
  DiffStatusPill,
  deviationText,
  GainText,
} from './parts';

interface Filters {
  keyword?: string;
  status?: number;
  range?: [Dayjs, Dayjs] | null;
  unit?: number;
  overLimit?: boolean;
}

const KEYWORD_HELP = '可搜：差异单号、结汇单号、收款单号、订单号';

/** 结汇管理 →「汇兑差异」（spec finance/fx-difference，原型 H1）：每张结汇单一张，确认后计入汇兑损益 */
const DifferencesTab: React.FC<{
  /** 确认、作废后待确认数量变了 */
  onChanged: () => void;
}> = ({ onChanged }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canConfirm = !!access['finance:fx:confirm'];
  const [bu] = useBusinessUnits();
  const [form] = Form.useForm<Filters>();
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<FxDifference[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<number[]>([]);
  const [confirming, setConfirming] = useState<FxDifference>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await differenceApi.page({
        page,
        pageSize,
        status: filters.status,
        keyword: filters.keyword?.trim() || undefined,
        dateFrom: filters.range?.[0].format('YYYY-MM-DD'),
        dateTo: filters.range?.[1].format('YYYY-MM-DD'),
        businessUnitId: filters.unit,
        overLimit: filters.overLimit || undefined,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
      // 只保留还在本页、仍待确认的勾选
      setSelected((ids) =>
        ids.filter((id) =>
          res.records.some((r) => r.id === id && r.status === DIFF_PENDING),
        ),
      );
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setTotal(0);
      setSelected([]);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, filters, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const changed = () => {
    load();
    onChanged();
  };
  const searchNow = () => {
    // 快捷筛选不在表单里，查询时保留
    setFilters((f) => ({ ...form.getFieldsValue(), overLimit: f.overLimit }));
    setPage(1);
  };
  const reset = () => {
    form.resetFields();
    setFilters({});
    setPage(1);
  };

  const picked = rows.filter((r) => selected.includes(r.id));
  // 只用于显示：各单的金额后端已舍入到分，这里按分相加
  const pickedGain =
    picked.reduce((s, r) => s + Math.round(Number(r.gainCny) * 100), 0) / 100;
  const confirmPicked = () => {
    modal.confirm({
      title: `确认 ${picked.length} 张汇兑差异单？`,
      content: (
        <>
          计入汇兑损益合计 CNY <GainText value={pickedGain} bold />
          ，按各自的结汇日期归月，不影响订单毛利。
        </>
      ),
      okText: `确认 ${picked.length} 张`,
      cancelText: '取消',
      onOk: async () => {
        try {
          const n = await differenceApi.confirmBatch(picked.map((r) => r.id));
          message.success(`已确认 ${n} 张`);
          setSelected([]);
        } catch (e) {
          message.error(readBizError(e).message);
        }
        changed();
      },
    });
  };

  const sub = (t: React.ReactNode) => (
    <div style={{ fontSize: 12, color: palette.mute }}>{t}</div>
  );
  const columns: TableColumnsType<FxDifference> = [
    {
      title: '差异单号 · 日期',
      dataIndex: 'differenceNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.fxDifference(r.id)}>{v}</Link>
          </CopyText>
          {sub(r.differenceDate)}
        </div>
      ),
    },
    {
      title: '来源单号',
      dataIndex: 'settleNo',
      width: 140,
      render: (v: string, r) => (
        <SourceNos
          refs={[{ no: v, href: DOC_PATHS.fxSettlement(r.settlementId) }]}
        />
      ),
    },
    ...(bu.enabled
      ? [
          {
            title: '所属事业部',
            key: 'unit',
            width: 180,
            render: (_: unknown, r: FxDifference) => (
              <UnitPill info={bu} id={r.businessUnitId} />
            ),
          },
        ]
      : []),
    {
      title: '结汇金额',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <span className="num">{formatAmount(v, r.currencyCode)}</span>
      ),
    },
    {
      title: '实际入账 · 账面（CNY）',
      dataIndex: 'actualCny',
      width: 166,
      align: 'right',
      render: (v: number, r) => (
        <div className="num">
          {formatMoney(v)}
          {sub(formatMoney(r.bookCny))}
        </div>
      ),
    },
    {
      title: '汇兑损益（CNY）',
      dataIndex: 'gainCny',
      width: 130,
      align: 'right',
      render: (v: number) => <GainText value={v} bold />,
    },
    {
      title: '偏离',
      dataIndex: 'deviation',
      width: 100,
      align: 'right',
      render: (v: number, r) => (
        <div
          className="num"
          style={{ color: r.overLimit ? palette.redInk : palette.sub }}
        >
          {deviationText(v)}
          {r.overLimit && (
            <div
              style={{
                fontSize: 12,
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <TriangleAlert size={12} aria-hidden />
              偏离过大
            </div>
          )}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) => <DiffStatusPill status={v} />,
    },
    {
      title: '确认人 · 时间',
      dataIndex: 'confirmedByName',
      width: 150,
      render: (v: string | undefined, r) =>
        r.confirmedAt ? (
          <div>
            {v || '—'}
            {sub(dayjs(r.confirmedAt).format('YYYY-MM-DD HH:mm'))}
          </div>
        ) : (
          '—'
        ),
    },
    ...auditColumns<FxDifference>(),
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(0, '确认'),
      fixed: 'right',
      ...actionsColumnHidden(canConfirm),
      render: (_, r) => (
        <RowActions
          primarySlot="确认"
          primary={
            r.status === DIFF_PENDING && {
              key: 'confirm',
              label: '确认',
              onClick: () => setConfirming(r),
            }
          }
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('finance-fx-differences', columns, {
    hidden: [...(bu.enabled ? ['所属事业部'] : []), '确认人 · 时间'],
  });
  const filtered = hasFilter(filters);

  return (
    <>
      <Form form={form}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={reset}
          moreCount={filters.unit != null ? 1 : 0}
          more={
            bu.enabled && (
              <FilterField label="所属事业部">
                <Form.Item name="unit" noStyle>
                  <Select<number>
                    allowClear
                    placeholder="全部"
                    aria-label="所属事业部"
                    options={unitFilterOptions(bu, false)}
                  />
                </Form.Item>
              </FilterField>
            )
          }
        >
          <FilterField label="关键词" span={2} help={KEYWORD_HELP}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="差异单号、结汇单号、订单号"
                aria-label="关键词"
                onPressEnter={searchNow}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                options={DIFF_STATUS.map((s) => ({
                  value: s.value,
                  label: s.label,
                  count: counts?.[s.value],
                }))}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="结汇日期" span={2}>
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                style={{ width: '100%' }}
                aria-label="结汇日期"
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>
      <MainCard
        settings={columnsSet.settings}
        count={error || selected.length ? undefined : total}
        unit="张"
        loading={loading}
        left={
          selected.length > 0 && (
            <SelectionCount
              count={selected.length}
              unit="张"
              extra={
                <span style={{ color: palette.sub }}>
                  汇兑损益合计 CNY <GainText value={pickedGain} bold />
                </span>
              }
              onClear={() => setSelected([])}
            />
          )
        }
        right={
          selected.length > 0 && (
            <Button type="primary" onClick={confirmPicked}>
              确认 {selected.length} 张
            </Button>
          )
        }
        quick={
          <QuickFilters
            options={[{ value: 'over', label: '只看偏离过大' }]}
            value={filters.overLimit ? ['over'] : []}
            onChange={(v) => {
              setFilters((f) => ({ ...f, overLimit: v.length > 0 }));
              setPage(1);
            }}
          />
        }
      >
        <Table<FxDifference>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          rowSelection={
            canConfirm
              ? {
                  // 偏离过大的要单独确认并填原因，不能批量
                  ...selectionLabels<FxDifference>(
                    (r) => r.differenceNo,
                    (r) => ({
                      disabled: r.status !== DIFF_PENDING || r.overLimit,
                      title:
                        r.status === DIFF_PENDING && r.overLimit
                          ? '偏离过大，请单独确认'
                          : undefined,
                    }),
                  ),
                  selectedRowKeys: selected,
                  onChange: (keys) => setSelected(keys as number[]),
                }
              : undefined
          }
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              filtered,
              keyword: filters.keyword,
              onClear: reset,
              noun: '汇兑差异单',
              empty: {
                title: '还没有汇兑差异单',
                description: '登记结汇单时，入账与账面有差额就会生成',
              },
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
      <ConfirmDifferenceModal
        data={confirming}
        onClose={() => setConfirming(undefined)}
        onDone={changed}
      />
    </>
  );
};

export default DifferencesTab;
