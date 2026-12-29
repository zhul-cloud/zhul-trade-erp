import { history, Link, useAccess, useLocation } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Input, Select, Table } from 'antd';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import { ellipsisRender } from '@/components/EllipsisText';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  auditColumns,
  COUNTERPARTY_LABEL,
  SupplierPicker,
  useSupplierName,
} from '@/pages/purchase/components';
import { PATHS as SALES_PATHS } from '@/pages/sales/components';
import {
  ArrivalCell,
  DiffStatusPill,
  DiffTypePill,
  DOC_PATHS,
  distinctOf,
  ShipStatusPill,
  sub,
  TrackingCell,
  WAREHOUSE_PATHS,
} from '@/pages/warehouse/components';
import {
  type Discrepancy,
  discrepancyApi,
  readBizError,
  type Shipment,
  shipmentApi,
} from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import HandleDiscrepancyModal from './HandleDiscrepancyModal';

type Tab = 'shipments' | 'diffs';

/** 帮助文字：help-texts.md「发货跟踪」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '登记供应商发出的货；仓库验收后发现的少发、不良、多发在「到货差异」处理',
  diffs: '仓库只记录实收、合格、不良；怎么处理由采购员和供应商沟通后决定',
  shipmentKeyword:
    '可搜：发货单号、快递单号；采购订单编号、店铺、供应商名称或简称、采购订单型号',
  diffKeyword:
    '可搜：型号、采购入库单号；采购订单编号、店铺、供应商、采购订单型号',
} as const;

/** 改地址里的参数（空值去掉），刷新、返回、切换页签后筛选不变 */
const writeUrl = (patch: Record<string, string | undefined>) => {
  const u = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v) u.set(k, v);
    else u.delete(k);
  }
  const q = u.toString();
  history.replace(`${window.location.pathname}${q ? `?${q}` : ''}`);
};

const SupplierShipments: React.FC = () => {
  const { search } = useLocation();
  const [tab, setTab] = useState<Tab>(
    new URLSearchParams(search).get('tab') === 'diffs' ? 'diffs' : 'shipments',
  );
  const [pending, setPending] = useState<number>();
  const refreshCount = useCallback(() => {
    discrepancyApi
      .counts()
      .then((c) => setPending(c.pending))
      .catch(() => setPending(undefined));
  }, []);
  useEffect(refreshCount, [refreshCount]);

  return (
    <div>
      <PageHeader help={tab === 'diffs' ? HELP.diffs : HELP.page} />
      <ViewTabs
        // 工作队列：数量为 0 也写出来，表示待办已清空（用户决定 7，2026-12-05 补到货差异、退款申请）
        queue
        activeKey={tab}
        onChange={(k) => {
          setTab(k as Tab);
          writeUrl({ tab: k === 'diffs' ? k : undefined });
        }}
        items={[
          { key: 'shipments', label: '发货记录' },
          { key: 'diffs', label: '到货差异', count: pending },
        ]}
      />
      {tab === 'shipments' ? (
        <ShipmentsTab />
      ) : (
        <DiffsTab onChanged={refreshCount} />
      )}
    </div>
  );
};

// ---------------------------------------------------------------- 发货记录

/** 快捷筛选「超期未到货」；工作台跳转带 ?overdue=1 */
const QUICK_OVERDUE = 'overdue';
const IN_TRANSIT = 1;

