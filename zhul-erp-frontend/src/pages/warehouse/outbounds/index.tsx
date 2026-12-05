import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Input, Table } from 'antd';
import { Car, CircleCheck, Inbox, Info, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import { ellipsisRender } from '@/components/EllipsisText';
import { listEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  SelectionCount,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import {
  fillWidth,
  personColumn,
  selectionLabels,
} from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import {
  kg,
  LOGISTICS_PATHS,
  ObStatusPill,
  PackTag,
} from '@/pages/logistics/components';
import {
  type Outbound,
  outboundApi,
  readBizError,
} from '@/pages/logistics/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { DOC_PATHS, distinctOf, sub } from '../components';
import { HandOverModal, PackDrawer } from './dialogs';

type Tab = 'pending' | 'packed' | 'handed' | 'all';

const STATUS: Record<Tab, number | undefined> = {
  pending: 1,
  packed: 2,
  handed: 3,
  all: undefined,
};

/** 合并打包最多几张 */
const MERGE_MAX = 20;

const Outbounds: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess();
  const canPack = !!access['warehouse:outbound:pack'];
  const url = useUrlFilter();
  const [tab, setTab] = useState<Tab>(
    url.tab === 'packed' || url.tab === 'handed' || url.tab === 'all'
      ? url.tab
      : 'pending',
  );
  const [counts, setCounts] = useState<{ pending: number; packed: number }>();
  const [keyword, setKeyword] = useState(url.keyword);
  const [query, setQuery] = useState(url.keyword || undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Outbound[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [packing, setPacking] = useState<number>();
  const [merging, setMerging] = useState<number[]>();
  const [selected, setSelected] = useState<Outbound[]>([]);
  const [handing, setHanding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const res = await outboundApi.page({
        page,
        pageSize,
        keyword: query,
        status: STATUS[tab],
        all: tab === 'all',
      });
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [tab, query, page, pageSize]);

  const refreshCounts = useCallback(() => {
    outboundApi
      .counts()
      .then(setCounts)
      .catch(() => setCounts(undefined));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);
  useEffect(refreshCounts, [refreshCounts]);

  const changed = () => {
    load();
    refreshCounts();
  };

  const selectable = (tab === 'pending' || tab === 'packed') && canPack;

  /** 勾选变化；合并打包了的单同组一起勾选或取消，不在本页的同组单取详情补上 */
  const select = async (keys: React.Key[]) => {
    const pool = new Map<number, Outbound>(
      [...selected, ...rows].map((r) => [r.id, r]),
    );
    const prev = new Set(selected.map((r) => r.id));
    const next = new Set(keys.map(Number));
    for (const r of pool.values()) {
      if (!r.packId || next.has(r.id) === prev.has(r.id)) continue;
      for (const x of [r.id, ...(r.packMates ?? []).map((m) => m.id)])
        if (next.has(r.id)) next.add(x);
        else next.delete(x);
    }
    const missing = [...next].filter((x) => !pool.has(x));
    try {
      for (const o of await Promise.all(missing.map(outboundApi.detail)))
        pool.set(o.id, o);
    } catch (e) {
      message.error(readBizError(e).message);
      return;
    }
    setSelected(
      [...next].map((x) => pool.get(x)).filter((r): r is Outbound => !!r),
    );
  };

  /** 不能和已选的单一起处理：合并打包要同一客户、同一货代；交货代要同一货代 */
  const conflicts = (r: Outbound) => {
    const first = selected[0];
    if (!first || selected.some((s) => s.id === r.id)) return false;
    if (first.forwarderId !== r.forwarderId) return true;
    return (
      tab === 'pending' &&
      (first.customerId !== r.customerId || selected.length >= MERGE_MAX)
    );
  };

  /** 待打包、已打包页签的行内主操作：打包、修改装箱 */
  /** 待打包、待交货代的主动作：带文字的小按钮（工作队列，UI-139 C9） */
  const packLabel = tab === 'pending' ? '打包' : '修改装箱';
  const canPackHere = canPack && (tab === 'pending' || tab === 'packed');

  const columns: TableColumnsType<Outbound> = [
    {
      title: '出库单号 · 通知日期',
      dataIndex: 'obNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.outbound(r.id)}>{v}</Link>
          </CopyText>
          {sub(palette.mute, formatDateTime(r.createTime).slice(0, 10))}
          {(r.packMates?.length ?? 0) > 0 && <PackTag ob={r} />}
        </div>
      ),
    },
    {
      title: '客户',
      key: 'customer',
      ...fillWidth(150),
      render: (_, r) => <CustomerCell name={r.customerName} />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (v: number, r) => (
        <div>
          <ObStatusPill value={v}>{r.statusName}</ObStatusPill>
          {r.source === 2 && sub(palette.orange, r.sourceName)}
        </div>
      ),
    },
    {
      title: '货代',
      dataIndex: 'forwarderName',
      // 140：「Prime Freight Shanghai」这类货代名在 1366 下放得下；客户列吃剩余宽度（UI-139 C10）
      width: 140,
      render: (v: string, r) => (
        <div>
          {ellipsisRender(v)}
          {/* 第二行小字：标签叠两行会把行撑到 73（UI-117） */}
          {r.pickupLabel && (
            <div
              style={{ fontSize: 12, color: palette.sub }}
              title={r.pickupLabel}
            >
              上门取件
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
          <div>
            {r.boxCount} 箱 · {kg(r.chargeableWeight)}
            {r.packId && sub(palette.mute, '整组')}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '国内快递',
      key: 'courier',
      width: 170,
      render: (_, r) =>
        r.courier ? (
          <div>
            <b style={{ color: palette.ink }}>{r.courier.carrier}</b>
            {sub(
              palette.mute,
              `${r.courier.trackingNo ?? ''}${
                r.courier.outboundCount > 1
                  ? ` · ${r.courier.outboundCount} 单共用`
                  : ''
              }`,
            )}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '型号 · 数量',
      key: 'items',
      width: 176,
      render: (_, r) => (
        <ModelQtyCell
          items={r.items}
          totalQty={r.totalQuantity}
          docLabel={`${r.obNo} · ${r.customerName ?? ''}`}
          onOpenDetail={() => history.push(DOC_PATHS.outbound(r.id))}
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
      key: 'so',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={[{ no: r.soNo, href: LOGISTICS_PATHS.salesOrder(r.soId) }]}
        />
      ),
    },
    personColumn({ title: '业务员', dataIndex: 'ownerName' }),
    ...auditColumns<Outbound>(),
    {
      title: '操作',
      key: 'actions',
      // 单号已能点进详情，不再放重复的「查看」（用户决定 4）；已交货代、全部视图没有行内动作时整列不显示
      width: rowActionsWidth(0, packLabel),
      ...actionsColumnHidden(canPackHere),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          primary={
            canPackHere && {
              key: 'pack',
              label: packLabel,
              onClick: () => setPacking(r.id),
            }
          }
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('warehouse-outbounds', columns, {
    // 仓管打包要知道装什么：型号 · 数量、来源单号默认显示；国内快递（待打包时为空）、箱数 · 计费重收进「列」
    hidden: ['箱数 · 计费重', '国内快递', '品牌', '品类', '业务员'],
  });

  const apply = () => {
    setQuery(keyword.trim() || undefined);
    setPage(1);
  };
  const changeTab = (t: Tab) => {
    setTab(t);
    setPage(1);
    setSelected([]);
  };

  return (
    <div>
      <PageHeader help="按业务员的发货通知打包：逐箱登记尺寸、重量和箱内型号，交国内快递发往深圳货代；同一客户、同一货代的几张单可以合并打包" />
      <FilterCard
        instant
        onSearch={apply}
        onReset={() => {
          setKeyword('');
          setQuery(undefined);
          changeTab('pending');
        }}
      >
        <FilterField
          label="关键词"
          span={2}
          help="可搜：销售出库单号、销售订单编号、出库型号、国内快递单号、客户名称"
        >
          <Input
            allowClear
            prefix={<Search size="1em" />}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={apply}
            placeholder="出库单号、订单编号、客户"
            aria-label="关键词"
          />
        </FilterField>
        <FilterField
          label="状态"
          // 帮助图标固定显示，写各状态共用的说明，前缀宽度不随所选状态跳动（UI-139 C12）；
          // 合并打包只留一句入口说明，分摊规则在勾选后的提示里
          help="待交货代可勾选同一家货代的销售出库单合成一票快递；已交货代、还没放进出运单的，可以在详情里撤销交货代；「全部」含已撤回的发货通知"
        >
          <StatusSelect<Tab>
            value={tab === 'all' ? undefined : tab}
            onChange={(t) => changeTab(t ?? 'all')}
            options={[
              { value: 'pending', label: '待打包', count: counts?.pending },
              { value: 'packed', label: '待交货代', count: counts?.packed },
              { value: 'handed', label: '已交货代' },
            ]}
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          // 结果数交给 MainCard（单据按「张」），所选状态已写在状态下拉里（UI-139 C15）
          count={selectable && selected.length > 0 ? undefined : total}
          unit="张"
          loading={loading}
          left={
            selectable && selected.length > 0 ? (
              <>
                <CircleCheck size="1em" style={{ color: palette.link }} />
                <SelectionCount
                  count={selected.length}
                  unit="张"
                  extra={
                    <span style={{ color: palette.sub }}>
                      {tab === 'pending'
                        ? `${selected[0].customerName ?? ''} · ${selected[0].forwarderName ?? ''}`
                        : selected[0].forwarderName}
                      {tab === 'packed' &&
                        selected.some((r) => r.packId) &&
                        ' · 合并打包的同组单已一起选中'}
                    </span>
                  }
                  onClear={() => setSelected([])}
                />
              </>
            ) : undefined
          }
          right={
            selectable &&
            selected.length > 0 && (
              <>
                {rows.some(conflicts) && (
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    <Info size="1em" />{' '}
                    {tab === 'pending'
                      ? selected.length >= MERGE_MAX
                        ? `一次最多合并 ${MERGE_MAX} 张`
                        : '灰掉的单客户或货代不同，不能一起合并'
                      : '灰掉的单货代不同，不能一起交货代'}
                  </span>
                )}
                {tab === 'pending' ? (
                  <ReasonButton
                    type="primary"
                    icon={<Inbox size="1em" />}
                    disabledReason={
                      selected.length < 2 ? '再选一张才能合并打包' : undefined
                    }
                    onClick={() => setMerging(selected.map((r) => r.id))}
                  >
                    合并打包
                  </ReasonButton>
                ) : (
                  <Button
                    type="primary"
                    icon={<Car size="1em" />}
                    onClick={() => setHanding(true)}
                  >
                    交货代
                  </Button>
                )}
              </>
            )
          }
        >
          <Table<Outbound>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            rowSelection={
              selectable
                ? {
                    selectedRowKeys: selected.map((r) => r.id),
                    preserveSelectedRowKeys: true,
                    onChange: select,
                    ...selectionLabels(
                      (r: Outbound) => r.obNo,
                      (r: Outbound) => ({ disabled: conflicts(r) }),
                    ),
                  }
                : undefined
            }
            locale={{
              // 有关键词时说明是被搜索条件挡住的（UI-139 第 6 批 C5）；待办页签为空写结论加「查看全部」，
              // 待打包为空而待交货代还有时再给去处（复审：统一用 listEmpty 的 done 写法）
              emptyText: listEmpty({
                loading,
                filtered: !!query,
                keyword: query,
                noun: '销售出库单',
                done: !query &&
                  (tab === 'pending' || tab === 'packed') && {
                    title:
                      tab === 'pending'
                        ? '销售出库单都已打包'
                        : '打包好的都已交货代',
                    onShowAll: () => changeTab('all'),
                    action: tab === 'pending' && !!counts?.packed && (
                      <Button onClick={() => changeTab('packed')}>
                        看待交货代 · {counts.packed}
                      </Button>
                    ),
                  },
                empty: {
                  title:
                    tab === 'handed'
                      ? '还没有已交货代的销售出库单'
                      : '还没有销售出库单',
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
      <PackDrawer
        id={packing}
        onClose={() => setPacking(undefined)}
        onDone={(packedId) => {
          // 保存期间换开了别的单：只刷新列表，不关掉正在看的抽屉（UI-017）
          setPacking((cur) => (cur === packedId ? undefined : cur));
          changed();
        }}
      />
      <PackDrawer
        mergeIds={merging}
        onClose={() => setMerging(undefined)}
        onDone={() => {
          setMerging(undefined);
          setSelected([]);
          changed();
        }}
      />
      <HandOverModal
        open={handing}
        outbounds={selected}
        onClose={() => setHanding(false)}
        onDone={() => {
          setHanding(false);
          setSelected([]);
          changed();
        }}
      />
    </div>
  );
};

export default Outbounds;
