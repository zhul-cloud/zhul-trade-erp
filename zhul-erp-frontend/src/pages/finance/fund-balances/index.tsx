import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, DatePicker, Segmented, Skeleton, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  ArrowLeftRight,
  List,
  Scale,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { FUND_CATEGORY_LOOK } from '@/components/FundCategoryIcon';
import {
  type FundGroupRow,
  fundGroupRow,
  isFundGroup,
  withFundGroups,
} from '@/components/FundCategoryIcon/groupRows';
import { PageHeader, Panel } from '@/components/ListLayout';
import { MetricCard, MetricGrid } from '@/components/MetricCard';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { SUB_ROW } from '@/theme/selection';
import { useBusinessUnits } from '@/utils/businessUnit';
import { formatAmount, formatMoney, formatRate } from '@/utils/format';
import { FUND_CATEGORY, FUND_CATEGORY_NAMES } from '@/utils/fundAccount';
import { tableScrollX } from '@/utils/tableScroll';
import { ReconcileModal, type ReconcileTarget, TransferModal } from './dialogs';
import {
  type FundBalanceAccount,
  type FundBalanceLine,
  type FundBalances,
  fundApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const CATEGORIES = [
  FUND_CATEGORY.PLATFORM,
  FUND_CATEGORY.PERSONAL,
  FUND_CATEGORY.COMPANY,
];

/** 一行 = 一个账户的一个币种 */
type Row = FundBalanceLine & { account: FundBalanceAccount; key: string };

export const ledgerPath = (accountId: number, currency: string) =>
  `/finance/fund-balances/ledger?accountId=${accountId}&currency=${currency}`;

/** 资金余额（原型 B1）：按平台、个人、公司分组，每个账户每个币种一行；余额 = 期初 + 起算日以来的流水 */
const FundBalancesPage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canTransfer = !!access['finance:fund:transfer'];
  const canReconcile = !!access['finance:fund:reconcile'];
  const [bu] = useBusinessUnits();
  const [date, setDate] = useState<Dayjs>(dayjs());
  /** 0 为全公司；选了事业部只看只适用于它的账户，共用账户只在全公司里 */
  const [unit, setUnit] = useState(0);
  const [data, setData] = useState<FundBalances>();
  const [error, setError] = useState<string>();
  const [transferOpen, setTransferOpen] = useState(false);
  const [reconcile, setReconcile] = useState<{ target?: ReconcileTarget }>();

  const day = date.format('YYYY-MM-DD');
  const load = useCallback(async () => {
    setError(undefined);
    try {
      setData(await fundApi.balances(day));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [day]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const unitText = (ids: number[]) =>
    !bu.enabled
      ? ''
      : ids.length === 0
        ? '全部事业部'
        : ids
            .map((id) => bu.units.find((u) => u.id === id)?.name)
            .filter(Boolean)
            .join('、');

  const columns: TableColumnsType<Row> = [
    {
      title: '账户',
      key: 'account',
      width: 280,
      render: (_, r) => (
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, color: palette.ink }}>
            {r.account.label}
            {!r.account.enabled && (
              <span style={{ marginLeft: 6 }}>
                <Pill tone="mute">停用</Pill>
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {[unitText(r.account.businessUnitIds), r.account.purposeNote]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      ),
    },
    { title: '币种', dataIndex: 'currencyCode', width: 72 },
    {
      title: '余额',
      dataIndex: 'balance',
      width: 160,
      align: 'right',
      render: (v: number) => (
        <b style={{ ...num, color: v < 0 ? palette.red : palette.ink }}>
          {formatMoney(v)}
        </b>
      ),
    },
    {
      title: '折人民币',
      dataIndex: 'balanceCny',
      width: 150,
      align: 'right',
      render: (v: number | undefined, r) =>
        v == null ? (
          <span style={{ color: palette.mute }} title="没有这个币种的系统汇率">
            —
          </span>
        ) : (
          <span
            style={{ ...num, color: palette.sub }}
            title={
              r.currencyCode === 'CNY' || !r.rate
                ? undefined
                : `按系统汇率 ${formatRate(r.rate)}`
            }
          >
            {formatMoney(v)}
          </span>
        ),
    },
    {
      title: '上次对账',
      key: 'reconcile',
      width: 220,
      render: (_, r) =>
        r.lastReconcileDate ? (
          <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
            <span style={num}>{r.lastReconcileDate.slice(5)}</span>
            {!!r.txnSinceReconcile && (
              <Pill
                tone="orange"
                title="对账后补登了日期早于对账日的单据，对账日的余额已经变了，请重新对账"
              >
                <TriangleAlert size={12} aria-hidden /> 对账后有{' '}
                {r.txnSinceReconcile} 条早于 {r.lastReconcileDate.slice(5)}{' '}
                的新流水
              </Pill>
            )}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>未对账</span>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      fixed: 'right',
      width: rowActionsWidth(2),
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'ledger',
              label: '流水',
              icon: <List size={18} />,
              onClick: () =>
                history.push(ledgerPath(r.account.accountId, r.currencyCode)),
            },
            canReconcile && {
              key: 'reconcile',
              label: '对账',
              icon: <Scale size={18} />,
              onClick: () =>
                setReconcile({
                  target: {
                    accountId: r.account.accountId,
                    currencyCode: r.currencyCode,
                  },
                }),
            },
          ]}
        />
      ),
    },
  ];

  const header = (
    <PageHeader
      help="每个资金账户每个币种的余额：期初 + 起算日以来收付款、结汇、转账、对账调整的流水。折人民币按系统汇率，只作参考"
      extra={
        <>
          {bu.enabled && data?.startDate && (
            <Segmented<number>
              aria-label="事业部"
              value={unit}
              onChange={setUnit}
              options={[
                { value: 0, label: '全公司' },
                ...bu.units.map((u) => ({ value: u.id, label: u.name })),
              ]}
            />
          )}
          <DatePicker
            value={date}
            allowClear={false}
            onChange={(d) => d && setDate(d)}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            format={(d) => `截至 ${d.format('YYYY-MM-DD')}`}
            style={{ width: 168 }}
            aria-label="截至日期"
          />
          {canReconcile && data?.startDate && (
            <Button
              type="text"
              icon={<Scale size="1em" />}
              style={{ color: palette.primary }}
              onClick={() => setReconcile({})}
            >
              对账
            </Button>
          )}
          {canTransfer && data?.startDate && (
            <Button
              type="primary"
              icon={<ArrowLeftRight size="1em" />}
              onClick={() => setTransferOpen(true)}
            >
              登记转账
            </Button>
          )}
        </>
      }
    />
  );

  if (error)
    return (
      <div>
        {header}
        <ErrorHint message={error} onRetry={load} />
      </div>
    );
  if (!data)
    return (
      <div>
        {header}
        <Panel style={{ padding: 24 }}>
          <Skeleton active paragraph={{ rows: 10 }} />
        </Panel>
      </div>
    );
  if (!data.startDate)
    return (
      <div>
        {header}
        <Panel style={{ padding: 24 }}>
          <EmptyState
            title="还没设资金起算日"
            description="在「资金账户」设好起算日和各账户的期初余额后，这里按单据算出每个账户的余额"
            action={
              <Button
                type="primary"
                onClick={() => history.push('/system/bank-account')}
              >
                去设置
              </Button>
            }
          />
        </Panel>
      </div>
    );

  const shown = unit
    ? data.accounts.filter(
        (a) => a.businessUnitIds.length === 1 && a.businessUnitIds[0] === unit,
      )
    : data.accounts;
  const groups = CATEGORIES.map((c) => {
    const accounts = shown.filter((a) => a.category === c);
    const rows: Row[] = accounts.flatMap((a) =>
      a.lines.map((l) => ({
        ...l,
        account: a,
        key: `${a.accountId}:${l.currencyCode}`,
      })),
    );
    const total = accounts.reduce((s, a) => s + Number(a.totalCny ?? 0), 0);
    // 外币合计：各币种原币余额相加，写在分类数字块下
    const foreign = new Map<string, number>();
    for (const r of rows) {
      if (r.currencyCode !== 'CNY')
        foreign.set(
          r.currencyCode,
          (foreign.get(r.currencyCode) ?? 0) + Number(r.balance),
        );
    }
    return { c, accounts, rows, total, foreign };
  });
  const totalCny = unit
    ? groups.reduce((s, g) => s + g.total, 0)
    : data.totalCny;
  const rates = [
    ...new Map(
      shown
        .flatMap((a) => a.lines)
        .filter((l) => l.currencyCode !== 'CNY' && l.rate)
        .map((l) => [l.currencyCode, l.rate as number]),
    ),
  ];

  return (
    <div>
      {header}
      <MetricGrid cols={4} style={{ marginBottom: 16 }}>
        <MetricCard
          icon={<Wallet size={18} />}
          family="neutral"
          label="合计（折人民币）"
          currency="CNY"
          value={formatMoney(totalCny)}
          hint={
            rates.length
              ? `按${date.isSame(dayjs(), 'day') ? '今日' : ''}系统汇率 ${rates
                  .map(([c, r]) => `${c} ${formatRate(r)}`)
                  .join('、')}`
              : `截至 ${data.asOf}`
          }
        />
        {groups.map((g) => {
          const Icon = FUND_CATEGORY_LOOK[g.c].icon;
          return (
            <MetricCard
              key={g.c}
              icon={<Icon size={18} />}
              family={FUND_CATEGORY_LOOK[g.c].family}
              label={FUND_CATEGORY_NAMES[g.c]}
              currency="CNY"
              value={formatMoney(g.total)}
              hint={[
                `${g.accounts.length} 个账户`,
                ...[...g.foreign].map(([c, v]) => formatAmount(v, c)),
              ].join(' · ')}
            />
          );
        })}
      </MetricGrid>
      <Panel style={{ padding: 16, minWidth: 0 }}>
        <Table<Row | FundGroupRow>
          rowKey="key"
          columns={withFundGroups(columns)}
          dataSource={groups
            .filter((g) => g.rows.length > 0)
            .flatMap((g) => [
              fundGroupRow(
                g.c,
                g.accounts.length,
                <>
                  小计{' '}
                  <b style={{ ...num, color: palette.ink }}>
                    {formatAmount(g.total, 'CNY')}
                  </b>
                </>,
              ),
              ...g.rows,
            ])}
          rowClassName={(r) => (isFundGroup(r) ? SUB_ROW : '')}
          pagination={false}
          scroll={{ x: tableScrollX(columns) }}
        />
      </Panel>
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        onDone={() => {
          setTransferOpen(false);
          load();
        }}
      />
      <ReconcileModal
        open={!!reconcile}
        target={reconcile?.target}
        onClose={() => setReconcile(undefined)}
        onDone={() => {
          setReconcile(undefined);
          load();
        }}
      />
    </div>
  );
};

export default FundBalancesPage;
