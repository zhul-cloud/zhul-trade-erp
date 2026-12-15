import { Link, useLocation } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Form, Input, Table } from 'antd';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import SourceNos from '@/components/DocFields/SourceNos';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { fillWidth } from '@/components/TableColumns';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { PATHS } from '../components';
import { readBizError } from '../service';
import ArrivalDrawer from './ArrivalDrawer';
import ShippingDrawer from './ShippingDrawer';
import {
  ARRIVAL,
  type ArrivalRow,
  arrivalBreakdown,
  deliveryApi,
  SHIP,
  type ShipRow,
} from './service';

/** 销售管理 → 交付跟进（spec sales/delivery-followup）：给客户发到货清单、发货清单 */
export const HELP = {
  page: '新到的货告诉客户、打包好的货把清单发给客户；清单为英文，不含价格',
  arrivalKeyword: '可搜：订单号、PI 号、客户、型号',
  shipKeyword: '可搜：出库单号、订单号、客户、型号',
} as const;

type Tab = 'arrival' | 'ship';
type Filters = { keyword?: string; status?: number };

const DEFAULT_STATUS: Record<Tab, number> = {
  arrival: ARRIVAL.NEW,
  ship: SHIP.PENDING,
};

const mmdd = (v?: string) => (v ? v.slice(5, 10) : '');