export const ShipmentsTab: React.FC = () => {
  const { palette } = useAppTheme();
  const url = useUrlFilter();
  const [keyword, setKeyword] = useState(url.keyword);
  const [overdue, setOverdue] = useState(
    () => new URLSearchParams(window.location.search).get('overdue') === '1',
  );
  const [status, setStatus] = useState<number | undefined>(
    overdue ? IN_TRANSIT : undefined,
  );
  const [overdueCount, setOverdueCount] = useState<number>();
  // 从供应商详情「在列表中打开」带供应商来时按供应商筛好，筛选区显示该供应商、可清掉
  const [supplierId, setSupplierId] = useState(url.supplierId);
  useSupplierName(url.supplierId);
  const [query, setQuery] = useState<{
    keyword?: string;
    status?: number;
    supplierId?: number;
    overdue?: boolean;
  }>(() => ({
    keyword: url.keyword || undefined,
    supplierId: url.supplierId,
    status,
    overdue: overdue || undefined,
  }));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Shipment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 7 批） */
  const [counts, setCounts] = useState<StatusCounts>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    // 超期数量按同样的关键词、供应商数，和点进去的列表一致
    shipmentApi
      .page({
        keyword: query.keyword,
        supplierId: query.supplierId,
        overdue: true,
        countOnly: true,
        page: 1,
        pageSize: 1,
      })
      .then((r) => {
        if (current()) setOverdueCount(r.total);
      })
      .catch(() => {
        if (current()) setOverdueCount(undefined);
      });
    try {
      const res = await shipmentApi.page({ ...query, page, pageSize });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [query, page, pageSize, latest]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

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
      title: '采购对象',
      dataIndex: 'supplierName',
      ...fillWidth(170),
      render: (v: string, r) => (
        <div style={{ minWidth: 0 }}>
          {/* 长公司名单行省略，悬停看全名（同客户列，D21 行高） */}
          {ellipsisRender(v)}
          {sub(
            palette.mute,
            r.shop ? COUNTERPARTY_LABEL.shop : COUNTERPARTY_LABEL.supplier,
          )}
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
      width: 120,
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
      width: 120,
      render: (v: string, r) => (
        <div>
          <span
            style={{ color: r.source === 2 ? palette.orange : palette.sub }}
          >
            {v}
          </span>
          {r.directForwarderName &&
            sub(palette.info, `直发 ${r.directForwarderName}`)}
        </div>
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
    ...auditColumns<Shipment>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('purchase-shipments', columns, {
    // 来源单号（采购订单）默认显示，单据页规范优先于 D55（用户决定 3）；型号 · 数量收进「列」，宽度让给采购对象
    hidden: ['型号 · 数量', '品牌', '品类', '登记来源', '采购员'],
  });

  const applyFilters = (late: boolean, nextStatus?: number) => {
    setOverdue(late);
    setStatus(nextStatus);
    setQuery({
      keyword: keyword.trim() || undefined,
      status: nextStatus,
      supplierId,
      overdue: late || undefined,
    });
    setPage(1);
    writeUrl({ overdue: late ? '1' : undefined });
  };
  // 超期的都在途：改成别的状态时取消「超期未到货」
  const searchShipments = () =>
    applyFilters(overdue && status === IN_TRANSIT, status);
  const toggleOverdue = (on: boolean) =>
    applyFilters(on, on ? IN_TRANSIT : undefined);

  return (
    <>
      <FilterCard
        instant
        onSearch={searchShipments}
        onReset={() => {
          setKeyword('');
          setStatus(undefined);
          setSupplierId(undefined);
          setOverdue(false);
          setQuery({});
          setPage(1);
          writeUrl({
            overdue: undefined,
            keyword: undefined,
            supplierId: undefined,
          });
        }}
        minColumn={130}
      >
        <FilterField label="关键词" span={2} help={HELP.shipmentKeyword}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={searchShipments}
            placeholder="发货单号、快递单号"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status}
            onChange={setStatus}
            options={[
              { value: 1, label: '在途', count: counts?.[1] },
              { value: 2, label: '已入库', count: counts?.[2] },
              { value: 3, label: '已作废', count: counts?.[3] },
            ]}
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
          settings={columnsSet.settings}
          count={total}
          unit="张"
          loading={loading}
          quick={
            <QuickFilters
              options={[
                {
                  value: QUICK_OVERDUE,
                  label: '超期未到货',
                  count: overdueCount,
                  danger: (overdueCount ?? 0) > 0,
                },
              ]}
              value={overdue ? [QUICK_OVERDUE] : []}
              onChange={(v) => toggleOverdue(v.includes(QUICK_OVERDUE))}
            />
          }
        >
          <Table<Shipment>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 有条件时写「没有符合条件的发货记录」并给「清空筛选」，首次使用才说去哪登记（UI-139 第 6 批 C5）
              emptyText: listEmpty({
                loading,
                filtered: hasFilter(query),
                keyword: query.keyword,
                noun: '发货记录',
                empty: {
                  title: '还没有发货记录',
                  description: '在采购订单详情点「登记发货」',
                  action: (
                    <Button onClick={() => history.push('/purchase/orders')}>
                      去采购订单
                    </Button>
                  ),
                },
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
      )}
    </>
  );
};

// ---------------------------------------------------------------- 到货差异

const DiffsTab: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const access = useAccess();
  const canHandle = !!access['purchase:discrepancy:handle'];
  const [keyword, setKeyword] = useState('');
  const [type, setType] = useState<number>();
  const [status, setStatus] = useState<number | undefined>(1);
  const [query, setQuery] = useState<{
    keyword?: string;
    type?: number;
    status?: number;
  }>({
    status: 1,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20, 'pending');
  const [rows, setRows] = useState<Discrepancy[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [handling, setHandling] = useState<Discrepancy>();
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 8 批） */
  const [counts, setCounts] = useState<StatusCounts>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const res = await discrepancyApi.page({ ...query, page, pageSize });
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query, page, pageSize]);
  useEffect(() => {
    load();
  }, [load]);

  const apply = () => {
    setQuery({ keyword: keyword.trim() || undefined, type, status });
    setPage(1);
  };

  const resolutionDetail = (r: Discrepancy) => {
    const parts: string[] = [];
    if (r.discountAmount != null)
      parts.push(
        `折价 ${formatAmount(r.discountAmount, r.currencyCode ?? 'CNY')}`,
      );
    const t = [r.returnCarrier, r.returnTrackingNo].filter(Boolean).join(' ');
    if (t) parts.push(`退货 ${t}`);
    if (r.returnFreight != null)
      parts.push(`运费 ${formatAmount(r.returnFreight, 'CNY')}`);
    if (r.resolution === 7)
      parts.push(
        r.freeOfCharge ? '供应商白送，成本 CNY 0.00' : '按采购价计成本',
      );
    if (r.note) parts.push(r.note);
    return parts.join('；');
  };

  const columns: TableColumnsType<Discrepancy> = [
    {
      title: '采购入库单 · 日期',
      dataIndex: 'grNo',
      width: 160,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.receipt(r.receiptId)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, r.receivedDate ?? '—')}
        </div>
      ),
    },
    {
      title: '供应商',
      dataIndex: 'supplierName',
      width: 150,
      render: (v: string) => <b style={{ color: palette.ink }}>{v || '—'}</b>,
    },
    {
      title: '型号',
      dataIndex: 'model',
      width: 190,
      render: (v: string, r) => (
        <div>
          <b style={{ color: palette.ink }}>{v}</b>
          {sub(
            palette.mute,
            [r.brand, r.category].filter(Boolean).join(' · ') || '—',
          )}
        </div>
      ),
    },
    {
      title: '差异',
      align: 'right' as const,
      dataIndex: 'type',
      width: 100,
      render: (v: number, r) => (
        <DiffTypePill value={v}>
          {r.typeName} {r.quantity}
        </DiffTypePill>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number, r) => (
        <DiffStatusPill value={v}>{r.statusName}</DiffStatusPill>
      ),
    },
    {
      title: '处理方式',
      dataIndex: 'resolutionName',
      width: 240,
      render: (v: string | undefined, r) =>
        v ? (
          <div>
            <b style={{ color: palette.ink }}>{v}</b>
            {resolutionDetail(r) && sub(palette.mute, resolutionDetail(r))}
            {r.purchaseReturnId && r.purchaseReturnNo && (
              <Link
                className="zhul-link zhul-link-doc"
                to={SALES_PATHS.purchaseReturn(r.purchaseReturnId)}
              >
                {r.purchaseReturnNo}
              </Link>
            )}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '来源单号',
      dataIndex: 'poNo',
      width: 160,
      render: (v: string, r: { poId: number }) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            onClick={() => history.push(WAREHOUSE_PATHS.order(r.poId))}
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    personColumn({ title: '采购员', dataIndex: 'purchaserName' }),
    ...auditColumns<Discrepancy>(),
    {
      // lint-ui-ignore row-actions: 到货差异的处理队列，保留文字按钮
      title: '操作',
      key: 'actions',
      width: 100,
      fixed: 'right',
      render: (_, r) =>
        !canHandle ? null : r.status === 1 ? (
          <button
            type="button"
            className="zhul-link"
            onClick={() => setHandling(r)}
          >
            处理
          </button>
        ) : (
          <button
            type="button"
            className="zhul-link"
            onClick={() =>
              modal.confirm({
                title: `重新打开「${r.model} ${r.typeName} ${r.quantity}」？`,
                content: `撤销「${r.resolutionName}」：采购订单数量、库存与订单进度恢复到处理前，差异回到待处理。`,
                okText: '重新打开',
                onOk: async () => {
                  try {
                    await discrepancyApi.reopen(r.id);
                    message.success('已重新打开');
                    load();
                    onChanged();
                  } catch (e) {
                    message.error(readBizError(e).message);
                  }
                },
              })
            }
          >
            重新打开
          </button>
        ),
    },
  ];
  const columnsSet = useColumnSettings('purchase-shipments-diffs', columns, {
    hidden: ['来源单号', '采购员'],
  });

  return (
    <>
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          // 重置回默认视图：待处理
          setKeyword('');
          setType(undefined);
          setStatus(1);
          setQuery({ status: 1 });
          setPage(1);
        }}
        minColumn={130}
      >
        <FilterField label="关键词" span={2} help={HELP.diffKeyword}>
          <Input
            allowClear
            prefix={<Search size={16} />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder="型号、采购入库单号"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status}
            onChange={setStatus}
            options={[
              { value: 1, label: '待处理', count: counts?.[1] },
              { value: 2, label: '已处理', count: counts?.[2] },
            ]}
          />
        </FilterField>
        <FilterField label="差异类型">
          <Select
            allowClear
            placeholder="全部"
            value={type}
            onChange={setType}
            options={[
              { value: 1, label: '少发' },
              { value: 2, label: '不良' },
              { value: 3, label: '多发' },
            ]}
            aria-label="差异类型"
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          loading={loading}
        >
          <Table<Discrepancy>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 默认视图（待处理、没有别的条件）为空写结论，给「查看全部」（UI-139 第 6 批 C5）
              emptyText: listEmpty({
                loading,
                done: query.status === 1 &&
                  !hasFilter({ ...query, status: undefined }) && {
                    title: '到货差异都已处理',
                    onShowAll: () => {
                      setStatus(undefined);
                      setQuery((q) => ({ ...q, status: undefined }));
                      setPage(1);
                    },
                  },
                filtered: hasFilter(query, { status: 1 }),
                keyword: query.keyword,
                noun: '到货差异',
                empty: { title: '还没有到货差异' },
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
      )}
      <HandleDiscrepancyModal
        target={handling}
        onClose={() => setHandling(undefined)}
        onDone={() => {
          setHandling(undefined);
          load();
          onChanged();
        }}
      />
    </>
  );
};

export default SupplierShipments;
