import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, Button, Segmented, Skeleton, Table } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { SectionTitle } from '@/components/DocFields/DocPage';
import { classifyError, EmptyState } from '@/components/EmptyState';
import Formula, { type FormulaItem, signedAmount } from '@/components/Formula';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import OrderCostCard, { sourcePath } from '@/pages/sales/orders/CostCard';
import { readBizError } from '@/pages/sales/service';
import { DOC_PATHS } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { formatAmount, formatMoney, formatRate } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { DiffStatusPill, GainText } from '../fx-differences/parts';
import { OrderProfitSearch, ProfitStatusPill } from './parts';
import { type OrderProfit, orderProfitPath, profitApi } from './service';

type RevenueRow = OrderProfit['revenueRows'][number];
type CostRow = OrderProfit['costRows'][number];
type FxRow = OrderProfit['fxRows'][number];

const LIST = '/finance/profit-stats';
const percent = (v?: number | null) => (v == null ? '—' : `${v}%`);

const DocLink: React.FC<{ to?: string; no?: string }> = ({ to, no }) =>
  to && no ? (
    <Link className="zhul-link zhul-link-doc" to={to}>
      {no}
    </Link>
  ) : (
    <span>{no ?? '—'}</span>
  );

/** 利润统计 → 一张订单的利润（spec finance/order-profit，原型 P1 / P2）：从收入算到结汇后利润，每个数都列出来源 */
const OrderProfitPage: React.FC = () => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const access = useAccess() as Record<string, boolean>;
  const id = Number(useParams<{ id: string }>().id);
  const [p, setP] = useState<OrderProfit>();
  const [error, setError] = useState<string>();
  const [costView, setCostView] = useState<'item' | 'model'>('item');
  const missing =
    !p && error && classifyError(error) !== 'error'
      ? '订单利润（打不开）'
      : undefined;
  usePageTitle(p ? `${p.soNo} 利润` : missing, p ? `${p.soNo} 利润` : missing);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setP(await profitApi.order(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  if (error)
    return (
      <ErrorHint
        page
        message={error}
        onRetry={load}
        action={<Button onClick={() => history.push(LIST)}>去利润统计</Button>}
      />
    );
  if (!p) return <Skeleton active paragraph={{ rows: 12 }} />;

  const cur = p.currencyCode;
  const calculated = !p.cancelled && p.replacementOfId == null;
  const header = (
    <PageHeader
      title={p.soNo}
      tags={calculated && <ProfitStatusPill finished={p.finished} />}
      sub={[
        p.customerName,
        p.ownerName && `业务员 ${p.ownerName}`,
        `销售日期 ${p.salesDate}`,
        formatAmount(p.totalAmount, cur),
      ]
        .filter(Boolean)
        .join(' · ')}
      extra={
        <>
          <OrderProfitSearch />
          {access.salesOrders && (
            <Button onClick={() => history.push(`/sales/orders/${p.soId}`)}>
              查看订单
            </Button>
          )}
        </>
      }
    />
  );
  if (!calculated)
    return (
      <div>
        {header}
        <Card style={{ padding: 24 }}>
          {p.cancelled ? (
            <EmptyState title="订单已取消，不计算利润" />
          ) : (
            <EmptyState
              title="售后补发订单不单独计算利润"
              description={`成本已计入原订单 ${p.replacementOfNo ?? ''}`}
              action={
                <Button
                  type="primary"
                  onClick={() =>
                    history.push(orderProfitPath(p.replacementOfId as number))
                  }
                >
                  查看原订单利润
                </Button>
              }
            />
          )}
        </Card>
      </div>
    );

  const result = p.finished ? '最终利润' : '暂估利润';
  const steps: FormulaItem[] = [
    { label: '收入', value: p.revenue, currency: 'CNY' },
    ...(p.refund
      ? [
          {
            op: '-' as const,
            label: '退款',
            value: p.refund,
            currency: 'CNY',
          },
        ]
      : []),
    { op: '-', label: '实际成本', value: p.cost, currency: 'CNY' },
    {
      op: '=',
      label: '毛利',
      value: p.profit,
      currency: 'CNY',
      color: profitOf(p.profit),
    },
    {
      op: '+',
      label: '汇兑差异',
      value: p.fxDiff,
      currency: 'CNY',
      signed: true,
      color: profitOf(p.fxDiff),
    },
    {
      op: '=',
      label: result,
      value: p.profitAfterFx,
      currency: 'CNY',
      color: profitOf(p.profitAfterFx),
    },
  ];
  const snapshot = !!p.costDetail.historySnapshot;

  const revenueColumns: TableColumnsType<RevenueRow> = [
    { title: '项目', dataIndex: 'label', width: 190 },
    {
      title: '收款单号',
      key: 'receipt',
      width: 150,
      render: (_, r) => (
        <DocLink
          to={r.receiptId ? DOC_PATHS.receiptDoc(r.receiptId) : undefined}
          no={r.receiptNo}
        />
      ),
    },
    {
      title: '日期 · 收款方式',
      key: 'method',
      width: 200,
      render: (_, r) =>
        [r.date, r.methodName].filter(Boolean).join(' · ') || '—',
    },
    {
      title: '原币金额',
      key: 'amount',
      width: 140,
      align: 'right',
      render: (_, r) => (
        <span className="num">
          {r.amount == null || !r.currencyCode
            ? '—'
            : formatAmount(r.amount, r.currencyCode)}
        </span>
      ),
    },
    {
      title: '汇率',
      dataIndex: 'rate',
      width: 100,
      align: 'right',
      render: (v?: number) => (
        <span className="num" style={{ color: palette.sub }}>
          {v == null ? '—' : formatRate(v)}
        </span>
      ),
    },
    {
      title: '收入 CNY',
      dataIndex: 'amountCny',
      width: 130,
      align: 'right',
      render: (v: number) => <b className="num">{formatMoney(v)}</b>,
    },
  ];

  const costColumns: TableColumnsType<CostRow> = [
    { title: '成本项', dataIndex: 'label', width: 130 },
    {
      title: '来源单据 · 说明',
      key: 'sources',
      width: 520,
      render: (_, r) =>
        r.sources.length === 0 ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <div style={{ display: 'grid', gap: 4 }}>
            {r.sources.map((s) => (
              <div
                key={`${s.type}-${s.id ?? s.no}`}
                style={{ display: 'flex', flexWrap: 'wrap', gap: '0 12px' }}
              >
                <DocLink to={sourcePath(s)} no={s.no} />
                {s.amount != null && r.sources.length > 1 && (
                  <span className="num">{formatMoney(s.amount)}</span>
                )}
                {s.note && (
                  <span style={{ color: palette.mute }}>{s.note}</span>
                )}
              </div>
            ))}
          </div>
        ),
    },
    {
      title: '金额 CNY',
      dataIndex: 'amountCny',
      width: 130,
      align: 'right',
      render: (v: number) => <b className="num">{formatMoney(v)}</b>,
    },
  ];

  const fxColumns: TableColumnsType<FxRow> = [
    {
      title: '收款单号',
      key: 'receipt',
      width: 145,
      fixed: 'left',
      render: (_, r) => (
        <DocLink to={DOC_PATHS.receiptDoc(r.receiptId)} no={r.receiptNo} />
      ),
    },
    {
      title: '结汇单号 · 日期',
      key: 'settlement',
      width: 150,
      render: (_, r) =>
        r.settlementId ? (
          <div>
            <DocLink
              to={DOC_PATHS.fxSettlement(r.settlementId)}
              no={r.settleNo}
            />
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.settleDate}
            </div>
          </div>
        ) : (
          <Pill tone="orange">还没结汇</Pill>
        ),
    },
    {
      title: '到账金额',
      key: 'amount',
      width: 125,
      align: 'right',
      render: (_, r) => (
        <span className="num">{formatAmount(r.amount, r.currencyCode)}</span>
      ),
    },
    {
      title: '结汇 · 下单汇率',
      key: 'rate',
      width: 122,
      align: 'right',
      render: (_, r) => (
        <div className="num">
          {r.settleRate == null ? '—' : formatRate(r.settleRate)}
          <div style={{ fontSize: 12, color: palette.mute }}>
            {r.legacy
              ? '按结汇计收入'
              : r.bookRate == null
                ? '—'
                : formatRate(r.bookRate)}
          </div>
        </div>
      ),
    },
    {
      title: '实际换回 CNY',
      dataIndex: 'actualCny',
      width: 112,
      align: 'right',
      render: (v?: number) => (
        <span className="num">{v == null ? '—' : formatMoney(v)}</span>
      ),
    },
    {
      title: '账面 CNY',
      dataIndex: 'bookCny',
      width: 105,
      align: 'right',
      render: (v?: number) => (
        <span className="num" style={{ color: palette.sub }}>
          {v == null ? '—' : formatMoney(v)}
        </span>
      ),
    },
    {
      title: '差异 CNY',
      dataIndex: 'diffCny',
      width: 100,
      align: 'right',
      render: (v?: number) =>
        v == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <GainText value={v} bold />
        ),
    },
    {
      title: '差异单',
      key: 'difference',
      width: 160,
      render: (_, r) =>
        r.differenceId ? (
          <div>
            <DocLink
              to={DOC_PATHS.fxDifference(r.differenceId)}
              no={r.differenceNo}
            />
            <div>
              <DiffStatusPill status={r.differenceStatus as number} />
            </div>
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
  ];

  const total = (v: React.ReactNode) => <b className="num">合计 {v}</b>;
  // 历史订单按型号看的也是同一份快照，不给切换
  const costSwitch = !snapshot && (
    <Segmented<'item' | 'model'>
      size="small"
      aria-label="成本查看方式"
      value={costView}
      onChange={setCostView}
      options={[
        { value: 'item', label: '按成本项' },
        { value: 'model', label: '按型号' },
      ]}
    />
  );

  return (
    <div>
      {header}
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <Formula
          variant="tiles"
          items={steps}
          refs={[
            { label: '毛利率', value: percent(p.profitRate) },
            { label: `${result}率`, value: percent(p.profitAfterFxRate) },
            {
              label: '收款',
              value: snapshot
                ? '历史订单，已完结'
                : `${formatAmount(p.receivedAmount, cur)} ${p.paid ? '已收齐' : `/ ${formatAmount(p.totalAmount, cur)}`}`,
            },
            ...(p.settleTotal > 0
              ? [
                  {
                    label: '已结汇',
                    value: `${formatAmount(p.settledTotal, cur)} / ${formatMoney(p.settleTotal)}`,
                  },
                ]
              : []),
          ]}
        />
      </Card>
      {!p.finished && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`还差 ${p.pending.length} 项才是最终结果：${p.pending.join(' · ')}`}
        />
      )}
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle extra={total(formatAmount(p.revenue, 'CNY'))}>
          收入
        </SectionTitle>
        <Table<RevenueRow>
          rowKey={(r) => `${r.label}-${r.receiptId ?? ''}`}
          size="middle"
          pagination={false}
          columns={revenueColumns}
          dataSource={p.revenueRows}
          scroll={{ x: tableScrollX(revenueColumns) }}
        />
        {!p.paid && (
          <div style={{ marginTop: 12, fontSize: 13, color: palette.sub }}>
            货款没收齐，收入先按订单合计计算；收齐后改按实际到账。
          </div>
        )}
      </Card>
      {p.refund > 0 && (
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle extra={total(formatAmount(p.refund, 'CNY'))}>
            退款
          </SectionTitle>
          <Table<OrderProfit['refunds'][number]>
            rowKey="id"
            size="middle"
            pagination={false}
            dataSource={p.refunds}
            columns={[
              {
                title: '退款单号',
                key: 'no',
                width: 150,
                render: (_, r) => (
                  <DocLink to={DOC_PATHS.refund(r.id)} no={r.refundNo} />
                ),
              },
              {
                title: '日期 · 原因',
                key: 'reason',
                width: 240,
                render: (_, r) =>
                  [r.refundDate, r.reasonName].filter(Boolean).join(' · '),
              },
              {
                title: '退款金额',
                key: 'amount',
                width: 140,
                align: 'right',
                render: (_, r) => (
                  <span className="num">
                    {formatAmount(r.amount, r.currencyCode)}
                  </span>
                ),
              },
              {
                title: '扣减 CNY',
                key: 'cny',
                width: 130,
                align: 'right',
                // 抵了部分取消的那部分已经从收入里扣过
                render: (_, r) => (
                  <b className="num">
                    {formatMoney(r.amountCny - (r.offsetCny ?? 0))}
                  </b>
                ),
              },
            ]}
          />
        </Card>
      )}
      {costView === 'item' ? (
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle
            extra={
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 16,
                }}
              >
                {costSwitch}
                {total(formatAmount(p.cost, 'CNY'))}
              </span>
            }
          >
            实际成本
          </SectionTitle>
          <Table<CostRow>
            rowKey="label"
            size="middle"
            pagination={false}
            columns={costColumns}
            dataSource={p.costRows}
            scroll={{ x: tableScrollX(costColumns) }}
          />
        </Card>
      ) : (
        <OrderCostCard cost={p.costDetail} extra={costSwitch} />
      )}
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle extra={total(signedAmount(p.fxDiff, 'CNY'))}>
          汇兑差异
        </SectionTitle>
        {p.fxRows.length > 0 ? (
          <Table<FxRow>
            rowKey={(r) => `${r.receiptId}-${r.settlementId ?? 'open'}`}
            size="middle"
            pagination={false}
            columns={fxColumns}
            dataSource={p.fxRows}
            scroll={{ x: tableScrollX(fxColumns) }}
          />
        ) : (
          <div style={{ fontSize: 13, color: palette.sub }}>
            {snapshot
              ? '历史订单的收入已按实际结汇计，没有差异'
              : '没有需要结汇的外币到账'}
          </div>
        )}
        {p.legacyRate && p.fxRows.some((r) => r.legacy) && (
          <div style={{ marginTop: 12, fontSize: 13, color: palette.sub }}>
            「按结汇计收入」的收款，收入已按实际结汇汇率计算，没有差异。
          </div>
        )}
      </Card>
    </div>
  );
};

export default OrderProfitPage;
