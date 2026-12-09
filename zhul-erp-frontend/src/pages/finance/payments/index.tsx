import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Button,
  Checkbox,
  DatePicker,
  Input,
  Popover,
  Select,
  Table,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { listEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { dateColumn, partyColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import {
  auditColumns,
  SupplierPicker,
  useSupplierName,
} from '@/pages/purchase/components';
import { CURRENCIES } from '@/pages/quotation/components';
import { readBizError } from '@/pages/sales/service';
import { DOC_PATHS } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { formatAmount, formatRate } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { RegisterPaymentDrawer } from '../payables/components';
import {
  METHOD,
  type Payment,
  type PaymentQuery,
  type PaymentStats,
  paymentApi,
} from '../payables/service';
import { PaymentMethodCell, PaymentStatusCell } from './cells';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

interface Filters {
  keyword: string;
  range: [Dayjs, Dayjs] | null;
  method?: number;
  advanceUser: string;
  currencyCode?: string;
  kind?: number;
  showVoid: boolean;
  /** 收款方为该供应商 */
  supplierId?: number;
}

/** 帮助文字：help-texts.md「付款管理」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '公司对公、私对私由财务登记，员工垫付由付款的员工本人登记（进入待报销）；供应商退款也在这里。登记错了由登记人或财务在详情里作废，应付随之恢复',
  reimburse: '不计入付款合计',
  month: '没选付款日期时，汇总各项都按本月统计',
} as const;

const initial = (): Filters => ({
  keyword: '',
  // 默认最近 3 个月，清空日期看全部
  range: recentRange(),
  advanceUser: '',
  showVoid: false,
});

/** 财务管理 → 付款单：公司对公与员工垫付的付款、供应商退款；登记人或财务可以作废 */
const PaymentRecords: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  // 付款从应付单核销：这里打开与应付管理同一个「登记付款」抽屉（先选收款方，再分配到应付单），不另造流程（UI-139）
  const canRegister = !!access['finance:payment:register'];
  const [registering, setRegistering] = useState(false);
  // 从供应商详情「在列表中打开」带供应商来：按供应商看全部日期（与详情页签的张数一致），重置回默认视图
  const url = useUrlFilter();
  const [start] = useState<Filters>(() =>
    url.supplierId
      ? { ...initial(), range: null, supplierId: url.supplierId }
      : initial(),
  );
  useSupplierName(url.supplierId);
  const [draft, setDraft] = useState<Filters>(start);
  const [filters, setFilters] = useState<Filters>(start);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<PaymentStats>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试，不只弹提示后显示「没有…」（UI-139 C6） */
  const [error, setError] = useState<string>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q: Omit<PaymentQuery, 'page' | 'pageSize'> = {
      keyword: filters.keyword.trim() || undefined,
      dateFrom: filters.range?.[0].format('YYYY-MM-DD'),
      dateTo: filters.range?.[1].format('YYYY-MM-DD'),
      method: filters.method,
      advanceUser: filters.advanceUser.trim() || undefined,
      currencyCode: filters.currencyCode,
      kind: filters.kind,
      showVoid: filters.showVoid || undefined,
      supplierId: filters.supplierId,
    };
    try {
      const [res, s] = await Promise.all([
        paymentApi.page({ ...q, page, pageSize }),
        paymentApi.stats(q),
      ]);
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setStats(s);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      // 汇总按当前条件算：取失败时不留上一次条件的数（UI-139 harden）
      setStats(undefined);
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

  const apply = (next: Partial<Filters>) => {
    const f = { ...draft, ...next };
    setDraft(f);
    setFilters(f);
    setPage(1);
  };

  const columns: TableColumnsType<Payment> = [
    {
      title: '付款单号',
      dataIndex: 'paymentNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            style={{
              whiteSpace: 'nowrap',
              textDecoration: r.voided ? 'line-through' : undefined,
            }}
            onClick={() => history.push(DOC_PATHS.payment(r.id))}
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    // 收款方吃剩余宽度：名称、账户各一行，放不下时省略、悬停看全文（UI-139 C10）
    partyColumn<Payment>({
      title: '收款方',
      key: 'payee',
      minWidth: 160,
      render: (_, r) => (
        <div style={{ minWidth: 0 }}>
          <EllipsisText text={r.payeeName} />
          {r.payeeAccount && (
            <EllipsisText
              text={r.payeeAccount}
              style={{ fontSize: 12, color: palette.mute }}
            />
          )}
        </div>
      ),
    }),
    {
      title: '状态',
      key: 'status',
      width: 140,
      render: (_, r) => <PaymentStatusCell row={r} />,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number, r) => (
        <span style={num}>
          {formatAmount(v, r.currencyCode)}
          {r.creditUsed > 0 && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              另抵扣 {formatAmount(r.creditUsed, r.currencyCode)}
            </div>
          )}
        </span>
      ),
    },
    {
      title: '实付人民币',
      dataIndex: 'amountCny',
      width: 130,
      align: 'right',
      // 人民币付款的实付人民币就是金额，写「—」不再重复（UI-139 C14）；外币付款下面一行写汇率（6 位）
      render: (v: number, r) =>
        r.currencyCode === 'CNY' ? (
          <span style={{ color: palette.mute }} title="人民币付款，同金额">
            —
          </span>
        ) : (
          <span style={num}>
            {formatAmount(v, 'CNY')}
            <div style={{ fontSize: 12, color: palette.mute }}>
              汇率 {formatRate(r.actualRate)}
            </div>
          </span>
        ),
    },
    dateColumn<Payment>({ title: '付款日期', dataIndex: 'payDate' }),
    {
      title: '核销的应付单',
      key: 'alloc',
      width: 300,
      // 多张时只显示第一张，第二行「等 N 张」悬停列出全部（与来源单号同一写法），行高不随张数增长（D21）
      render: (_, r) => {
        const line = (a: (typeof r.allocations)[number]) => (
          <div
            key={`${a.payableId}-${a.fromCredit}-${a.creditPayableNo ?? ''}`}
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <Link
              to={DOC_PATHS.payable(a.payableId)}
              className="zhul-link zhul-link-doc"
            >
              {a.payableNo}
            </Link>{' '}
            <span style={{ color: palette.mute }}>{a.sourceNo}</span>{' '}
            {formatAmount(a.amount, r.currencyCode)}
            {a.fromCredit === 1 && (
              <span style={{ color: palette.orange }}> 抵扣</span>
            )}
          </div>
        );
        const [first, ...rest] = r.allocations;
        if (!first) return <span style={{ color: palette.mute }}>—</span>;
        return (
          <div style={{ fontSize: 12 }}>
            {line(first)}
            {rest.length > 0 && (
              <Popover
                title={`核销的应付单（${r.allocations.length}）`}
                content={
                  <div
                    style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                  >
                    {r.allocations.map(line)}
                  </div>
                }
              >
                <span style={{ color: palette.sub, cursor: 'default' }}>
                  等 {r.allocations.length} 张
                </span>
              </Popover>
            )}
          </div>
        );
      },
    },
    {
      title: '类型',
      dataIndex: 'kind',
      width: 110,
      // 类型是属性：属性色，不用状态色，同列不重复（D75）
      render: (v: number) =>
        v === 2 ? (
          <Pill tone="purple">退款</Pill>
        ) : v === 3 ? (
          <Pill tone="magenta">报销付款</Pill>
        ) : (
          <Pill tone="blue">付款</Pill>
        ),
    },
    {
      title: '付款方式',
      key: 'method',
      width: 110,
      render: (_, r) => <PaymentMethodCell row={r} />,
    },
    {
      title: '账户 / 垫付人',
      key: 'who',
      width: 220,
      ellipsis: true,
      render: (_, r) =>
        (r.method === METHOD.ADVANCE && r.kind === 1
          ? r.advanceUser
          : r.method === METHOD.PRIVATE
            ? r.payerAccount
            : r.accountName) || '—',
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={[
            ...new Set(r.allocations.map((a) => a.sourceNo).filter(Boolean)),
          ].map((no) => ({ no }))}
        />
      ),
    },
    ...auditColumns<Payment>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('finance-payments', columns, {
    // 来源单号默认显示（单据页规范优先于 D55，用户决定 3）
    hidden: ['核销的应付单', '类型', '付款方式', '账户 / 垫付人'],
  });

  return (
    <div>
      {/* 列表指标只走 PageHeader 的 summary（UI-139 C15）；按当前搜索条件统计 */}
      <PageHeader
        help={HELP.page}
        extra={
          canRegister && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setRegistering(true)}
            >
              登记付款
            </Button>
          )
        }
        // 汇总按算式排（UI-139 第 7 批 C1）：公司对公 + 员工垫付 + 私对私 = 付款合计（后端按付款方式分三类相加，三类合起来就是合计）；
        // 报销付款不计入合计，作参考数放在右边、竖线隔开
        summary={[
          {
            key: 'company',
            label: '公司对公',
            value: stats?.company,
            currency: 'CNY',
          },
          {
            key: 'advance',
            op: '+',
            label: '员工垫付',
            value: stats?.advance,
            currency: 'CNY',
          },
          {
            key: 'personal',
            op: '+',
            label: '私对私',
            value: stats?.personal,
            currency: 'CNY',
          },
          {
            key: 'total',
            op: '=',
            // 没选日期（清空日期、从供应商详情带供应商来）时后端按本月统计，列表却是全部日期，名称写明（同费用管理「本月费用」）
            label: filters.range ? '付款合计' : '本月付款合计',
            help: filters.range ? undefined : HELP.month,
            value: stats?.total,
            currency: 'CNY',
          },
          {
            key: 'reimburse',
            label: '报销付款',
            help: HELP.reimburse,
            value: stats?.reimburse,
            currency: 'CNY',
          },
        ]}
      />
      <FilterCard
        instant
        onSearch={() => apply({})}
        onReset={() => {
          const f = initial();
          setDraft(f);
          setFilters(f);
          setPage(1);
        }}
        moreCount={
          [
            filters.advanceUser.trim() || undefined,
            filters.kind,
            filters.currencyCode,
            filters.showVoid || undefined,
            filters.supplierId,
          ].filter((v) => v != null).length
        }
        more={
          <>
            <FilterField label="供应商">
              <SupplierPicker
                aria-label="供应商"
                placeholder="全部"
                value={draft.supplierId}
                onChange={(id) => setDraft({ ...draft, supplierId: id })}
              />
            </FilterField>
            <FilterField label="垫付人账号">
              <Input
                allowClear
                placeholder="账号"
                aria-label="垫付人账号"
                value={draft.advanceUser}
                onChange={(e) =>
                  setDraft({ ...draft, advanceUser: e.target.value })
                }
                onPressEnter={() => apply({})}
              />
            </FilterField>
            <FilterField label="类型">
              <Select
                allowClear
                placeholder="全部"
                aria-label="类型"
                value={draft.kind}
                onChange={(v) => setDraft({ ...draft, kind: v })}
                options={[
                  { value: 1, label: '付款' },
                  { value: 2, label: '退款' },
                  { value: 3, label: '报销付款' },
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
            <FilterField label="已作废">
              <Checkbox
                checked={draft.showVoid}
                onChange={(e) =>
                  setDraft({ ...draft, showVoid: e.target.checked })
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
            placeholder="付款单号、收款方"
            aria-label="关键词"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={() => apply({})}
          />
        </FilterField>
        <FilterField label="付款日期" span={2}>
          <DatePicker.RangePicker
            style={{ width: '100%' }}
            aria-label="付款日期"
            value={draft.range}
            onChange={(v) =>
              setDraft({
                ...draft,
                range: v?.[0] && v[1] ? [v[0], v[1]] : null,
              })
            }
          />
        </FilterField>
        <FilterField label="付款方式">
          <Select
            allowClear
            placeholder="全部"
            aria-label="付款方式"
            value={draft.method}
            onChange={(v) => setDraft({ ...draft, method: v })}
            options={[
              { value: METHOD.COMPANY, label: '公司对公' },
              { value: METHOD.ADVANCE, label: '员工垫付' },
              { value: METHOD.PRIVATE, label: '私对私' },
              { value: METHOD.DEDUCT, label: '账户扣款' },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<Payment>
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
              noun: '付款单',
            }),
          }}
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
        open={registering}
        onClose={() => setRegistering(false)}
        onDone={load}
      />
    </div>
  );
};

export default PaymentRecords;
