import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, DatePicker, Select, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Eye, Settings2, Wallet } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { listEmpty } from '@/components/EmptyState';
import { KeywordInput } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { liveRequests, useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { PiecesTable, PriceModal, SettleModal } from './components';
import {
  type PtDaily,
  type PtPending,
  type PtSettlement,
  ptApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const md = (d?: string) => (d ? d.slice(5) : '');
type Range = [Dayjs, Dayjs] | null;
const fmt = (r: Range, i: 0 | 1) => r?.[i].format('YYYY-MM-DD');

/**
 * 财务管理 → 兼职结算（openspec part-time-sourcing-settlement，原型 J1–J6）：
 * 待结算按人一行、可展开看每一件；每日看各人每天的件数；结算单按单据页统一规范。
 */
const PartTimeSettlements: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canSettle = !!access['finance:part-time:settle'];
  const [tab, setTab] = useState('pending');
  const [price, setPrice] = useState<number>();
  const [pricing, setPricing] = useState(false);
  const [settling, setSettling] = useState<PtPending>();

  // ---------------------------------------------------------------- 待结算
  const [pending, setPending] = useState<PtPending[]>();
  /** 待结算取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有待结算的计件」（UI-139 harden） */
  const [pendingError, setPendingError] = useState<string>();
  /** 全部人的待结算（页头汇总用）：还没取到时为 undefined，汇总显示「—」，不先显示 0 件 */
  const [all, setAll] = useState<PtPending[]>();
  const [pDraft, setPDraft] = useState<{ user?: number; range: Range }>({
    range: null,
  });
  const [pQuery, setPQuery] = useState<{ user?: number; range: Range }>({
    range: null,
  });
  const latestPending = useLatestRequest();
  const loadPending = useCallback(async () => {
    const current = latestPending();
    setPendingError(undefined);
    try {
      const [list, everyone, p] = await Promise.all([
        ptApi.pending({
          userId: pQuery.user,
          from: fmt(pQuery.range, 0),
          to: fmt(pQuery.range, 1),
        }),
        ptApi.pending(),
        ptApi.price(),
      ]);
      if (!current()) return;
      setPending(list);
      setAll(everyone);
      setPrice(p.price);
    } catch (e) {
      if (!current()) return;
      setPending([]);
      setPendingError(readBizError(e).message);
    }
  }, [pQuery, latestPending]);
  useEffect(() => {
    loadPending();
  }, [loadPending]);
  useOnReactivate(loadPending);
  /** 重试时先回到加载中（骨架行），不在请求回来前闪「没有待结算的计件」 */
  const retryPending = () => {
    setPending(undefined);
    loadPending();
  };

  // 取失败时汇总显示「—」，不留上一次的数；all 仍留给兼职下拉（UI-139 harden）
  const summary = pendingError ? undefined : all;
  const totalCount = summary?.reduce((s, p) => s + p.pieceCount, 0);
  const totalAmount = summary?.reduce((s, p) => s + Number(p.amount), 0);
  const people = useMemo(
    () => (all ?? []).map((p) => ({ value: p.userId, label: p.userName })),
    [all],
  );

  const pendingColumns: TableColumnsType<PtPending> = [
    {
      title: '兼职',
      dataIndex: 'userName',
      width: 180,
      fixed: 'left',
      render: (v: string) => <b style={{ color: palette.ink }}>{v}</b>,
    },
    {
      title: '件数',
      dataIndex: 'pieceCount',
      width: 90,
      align: 'right',
      render: (v: number) => <span style={num}>{v}</span>,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 140,
      align: 'right',
      render: (v: number) => <span style={num}>{formatAmount(v, 'CNY')}</span>,
    },
    {
      title: '审核通过日期',
      key: 'range',
      width: 180,
      render: (_, r) => (
        <span style={num}>
          {md(r.firstDate)} ～ {md(r.lastDate)}
        </span>
      ),
    },
    {
      title: '上次结算',
      key: 'last',
      width: 220,
      render: (_, r) =>
        r.lastSettlementId ? (
          <div>
            <Link
              className="zhul-link zhul-link-doc"
              to={`/finance/part-time-settlements/${r.lastSettlementId}`}
            >
              {r.lastSettleNo}
            </Link>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {md(r.lastPayDate)} · {formatAmount(r.lastAmount ?? 0, 'CNY')}
            </div>
          </div>
        ) : (
          <span style={{ color: palette.mute }}>还没有结算过</span>
        ),
    },
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            canSettle && {
              key: 'settle',
              label: '结算',
              icon: <Wallet size={18} />,
              onClick: () => setSettling(r),
            },
          ]}
        />
      ),
    },
  ];

  // ---------------------------------------------------------------- 每日
  const week = (): Range => [dayjs().subtract(6, 'day'), dayjs()];
  const [dDraft, setDDraft] = useState<{ user?: number; range: Range }>({
    range: week(),
  });
  const [dQuery, setDQuery] = useState<{ user?: number; range: Range }>({
    range: week(),
  });
  const [daily, setDaily] = useState<PtDaily>();
  /** 每日取失败的原因：表格里显示原因加重试；原来只弹提示，第一次就失败时骨架行一直转（UI-139 harden） */
  const [dailyError, setDailyError] = useState<string>();
  useEffect(() => {
    if (tab !== 'daily') return undefined;
    const { live, cancel } = liveRequests();
    setDailyError(undefined);
    live(
      ptApi.daily({
        userId: dQuery.user,
        from: fmt(dQuery.range, 0),
        to: fmt(dQuery.range, 1),
      }),
    )
      .then(setDaily)
      .catch((e) => {
        setDaily(undefined);
        setDailyError(readBizError(e).message);
      });
    return cancel;
  }, [tab, dQuery]);
  type DailyRow = PtDaily['rows'][number];
  const cellView = (c?: { count: number; amount: number }) =>
    c ? (
      <div style={num}>
        <div style={{ color: palette.ink }}>{c.count} 件</div>
        <div style={{ fontSize: 12, color: palette.mute }}>
          {formatAmount(c.amount, 'CNY')}
        </div>
      </div>
    ) : (
      <span style={{ color: palette.faint }}>—</span>
    );
  const dailyColumns: TableColumnsType<DailyRow> = [
    {
      title: '日期',
      dataIndex: 'date',
      width: 140,
      fixed: 'left',
      render: (v: string) => (
        <span style={num}>
          {md(v)} 周{'日一二三四五六'.charAt(dayjs(v).day())}
        </span>
      ),
    },
    ...(daily?.people ?? []).map((p) => ({
      title: p.userName,
      key: `u${p.userId}`,
      width: 150,
      align: 'right' as const,
      render: (_: unknown, r: DailyRow) => cellView(r.cells[p.userId]),
    })),
    {
      title: '合计',
      key: 'total',
      width: 150,
      align: 'right',
      render: (_, r) => cellView(r.total),
    },
  ];

  // ---------------------------------------------------------------- 结算单
  const [sDraft, setSDraft] = useState<{
    keyword?: string;
    status?: number;
    range: Range;
  }>({ range: null });
  const [sQuery, setSQuery] = useState(sDraft);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<PtSettlement[]>([]);
  const [total, setTotal] = useState(0);
  // 初值 true：第一次查询回来前不显示「共 0 条」和空表（UI-139 C7）
  const [loading, setLoading] = useState(true);
  /** 结算单列表取失败的原因：表格里显示原因加重试（UI-139 C6） */
  const [error, setError] = useState<string>();
  const latestSettlements = useLatestRequest();
  const loadSettlements = useCallback(async () => {
    const current = latestSettlements();
    setLoading(true);
    setError(undefined);
    try {
      const r = await ptApi.page({
        keyword: sQuery.keyword?.trim() || undefined,
        status: sQuery.status,
        payFrom: fmt(sQuery.range, 0),
        payTo: fmt(sQuery.range, 1),
        page,
        pageSize,
      });
      if (!current()) return;
      setRows(r.records);
      setTotal(r.total);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [sQuery, page, pageSize, latestSettlements]);
  useEffect(() => {
    if (tab === 'settlements') loadSettlements();
  }, [tab, loadSettlements]);

  const open = (id: number) =>
    history.push(`/finance/part-time-settlements/${id}`);
  const settlementColumns: TableColumnsType<PtSettlement> = [
    {
      title: '单号 · 付款日期',
      key: 'no',
      width: 170,
      fixed: 'left',
      render: (_, r) => (
        <div>
          <Link
            className="zhul-link zhul-link-doc"
            to={`/finance/part-time-settlements/${r.id}`}
          >
            {r.settleNo}
          </Link>
          <div style={{ ...num, fontSize: 12, color: palette.mute }}>
            {r.payDate}
          </div>
        </div>
      ),
    },
    { title: '兼职', dataIndex: 'userName', width: 120 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: number) =>
        v === 2 ? (
          <Pill tone="mute">已作废</Pill>
        ) : (
          <Pill tone="green">有效</Pill>
        ),
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <span
          style={{
            ...num,
            color: r.status === 2 ? palette.faint : undefined,
          }}
        >
          {formatAmount(v, 'CNY')}
        </span>
      ),
    },
    {
      title: '件数 · 结算期间',
      key: 'period',
      width: 160,
      render: (_, r) => (
        <div style={num}>
          <div>{r.pieceCount} 件</div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {md(r.periodFrom)} ～ {md(r.periodTo)}
          </div>
        </div>
      ),
    },
    {
      title: '生成的费用单',
      key: 'expense',
      width: 160,
      render: (_, r) =>
        r.expenseId ? (
          <div>
            <Link
              className="zhul-link zhul-link-doc"
              to={`/finance/expenses/${r.expenseId}`}
            >
              {r.expenseNo}
            </Link>
            <div style={{ fontSize: 12, color: palette.mute }}>
              人员工资{r.status === 2 ? ' · 已作废' : ''}
            </div>
          </div>
        ) : (
          '—'
        ),
    },
    ...auditColumns<PtSettlement>(),
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'view',
              label: '查看',
              icon: <Eye size={18} />,
              onClick: () => open(r.id),
            },
          ]}
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('finance-part-time', settlementColumns);

  const personSelect = (
    value: number | undefined,
    onChange: (v?: number) => void,
  ) => (
    <Select
      allowClear
      placeholder="全部"
      aria-label="兼职"
      value={value}
      onChange={onChange}
      options={people}
    />
  );
  const rangePicker = (
    value: Range,
    onChange: (v: Range) => void,
    label: string,
  ) => (
    <DatePicker.RangePicker
      style={{ width: '100%' }}
      aria-label={label}
      value={value}
      onChange={(v) => onChange(v?.[0] && v[1] ? [v[0], v[1]] : null)}
    />
  );

  return (
    <div>
      <PageHeader
        summary={[
          {
            key: 'count',
            label: '待结算',
            value: totalCount === undefined ? undefined : `${totalCount} 件`,
          },
          { key: 'amount', label: '金额', value: totalAmount, currency: 'CNY' },
        ]}
        extra={
          canSettle && (
            <Button
              icon={<Settings2 size="1em" />}
              onClick={() => setPricing(true)}
            >
              计件单价 {price != null ? formatAmount(price, 'CNY') : ''}
            </Button>
          )
        }
      />
      <ViewTabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'pending',
            label: '待结算',
            count: all?.length,
            children: (
              <>
                <FilterCard
                  onSearch={() => setPQuery(pDraft)}
                  onReset={() => {
                    setPDraft({ range: null });
                    setPQuery({ range: null });
                  }}
                >
                  <FilterField label="兼职">
                    {personSelect(pDraft.user, (v) =>
                      setPDraft({ ...pDraft, user: v }),
                    )}
                  </FilterField>
                  <FilterField label="审核通过日期" span={2}>
                    {rangePicker(
                      pDraft.range,
                      (v) => setPDraft({ ...pDraft, range: v }),
                      '审核通过日期',
                    )}
                  </FilterField>
                </FilterCard>
                <MainCard
                  count={pendingError ? undefined : pending?.length}
                  unit="人"
                  loading={!pending}
                >
                  <Table<PtPending>
                    rowKey="userId"
                    loading={!pending}
                    columns={pendingColumns}
                    dataSource={pending ?? []}
                    pagination={false}
                    scroll={{ x: tableScrollX(pendingColumns) }}
                    locale={{
                      emptyText: listEmpty({
                        loading: !pending,
                        error: pendingError,
                        onRetry: retryPending,
                        empty: { title: '没有待结算的计件' },
                      }),
                    }}
                    expandable={{
                      expandedRowRender: (r) => (
                        <PiecesTable
                          userId={r.userId}
                          from={fmt(pQuery.range, 0)}
                          to={fmt(pQuery.range, 1)}
                        />
                      ),
                    }}
                  />
                </MainCard>
              </>
            ),
          },
          {
            key: 'daily',
            label: '每日',
            children: (
              <>
                <FilterCard
                  onSearch={() => setDQuery(dDraft)}
                  onReset={() => {
                    setDDraft({ range: week() });
                    setDQuery({ range: week() });
                  }}
                >
                  <FilterField label="兼职">
                    {personSelect(dDraft.user, (v) =>
                      setDDraft({ ...dDraft, user: v }),
                    )}
                  </FilterField>
                  <FilterField label="审核通过日期" span={2}>
                    {rangePicker(
                      dDraft.range,
                      (v) => setDDraft({ ...dDraft, range: v }),
                      '审核通过日期',
                    )}
                  </FilterField>
                </FilterCard>
                <MainCard
                  // 结果数交给 MainCard（按天汇总，单位「天」），合计件数和金额跟在后面（UI-139 C15）
                  count={daily?.rows.length}
                  unit="天"
                  left={
                    daily && (
                      <span
                        style={{ ...num, fontSize: 13, color: palette.mute }}
                      >
                        合计 {daily.total.count} 件 ·{' '}
                        {formatAmount(daily.total.amount, 'CNY')}
                      </span>
                    )
                  }
                >
                  <Table<DailyRow>
                    rowKey="date"
                    loading={!daily && !dailyError}
                    columns={dailyColumns}
                    dataSource={daily?.rows ?? []}
                    pagination={false}
                    scroll={{ x: tableScrollX(dailyColumns) }}
                    locale={{
                      emptyText: listEmpty({
                        loading: !daily && !dailyError,
                        error: dailyError,
                        // 换一个同样的条件对象，重新触发取数
                        onRetry: () => setDQuery((q) => ({ ...q })),
                        empty: { title: '这段时间没有计件' },
                      }),
                    }}
                    summary={() =>
                      daily && daily.rows.length > 0 ? (
                        <Table.Summary.Row>
                          <Table.Summary.Cell index={0}>
                            <b>合计</b>
                          </Table.Summary.Cell>
                          {daily.people.map((p, i) => (
                            <Table.Summary.Cell
                              key={p.userId}
                              index={i + 1}
                              align="right"
                            >
                              <b style={num}>
                                {daily.totals[p.userId]?.count ?? 0} 件 ·{' '}
                                {formatAmount(
                                  daily.totals[p.userId]?.amount ?? 0,
                                  'CNY',
                                )}
                              </b>
                            </Table.Summary.Cell>
                          ))}
                          <Table.Summary.Cell
                            index={daily.people.length + 1}
                            align="right"
                          >
                            <b style={num}>
                              {daily.total.count} 件 ·{' '}
                              {formatAmount(daily.total.amount, 'CNY')}
                            </b>
                          </Table.Summary.Cell>
                        </Table.Summary.Row>
                      ) : null
                    }
                  />
                </MainCard>
              </>
            ),
          },
          {
            key: 'settlements',
            label: '结算单',
            children: (
              <>
                <FilterCard
                  onSearch={() => {
                    setSQuery(sDraft);
                    setPage(1);
                  }}
                  onReset={() => {
                    setSDraft({ range: null });
                    setSQuery({ range: null });
                    setPage(1);
                  }}
                >
                  <FilterField label="关键词" span={2}>
                    <KeywordInput
                      placeholder="单号、兼职姓名"
                      value={sDraft.keyword}
                      onChange={(e) =>
                        setSDraft({ ...sDraft, keyword: e.target.value })
                      }
                      onPressEnter={() => {
                        setSQuery(sDraft);
                        setPage(1);
                      }}
                    />
                  </FilterField>
                  <FilterField label="状态">
                    <Select
                      allowClear
                      placeholder="全部"
                      aria-label="状态"
                      value={sDraft.status}
                      onChange={(v) => setSDraft({ ...sDraft, status: v })}
                      options={[
                        { value: 1, label: '有效' },
                        { value: 2, label: '已作废' },
                      ]}
                    />
                  </FilterField>
                  <FilterField label="付款日期" span={2}>
                    {rangePicker(
                      sDraft.range,
                      (v) => setSDraft({ ...sDraft, range: v }),
                      '付款日期',
                    )}
                  </FilterField>
                </FilterCard>
                <MainCard
                  settings={columnsSet.settings}
                  count={error ? undefined : total}
                  unit="张"
                  loading={loading}
                >
                  <Table<PtSettlement>
                    rowKey="id"
                    loading={loading}
                    columns={columnsSet.columns}
                    dataSource={rows}
                    scroll={{ x: tableScrollX(columnsSet.columns) }}
                    locale={{
                      emptyText: listEmpty({
                        loading,
                        error,
                        onRetry: loadSettlements,
                        filtered: true,
                        noun: '结算单',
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
              </>
            ),
          },
        ]}
      />
      <PriceModal
        open={pricing}
        price={price}
        onClose={() => setPricing(false)}
        onDone={(p) => {
          setPrice(p);
          setPricing(false);
        }}
      />
      <SettleModal
        person={settling}
        onClose={() => setSettling(undefined)}
        onDone={(s) => {
          setSettling(undefined);
          loadPending();
          message.success(`已生成 ${s.settleNo} 和费用单 ${s.expenseNo ?? ''}`);
        }}
      />
    </div>
  );
};

export default PartTimeSettlements;
