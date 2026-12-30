import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Popover, Table } from 'antd';
import React from 'react';
import { CardTitle, HelpTip } from '@/components/ListLayout';
import type {
  CostLine,
  CostSource,
  OrderCost,
} from '@/pages/finance/profit-stats/service';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { formatAmount, formatMoney } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';

const num: React.CSSProperties = {
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

/** 成本来源单据的详情页；快递单没有详情页 */
const SOURCE_PATH: Record<string, (id: number) => string | undefined> = {
  SO: (id) => `/sales/orders/${id}`,
  RECEIPT: (id) => `/finance/receipts/${id}`,
  PO: (id) => `/purchase/orders/${id}`,
  SHIPMENT: (id) => `/logistics/shipments/${id}`,
  COST_ADJUST: (id) => `/finance/cost-adjustments/${id}`,
  EXPENSE: (id) => `/finance/expenses/${id}`,
  RETURN: (id) => `/sales/returns/${id}`,
  RETURN_RECEIPT: (id) => `/warehouse/returns/${id}`,
  PURCHASE_RETURN: (id) => `/purchase/returns/${id}`,
  COURIER: () => undefined,
};

/** 来源单据的地址；没有单据或没有详情页时为空 */
export const sourcePath = (s: CostSource) =>
  s.id == null ? undefined : SOURCE_PATH[s.type]?.(s.id);

/** 一项成本：为 0 显示「—」；有来源单据时悬停展开，点编号跳到单据 */
const Amount: React.FC<{
  value: number;
  sources?: CostSource[];
  dim?: boolean;
  negative?: boolean;
}> = ({ value, sources, dim, negative }) => {
  const { palette } = useAppTheme();
  if (!value) return <span style={{ color: palette.mute }}>—</span>;
  const text = (
    <span
      style={{
        ...num,
        color: negative ? palette.greenInk : dim ? palette.mute : palette.ink,
        cursor: sources?.length ? 'pointer' : undefined,
        borderBottom: sources?.length
          ? `1px dashed ${palette.hairline}`
          : undefined,
      }}
    >
      {negative ? '-' : ''}
      {formatMoney(value)}
    </span>
  );
  if (!sources?.length) return text;
  return (
    <Popover
      content={
        // 宽度跟着内容走，最宽 600 或屏幕宽（同帮助说明卡，2026-12-04 用户要求）
        <div
          style={{
            display: 'grid',
            gap: 6,
            maxWidth: 'min(600px, calc(100vw - 48px))',
          }}
        >
          {sources.map((s) => {
            const path = sourcePath(s);
            return (
              <div key={`${s.type}-${s.id}`} style={{ fontSize: 12 }}>
                {path ? (
                  <button
                    type="button"
                    className="zhul-link zhul-link-doc"
                    onClick={() => history.push(path)}
                  >
                    {s.no}
                  </button>
                ) : (
                  <span>{s.no}</span>
                )}
                {s.amount != null && (
                  <span style={{ marginLeft: 8 }}>
                    {s.type === 'PO'
                      ? formatMoney(s.amount)
                      : formatAmount(s.amount, 'CNY')}
                  </span>
                )}
                {s.note && (
                  <span style={{ marginLeft: 8, color: palette.mute }}>
                    {s.note}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      }
    >
      {text}
    </Popover>
  );
};

/** 订单成本明细：按型号行列出各项成本、行收入与行毛利（spec finance/order-cost） */
const OrderCostCard: React.FC<{
  cost: OrderCost;
  /** 标题行右侧的内容（订单利润页的查看方式切换） */
  extra?: React.ReactNode;
}> = ({ cost, extra }) => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const money = (v: number, src?: CostSource[]) => (
    <Amount value={v} sources={src} />
  );
  const columns: TableColumnsType<CostLine> = [
    {
      title: '型号',
      key: 'model',
      width: 180,
      fixed: 'left',
      render: (_, l) => (
        <div>
          <b style={{ color: palette.ink }}>{l.model}</b> × {l.quantity}
          {l.unorderedQty > 0 && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              {l.unorderedQty} 个没下采购订单
              {l.missingCostPrice ? '，没有采购成本价' : '，按采购成本价估算'}
            </div>
          )}
          {l.unreceivedQty > 0 && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              {l.unreceivedQty} 个没入库
            </div>
          )}
          {l.costAdjustPending && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              有成本调整待确认
            </div>
          )}
          {(l.systemQty ?? 0) > 0 && (
            <div style={{ fontSize: 12, color: palette.orange }}>
              {l.systemQty} 个系统外入库，按采购单价计
            </div>
          )}
        </div>
      ),
    },
    {
      title: '已出运',
      dataIndex: 'shippedQty',
      width: 70,
      align: 'right',
      render: (v?: number) => v ?? 0,
    },
    {
      title: '采购货款',
      key: 'purchase',
      width: 110,
      align: 'right',
      render: (_, l) => (
        <Amount
          value={l.purchase}
          sources={l.sources.purchase}
          dim={!l.purchaseSettled}
        />
      ),
    },
    {
      title: '开票成本',
      dataIndex: 'invoice',
      width: 90,
      align: 'right',
      render: (v: number) => money(v),
    },
    {
      title: '采购费用',
      dataIndex: 'poFee',
      width: 90,
      align: 'right',
      render: (v: number) => money(v),
    },
    {
      title: '质量索赔',
      dataIndex: 'claim',
      width: 90,
      align: 'right',
      render: (v: number) => <Amount value={v} negative />,
    },
    {
      title: '退货运费',
      dataIndex: 'returnFreight',
      width: 90,
      align: 'right',
      render: (v: number) => money(v),
    },
    {
      title: '售后退货冲减',
      key: 'salesReturn',
      width: 110,
      align: 'right',
      render: (_, l) => (
        <Amount
          value={Number(l.salesReturnCredit ?? 0)}
          sources={l.sources.salesReturn}
          negative
        />
      ),
    },
    {
      title: '国内运费',
      key: 'dom',
      width: 90,
      align: 'right',
      render: (_, l) => money(l.domestic, l.sources.domestic),
    },
    {
      title: '国际运费',
      key: 'intl',
      width: 100,
      align: 'right',
      // 还没出运的数量按订单运费估算，与实际分摊合在一起显示为未确定的数字，悬停看来源（spec finance/order-cost）
      render: (_, l) => (
        <Amount
          value={l.international + (l.estimatedInternational ?? 0)}
          sources={l.sources.international}
          dim={!l.internationalSettled || (l.estimatedInternational ?? 0) > 0}
        />
      ),
    },
    {
      title: '费用单',
      key: 'expense',
      width: 90,
      align: 'right',
      render: (_, l) => money(l.expense, l.sources.expense),
    },
    {
      title: '收款手续费',
      dataIndex: 'receiptFee',
      width: 100,
      align: 'right',
      render: (v: number) => money(v),
    },
    {
      title: '实际成本',
      dataIndex: 'cost',
      width: 110,
      // 结论列（实际成本、退款、行收入、行毛利）固定在右，16 列横向滚动时首屏也看得到（UI-139 第 6 批 C10）
      fixed: 'right',
      align: 'right',
      render: (v: number) => (
        <b style={{ ...num, color: palette.ink }}>{formatMoney(v)}</b>
      ),
    },
    {
      title: '退款',
      dataIndex: 'refund',
      width: 100,
      fixed: 'right',
      align: 'right',
      render: (v: number) =>
        v ? (
          <span style={{ ...num, color: palette.orange }}>
            -{formatMoney(v)}
          </span>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '行收入',
      dataIndex: 'revenue',
      width: 110,
      fixed: 'right',
      align: 'right',
      render: (v: number) => <span style={num}>{formatMoney(v)}</span>,
    },
    {
      title: '行毛利',
      key: 'profit',
      width: 140,
      fixed: 'right',
      align: 'right',
      render: (_, l) => (
        // 毛利率另起一行：金额不折行，整段放一行时大额负毛利会超出列宽
        <div style={{ color: profitOf(l.profit) }}>
          <b style={num}>{formatMoney(l.profit)}</b>
          {l.profitRate != null && (
            <div style={{ ...num, fontSize: 12 }}>{l.profitRate}%</div>
          )}
        </div>
      ),
    },
  ];
  if (cost.historySnapshot) {
    return <SnapshotCostCard cost={cost} />;
  }
  // 售后补发订单：不算收入与毛利，只列成本
  const own = cost.replacementOfId != null;
  const shown = own
    ? columns.filter(
        (c) =>
          !['refund', 'revenue', 'profit'].includes(
            String(c.key ?? (c as { dataIndex?: string }).dataIndex),
          ),
      )
    : columns;
  // 合计行：「实际成本」之前的列合并成一格，后面各合计按列号对齐（列增减时不再错位，audit UI-063）
  const lead = shown.findIndex(
    (c) => (c as { dataIndex?: string }).dataIndex === 'cost',
  );
  return (
    <Card style={{ padding: 20, marginBottom: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 12,
        }}
      >
        <CardTitle>成本明细</CardTitle>
        <HelpTip title="浅色为还没确定的数字；虚线数字可以悬停查看来源单据" />
        {/* 整表都是人民币：币种写在标题旁，单元格只写数字（S12） */}
        <span style={{ fontSize: 12, color: palette.mute }}>金额单位 CNY</span>
        {own && <Pill tone="cyan">计入原订单 {cost.replacementOfNo}</Pill>}
        {cost.settled ? (
          <Pill tone="green">已结算</Pill>
        ) : (
          <Pill tone="orange">未结算</Pill>
        )}
        {!cost.settled && (
          <span style={{ fontSize: 12, color: palette.mute }}>
            还差：{cost.pending.join(' · ')}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {extra}
      </div>
      <Table<CostLine>
        rowKey="soItemId"
        size="small"
        columns={shown}
        dataSource={cost.lines}
        pagination={false}
        scroll={{ x: tableScrollX(shown) }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={lead}>
              <b>合计</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={lead} align="right">
              <b style={num}>{formatMoney(cost.cost)}</b>
            </Table.Summary.Cell>
            {!own && (
              <>
                <Table.Summary.Cell index={lead + 1} align="right">
                  {cost.refund ? (
                    <span style={{ ...num, color: palette.orange }}>
                      -{formatMoney(cost.refund)}
                    </span>
                  ) : (
                    <span style={{ color: palette.mute }}>—</span>
                  )}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={lead + 2} align="right">
                  <span style={num}>{formatMoney(cost.revenue)}</span>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={lead + 3} align="right">
                  <div style={{ color: profitOf(cost.profit) }}>
                    <b style={num}>{formatMoney(cost.profit ?? 0)}</b>
                    {cost.profitRate != null && (
                      <div style={{ ...num, fontSize: 12 }}>
                        {cost.profitRate}%
                      </div>
                    )}
                  </div>
                </Table.Summary.Cell>
              </>
            )}
          </Table.Summary.Row>
        )}
      />
      {(cost.replacements ?? []).length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
          {(cost.replacements ?? []).map((r) => (
            <div
              key={r.soId}
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                fontSize: 13,
              }}
            >
              <Pill tone="gray">售后补发</Pill>
              <button
                type="button"
                className="zhul-link zhul-link-doc"
                onClick={() => history.push(`/sales/orders/${r.soId}`)}
              >
                {r.soNo}
              </button>
              {r.afterSalesNo && (
                <button
                  type="button"
                  className="zhul-link zhul-link-doc"
                  onClick={() =>
                    history.push(`/sales/after-sales/${r.afterSalesId}`)
                  }
                >
                  {r.afterSalesNo}
                </button>
              )}
              <span style={{ color: palette.sub }}>
                采购 {formatAmount(r.purchase, 'CNY')} · 运费{' '}
                {formatAmount(r.freight, 'CNY')} · 费用单{' '}
                {formatAmount(r.expense, 'CNY')}
              </span>
              {!r.settled && <Pill tone="orange">未结算</Pill>}
              <span style={{ flex: 1 }} />
              <b style={{ ...num, color: palette.orange }}>
                {formatAmount(r.cost, 'CNY')}
              </b>
            </div>
          ))}
          <div style={{ fontSize: 12, color: palette.mute }}>
            合计实际成本已含售后补发{' '}
            {formatAmount(cost.replacementCost ?? 0, 'CNY')}
            ；补发订单取消后不再计入。
          </div>
        </div>
      )}
      {cost.refunds.length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
          {cost.refunds.map((r) => (
            <div
              key={r.id}
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                fontSize: 13,
              }}
            >
              <b style={{ color: palette.ink }}>退款</b>
              <button
                type="button"
                className="zhul-link zhul-link-doc"
                onClick={() => history.push(`/finance/refunds/${r.id}`)}
              >
                {r.refundNo}
              </button>
              <span style={{ color: palette.sub }}>
                {r.refundDate} · {r.reasonName}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ ...num, color: palette.orange }}>
                {formatAmount(r.amount, r.currencyCode)} →{' '}
                {formatAmount(r.amountCny, 'CNY')}
              </span>
              {Number(r.offsetCny ?? 0) > 0 && (
                <div
                  style={{ width: '100%', fontSize: 12, color: palette.mute }}
                >
                  缺货退款 {formatAmount(r.offsetCny ?? 0, 'CNY')}{' '}
                  已从收入扣除，不重复算退款
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};

/** 历史迁移订单的成本：取旧系统《成本核算》的快照，不随入库、付款、结汇、对账变化（spec finance/order-cost） */
const SnapshotCostCard: React.FC<{ cost: OrderCost }> = ({ cost }) => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const s = cost.snapshot ?? {};
  const item = (label: string, value: React.ReactNode) => (
    <div key={label}>
      <div style={{ fontSize: 12, color: palette.sub, marginBottom: 4 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: 14,
          color: palette.ink,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </div>
    </div>
  );
  const grid: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
    gap: 16,
    marginBottom: 16,
  };
  return (
    <Card style={{ padding: 20, marginBottom: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <CardTitle>订单成本</CardTitle>
        <Pill tone="orange">历史迁移：按旧系统成本核算</Pill>
        {(s.sourceCodes || s.accountingMonth) && (
          <span style={{ fontSize: 12, color: palette.mute }}>
            {s.sourceCodes ? `来源核算单 ${s.sourceCodes}` : ''}
            {s.sourceCodes && s.accountingMonth ? ' · ' : ''}
            {s.accountingMonth ? `核算月份 ${s.accountingMonth}` : ''}
          </span>
        )}
      </div>
      <div style={grid}>
        {item('收入', formatAmount(cost.revenue, 'CNY'))}
        {item('实际成本', formatAmount(cost.cost, 'CNY'))}
        {item(
          '毛利',
          <span
            style={{
              color: profitOf(cost.profit),
            }}
          >
            {formatAmount(cost.profit ?? 0, 'CNY')}
          </span>,
        )}
        {item('毛利率', cost.profitRate != null ? `${cost.profitRate}%` : '—')}
        {item(
          '结算状态',
          cost.settled ? (
            <Pill tone="green">已结算</Pill>
          ) : (
            <Pill tone="orange">未结算</Pill>
          ),
        )}
      </div>
      <div style={grid}>
        {item('采购货款', formatAmount(s.purchaseAmount ?? 0, 'CNY'))}
        {item('运费', formatAmount(s.freight ?? 0, 'CNY'))}
        {item('附加费', formatAmount(s.surcharge ?? 0, 'CNY'))}
        {item('交易服务费', formatAmount(s.serviceFee ?? 0, 'CNY'))}
        {item('退款', formatAmount(cost.refund ?? 0, 'CNY'))}
      </div>
      <div style={{ fontSize: 12, color: palette.mute }}>
        迁移订单的收入、成本、毛利与结算状态取旧系统《成本核算》的值，不随入库、付款、结汇、对账变化。
      </div>
    </Card>
  );
};

export default OrderCostCard;
