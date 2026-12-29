import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Checkbox, Input, Select, Space, Table } from 'antd';
import dayjs from 'dayjs';
import { Banknote, Eye, Plus, Search, Undo2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import EllipsisText from '@/components/EllipsisText';
import { listEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  HelpTip,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { partyColumn, selectionLabels } from '@/components/TableColumns';
import { auditColumns } from '@/pages/purchase/components';
import { CURRENCIES } from '@/pages/quotation/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { BatchPayModal } from './BatchPayModal';
import { currencyTotals, groupPayables, MAX_BATCH_PAYABLES } from './batch';
import {
  DueTag,
  PayStatusPill,
  payeeTypeLabel,
  RefundModal,
  RegisterPaymentDrawer,
  STATUS_META,
} from './components';
import { PAY_METHOD, PayMethodTag } from './payMethod';
import {
  PAY_STATUS,
  PAYEE,
  type Payable,
  type PayableQuery,
  type PayableStats,
  payableApi,
  sourcePath,
} from './service';

// 金额不折行（audit UI-041）
const num: React.CSSProperties = {
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

interface Filters {
  keyword: string;
  payeeType?: number;
  payMethod?: number;
  status?: number;
  due?: string;
  currencyCode?: string;
  hasCredit: boolean;
  refundExpected: boolean;
  showClosed: boolean;
}

/** 帮助文字：help-texts.md「应付管理」 */
export const HELP = {
  page: '采购订单确认下单、运费账单确认后自动生成应付；付款按到期先后核销，多付的部分记为供应商欠款，可以抵扣下一笔或登记退款。\n快捷筛选里的金额是各币种按应付单汇率折合的人民币',
  list: '默认按更新时间倒序；按到期筛选时按到期日排序。已关闭且没有欠款的默认不显示',
} as const;

/** 到期类快捷筛选（原统计卡片，stat-cards.md：条件类 → 快捷筛选，按全部应付统计） */
const DUE_QUICK = ['MONTH', 'OVERDUE', 'SOON'];

/** 从其他单据跳转来时地址带 keyword（应付单号） */
const initial = (): Filters => ({
  keyword: new URLSearchParams(window.location.search).get('keyword') ?? '',
  hasCredit: false,
  refundExpected: false,
  showClosed: false,
  // 工作台「应付未付」跳进来：只列没付清的
  due:
    new URLSearchParams(window.location.search).get('due') === 'OPEN'
      ? 'OPEN'
      : undefined,
});

/** 「全部未付清」记在地址里，改掉后刷新、返回不会又变回来 */
const writeDue = (due?: string) => {
  const u = new URLSearchParams(window.location.search);
  if ((u.get('due') ?? undefined) === (due === 'OPEN' ? due : undefined))
    return;
  if (due === 'OPEN') u.set('due', due);
  else u.delete('due');
  const q = u.toString();
  history.replace(`${window.location.pathname}${q ? `?${q}` : ''}`);
};

/** 标记待退款的天数：当天为「今天」 */
export const refundDays = (at: string) => {
  const d = dayjs().startOf('day').diff(dayjs(at).startOf('day'), 'day');
  return d <= 0 ? '今天' : `${d} 天`;
};

/** 还能付款（可勾选批量付款）的应付：有未付且未付清、未关闭；工资表生成的在工资表里发放（openspec payroll） */
const payableOpen = (r: Payable) =>
  !r.paySheetId &&
  r.unpaidAmount > 0 &&
  (r.status === PAY_STATUS.UNPAID || r.status === PAY_STATUS.PARTIAL);

/** 财务管理 → 应付单：采购订单、运费账单确认后自动生成；付款按到期先后核销 */
const PayableManagement: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canRegister = !!access['finance:payment:register'];
  const [draft, setDraft] = useState<Filters>(initial);
  const [filters, setFilters] = useState<Filters>(initial);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Payable[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<PayableStats>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有…」（UI-139 C6） */
  const [error, setError] = useState<string>();
  const [payAnchor, setPayAnchor] = useState<number | 'pick'>();
  const [refund, setRefund] = useState<Payable>();
  const [picked, setPicked] = useState<Payable[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const q: PayableQuery = {
        page,
        pageSize,
        keyword: filters.keyword.trim() || undefined,
        payeeType: filters.payeeType,
        payMethod: filters.payMethod,
        status: filters.status,
        due: filters.due,
        currencyCode: filters.currencyCode,
        hasCredit: filters.hasCredit || undefined,
        refundExpected: filters.refundExpected || undefined,
        showClosed: filters.showClosed || undefined,
      };
      const [res, s] = await Promise.all([
        payableApi.page(q),
        payableApi.stats(),
      ]);
      if (!current()) return;
      setRows(res.records);
      // 已选的应付换成刚取到的最新数据，已付清、已关闭的剔除，已选合计与批量付款默认金额按最新未付（audit UI-076）
      setPicked((cur) =>
        cur.flatMap((p) => {
          const fresh = res.records.find((r) => r.id === p.id);
          if (!fresh) return [p];
          return payableOpen(fresh) ? [fresh] : [];
        }),
      );
      setTotal(res.total);
      setStats(s);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [filters, page, pageSize, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const openDetail = (id: number) => history.push(`/finance/payables/${id}`);

  const apply = (next: Partial<Filters>) => {
    const f = { ...draft, ...next };
    setDraft(f);
    setFilters(f);
    setPage(1);
    writeDue(f.due);
  };

  const quickValue = filters.hasCredit
    ? ['CREDIT']
    : filters.due && DUE_QUICK.includes(filters.due)
      ? [filters.due]
      : [];
  const onQuick = (v: string[]) => {
    // 四个条件互斥，取刚点的那个；再点一次取消
    const next = v.find((x) => !quickValue.includes(x));
    if (next === 'CREDIT') apply({ hasCredit: true, due: undefined });
    else if (next) apply({ due: next, hasCredit: false });
    else apply({ due: undefined, hasCredit: false });
  };
  /**
   * 快捷筛选的名称与数量（金额 · 张数），数量由 QuickFilters 统一画；金额为 0 时只写名称。
   * 金额是各币种按应付单汇率折合的人民币（后端 stats），写「折 CNY」，不写成像人民币原币的「CNY」（UI-139 第 7 批 C1）
   */
  const quickLabel = (name: string, amount?: number, n?: string) => ({
    label: name,
    count: amount
      ? `折 ${formatAmount(amount, 'CNY')}${n ? ` · ${n}` : ''}`
      : undefined,
  });

  const columns: TableColumnsType<Payable> = [
    {
      title: '应付单号',
      dataIndex: 'payableNo',
      width: 152,
      fixed: 'left',
      render: (v: string, r) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            onClick={() => openDetail(r.id)}
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    partyColumn<Payable>({
      title: '收款方',
      key: 'payee',
      minWidth: 160,
      render: (_, r) => (
        // 名称单行省略，下面一行类型用次要色文字（同客户列；标签 24 高会撑高行，D21）
        <div style={{ minWidth: 0 }}>
          <EllipsisText text={r.payeeName} style={{ fontWeight: 600 }} />
          <div
            style={{ fontSize: 12, lineHeight: '18px', color: palette.mute }}
          >
            {payeeTypeLabel(r.payeeType)}
          </div>
        </div>
      ),
    }),
    {
      title: '付款方式',
      dataIndex: 'payMethod',
      width: 80,
      render: (v?: number) => <PayMethodTag value={v} />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (v: number, r) => (
        <Space size={6}>
          <PayStatusPill status={v} />
          {r.settledByMigration && (
            <span style={{ fontSize: 12, color: palette.mute }}>历史迁移</span>
          )}
        </Space>
      ),
    },
    {
      title: '未付',
      dataIndex: 'unpaidAmount',
      width: 150,
      align: 'right',
      // 欠款（多付）并到未付下一行，不单占一列：来源单号默认显示后，1366 下有欠款的页也不横向滚动（UI-139 C11）。
      // 币种同第一行，欠款只写数字；「欠款」「待退款」各自不折行，列窄时在两项之间换行
      render: (v: number, r) => (
        <div>
          <b style={num}>{formatAmount(v, r.currencyCode)}</b>
          {r.creditAmount > 0 && (
            <div>
              <CellAlert>
                <span style={{ whiteSpace: 'nowrap' }}>
                  {/* 多付的部分是供应商欠我们的，单写「欠款」会被看成我们欠供应商（UI-143） */}
                  供应商欠 {formatMoney(r.creditAmount)}
                </span>
                {r.refundExpectedAt && (
                  <>
                    {' · '}
                    <span style={{ whiteSpace: 'nowrap' }}>
                      待退款 {refundDays(r.refundExpectedAt)}
                    </span>
                  </>
                )}
              </CellAlert>
            </div>
          )}
        </div>
      ),
    },
    {
      title: '下一期到期',
      key: 'due',
      width: 146,
      render: (_, r) => (
        <DueTag date={r.nextDueDate} state={r.dueState} days={r.dueDays} />
      ),
    },
    {
      title: '应付',
      dataIndex: 'amount',
      width: 120,
      align: 'right',
      render: (v: number, r) => (
        <span style={num}>{formatAmount(v, r.currencyCode)}</span>
      ),
    },
    {
      title: '已付',
      dataIndex: 'paidAmount',
      width: 120,
      align: 'right',
      render: (v: number, r) => (
        <span style={num}>{formatAmount(v, r.currencyCode)}</span>
      ),
    },
    { title: '币种', dataIndex: 'currencyCode', width: 64 },
    {
      title: '来源单号',
      key: 'source',
      width: 170,
      render: (_, r) => (
        <button
          type="button"
          className="zhul-link"
          onClick={() => history.push(sourcePath(r))}
        >
          {r.sourceNo}
        </button>
      ),
    },
    ...auditColumns<Payable>(),
    {
      title: '操作',
      key: 'op',
      // 查看、付款放行内，退款收进「更多」（ui-redesign S6）
      width: rowActionsWidth(3),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'view',
              label: '查看',
              icon: <Eye size={18} />,
              onClick: () => openDetail(r.id),
            },
            canRegister &&
              !r.paySheetId &&
              (r.status === PAY_STATUS.UNPAID ||
                r.status === PAY_STATUS.PARTIAL) && {
                key: 'pay',
                label: '付款',
                icon: <Banknote size={18} />,
                onClick: () => setPayAnchor(r.id),
              },
          ]}
          more={[
            canRegister &&
              r.creditAmount > 0 && {
                key: 'refund',
                label: '退款',
                icon: <Undo2 size={16} />,
              },
          ]}
          onMore={() => setRefund(r)}
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('finance-payables', columns, {
    // 来源单号默认显示（单据页规范优先于 D55，用户决定 3）；付款方式多为「未定」，收进「列」
    hidden: ['付款方式', '应付', '已付', '币种'],
  });

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          canRegister && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setPayAnchor('pick')}
            >
              登记付款
            </Button>
          )
        }
      />
      <FilterCard
        instant
        onSearch={() => apply({})}
        onReset={() => {
          const f = { ...initial(), keyword: '', due: undefined };
          setDraft(f);
          setFilters(f);
          setPage(1);
          writeDue(undefined);
        }}
        moreCount={
          [
            filters.due && !DUE_QUICK.includes(filters.due)
              ? filters.due
              : undefined,
            filters.currencyCode,
            filters.refundExpected || undefined,
            filters.showClosed || undefined,
          ].filter((v) => v != null).length
        }
        more={
          <>
            <FilterField label="到期">
              <Select
                allowClear
                placeholder="全部"
                aria-label="到期"
                value={draft.due}
                onChange={(v) => setDraft({ ...draft, due: v })}
                options={[
                  { value: 'OPEN', label: '全部未付清' },
                  { value: 'OVERDUE', label: '已逾期' },
                  { value: 'SOON', label: '7 天内到期' },
                  { value: 'MONTH', label: '本月到期' },
                  { value: 'WAITING', label: '待入库' },
                ]}
              />
            </FilterField>
            <FilterField label="币种">
              <Select
                allowClear
                placeholder="全部"
                aria-label="币种"
                value={draft.currencyCode}
                onChange={(v) => setDraft({ ...draft, currencyCode: v })}
                options={CURRENCIES.map((c) => ({ value: c, label: c }))}
              />
            </FilterField>
            <FilterField label="待退款">
              <Checkbox
                checked={draft.refundExpected}
                onChange={(e) =>
                  setDraft({ ...draft, refundExpected: e.target.checked })
                }
              >
                只看待退款
              </Checkbox>
            </FilterField>
            <FilterField label="已关闭">
              <Checkbox
                checked={draft.showClosed}
                onChange={(e) =>
                  setDraft({ ...draft, showClosed: e.target.checked })
                }
              >
                一并显示
              </Checkbox>
            </FilterField>
          </>
        }
      >
        <FilterField label="关键词" span={2}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="应付单号、收款方、来源单号"
            aria-label="关键词"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={() => apply({})}
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={draft.status}
            onChange={(v) => setDraft({ ...draft, status: v })}
            options={[
              PAY_STATUS.UNPAID,
              PAY_STATUS.PARTIAL,
              PAY_STATUS.PAID,
              PAY_STATUS.CLOSED,
            ].map((v) => ({
              value: v,
              label: STATUS_META[v].label,
              count: stats?.statusCounts?.[v],
            }))}
          />
        </FilterField>
        <FilterField label="收款方类型">
          <Select
            allowClear
            placeholder="全部"
            aria-label="收款方类型"
            value={draft.payeeType}
            onChange={(v) => setDraft({ ...draft, payeeType: v })}
            options={[
              { value: PAYEE.SUPPLIER, label: '供应商' },
              { value: PAYEE.SHOP, label: '线上店铺' },
              { value: PAYEE.FORWARDER, label: '货代' },
            ]}
          />
        </FilterField>
        <FilterField label="付款方式">
          <Select
            allowClear
            placeholder="全部"
            aria-label="付款方式"
            value={draft.payMethod}
            onChange={(v) => setDraft({ ...draft, payMethod: v })}
            options={[
              { value: PAY_METHOD.PUBLIC, label: '对公' },
              { value: PAY_METHOD.PRIVATE, label: '对私' },
              { value: PAY_METHOD.UNDECIDED, label: '未定' },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        // 结果数交给 MainCard：第一次加载中、取失败时不显示「共 0 条」（UI-139 harden）
        count={picked.length > 0 || error ? undefined : total}
        unit="张"
        loading={loading}
        left={
          picked.length > 0 ? (
            <>
              <b style={{ color: palette.link }}>
                已选 {picked.length} 张 · {groupPayables(picked).length}{' '}
                家收款方
              </b>
              <span>{currencyTotals(picked)}</span>
              {picked.length > MAX_BATCH_PAYABLES && (
                <span style={{ color: palette.orange }}>
                  一次最多 {MAX_BATCH_PAYABLES} 张
                </span>
              )}
            </>
          ) : (
            <HelpTip title={HELP.list} />
          )
        }
        right={
          picked.length > 0 && (
            <>
              <Button onClick={() => setPicked([])}>清空</Button>
              <Button
                type="primary"
                disabled={picked.length > MAX_BATCH_PAYABLES}
                onClick={() => setBatchOpen(true)}
              >
                批量付款
              </Button>
            </>
          )
        }
        quick={
          <QuickFilters
            options={[
              {
                value: 'MONTH',
                ...quickLabel(
                  '本月到期未付',
                  stats?.monthDue,
                  `${stats?.monthDueCount ?? 0} 张`,
                ),
              },
              {
                value: 'OVERDUE',
                ...quickLabel(
                  '已逾期未付',
                  stats?.overdue,
                  `${stats?.overdueCount ?? 0} 张`,
                ),
                // 与应收「已逾期」一致：有逾期时数量用错误色
                danger: (stats?.overdueCount ?? 0) > 0,
              },
              {
                value: 'SOON',
                ...quickLabel(
                  '7 天内到期',
                  stats?.soon,
                  `${stats?.soonCount ?? 0} 张`,
                ),
              },
              {
                value: 'CREDIT',
                ...quickLabel(
                  '供应商欠款',
                  stats?.credit,
                  stats?.refundExpectedCount
                    ? `${stats.refundExpectedCount} 笔待退款`
                    : undefined,
                ),
              },
            ]}
            value={quickValue}
            onChange={onQuick}
          />
        }
      >
        <Table<Payable>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              filtered: true,
              noun: '应付',
            }),
          }}
          rowSelection={
            canRegister
              ? {
                  selectedRowKeys: picked.map((r) => r.id),
                  preserveSelectedRowKeys: true,
                  ...selectionLabels(
                    (r: Payable) => r.payableNo,
                    (r: Payable) => ({ disabled: !payableOpen(r) }),
                  ),
                  onChange: (_, list) => setPicked(list.filter(Boolean)),
                }
              : undefined
          }
          scroll={{ x: tableScrollX(columnsSet.columns) }}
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
      <RegisterPaymentDrawer
        open={payAnchor !== undefined}
        anchorId={typeof payAnchor === 'number' ? payAnchor : undefined}
        onClose={() => setPayAnchor(undefined)}
        onDone={load}
      />
      <BatchPayModal
        open={batchOpen}
        rows={picked}
        onClose={() => setBatchOpen(false)}
        onDone={() => {
          setBatchOpen(false);
          setPicked([]);
          load();
        }}
      />
      <RefundModal
        payable={refund}
        onClose={() => setRefund(undefined)}
        onDone={load}
      />
    </div>
  );
};

export default PayableManagement;