const DeliveryPage: React.FC = () => {
  const { palette } = useAppTheme();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  /** 从「清单已生成」的通知进来：直接打开那张单的抽屉 */
  const openId = Number(params.get('open')) || undefined;
  const [tab, setTab] = useState<Tab>(
    params.get('tab') === 'ship' ? 'ship' : 'arrival',
  );
  const [form] = Form.useForm<Filters>();
  const [filters, setFilters] = useState<Filters>(() => {
    const s = Number(params.get('status'));
    return { status: s > 0 ? s : DEFAULT_STATUS[tab] };
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [arrivals, setArrivals] = useState<ArrivalRow[]>([]);
  const [ships, setShips] = useState<ShipRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<StatusCounts>();
  /** 两个页签的待办数：页签上显示「到货 4」「发货 3」 */
  const [tabCounts, setTabCounts] = useState<Record<Tab, number | undefined>>({
    arrival: undefined,
    ship: undefined,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [arrivalOpen, setArrivalOpen] = useState<number>();
  const [shipOpen, setShipOpen] = useState<number>();

  // 抽屉关掉后再点同一条通知（地址没变，只有 key 变）也要能打开
  useEffect(() => {
    if (!openId) return;
    if (params.get('tab') === 'ship') setShipOpen(openId);
    else setArrivalOpen(openId);
  }, [openId, location.key]);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q = {
      page,
      pageSize,
      status: filters.status,
      keyword: filters.keyword?.trim() || undefined,
    };
    try {
      const res =
        tab === 'arrival'
          ? await deliveryApi.arrivals(q)
          : await deliveryApi.shipments(q);
      if (!current()) return;
      if (tab === 'arrival') setArrivals(res.records as ArrivalRow[]);
      else setShips(res.records as ShipRow[]);
      setTotal(res.total);
      setCounts(res.statusCounts);
      const todo = res.statusCounts?.[DEFAULT_STATUS[tab]] ?? 0;
      setTabCounts((c) => ({ ...c, [tab]: todo }));
    } catch (e) {
      if (!current()) return;
      setArrivals([]);
      setShips([]);
      setTotal(0);
      setCounts(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [tab, page, pageSize, filters, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  // 另一个页签的待办数只取一次数量，页签上能看到
  useEffect(() => {
    const other: Tab = tab === 'arrival' ? 'ship' : 'arrival';
    if (tabCounts[other] !== undefined) return;
    const fetch =
      other === 'arrival' ? deliveryApi.arrivals : deliveryApi.shipments;
    fetch({ page: 1, pageSize: 1 })
      .then((r) =>
        setTabCounts((c) => ({
          ...c,
          [other]: r.statusCounts?.[DEFAULT_STATUS[other]] ?? 0,
        })),
      )
      .catch(() => undefined);
  }, [tab, tabCounts]);

  const switchTab = (k: string) => {
    const next = k as Tab;
    const d = { status: DEFAULT_STATUS[next] };
    form.resetFields();
    form.setFieldsValue({ ...d, keyword: undefined });
    setTab(next);
    setFilters(d);
    setCounts(undefined);
    setPage(1);
  };
  const searchNow = () => {
    setFilters(form.getFieldsValue());
    setPage(1);
  };
  const showStatus = (status?: number) => {
    form.setFieldValue('status', status);
    setFilters((f) => ({ ...f, status }));
    setPage(1);
  };

  const sub = (t?: React.ReactNode) =>
    t ? <div style={{ fontSize: 12, color: palette.mute }}>{t}</div> : null;
  const dash = <span style={{ color: palette.mute }}>—</span>;

  const arrivalColumns: TableColumnsType<ArrivalRow> = [
    {
      title: '订单号 · 销售日期',
      dataIndex: 'soNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={PATHS.order(r.soId)}>{v}</Link>
          </CopyText>
          {sub(
            [r.salesDate, r.stockType === 2 ? '期货' : '现货']
              .filter(Boolean)
              .join(' · '),
          )}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      ...fillWidth(200),
      render: (v: string, r) => (
        <CustomerCell
          name={v}
          country={r.customerCountry}
          type={r.customerType}
          contact={r.customerContact}
        />
      ),
    },
    {
      title: '到货',
      key: 'arrival',
      width: 260,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              role="progressbar"
              aria-valuenow={r.arrivedQty}
              aria-valuemax={r.totalQty}
              style={{
                width: 64,
                height: 6,
                borderRadius: 3,
                background: palette.track,
                overflow: 'hidden',
                flex: 'none',
              }}
            >
              <span
                style={{
                  display: 'block',
                  height: 6,
                  width: `${r.totalQty ? (r.arrivedQty * 100) / r.totalQty : 0}%`,
                  background: palette.primary,
                }}
              />
            </span>
            <span className="num" style={{ whiteSpace: 'nowrap' }}>
              已到 {r.arrivedQty} / {r.totalQty} 件
            </span>
          </div>
          <div
            style={{ fontSize: 12, color: palette.mute, whiteSpace: 'nowrap' }}
          >
            {r.newQty > 0 && (
              <b style={{ color: palette.primary, fontWeight: 600 }}>
                新到 {r.newQty} 件 ·{' '}
              </b>
            )}
            {arrivalBreakdown(r)}
          </div>
        </div>
      ),
    },
    {
      title: '上次到货清单',
      key: 'last',
      width: 130,
      render: (_, r) =>
        r.lastExportAt ? (
          <div title={r.lastExportBy ? `导出人 ${r.lastExportBy}` : undefined}>
            <span className="num">{mmdd(r.lastExportAt)}</span>
            {sub(`已到 ${r.lastArrivedQty ?? 0} 件`)}
          </div>
        ) : (
          dash
        ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => (r.piNo ? <SourceNos refs={[{ no: r.piNo }]} /> : dash),
    },
    ...auditColumns<ArrivalRow>(),
    {
      title: '操作',
      key: 'op',
      fixed: 'right',
      width: rowActionsWidth(0, '到货清单'),
      render: (_, r) => (
        <RowActions
          primary={{
            key: 'arrival',
            label: '到货清单',
            onClick: () => setArrivalOpen(r.soId),
          }}
        />
      ),
    },
  ];

  const shipColumns: TableColumnsType<ShipRow> = [
    {
      title: '出库单号 · 打包日期',
      dataIndex: 'obNo',
      width: 180,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={PATHS.outbound(r.outboundId)}>{v}</Link>
          </CopyText>
          {sub(
            [
              r.packedAt?.slice(0, 10),
              r.outboundStatus === 3 ? '已交货代' : '已打包',
              r.mateObNos.length ? `合并 ${r.mateObNos.length + 1} 张` : '',
            ]
              .filter(Boolean)
              .join(' · '),
          )}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      ...fillWidth(200),
      render: (v: string, r) => (
        <CustomerCell
          name={v}
          country={r.customerCountry}
          type={r.customerType}
          contact={r.customerContact}
        />
      ),
    },
    {
      title: '订单号',
      dataIndex: 'soNo',
      width: 150,
      render: (v: string, r) =>
        v ? <SourceNos refs={[{ no: v, href: PATHS.order(r.soId) }]} /> : dash,
    },
    {
      title: '箱数 · 毛重',
      key: 'boxes',
      width: 110,
      render: (_, r) => (
        <div className="num">
          {r.boxCount} 箱
          {sub(
            r.grossWeight != null
              ? `${Number(r.grossWeight).toFixed(2)} kg`
              : undefined,
          )}
        </div>
      ),
    },
    {
      title: '箱照',
      key: 'photos',
      width: 140,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
          <span className="num">
            已拍 {r.photoBoxCount} / {r.boxCount} 箱
          </span>
          {r.unassignedPhotoCount > 0 && (
            <CellAlert>{r.unassignedPhotoCount} 张未归箱</CellAlert>
          )}
          {r.boxCount > 1 && !r.groupPhoto && <CellAlert>缺合照</CellAlert>}
        </div>
      ),
    },
    {
      title: '上次发货清单',
      key: 'last',
      width: 130,
      render: (_, r) =>
        r.lastExportAt ? (
          <div
            style={{ display: 'grid', gap: 2, justifyItems: 'start' }}
            title={r.lastExportBy ? `导出人 ${r.lastExportBy}` : undefined}
          >
            <span className="num">{mmdd(r.lastExportAt)}</span>
            {r.repackedAfterExport && <CellAlert>打包后又改过</CellAlert>}
          </div>
        ) : (
          dash
        ),
    },
    ...auditColumns<ShipRow>(),
    {
      title: '操作',
      key: 'op',
      fixed: 'right',
      width: rowActionsWidth(0, '发货清单'),
      render: (_, r) => (
        <RowActions
          primary={{
            key: 'ship',
            label: '发货清单',
            onClick: () => setShipOpen(r.outboundId),
          }}
        />
      ),
    },
  ];

  const arrivalSet = useColumnSettings(
    'sales-delivery-arrival',
    arrivalColumns,
    {
      hidden: ['来源单号'],
    },
  );
  const shipSet = useColumnSettings('sales-delivery-ship', shipColumns);

  const statusOptions =
    tab === 'arrival'
      ? [
          {
            value: ARRIVAL.NEW,
            label: '有新到货',
            count: counts?.[ARRIVAL.NEW],
          },
          {
            value: ARRIVAL.TOLD,
            label: '没有新到货',
            count: counts?.[ARRIVAL.TOLD],
          },
          {
            value: ARRIVAL.NONE,
            label: '还没到货',
            count: counts?.[ARRIVAL.NONE],
          },
        ]
      : [
          {
            value: SHIP.PENDING,
            label: '待发清单',
            count: counts?.[SHIP.PENDING],
          },
          { value: SHIP.SENT, label: '已发清单', count: counts?.[SHIP.SENT] },
          {
            value: SHIP.STALE,
            label: '超期未发',
            count: counts?.[SHIP.STALE],
          },
        ];

  const isDefault =
    filters.status === DEFAULT_STATUS[tab] &&
    !hasFilter({ ...filters, status: undefined });
  const otherCount =
    tab === 'arrival' ? counts?.[ARRIVAL.TOLD] : counts?.[SHIP.SENT];
  const emptyText = listEmpty({
    loading,
    error,
    onRetry: load,
    done: isDefault && {
      title:
        tab === 'arrival' ? '新到的货都已告知客户' : '发货清单都已发给客户',
      description:
        tab === 'arrival'
          ? '有货验收入库后会出现在这里'
          : '仓库打包后会出现在这里',
      onShowAll: () => showStatus(undefined),
      action: otherCount ? (
        <Button
          onClick={() =>
            showStatus(tab === 'arrival' ? ARRIVAL.TOLD : SHIP.SENT)
          }
        >
          看{tab === 'arrival' ? '没有新到货的' : '已发清单'} · {otherCount}
        </Button>
      ) : undefined,
    },
    filtered: hasFilter(filters),
    keyword: filters.keyword?.trim() || undefined,
    noun: tab === 'arrival' ? '订单' : '销售出库单',
    empty: {
      title: tab === 'arrival' ? '没有进行中的订单' : '还没有打包的出库单',
      description:
        tab === 'arrival' ? '订单生成后会出现在这里' : '仓库打包后会出现在这里',
    },
  });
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
      <PageHeader help={HELP.page} />
      <ViewTabs
        queue
        activeKey={tab}
        onChange={switchTab}
        items={[
          { key: 'arrival', label: '到货', count: tabCounts.arrival },
          { key: 'ship', label: '发货', count: tabCounts.ship },
        ]}
      />
      <Form form={form} initialValues={filters} component={false}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            const d = { status: DEFAULT_STATUS[tab] };
            form.resetFields();
            form.setFieldsValue({ ...d, keyword: undefined });
            setFilters(d);
            setPage(1);
          }}
          minColumn={110}
        >
          <FilterField
            label="关键词"
            span={2}
            help={tab === 'arrival' ? HELP.arrivalKeyword : HELP.shipKeyword}
          >
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder={
                  tab === 'arrival'
                    ? '订单号、PI 号、客户、型号'
                    : '出库单号、订单号、客户、型号'
                }
                aria-label="关键词"
                onPressEnter={searchNow}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number> options={statusOptions} />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>
      {tab === 'arrival' ? (
        <MainCard
          settings={arrivalSet.settings}
          count={error ? undefined : total}
          unit="张"
          loading={loading}
        >
          <Table<ArrivalRow>
            rowKey="soId"
            loading={loading}
            columns={arrivalSet.columns}
            dataSource={arrivals}
            scroll={{ x: tableScrollX(arrivalSet.columns) }}
            locale={{ emptyText }}
            pagination={pagination}
          />
        </MainCard>
      ) : (
        <MainCard
          settings={shipSet.settings}
          count={error ? undefined : total}
          unit="张"
          loading={loading}
        >
          <Table<ShipRow>
            rowKey="outboundId"
            loading={loading}
            columns={shipSet.columns}
            dataSource={ships}
            scroll={{ x: tableScrollX(shipSet.columns) }}
            locale={{ emptyText }}
            pagination={pagination}
          />
        </MainCard>
      )}
      <ArrivalDrawer
        soId={arrivalOpen}
        onClose={() => setArrivalOpen(undefined)}
        onExported={load}
      />
      <ShippingDrawer
        outboundId={shipOpen}
        onClose={() => setShipOpen(undefined)}
        onChanged={load}
      />
    </div>
  );
};

export default DeliveryPage;
