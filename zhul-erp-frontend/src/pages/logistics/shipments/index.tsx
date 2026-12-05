import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Checkbox, DatePicker, Input, Select, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import { Inbox, Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import SourceNos from '@/components/DocFields/SourceNos';
import { ellipsisRender } from '@/components/EllipsisText';
import { ErrorState, hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { Card, MigratedPill, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { DOC_PATHS } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  groupIds,
  kg,
  LOGISTICS_PATHS,
  PackTag,
  ShStatusPill,
} from '../components';
import {
  FORWARDER_TONE,
  type Forwarder,
  forwarderApi,
  type Logistics,
  logisticsApi,
  type PendingGroup,
  readBizError,
} from '../service';

const sub = (color: string, text: React.ReactNode) => (
  <div style={{ fontSize: 12, color }}>{text}</div>
);

/** 待出运的货：按客户 + 货代分组，勾选后新建出运单 */
const PendingPanel: React.FC<{
  canEdit: boolean;
  version: number;
  onGroups?: (n: number) => void;
}> = ({ canEdit, version, onGroups }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [groups, setGroups] = useState<PendingGroup[]>([]);
  /** 取失败时就地写原因加重试：这是待办面板，不能取不到就整块消失（UI-139 第 6 批 C6） */
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  /** key: ob-{id} / sd-{id} */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string>();

  // version、retry 变了就重新取数
  useEffect(() => {
    let live = true;
    setError(undefined);
    logisticsApi
      .pending()
      .then((g) => {
        if (!live) return;
        setGroups(g);
        onGroups?.(g.length);
        // 默认都不勾，由人勾选：一个客户的货可能要分几张运单、填不同的运费
        setPicked(new Set());
      })
      .catch((e) => {
        if (!live) return;
        setGroups([]);
        setError(readBizError(e).message);
      });
    return () => {
      live = false;
    };
  }, [version, retry]);

  if (error)
    return (
      <Card style={{ padding: 0, marginBottom: 20 }}>
        <ErrorState
          compact
          message={`待出运的货没能加载：${error}`}
          onRetry={() => setRetry((n) => n + 1)}
        />
      </Card>
    );
  if (groups.length === 0) return null;

  const toggle = (key: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });

  const create = async (g: PendingGroup) => {
    const outboundIds = g.outbounds
      .filter((o) => picked.has(`ob-${o.id}`))
      .map((o) => o.id);
    const directShipmentIds = g.directs
      .filter((d) => picked.has(`sd-${d.id}`))
      .map((d) => d.id);
    const key = `${g.customerId}-${g.forwarderId}`;
    setBusy(key);
    try {
      const sh = await logisticsApi.create({
        customerId: g.customerId,
        forwarderId: g.forwarderId,
        outboundIds,
        directShipmentIds,
      });
      message.success(`已新建出运单 ${sh.shNo}`);
      history.push(`${LOGISTICS_PATHS.shipments}/${sh.id}`);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Card style={{ padding: 18, marginBottom: 20 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <Inbox size="1em" style={{ color: palette.link }} />
        <b style={{ color: palette.ink }}>
          待出运的货（已交货代，还没放进出运单）
        </b>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: palette.mute }}>
          按客户分组，勾选要放进同一张运单的货
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fill, minmax(min(460px, 100%), 1fr))',
          gap: 12,
        }}
      >
        {groups.map((g) => {
          const key = `${g.customerId}-${g.forwarderId}`;
          const keys = [
            ...g.outbounds.map((o) => `ob-${o.id}`),
            ...g.directs.map((d) => `sd-${d.id}`),
          ];
          const n = keys.filter((k) => picked.has(k)).length;
          return (
            <div
              key={key}
              style={{
                padding: 14,
                borderRadius: 10,
                background: palette.inset,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <Checkbox
                  checked={n === keys.length}
                  indeterminate={n > 0 && n < keys.length}
                  onChange={(e) => {
                    for (const k of keys) toggle(k, e.target.checked);
                  }}
                  aria-label={`全选 ${g.customerName ?? ''}`}
                />
                {/* 客户、货代在左占满剩余宽度，按钮固定右上：名称长短不同的卡排法一致（UI-126） */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <CustomerCell
                    name={g.customerName}
                    country={g.customerCountry}
                    type={g.customerType}
                    contact={g.customerContact}
                  />
                  <Pill tone="gray">{g.forwarderName}</Pill>
                </div>
                {canEdit && (
                  <Button
                    size="small"
                    icon={<Plus size="1em" />}
                    disabled={n === 0}
                    loading={busy === key}
                    onClick={() => create(g)}
                  >
                    新建出运单
                  </Button>
                )}
              </div>
              {g.outbounds.map((o) => (
                <div
                  key={o.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    padding: '3px 0',
                  }}
                >
                  <Checkbox
                    checked={picked.has(`ob-${o.id}`)}
                    onChange={(e) => {
                      // 合并打包的同组单一起勾选
                      for (const x of groupIds(o))
                        toggle(`ob-${x}`, e.target.checked);
                    }}
                    aria-label={`选择 ${o.obNo}`}
                  />
                  <b style={{ color: palette.ink }}>{o.obNo}</b>
                  <span style={{ color: palette.mute }}>
                    {o.soNo} · {o.boxCount} 箱 · {kg(o.chargeableWeight)}
                  </span>
                  {(o.packMates?.length ?? 0) > 0 && <PackTag ob={o} />}
                  <span style={{ flex: 1 }} />
                  <span style={{ color: palette.sub }}>
                    {[o.courier?.carrier, o.courier?.trackingNo]
                      .filter(Boolean)
                      .join(' ')}
                  </span>
                  {(o.packMates?.length ?? 0) > 0 && (
                    // 同组的单共用一批箱子，只能一起出运；要分开先拆开合并打包（后端也按整组校验）
                    <span
                      style={{
                        flexBasis: '100%',
                        paddingLeft: 24,
                        fontSize: 12,
                        color: palette.mute,
                      }}
                    >
                      同一批箱子，只能一起出运。要分开，先到
                      <Link to={DOC_PATHS.outbound(o.id)}>销售出库单</Link>
                      撤销交货代并拆开合并打包
                    </span>
                  )}
                </div>
              ))}
              {g.directs.map((d) => (
                <div
                  key={d.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    padding: '3px 0',
                  }}
                >
                  <Checkbox
                    checked={picked.has(`sd-${d.id}`)}
                    onChange={(e) => toggle(`sd-${d.id}`, e.target.checked)}
                    aria-label={`选择 ${d.sdNo}`}
                  />
                  <b style={{ color: palette.ink }}>{d.sdNo}</b>
                  <span style={{ color: palette.mute }}>
                    {d.soNos.join('、')} · 直发货代 · 待确认实收
                  </span>
                  <span style={{ flex: 1 }} />
                  <span style={{ color: palette.sub }}>
                    {[d.carrier, d.trackingNo].filter(Boolean).join(' ')}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </Card>
  );
};

const Shipments: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['logistics:shipment:edit'];
  const [forwarders, setForwarders] = useState<Forwarder[]>([]);
  const [keyword, setKeyword] = useState('');
  const [forwarderId, setForwarderId] = useState<number>();
  const [status, setStatus] = useState<number>();
  const [query, setQuery] = useState<{
    keyword?: string;
    forwarderId?: number;
    status?: number;
    shippedFrom?: string;
    shippedTo?: string;
  }>({});
  /** 出运日期（规范 logistics/shipment「出运单页」的筛选项），点「查询」生效 */
  const [shipped, setShipped] = useState<[Dayjs, Dayjs] | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Logistics[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 7 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const [version, setVersion] = useState(0);
  /** 「待出运的货」有几组：空态里只在面板显示时才说「在上面勾选」 */
  const [pendingGroups, setPendingGroups] = useState(0);

  useEffect(() => {
    forwarderApi
      .list()
      .then(setForwarders)
      .catch(() => setForwarders([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const res = await logisticsApi.page({ page, pageSize, ...query });
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, query]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）；待出运的货也重取（新建出运单后回来，刚放进去的货要消失）。
  // 筛选、重置只管下面的出运单列表，不动待出运面板：否则即查一改状态就清掉面板里刚勾好的货（UI-139 第 6 批复审）
  useOnReactivate(() => {
    load();
    setVersion((v) => v + 1);
  });

  const columns: TableColumnsType<Logistics> = [
    {
      title: '出运单号 · 出运日期',
      dataIndex: 'shNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.logistics(r.id)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, r.shippedDate ?? '—')}
          {r.migrated && (
            <div style={{ marginTop: 4 }}>
              <MigratedPill migrated />
            </div>
          )}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      ...fillWidth(180),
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
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number, r) => (
        <ShStatusPill value={v}>{r.statusName}</ShStatusPill>
      ),
    },
    {
      title: '运费',
      align: 'right',
      dataIndex: 'freight',
      width: 130,
      render: (v: number | null | undefined, r) =>
        v === null || v === undefined ? (
          '—'
        ) : (
          <div>
            {formatAmount(v, 'CNY')}
            {r.customerForwarder && sub(palette.mute, '送货运费')}
          </div>
        ),
    },
    {
      title: '对账',
      dataIndex: 'reconciled',
      width: 80,
      render: (v: boolean, r) =>
        r.status !== 2 ? (
          '—'
        ) : r.customerForwarder ? (
          <span style={{ color: palette.mute }}>不对账</span>
        ) : v ? (
          <Pill tone="green">已对账</Pill>
        ) : (
          <Pill tone="gray">未对账</Pill>
        ),
    },
    {
      title: '货代',
      dataIndex: 'forwarderName',
      width: 150,
      render: (v: string, r) => (
        <div>
          {ellipsisRender(v)}
          {r.customerForwarder && (
            <div>
              <Pill
                tone={
                  r.pickup ? FORWARDER_TONE.pickup : FORWARDER_TONE.customer
                }
              >
                {r.pickup ? '上门取件' : '客户指定'}
              </Pill>
            </div>
          )}
        </div>
      ),
    },
    {
      title: '箱数 · 计费重',
      key: 'boxes',
      width: 130,
      render: (_, r) =>
        r.boxCount ? (
          `${r.boxCount} 箱 · ${kg(r.chargeableWeight)}`
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '运单号',
      key: 'waybill',
      width: 150,
      render: (_, r) =>
        r.waybillNo ? (
          <div>
            <b style={{ color: palette.ink }}>{r.carrier}</b>
            {sub(palette.mute, r.waybillNo)}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>
            {r.customerForwarder && r.status === 2
              ? r.pickup
                ? '客户安排取件'
                : '客户安排'
              : '—'}
          </span>
        ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 178,
      render: (_, r) =>
        r.firstModel ? (
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 600,
                color: palette.ink,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {r.firstModel} × {r.firstQty}
            </div>
            {sub(
              palette.mute,
              `${r.outboundCount} 张出库单 · ${r.totalQuantity ?? 0} 件`,
            )}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '品牌',
      dataIndex: 'brands',
      width: 120,
      render: (v?: string[]) => <TagList values={v} label="品牌" />,
    },
    {
      title: '品类',
      dataIndex: 'categories',
      width: 130,
      render: (v?: string[]) => <TagList values={v} label="品类" />,
    },
    {
      title: '来源单号',
      key: 'outbounds',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={(r.outboundNos ?? []).map((no, i) => ({
            no,
            href: r.outboundIds?.[i]
              ? DOC_PATHS.outbound(r.outboundIds[i])
              : undefined,
          }))}
        />
      ),
    },
    personColumn({ title: '业务员', dataIndex: 'ownerName' }),
    ...auditColumns<Logistics>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('logistics-shipments', columns, {
    hidden: [
      '箱数 · 计费重',
      '运单号',
      '型号 · 数量',
      '品牌',
      '品类',
      '业务员',
    ],
  });

  const apply = () => {
    setQuery({
      keyword: keyword.trim() || undefined,
      forwarderId,
      status,
      shippedFrom: shipped?.[0].format('YYYY-MM-DD'),
      shippedTo: shipped?.[1].format('YYYY-MM-DD'),
    });
    setPage(1);
  };

  return (
    <div>
      <PageHeader help="同一客户、同一货代的货合成一票：生成 CI/PL，货代申报后登记运单号、面单和运费" />
      <PendingPanel
        canEdit={canEdit}
        version={version}
        onGroups={setPendingGroups}
      />
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          setKeyword('');
          setForwarderId(undefined);
          setStatus(undefined);
          setShipped(null);
          setQuery({});
          setPage(1);
        }}
        minColumn={130}
        moreCount={query.shippedFrom ? 1 : 0}
        more={
          <FilterField label="出运日期" span={2}>
            <DatePicker.RangePicker
              style={{ width: '100%' }}
              aria-label="出运日期"
              value={shipped}
              onChange={(v) => setShipped(v?.[0] && v[1] ? [v[0], v[1]] : null)}
            />
          </FilterField>
        }
      >
        <FilterField
          label="关键词"
          span={2}
          help="可搜：出运单号、运单号、销售订单编号、客户名称"
        >
          <Input
            allowClear
            prefix={<Search size="1em" />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder="出运单号、运单号、订单编号"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status}
            onChange={setStatus}
            options={[
              { value: 1, label: '待出运', count: counts?.[1] },
              { value: 2, label: '已出运', count: counts?.[2] },
              { value: 3, label: '已作废', count: counts?.[3] },
            ]}
          />
        </FilterField>
        <FilterField label="货代">
          <Select
            allowClear
            value={forwarderId}
            onChange={setForwarderId}
            placeholder="全部"
            options={forwarders.map((f) => ({ value: f.id, label: f.name }))}
            aria-label="货代"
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
        >
          <Table<Logistics>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 有生效的条件时写「没有符合条件的出运单」并给「清空筛选」；首次使用只在面板真的显示时提它（UI-139 第 6 批 C5）
              emptyText: listEmpty({
                loading,
                filtered: hasFilter(query),
                keyword: query.keyword,
                noun: '出运单',
                empty: {
                  title: '还没有出运单',
                  description:
                    pendingGroups > 0
                      ? '在上面「待出运的货」里勾选后新建'
                      : '货交到货代后会出现在「待出运的货」里，再勾选新建',
                },
              }),
            }}
            pagination={{
              ...PAGER_STYLE,
              current: page,
              pageSize,
              total,
              onChange: (p: number, s: number) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}
    </div>
  );
};

export default Shipments;
