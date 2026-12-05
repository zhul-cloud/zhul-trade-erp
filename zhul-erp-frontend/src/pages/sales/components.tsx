import { history } from '@umijs/max';
import { Skeleton } from 'antd';
import React, { useEffect, useState } from 'react';
import { CountryFlag } from '@/components/CountryText';
import type { SourceRef } from '@/components/DocFields/SourceNos';
import { CardTitle, HelpTip } from '@/components/ListLayout';
import { Card, MigratedPill, Pill } from '@/pages/inquiry/shared/components';
import type { Tone } from '@/pages/inquiry/shared/constants';
import { useCountries } from '@/pages/product/components/useCountries';
import { useAppTheme } from '@/theme/AppTheme';
import { type Chain, type ChainNode, chainApi } from './service';

export { Card, MigratedPill, Pill };

export const PI_STATUS = {
  DRAFT: 1,
  SENT: 2,
  CONVERTED: 3,
  VOID: 4,
  CLOSED: 5,
} as const;

export const PI_STATUS_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '草稿', tone: 'gray' },
  2: { label: '已发送', tone: 'info' },
  3: { label: '已转订单', tone: 'green' },
  4: { label: '已作废', tone: 'mute' },
  5: { label: '已关闭', tone: 'mute' },
};

export const RECEIPT_STATUS = {
  NONE: 1,
  SLIP_ONLY: 2,
  PARTIAL: 3,
  PAID: 4,
} as const;

export const RECEIPT_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '未付款', tone: 'gray' },
  2: { label: '待到账', tone: 'orange' },
  3: { label: '部分到账', tone: 'info' },
  4: { label: '已到账', tone: 'green' },
  5: { label: '无需收款', tone: 'gray' },
};

export const ORDER_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '有效', tone: 'green' },
  2: { label: '已取消', tone: 'mute' },
};

export const KIND = { SLIP: 1, RECEIPT: 2 } as const;
export const DISCOUNT = { NONE: 0, PERCENT: 1, AMOUNT: 2 } as const;
export const CHANNEL = { EXCEL: 2, PDF: 3, IMAGE: 4 } as const;

export const PATHS = {
  piList: '/sales/pi',
  pi: (id: number) => `/sales/pi/${id}`,
  orderList: '/sales/orders',
  order: (id: number) => `/sales/orders/${id}`,
  quotation: (id: number) => `/quotation/quotations/${id}`,
  inquiry: (id: number) => `/inquiry/customer-inquiries/${id}`,
  afterSales: (id: number) => `/sales/after-sales/${id}`,
  salesReturnList: '/sales/returns',
  salesReturn: (id: number) => `/sales/returns/${id}`,
  returnReceiptList: '/warehouse/returns',
  returnReceipt: (id: number) => `/warehouse/returns/${id}`,
  purchaseReturnList: '/purchase/returns',
  purchaseReturn: (id: number) => `/purchase/returns/${id}`,
  refundRequest: (id: number) => `/finance/refunds/requests/${id}`,
  purchaseOrder: (id: number) => `/purchase/orders/${id}`,
  shipmentList: '/purchase/shipments',
  shipment: (id: number) => `/purchase/shipments/${id}`,
  receiptList: '/warehouse/receipts',
  receipt: (id: number) => `/warehouse/receipts/${id}`,
  outboundList: '/warehouse/outbounds',
  outbound: (id: number) => `/warehouse/outbounds/${id}`,
  logisticsList: '/logistics/shipments',
  logistics: (id: number) => `/logistics/shipments/${id}`,
  statement: (id: number) => `/logistics/statements?id=${id}`,
  shoots: '/warehouse/shoots',
};

/**
 * 销售订单的来源单号：PI 转成的是形式发票号，售后补发是售后单号，费用订单是原订单号；
 * 手动创建的没有来源单号（显示时用「手动创建」）。
 */
export const orderSourceRefs = (o: {
  source: number;
  piId?: number;
  piNo?: string;
  piVersionNo?: number;
  afterSalesId?: number;
  afterSalesNo?: string;
  originalSoId?: number;
  originalSoNo?: string;
}): SourceRef[] => {
  if (o.source === 3)
    return o.afterSalesId && o.afterSalesNo
      ? [{ no: o.afterSalesNo, href: PATHS.afterSales(o.afterSalesId) }]
      : [];
  if (o.source === 4)
    return o.originalSoId && o.originalSoNo
      ? [{ no: o.originalSoNo, href: PATHS.order(o.originalSoId) }]
      : [];
  if (o.piId && o.piNo)
    return [
      {
        no:
          (o.piVersionNo ?? 1) > 1 ? `${o.piNo} Rev.${o.piVersionNo}` : o.piNo,
        href: PATHS.pi(o.piId),
      },
    ];
  return [];
};

const StatusPill: React.FC<{
  meta: Record<number, { label: string; tone: Tone }>;
  status?: number;
}> = ({ meta, status }) => {
  const m = (status != null && meta[status]) || {
    label: '—',
    tone: 'gray' as const,
  };
  return <Pill tone={m.tone}>{m.label}</Pill>;
};

export const PiStatusPill: React.FC<{ status: number }> = ({ status }) => (
  <StatusPill meta={PI_STATUS_META} status={status} />
);

