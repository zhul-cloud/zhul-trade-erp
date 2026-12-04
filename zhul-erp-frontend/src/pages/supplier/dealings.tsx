import { history, Link } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Table } from 'antd';
import { ArrowUpRight } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CopyText } from '@/components/CopyText';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { supplierListHref } from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { listEmpty } from '@/components/EmptyState';
import {
  MainCard,
  type QuickFilterOption,
  QuickFilters,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { partyColumn, personColumn } from '@/components/TableColumns';
import { type Payment, paymentApi } from '@/pages/finance/payables/service';
import {
  PaymentMethodCell,
  PaymentStatusCell,
} from '@/pages/finance/payments/cells';
import { Pill } from '@/pages/inquiry/shared/components';
import { PATHS as PO_PATHS } from '@/pages/purchase/components';
import {
  PoAmountCell,
  PoModelCell,
  PoNoCell,
  PoSourceCell,
  PoStatusCell,
} from '@/pages/purchase/orders/cells';
import {
  PR_STATUS,
  type PurchaseReturn,
  prSourceRef,
  purchaseReturnApi,
} from '@/pages/purchase/returns/service';
import { type PoListItem, poApi } from '@/pages/purchase/service';
import { PR_STATUS_TONE } from '@/pages/sales/after-sales/service';
import { PATHS as SALES_PATHS } from '@/pages/sales/components';
import {
  ArrivalCell,
  DOC_PATHS,
  ReceiptQtyCell,
  ReceiptStatusPill,
  ShipStatusPill,
  sub,
  TrackingCell,
  WAREHOUSE_PATHS,
} from '@/pages/warehouse/components';
import {
  type Receipt,
  receiptApi,
  type Shipment,
  shipmentApi,
} from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { readBizError, type SupplierDealings } from './service';

/**
 * 供应商详情的往来单据页签（UI-139 第 4 批，原型 R46 方案 B、R47）：每类一张完整、可翻页的表，
 * 列照对应列表页（去掉供应商列）、单元格与列表共用；右上「在列表中打开」带着供应商跳到原列表做更多筛选。
 * 默认列宽合计不超过 1035（1366 宽、侧栏展开时主卡里的表格宽度），不横向滚动。
 */

type Page<T> = { records: T[]; total: number };

const PAGE_SIZE = 20;
/** 每页条数按页签记住，各家供应商共用（地址里的 ID 不参与） */
const DETAIL_PATH = '/supplier/list/:id';

/** 一类往来单据的表：自己管翻页和快捷筛选，切走再回来保留翻页位置（页签不卸载） */
function DealingsTable<T extends { id: number }>({
  scope,
  load,
  columns,
  quick = [],
  openText,
  openHref,
  noun,
  empty,
}: {
  /** 每页条数记在本地的区分名 */
  scope: string;
  load: (q: {
    page: number;
    pageSize: number;
    quick: string[];
  }) => Promise<Page<T>>;
  columns: TableColumnsType<T>;
  /** 快捷筛选，数量来自汇总接口；数量为 0 的不显示（选中的除外） */
  quick?: QuickFilterOption[];
  openText: string;
  openHref: string;
  noun: string;
  empty: { title: string; description: string };
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(PAGE_SIZE, scope, DETAIL_PATH);
  const [picked, setPicked] = useState<string[]>([]);
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const latest = useLatestRequest();

  const fetch = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await load({ page, pageSize, quick: picked });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [load, page, pageSize, picked, latest]);
  useEffect(() => {
    fetch();
  }, [fetch]);
  // 从单据详情返回时重新取数（audit UI-055）
  useOnReactivate(fetch);

  const options = quick.filter(
    (o) =>
      (typeof o.count === 'number' && o.count > 0) || picked.includes(o.value),
  );
  return (
    <MainCard
      count={error ? undefined : total}
      unit="张"
      loading={loading}
      quick={
        options.length > 0 && (
          <QuickFilters
            options={options}
            value={picked}
            onChange={(v) => {
              setPicked(v);
              setPage(1);
            }}
          />
        )
      }
      right={
        <Button
          type="link"
          icon={<ArrowUpRight size="1em" />}
          iconPlacement="end"
          onClick={() => history.push(openHref)}
        >
          {openText}
        </Button>
      }
    >
      <Table<T>
        rowKey="id"
        columns={columns}
        dataSource={rows}
        loading={loading}
        scroll={{ x: tableScrollX(columns) }}
        locale={{
          emptyText: listEmpty({
            loading,
            error,
            onRetry: fetch,
            filtered: picked.length > 0,
            onClear: () => {
              setPicked([]);
              setPage(1);
            },
            noun,
            empty,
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
  );
}

const QUICK_OPEN = 'open';
const QUICK_CREDIT = 'credit';
const QUICK_TRANSIT = 'transit';
const QUICK_VOID = 'void';
/** 发货单状态：1-在途 */
const SHIP_IN_TRANSIT = 1;

// ---------------------------------------------------------------- 采购订单

/** 采购订单（列照采购订单列表，去掉采购对象；采购员默认显示）：190 + 190 + 160 + 190 + 160 + 110 = 1000 */
export const OrdersPanel: React.FC<{
  supplierId: number;
  summary?: SupplierDealings;
}> = ({ supplierId, summary }) => {
  const load = useCallback(
    (q: { page: number; pageSize: number; quick: string[] }) =>
      poApi.page({
        page: q.page,
        pageSize: q.pageSize,
        supplierId,
        // 未完成：已下单、货还没全部入库，同页头「在途订单」
        shipProgress: q.quick.includes(QUICK_OPEN) ? 'OPEN' : undefined,
        payStatus: q.quick.includes(QUICK_CREDIT) ? 'CREDIT' : undefined,
      }),
    [supplierId],
  );
  const columns: TableColumnsType<PoListItem> = [
    {
      title: '采购订单 · 下单日期',
      key: 'poNo',
      width: 190,
      fixed: 'left',
      render: (_, r) => <PoNoCell row={r} />,
    },
    {
      title: '状态 · 发货进度',
      key: 'status',
      width: 190,
      render: (_, r) => <PoStatusCell row={r} />,
    },
    {
      title: '合计 · 付款',
      key: 'amount',
      width: 160,
      render: (_, r) => <PoAmountCell row={r} />,
    },
    {
      title: '型号 · 数量',
      key: 'model',
      width: 190,
      render: (_, r) => <PoModelCell row={r} />,
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => <PoSourceCell row={r} />,
    },
    personColumn({ title: '采购员', dataIndex: 'purchaserName' }),
  ];
  return (
    <DealingsTable<PoListItem>
      scope="orders"
      load={load}
      columns={columns}
      quick={[
        { value: QUICK_OPEN, label: '未完成', count: summary?.openOrders ?? 0 },
        {
          value: QUICK_CREDIT,
          label: '有欠款',
          count: summary?.creditOrders ?? 0,
          danger: (summary?.creditOrders ?? 0) > 0,
        },
      ]}
      openText="在采购订单列表打开"
      openHref={supplierListHref(PO_PATHS.orders, supplierId)}
      noun="采购订单"
      empty={{
        title: '还没有采购订单',
        description: '向这家供应商下的采购订单会列在这里',
      }}
    />
  );
};

// ---------------------------------------------------------------- 发货

/** 发货（列照发货跟踪列表，去掉采购对象；型号 · 数量、采购员默认显示）：170 + 110 + 110 + 140 + 200 + 160 + 110 = 1000 */
export const ShipmentsPanel: React.FC<{
  supplierId: number;
  summary?: SupplierDealings;
}> = ({ supplierId, summary }) => {
  const { palette } = useAppTheme();
  const load = useCallback(
    (q: { page: number; pageSize: number; quick: string[] }) =>
      shipmentApi.page({
        page: q.page,
        pageSize: q.pageSize,
        supplierId,
        status: q.quick.includes(QUICK_TRANSIT) ? SHIP_IN_TRANSIT : undefined,
      }),
    [supplierId],
  );
  const columns: TableColumnsType<Shipment> = [
    {
      title: '发货单号 · 发货日期',
      dataIndex: 'sdNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.shipment(r.id)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, r.shipDate ?? '—')}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (v: number, r) => (
        <ShipStatusPill value={v}>{r.statusName}</ShipStatusPill>
      ),
    },
    {
      title: '预计到货',
      dataIndex: 'expectedArrivalDate',
      width: 110,
      render: (v: string | undefined, r) => (
        <ArrivalCell date={v} overdue={r.arrivalOverdue} />
      ),
    },
    {
      title: '快递 · 单号',
      key: 'tracking',
      width: 140,
      render: (_, r) => (
        <TrackingCell carrier={r.carrier} trackingNo={r.trackingNo} />
      ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 200,
      render: (_, r) => (
        <ModelQtyCell
          items={r.items}
          totalQty={r.totalQuantity}
          docLabel={r.sdNo}
          onOpenDetail={() => history.push(DOC_PATHS.shipment(r.id))}
        />
      ),
    },
    {
      title: '来源单号',
      dataIndex: 'poNo',
      width: 160,
      render: (v: string, r) => (
        <SourceNos refs={[{ no: v, href: WAREHOUSE_PATHS.order(r.poId) }]} />
      ),
    },
    personColumn({ title: '采购员', dataIndex: 'purchaserName' }),
  ];
  return (
    <DealingsTable<Shipment>
      scope="shipments"
      load={load}
      columns={columns}
      quick={[
        {
          value: QUICK_TRANSIT,
          label: '在途',
          count: summary?.inTransitShipments ?? 0,
        },
      ]}
      openText="在发货列表打开"
      openHref={supplierListHref('/purchase/shipments', supplierId)}
      noun="发货单"
      empty={{
        title: '还没有发货记录',
        description: '这家供应商发出的货登记后会列在这里',
      }}
    />
  );
};

// ---------------------------------------------------------------- 入库

/** 入库（列照入库验收「已入库」，去掉采购对象）：170 + 100 + 140 + 200 + 160 + 110 = 880 */
export const ReceiptsPanel: React.FC<{ supplierId: number }> = ({
  supplierId,
}) => {
  const { palette } = useAppTheme();
  const load = useCallback(
    (q: { page: number; pageSize: number }) =>
      receiptApi.page({ page: q.page, pageSize: q.pageSize, supplierId }),
    [supplierId],
  );
  const columns: TableColumnsType<Receipt> = [
    {
      title: '入库单号 · 收货日期',
      dataIndex: 'grNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.receipt(r.id)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, r.receivedDate ?? '—')}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: number, r) => (
        <ReceiptStatusPill value={v}>{r.statusName}</ReceiptStatusPill>
      ),
    },
    {
      title: '合格 · 不良 · 差异',
      key: 'qty',
      width: 140,
      render: (_, r) => (
        <ReceiptQtyCell
          qualified={r.qualifiedQty}
          defective={r.defectiveQty}
          discrepancies={r.discrepancyCount}
        />
      ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 200,
      render: (_, r) => (
        <ModelQtyCell
          items={r.items?.map((i) => ({
            model: i.model,
            quantity: i.receivedQty,
            brand: i.brand,
            category: i.category,
          }))}
          totalQty={r.receivedQty}
          docLabel={r.grNo}
          onOpenDetail={() => history.push(DOC_PATHS.receipt(r.id))}
        />
      ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={[
            { no: r.sdNo, href: DOC_PATHS.shipment(r.shipmentId) },
            { no: r.poNo, href: WAREHOUSE_PATHS.order(r.poId) },
          ]}
        />
      ),
    },
    personColumn({ title: '收货人', dataIndex: 'receivedByName' }),
  ];
  return (
    <DealingsTable<Receipt>
      scope="receipts"
      load={load}
      columns={columns}
      openText="在入库列表打开"
      openHref={supplierListHref('/warehouse/receipts', supplierId, 'received')}
      noun="采购入库单"
      empty={{
        title: '还没有采购入库单',
        description: '这家供应商的货验收入库后会列在这里',
      }}
    />
  );
};

// ---------------------------------------------------------------- 付款

/**
 * 付款（列照付款列表；付款日期并到单号下、实付人民币并到外币金额下，付款方式默认显示）：
 * 180 + 120 + 170 + 130 + 160 + 收款方（最小 160）= 920
 */
export const PaymentsPanel: React.FC<{
  supplierId: number;
  summary?: SupplierDealings;
}> = ({ supplierId, summary }) => {
  const { palette } = useAppTheme();
  const load = useCallback(
    (q: { page: number; pageSize: number; quick: string[] }) =>
      paymentApi.page({
        page: q.page,
        pageSize: q.pageSize,
        supplierId,
        showVoid: q.quick.includes(QUICK_VOID) || undefined,
      }),
    [supplierId],
  );
  const columns: TableColumnsType<Payment> = [
    {
      title: '付款单号 · 付款日期',
      dataIndex: 'paymentNo',
      width: 180,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link
              to={DOC_PATHS.payment(r.id)}
              style={{
                textDecoration: r.voided ? 'line-through' : undefined,
              }}
            >
              {v}
            </Link>
          </CopyText>
          {sub(palette.mute, r.payDate)}
        </div>
      ),
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      render: (_, r) => <PaymentStatusCell row={r} />,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 170,
      align: 'right',
      // 外币付款第二行写实付人民币（人民币并到外币下）；用了欠款抵扣的再写一行
      render: (v: number, r) => (
        <div className="num">
          {formatAmount(v, r.currencyCode)}
          {r.currencyCode !== 'CNY' &&
            sub(palette.mute, `实付 ${formatAmount(r.amountCny, 'CNY')}`)}
          {r.creditUsed > 0 &&
            sub(
              palette.mute,
              `另抵扣 ${formatAmount(r.creditUsed, r.currencyCode)}`,
            )}
        </div>
      ),
    },
    {
      title: '付款方式',
      key: 'method',
      width: 130,
      render: (_, r) => <PaymentMethodCell row={r} />,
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
    // 收款方不一定是供应商本身（私对私付给个人），名称、账户各一行，同付款列表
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
  ];
  return (
    <DealingsTable<Payment>
      scope="payments"
      load={load}
      columns={columns}
      quick={[
        {
          value: QUICK_VOID,
          label: '含作废',
          count: summary?.voidPayments ?? 0,
        },
      ]}
      openText="在付款列表打开"
      openHref={supplierListHref('/finance/payments', supplierId)}
      noun="付款单"
      empty={{
        title: '还没有付款单',
        description: '付给这家供应商的款和供应商的退款会列在这里',
      }}
    />
  );
};

// ---------------------------------------------------------------- 采购退货

/** 采购退货（列照采购退货列表，去掉供应商；型号 · 数量、负责人默认显示）：170 + 90 + 120 + 150 + 200 + 160 + 110 = 1000 */
export const ReturnsPanel: React.FC<{ supplierId: number }> = ({
  supplierId,
}) => {
  const { palette } = useAppTheme();
  const load = useCallback(
    (q: { page: number; pageSize: number }) =>
      purchaseReturnApi.page({
        page: q.page,
        pageSize: q.pageSize,
        supplierId,
      }),
    [supplierId],
  );
  const dash = <span style={{ color: palette.mute }}>—</span>;
  const columns: TableColumnsType<PurchaseReturn> = [
    {
      title: '采购退货单号 · 日期',
      dataIndex: 'returnNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={SALES_PATHS.purchaseReturn(r.id)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, r.createTime?.slice(0, 10))}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'statusName',
      width: 90,
      render: (v: string, r) => (
        <Pill tone={PR_STATUS_TONE[r.status] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '退款或抵扣',
      align: 'right',
      dataIndex: 'refundAmount',
      width: 120,
      // 只有已完成的退货单才有退款或抵扣金额
      render: (v: number | undefined, r) =>
        r.status === PR_STATUS.DONE
          ? formatAmount(v ?? 0, r.currencyCode ?? 'CNY')
          : dash,
    },
    {
      title: '快递',
      key: 'express',
      width: 150,
      render: (_, r) => (
        <TrackingCell carrier={r.carrier} trackingNo={r.trackingNo} />
      ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 200,
      render: (_, r) => (
        <ModelQtyCell
          summary={r.itemSummary}
          totalQty={r.totalQty}
          docLabel={r.returnNo}
          onOpenDetail={() => history.push(SALES_PATHS.purchaseReturn(r.id))}
        />
      ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => <SourceNos refs={[prSourceRef(r)]} />,
    },
    personColumn({ title: '负责人', dataIndex: 'ownerName' }),
  ];
  return (
    <DealingsTable<PurchaseReturn>
      scope="returns"
      load={load}
      columns={columns}
      openText="在采购退货列表打开"
      openHref={supplierListHref(SALES_PATHS.purchaseReturnList, supplierId)}
      noun="采购退货单"
      empty={{
        title: '还没有采购退货',
        description: '到货不良、多发或售后退给这家供应商的货会列在这里',
      }}
    />
  );
};
