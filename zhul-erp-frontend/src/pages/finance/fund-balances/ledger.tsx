import { Link, useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Segmented,
  Select,
  Skeleton,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { CircleX, Download, Scale } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { listEmpty } from '@/components/EmptyState';
import FundCategoryIcon from '@/components/FundCategoryIcon';
import { Panel } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { dateColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { ReasonModal } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { SUB_ROW } from '@/theme/selection';
import { unitFilterOptions, useBusinessUnits } from '@/utils/businessUnit';
import { formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { ReconcileModal } from './dialogs';
import {
  type FundLedger,
  type FundReconcile,
  type FundTxn,
  fundApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const PAGE_SIZE = 50;

/** 类型标签：按单据类型取色，同一类型全站同色 */
export const TYPE_TONE: Record<
  string,
  React.ComponentProps<typeof Pill>['tone']
> = {
  SK: 'green',
  TK: 'red',
  PY: 'orange',
  JH: 'cyan',
  ZZ: 'blue',
  DZ: 'orange',
};

/** 单据号链接到单据详情；对账没有单据页 */
const DOC_PATH: Record<string, string> = {
  SK: '/finance/receipts',
  PY: '/finance/payments',
  TK: '/finance/refunds',
  JH: '/finance/fx-settlements',
  ZZ: '/finance/fund-transfers',
};

const TABS = [
  { value: '', label: '全部' },
  { value: 'SK', label: '收款' },
  { value: 'TK', label: '退款' },
  { value: 'PY', label: '付款' },
  { value: 'JH', label: '结汇' },
  { value: 'ZZ', label: '转账' },
  { value: 'DZ', label: '对账调整' },
];

type Row = FundTxn & { opening?: boolean };

/** 按方向拆成收入、支出、调整三列：支出写正数，冲销写负数 */
const split = (r: FundTxn) => ({
  in: r.direction === 1 ? r.amount : undefined,
  out: r.direction === 2 ? -r.amount : undefined,
  adjust: r.direction === 3 ? r.amount : undefined,
});

/** 导出当前条件下的全部流水（CSV，Excel 可直接打开） */
const exportCsv = (l: FundLedger, rows: FundTxn[]) => {
  const cell = (v: unknown) => {
    const t = v == null ? '' : String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [
    ['日期', '类型', '单号', '对方 / 说明', '收入', '支出', '调整', '余额'],
    [l.dateFrom, '期初', '', '', '', '', '', l.opening],
    ...[...rows]
      .reverse()
      .map((r) => [
        r.txnDate,
        r.txnTypeName,
        r.sourceNo ?? '',
        [r.counterparty, r.note].filter(Boolean).join(' · '),
        split(r).in ?? '',
        split(r).out ?? '',
        split(r).adjust ?? '',
        r.balance,
      ]),
  ];
  const csv = `﻿${lines.map((x) => x.map(cell).join(',')).join('\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${l.label}-${l.currencyCode}-${l.dateFrom}~${l.dateTo}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

/** 账户流水（原型 B2）：期初 + 收入 − 支出 ± 调整 = 期末，明细按日期倒序带余额 */
const FundLedgerPage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canReconcile = !!access['finance:fund:reconcile'];
  const [params] = useSearchParams();
  const accountId = Number(params.get('accountId'));
  const currency = params.get('currency') ?? '';
  const [bu] = useBusinessUnits();
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [type, setType] = useState('');
  const [unit, setUnit] = useState<number>();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FundLedger>();
  const [account, setAccount] = useState<BankOption>();
  const [reconciles, setReconciles] = useState<FundReconcile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [voiding, setVoiding] = useState<FundReconcile>();
  const [exporting, setExporting] = useState(false);
  const shortName = account?.alias || account?.bankName || data?.label;
  usePageTitle(
    data ? `${shortName} · ${currency}` : undefined,
    data ? `${shortName} · ${currency}` : undefined,
  );

  const query = useCallback(
    (p: number, size = PAGE_SIZE) =>
      fundApi.ledger({
        accountId,
        currencyCode: currency,
        dateFrom: range?.[0].format('YYYY-MM-DD'),
        dateTo: range?.[1].format('YYYY-MM-DD'),
        sourceType: type || undefined,
        businessUnitId: unit,
        page: p,
        pageSize: size,
      }),
    [accountId, currency, range, type, unit],
  );

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const [l, r] = await Promise.all([
        query(page),
        fundApi.reconciles(accountId, currency).catch(() => []),
      ]);
      if (!current()) return;
      setData(l);
      setReconciles(r);
      if (!range && l.dateFrom && l.dateTo)
        setRange([dayjs(l.dateFrom), dayjs(l.dateTo)]);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [query, page, accountId, currency, range, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);
  useEffect(() => {
    bankOptionsApi
      .options()
      .then((list) => setAccount(list.find((a) => a.id === accountId)))
      .catch(() => setAccount(undefined));
  }, [accountId]);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!data) return <Skeleton active paragraph={{ rows: 12 }} />;

  /** 流水的事业部只在启用事业部时显示 */
  const unitOf = (id?: number) =>
    !bu.enabled || id == null
      ? ''
      : (bu.units.find((u) => u.id === id)?.name ?? '');
  const unitText = (ids?: number[]) =>
    !bu.enabled
      ? ''
      : !ids?.length
        ? '全部事业部'
        : ids
            .map((id) => bu.units.find((u) => u.id === id)?.name)
            .filter(Boolean)
            .join('、');
  const sub = [
    account?.alias
      ? account.bankName !== account.alias
        ? account.bankName
        : ''
      : account?.accountName,
    account?.accountNoMasked,
    unitText(account?.businessUnitIds),
  ]
    .filter(Boolean)
    .join(' · ');

  const rows: Row[] = [
    ...data.records,
    // 最后一页、看全部类型时，末尾补一行期初（列表按日期倒序，期初在最下）
    ...(page * PAGE_SIZE >= data.total && !type
      ? [
          {
            id: -1,
            opening: true,
            txnDate: data.dateFrom ?? '',
            txnType: 0,
            txnTypeName: '期初',
            amount: 0,
            balance: data.opening,
            sourceType: '',
            sourceId: 0,
          },
        ]
      : []),
  ];

  const columns: TableColumnsType<Row> = [
    {
      title: '日期',
      dataIndex: 'txnDate',
      width: 72,
      render: (v: string) => <span style={num}>{v?.slice(5)}</span>,
    },
    {
      title: '类型',
      key: 'type',
      width: 96,
      render: (_, r) => (
        <Pill tone={r.opening ? 'gray' : (TYPE_TONE[r.sourceType] ?? 'gray')}>
          {r.reversal ? `${r.txnTypeName}冲销` : r.txnTypeName}
        </Pill>
      ),
    },
    {
      title: '单号',
      key: 'no',
      width: 150,
      render: (_, r) =>
        r.opening ? null : DOC_PATH[r.sourceType] ? (
          <Link
            className="zhul-link zhul-link-doc"
            to={`${DOC_PATH[r.sourceType]}/${r.sourceId}`}
          >
            {r.sourceNo || '—'}
          </Link>
        ) : (
          <span style={{ color: palette.sub }}>对账 {r.txnDate.slice(5)}</span>
        ),
    },
    {
      title: '对方 / 说明',
      key: 'who',
      width: 230,
      ellipsis: true,
      render: (_, r) =>
        r.opening ? (
          <b style={{ color: palette.ink }}>
            {data.dateFrom === undefined
              ? '期初余额'
              : `${data.dateFrom} 期初余额`}
          </b>
        ) : (
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color: palette.ink,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {r.counterparty || r.note || '—'}
            </div>
            {((r.counterparty && r.note) || unitOf(r.businessUnitId)) && (
              <div
                style={{
                  fontSize: 12,
                  color: palette.mute,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {[r.counterparty ? r.note : '', unitOf(r.businessUnitId)]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
        ),
    },
    {
      title: '收入',
      key: 'in',
      width: 120,
      align: 'right',
      render: (_, r) =>
        r.opening || split(r).in == null ? null : (
          <span style={num}>{formatMoney(split(r).in)}</span>
        ),
    },
    {
      title: '支出',
      key: 'out',
      width: 120,
      align: 'right',
      render: (_, r) =>
        r.opening || split(r).out == null ? null : (
          <span style={num}>{formatMoney(split(r).out)}</span>
        ),
    },
    {
      title: '调整',
      key: 'adjust',
      width: 100,
      align: 'right',
      render: (_, r) =>
        r.opening || split(r).adjust == null ? null : (
          <span style={num}>{formatMoney(split(r).adjust)}</span>
        ),
    },
    {
      title: '余额',
      dataIndex: 'balance',
      width: 140,
      align: 'right',
      render: (v: number) => <b style={num}>{formatMoney(v)}</b>,
    },
  ];

  const equation: [string, number, string?][] = [
    ['期初', data.opening],
    ['收入', data.income, '+'],
    // lint-ui-ignore minus-sign: 算式里的运算符
    ['支出', data.expense, '−'],
    // lint-ui-ignore minus-sign: 算式里的运算符
    ['调整', Math.abs(data.adjust), data.adjust < 0 ? '−' : '+'],
    ['期末', data.closing, '='],
  ];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <FundCategoryIcon category={data.category} size={36} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 600,
              color: palette.ink,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={data.label}
          >
            {shortName} · {currency}
          </h1>
          {sub && (
            <div className="num" style={{ fontSize: 13, color: palette.sub }}>
              {sub}
            </div>
          )}
        </div>
        <DatePicker.RangePicker
          value={range}
          allowClear={false}
          disabledDate={(d) => d.isAfter(dayjs(), 'day')}
          onChange={(v) => {
            if (v?.[0] && v[1]) {
              setRange([v[0], v[1]]);
              setPage(1);
            }
          }}
          aria-label="日期范围"
        />
        <Button
          icon={<Download size="1em" />}
          loading={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              // 一次取完当前条件下的流水（后端每页最多 500 条）
              const all: FundTxn[] = [];
              for (let p = 1; ; p++) {
                const l = await query(p, 500);
                all.push(...l.records);
                if (p * 500 >= l.total) break;
              }
              exportCsv(data, all);
            } catch (e) {
              message.error(readBizError(e).message);
            } finally {
              setExporting(false);
            }
          }}
        >
          导出
        </Button>
        {canReconcile && (
          <Button
            icon={<Scale size="1em" />}
            onClick={() => setReconcileOpen(true)}
          >
            对账
          </Button>
        )}
      </div>
      <Panel style={{ padding: '16px 24px', marginBottom: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          {equation.map(([label, value, op]) => (
            <React.Fragment key={label}>
              {op && (
                <span style={{ color: palette.mute, fontSize: 20 }}>{op}</span>
              )}
              <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                <div style={{ fontSize: 13, color: palette.mute }}>{label}</div>
                <div
                  className="num"
                  style={{
                    fontSize: 20,
                    fontWeight: 600,
                    color: palette.ink,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatMoney(value)}
                </div>
              </div>
            </React.Fragment>
          ))}
        </div>
      </Panel>
      <Panel style={{ padding: 16, minWidth: 0, marginBottom: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <Segmented
            aria-label="流水类型"
            value={type}
            onChange={(v) => {
              setType(v);
              setPage(1);
            }}
            options={TABS}
          />
          {bu.enabled && (
            <Select
              allowClear
              value={unit}
              onChange={(v) => {
                setUnit(v);
                setPage(1);
              }}
              options={unitFilterOptions(bu, false)}
              placeholder="全部事业部"
              style={{ width: 180 }}
              aria-label="事业部"
            />
          )}
        </div>
        <Table<Row>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columns) }}
          rowClassName={(r) => (r.opening ? SUB_ROW : '')}
          locale={{
            emptyText: listEmpty({
              loading,
              filtered: !!type,
              noun: '流水',
            }),
          }}
          pagination={
            data.total > PAGE_SIZE
              ? {
                  ...PAGER_STYLE,
                  current: page,
                  pageSize: PAGE_SIZE,
                  total: data.total,
                  showSizeChanger: false,
                  onChange: setPage,
                }
              : false
          }
        />
      </Panel>
      <Panel style={{ padding: 16, minWidth: 0 }}>
        <h2
          style={{
            margin: '0 0 12px',
            fontSize: 16,
            fontWeight: 600,
            color: palette.ink,
          }}
        >
          对账记录
        </h2>
        {reconciles.length === 0 ? (
          // 没有对账记录时压成一行，直接给下一步（评审：大片留白没有出路）
          <div style={{ fontSize: 13, color: palette.mute }}>
            还没有对账记录
            {canReconcile && (
              <>
                {' · '}
                <Button
                  type="link"
                  size="small"
                  style={{ padding: 0, height: 'auto' }}
                  onClick={() => setReconcileOpen(true)}
                >
                  去对账
                </Button>
              </>
            )}
          </div>
        ) : (
          <Table<FundReconcile>
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={reconciles}
            scroll={{ x: 910 }}
            columns={[
              dateColumn({ title: '对账日期', dataIndex: 'reconcileDate' }),
              {
                title: '系统余额',
                dataIndex: 'systemBalance',
                width: 130,
                align: 'right',
                render: (v: number) => (
                  <span style={num}>{formatMoney(v)}</span>
                ),
              },
              {
                title: '实际余额',
                dataIndex: 'actualBalance',
                width: 130,
                align: 'right',
                render: (v: number) => (
                  <span style={num}>{formatMoney(v)}</span>
                ),
              },
              {
                title: '差额',
                dataIndex: 'diffAmount',
                width: 160,
                align: 'right',
                render: (v: number, r) =>
                  Number(v) === 0 ? (
                    <span style={{ color: palette.mute }}>没有差额</span>
                  ) : (
                    <span
                      style={{
                        ...num,
                        color: v < 0 ? palette.redInk : palette.greenInk,
                      }}
                    >
                      {r.diffKind} {formatMoney(v)}
                    </span>
                  ),
              },
              {
                title: '说明',
                dataIndex: 'note',
                width: 220,
                ellipsis: true,
                render: (v?: string) => v || '—',
              },
              {
                title: '状态',
                key: 'status',
                width: 150,
                render: (_, r) =>
                  r.status === 2 ? (
                    <span title={r.voidReason}>
                      <Pill tone="mute">已作废</Pill>
                    </span>
                  ) : (
                    <Pill tone="green">有效</Pill>
                  ),
              },
              {
                title: '操作',
                key: 'op',
                fixed: 'right',
                width: rowActionsWidth(1),
                render: (_, r) =>
                  r.latest && canReconcile ? (
                    <RowActions
                      inline={[
                        {
                          key: 'void',
                          label: '作废',
                          icon: <CircleX size={16} />,
                          onClick: () => setVoiding(r),
                        },
                      ]}
                    />
                  ) : null,
              },
            ]}
          />
        )}
      </Panel>
      <ReconcileModal
        open={reconcileOpen}
        target={{ accountId, currencyCode: currency }}
        onClose={() => setReconcileOpen(false)}
        onDone={() => {
          setReconcileOpen(false);
          load();
        }}
      />
      <ReasonModal
        open={!!voiding}
        title={`作废 ${voiding?.reconcileDate ?? ''} 的对账`}
        description="冲销这次对账生成的调整流水，余额回到对账前。只能作废最近一次对账。"
        placeholder="如：实际余额填错"
        okText="作废"
        danger
        onCancel={() => setVoiding(undefined)}
        onOk={async (why) => {
          if (!voiding) return;
          try {
            await fundApi.voidReconcile(voiding.id, why);
            message.success('已作废');
            setVoiding(undefined);
            load();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
    </div>
  );
};

export default FundLedgerPage;
