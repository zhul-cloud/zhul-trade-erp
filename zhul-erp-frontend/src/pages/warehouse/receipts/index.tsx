import { history, Link, useAccess, useLocation } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Input, Table } from 'antd';
import { Eye, Inbox, PackageCheck, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  auditColumns,
  COUNTERPARTY_LABEL,
  SupplierPicker,
  useSupplierName,
} from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  ArrivalCell,
  DOC_PATHS,
  distinctOf,
  ReceiptQtyCell,
  ReceiptStatusPill,
  sub,
  TrackingCell,
  WAREHOUSE_PATHS,
} from '../components';
import {
  type Receipt,
  readBizError,
  receiptApi,
  type Shipment,
} from '../service';
import { AcceptDrawer, DirectReceiveDrawer } from './dialogs';

type Tab = 'pending' | 'received';

const Receipts: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['warehouse:receipt:create'];
  const url = useUrlFilter();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>(
    url.tab === 'received' ? 'received' : 'pending',
  );
  const [pending, setPending] = useState<number>();
  const [keyword, setKeyword] = useState(url.keyword);
  const [query, setQuery] = useState(url.keyword || undefined);
  // 从供应商详情「在列表中打开」带供应商来时按供应商筛好（待收货、已入库都按它筛），筛选区显示该供应商、可清掉
  const [supplierId, setSupplierId] = useState(url.supplierId);
  const [supplierQuery, setSupplierQuery] = useState(url.supplierId);
  useSupplierName(url.supplierId);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [ships, setShips] = useState<Shipment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [accepting, setAccepting] = useState<number>();
  const [direct, setDirect] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const q = { keyword: query, supplierId: supplierQuery, page, pageSize };
      if (tab === 'pending') {
        const res = await receiptApi.pending(q);
        setShips(res.records);
        setTotal(res.total);
      } else {
        const res = await receiptApi.page(q);
        setReceipts(res.records);
        setTotal(res.total);
      }
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [tab, query, supplierQuery, page, pageSize]);

  const refreshCount = useCallback(() => {
    receiptApi
      .counts()
      .then((c) => setPending(c.pending))
      .catch(() => setPending(undefined));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);
  useEffect(refreshCount, [refreshCount]);

  const afterReceive = (receiptId: number) => {
    setAccepting(undefined);
    setDirect(false);
    load();
    refreshCount();
    history.push(DOC_PATHS.receipt(receiptId));
  };

  const shipColumns: TableColumnsType<Shipment> = [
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
      title: '采购对象',
      dataIndex: 'supplierName',
      ...fillWidth(150),
      render: (v: string, r) => (
        // 长名称单行省略、悬停看全文，不折行把行撑高（UI-118）
        <div style={{ minWidth: 0 }}>
          <EllipsisText
            text={v}
            style={{ fontWeight: 600, color: palette.ink }}
          />
          {sub(
            palette.mute,
            r.shop ? COUNTERPARTY_LABEL.shop : COUNTERPARTY_LABEL.supplier,
          )}
        </div>
      ),
    },
    {
      title: '预计到货',
      dataIndex: 'expectedArrivalDate',
      width: 122,
      render: (v: string | undefined, r) => (
        <ArrivalCell date={v} overdue={r.arrivalOverdue} />
      ),
    },
    {
      title: '快递 · 单号',
      key: 'tracking',
      width: 150,
      render: (_, r) => (
        <TrackingCell carrier={r.carrier} trackingNo={r.trackingNo} />
      ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 192,
      render: (_, r) => (
        <ModelQtyCell
          items={r.items}
          totalQty={r.totalQuantity}
          docLabel={`${r.sdNo} · ${r.supplierName ?? ''}`}
          onOpenDetail={() => history.push(DOC_PATHS.shipment(r.id))}
        />
      ),
    },
    {
      title: '品牌',
      key: 'brands',
      width: 120,
      render: (_, r) => (
        <TagList values={distinctOf(r.items, 'brand')} label="品牌" />
      ),
    },
    {
      title: '品类',
      key: 'categories',
      width: 130,
      render: (_, r) => (
        <TagList values={distinctOf(r.items, 'category')} label="品类" />
      ),
    },
    {
      title: '登记来源',
      dataIndex: 'sourceName',
      width: 110,
      render: (v: string, r) => (
        <span style={{ color: r.source === 2 ? palette.orange : palette.sub }}>
          {v}
        </span>
      ),
    },
    {
      title: '来源单号',
      dataIndex: 'poNo',
      width: 150,
      render: (v: string | undefined, r) => (
        <SourceNos refs={[{ no: v, href: WAREHOUSE_PATHS.order(r.poId) }]} />
      ),
    },
    personColumn({ title: '采购员', dataIndex: 'purchaserName' }),
    ...auditColumns<Shipment>(),
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(2),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            canEdit && {
              key: 'accept',
              label: '验收入库',
              icon: <PackageCheck size={18} />,
              onClick: () => setAccepting(r.id),
            },
            {
              key: 'view',
              label: '查看',
              icon: <Eye size={18} />,
              onClick: () => history.push(DOC_PATHS.shipment(r.id)),
            },
          ]}
        />
      ),
    },
  ];
  const shipColumnsSet = useColumnSettings(
    'warehouse-receipts-pending',
    shipColumns,
    { hidden: ['品牌', '品类', '登记来源', '采购员'] },
  );

  const receiptColumns: TableColumnsType<Receipt> = [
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
      title: '采购对象',
      dataIndex: 'supplierName',
      ...fillWidth(160),
      render: (v?: string) => (
        <EllipsisText
          text={v}
          style={{ fontWeight: 600, color: palette.ink }}
        />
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
          docLabel={`${r.grNo} · ${r.supplierName ?? ''}`}
          onOpenDetail={() => history.push(DOC_PATHS.receipt(r.id))}
        />
      ),
    },
    {
      title: '品牌',
      key: 'brands',
      width: 120,
      render: (_, r) => (
        <TagList values={distinctOf(r.items, 'brand')} label="品牌" />
      ),
    },
    {
      title: '品类',
      key: 'categories',
      width: 130,
      render: (_, r) => (
        <TagList values={distinctOf(r.items, 'category')} label="品类" />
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
    ...auditColumns<Receipt>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const receiptColumnsSet = useColumnSettings(
    'warehouse-receipts',
    receiptColumns,
    { hidden: ['品牌', '品类', '收货人'] },
  );

  const apply = () => {
    setQuery(keyword.trim() || undefined);
    setSupplierQuery(supplierId);
    setPage(1);
  };
  /** 待收货（发货单）、已入库（入库单）是两种对象：用视图页签，当前视图记在地址里（UI-139 第 6 批） */
  const changeTab = (t: Tab) => {
    setTab(t);
    setPage(1);
    // 和库存台账等页一样用 useLocation，不直接读 window.location（UI-139 第 6 批复审）
    const u = new URLSearchParams(location.search);
    u.set('tab', t);
    history.replace(`${location.pathname}?${u.toString()}`);
  };
  const pagination = {
    ...PAGER_STYLE,
    current: page,
    pageSize,
    total,
    onChange: (p: number, s: number) => {
      setPage(p);
      setPageSize(s);
    },
  };

  return (
    <div>
      <PageHeader
        help="按发货单验收：只记录实收、合格、不良，差异由采购员处理。没有发货单的货点「直接收货」，系统补一条发货记录并标「仓库补登」"
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Inbox size="1em" />}
              onClick={() => setDirect(true)}
            >
              直接收货
            </Button>
          )
        }
      />
      <ViewTabs
        queue
        activeKey={tab}
        onChange={(k) => changeTab(k as Tab)}
        items={[
          { key: 'pending', label: '待收货', count: pending },
          { key: 'received', label: '已入库' },
        ]}
      />
      {/* 重置只清关键词和供应商，不改视图 */}
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          setKeyword('');
          setQuery(undefined);
          setSupplierId(undefined);
          setSupplierQuery(undefined);
          setPage(1);
        }}
      >
        <FilterField
          label="关键词"
          span={2}
          help={
            tab === 'pending'
              ? '可搜：发货单号、快递单号；采购订单编号、店铺、供应商、采购订单型号'
              : '可搜：采购入库单号；发货单号、快递单号；采购订单编号、店铺、供应商、采购订单型号'
          }
        >
          <Input
            allowClear
            prefix={<Search size="1em" />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder={
              tab === 'pending'
                ? '发货单号、快递单号、采购订单编号'
                : '采购入库单号、发货单号、快递单号'
            }
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="供应商">
          <SupplierPicker
            aria-label="供应商"
            placeholder="全部"
            value={supplierId}
            onChange={(id) => setSupplierId(id)}
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={
            tab === 'pending'
              ? shipColumnsSet.settings
              : receiptColumnsSet.settings
          }
          // 结果数交给 MainCard（单据按「张」），第一次查询回来前不显示 0（UI-139 C7）
          count={total}
          unit="张"
          loading={loading}
        >
          {tab === 'pending' ? (
            <Table<Shipment>
              rowKey="id"
              columns={shipColumnsSet.columns}
              dataSource={ships}
              loading={loading}
              scroll={{ x: tableScrollX(shipColumnsSet.columns) }}
              locale={{
                emptyText: tableEmpty(
                  query || supplierQuery
                    ? '没有符合条件的在途发货单，换个条件或清空筛选再看'
                    : '没有待收货的发货单；货到了但没有发货单，点「直接收货」',
                  loading,
                ),
              }}
              pagination={pagination}
            />
          ) : (
            <Table<Receipt>
              rowKey="id"
              columns={receiptColumnsSet.columns}
              dataSource={receipts}
              loading={loading}
              scroll={{ x: tableScrollX(receiptColumnsSet.columns) }}
              locale={{
                emptyText: tableEmpty(
                  query || supplierQuery
                    ? '没有符合条件的采购入库单，换个条件或清空筛选再看'
                    : '还没有采购入库单',
                  loading,
                ),
              }}
              pagination={pagination}
            />
          )}
        </MainCard>
      )}
      <AcceptDrawer
        shipmentId={accepting}
        onClose={() => setAccepting(undefined)}
        onDone={(d) => afterReceive(d.receipt.id)}
      />
      <DirectReceiveDrawer
        open={direct}
        onClose={() => setDirect(false)}
        onDone={(d) => afterReceive(d.receipt.id)}
      />
    </div>
  );
};

export default Receipts;