export const ReceiptStatusPill: React.FC<{ status?: number }> = ({
  status,
}) => <StatusPill meta={RECEIPT_META} status={status} />;

/**
 * 水单的到账情况：有到账记录关联它为「已到账」；没有关联、但单据已收齐（登记到账时没选这张水单）为中性的「已收齐」，
 * 不再写「待到账」，免得以为还有一笔钱没到（UI-139：订单已 100% 到账，两张水单仍是「待到账」）
 */
export const SlipStatusPill: React.FC<{ matched?: boolean; paid: boolean }> = ({
  matched,
  paid,
}) =>
  matched ? (
    <Pill tone="green">已到账</Pill>
  ) : paid ? (
    <Pill tone="gray" title="款已收齐，这张水单没有关联到账记录">
      已收齐
    </Pill>
  ) : (
    <Pill tone="orange">待到账</Pill>
  );

export const OrderStatusPill: React.FC<{ status: number }> = ({ status }) => (
  <StatusPill meta={ORDER_META} status={status} />
);

/** 买方 / 收货人的一行地址 */
export const partyAddress = (p?: {
  address?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
}) => {
  if (!p) return '';
  const parts = [p.address];
  for (const x of [p.city, p.state, p.postcode, p.country]) {
    if (x && !(p.address ?? '').toLowerCase().includes(x.toLowerCase())) {
      parts.push(x);
    }
  }
  return parts.filter(Boolean).join(', ');
};

/** 买方、收货人地址：前面加国家的国旗（对齐第一行，规范「组件标准 · 国家」），地址照单据原文显示 */
export const PartyAddress: React.FC<{
  party?: Parameters<typeof partyAddress>[0];
  style?: React.CSSProperties;
}> = ({ party, style }) => {
  const { find } = useCountries();
  const code = party?.country ? find(party.country)?.code : undefined;
  return (
    <div
      style={{ display: 'flex', gap: 6, alignItems: 'flex-start', ...style }}
    >
      {code && (
        <span style={{ height: '1lh', display: 'flex', alignItems: 'center' }}>
          <CountryFlag code={code} />
        </span>
      )}
      <span style={{ minWidth: 0 }}>{partyAddress(party)}</span>
    </div>
  );
};

// ---------------------------------------------------------------- 来源 / 去向链路

const STAGES: {
  key: keyof Chain;
  label: string;
  path: (id: number) => string;
}[] = [
  { key: 'inquiries', label: '询盘单', path: PATHS.inquiry },
  { key: 'quotations', label: '报价单', path: PATHS.quotation },
  { key: 'pis', label: 'PI', path: PATHS.pi },
  { key: 'orders', label: '销售订单', path: PATHS.order },
];

/** 询盘单 → 报价单 → PI → 销售订单：当前单据高亮，其余可点击跳转 */
export const ChainCard: React.FC<{
  type: 'inquiry' | 'quotation' | 'pi' | 'order';
  id: number;
  /** 变化时重新加载（如转订单、取消订单之后） */
  reloadKey?: unknown;
  /** 放在网格里时由网格管间距，传 { marginBottom: 0 } */
  style?: React.CSSProperties;
}> = ({ type, id, reloadKey, style }) => {
  const { palette } = useAppTheme();
  const [chain, setChain] = useState<Chain>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    chainApi
      .get(type, id)
      .then(setChain)
      .catch(() => setFailed(true));
  }, [type, id, reloadKey]);

  if (failed) return null;
  const node = (n: ChainNode, path: (id: number) => string) => (
    <button
      type="button"
      key={n.id}
      onClick={() => !n.current && history.push(path(n.id))}
      style={{
        all: 'unset',
        cursor: n.current ? 'default' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 8,
        fontSize: 13,
        // lint-ui-ignore choice-card: 单据链里的当前单据节点，属于小控件
        background: n.current ? palette.primarySoft : palette.inset,
        border: `1px solid ${n.current ? palette.primaryLine : palette.hairline}`,
        // 单号墨色 600（同 zhul-link-doc），当前单据用主题色浅底区分
        color: palette.ink,
        fontWeight: 600,
      }}
    >
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{n.no}</span>
      <span style={{ fontSize: 12, fontWeight: 400, color: palette.mute }}>
        {n.statusName}
      </span>
    </button>
  );
  return (
    <Card style={{ padding: 24, marginBottom: 16, ...style }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 16,
        }}
      >
        <CardTitle>来源 / 去向</CardTitle>
        <HelpTip title="型号从询盘到订单经过的单据" />
      </div>
      {!chain ? (
        <Skeleton active paragraph={{ rows: 1 }} title={false} />
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          {STAGES.map((s, i) => (
            // 箭头和后一个单据一起换行，不留在行尾
            <div
              key={s.key}
              style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}
            >
              {i > 0 && (
                <span style={{ color: palette.mute, paddingTop: 22 }}>→</span>
              )}
              <div style={{ display: 'grid', gap: 6, minWidth: 120 }}>
                <span style={{ fontSize: 12, color: palette.sub }}>
                  {s.label}
                </span>
                {chain[s.key].length === 0 ? (
                  <span
                    style={{
                      fontSize: 13,
                      color: palette.mute,
                      padding: '4px 0',
                    }}
                  >
                    —
                  </span>
                ) : (
                  chain[s.key].map((n) => node(n, s.path))
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};
