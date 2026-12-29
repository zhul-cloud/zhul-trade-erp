import { history, useAccess } from '@umijs/max';
import type { TableColumnsType, TableProps } from 'antd';
import { DatePicker, Form, Input, Select, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useUrlFilter } from '@/components/DocFields/SourceNos';
import { tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import {
  ListScopeSwitch,
  ListScopeTip,
  mineEmpty,
  useListScope,
} from '@/components/ListScope';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { useDutyUsers } from '@/services/zhul/useDutyUsers';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  auditColumns,
  BargainText,
  PATHS,
  Pill,
  PO_STATUS,
  SHIP_PROGRESS,
  SourceCell,
  SupplierPicker,
  useSupplierName,
} from '../components';
import {
  type PoListItem,
  type PoQuery,
  type PoStats,
  poApi,
  readBizError,
} from '../service';
import ShipmentDrawer from '../shipments/ShipmentDrawer';
import {
  PoAmountCell,
  PoModelCell,
  PoNoCell,
  PoSourceCell,
  PoStatusCell,
} from './cells';

interface Filters {
  keyword?: string;
  status?: number;
  shipProgress?: string;
  payStatus?: string;
  invoiceStatus?: string;
  supplierId?: number;
  purchaserId?: number;
  stockType?: number;
  range?: [Dayjs, Dayjs] | null;
}

type Sort = { field?: string; order?: 'ascend' | 'descend' };
/** 「逾期未发」视图默认按预计发货日期从早到晚排，最该催的在最前（2026-12-09 用户决定 7，UI-139 第 8 批） */
const OVERDUE_SORT: Sort = { field: 'expectedShipDate', order: 'ascend' };

/** 帮助文字：help-texts.md「采购订单」，口径取自 PurchaseOrderServiceImpl.stats() */
export const HELP = {
  page: '向供应商下的单：记录实际采购价、开票、付款条件与供应商合同；砍价 = 目标价 − 人民币采购价，开票成本不计入砍价',
  keyword: '可搜：采购订单编号、店铺名称、供应商名称或简称、销售订单编号、型号',
  orderDate: '默认最近 3 个月；草稿还没有下单日期，按创建时间算',
  bargain: '本月已下单的采购订单砍价合计；砍价率按目标金额加权',
  pendingShip: '已下单、供应商还有没发的（未发货和部分发货）',
  staleDrafts: '放了 3 天以上还没确认下单的草稿',
  orderCancelled:
    '来源销售订单已取消、采购订单已下单的；请决定取消采购订单或保留货物',
} as const;

/** 全部条件为空（不含默认的下单日期），重置、切换快捷筛选时先清空再写入 */
const EMPTY_FILTERS: Filters = {
  keyword: undefined,
  status: undefined,
  shipProgress: undefined,
  payStatus: undefined,
  invoiceStatus: undefined,
  supplierId: undefined,
  purchaserId: undefined,
  stockType: undefined,
  range: null,
};

/** 快捷筛选：逾期未发 */
const QUICK_OVERDUE = 'overdue';

/** 下拉选项后面带数量（stat-cards.md：状态并入下拉） */

const PurchaseOrderList: React.FC = () => {
  const { palette } = useAppTheme();
  const users = useDutyUsers('PURCHASE', true);
  const [form] = Form.useForm<Filters>();
  // 下单日期默认最近 3 个月，清空日期看全部
  const [defaults] = useState<Filters>(() => ({ range: recentRange() }));
  // 从供应商详情「在列表中打开」带供应商来：按供应商看全部日期（与详情页签的张数一致），重置回默认视图
  const url = useUrlFilter();
  const [start] = useState<Filters>(() =>
    url.supplierId ? { supplierId: url.supplierId } : defaults,
  );
  // 取到名称后筛选区和「更多筛选」的条件胶囊显示供应商名称
  useSupplierName(url.supplierId);
  const [filters, setFilters] = useState<Filters>(start);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const scope = useListScope('purchase-orders', 'PURCHASE', filters.keyword);
  const { mine, listMine, countAll } = scope;
  /** 用户点表头选的排序；没点过（undefined）时按视图默认：「逾期未发」按预计发货，其余按更新时间 */
  const [userSort, setSort] = useState<Sort>();
  const sort =
    userSort ?? (filters.shipProgress === 'OVERDUE' ? OVERDUE_SORT : {});
  // 依赖只用字段和方向两个值：sort 每次渲染都是新对象
  const sortField = sort.order ? sort.field : undefined;
  const sortOrder = sort.order;
  const [rows, setRows] = useState<PoListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<PoStats>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const access = useAccess();
  const canShip = !!access['purchase:shipment:create'];
  /** 正在登记发货的采购订单 */
  const [shipping, setShipping] = useState<number>();
  // 抽屉按 onClose 变化重新取数，回调要稳定
  const closeShipping = useCallback(() => setShipping(undefined), []);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q: PoQuery = {
      keyword: filters.keyword?.trim() || undefined,
      status: filters.status,
      shipProgress: filters.shipProgress,
      payStatus: filters.payStatus,
      invoiceStatus: filters.invoiceStatus,
      supplierId: filters.supplierId,
      purchaserId: filters.purchaserId,
      stockType: filters.stockType,
      orderFrom: filters.range?.[0]?.format('YYYY-MM-DD'),
      orderTo: filters.range?.[1]?.format('YYYY-MM-DD'),
      sortField,
      sortOrder,
      page,
      pageSize,
    };
    try {
      const res = await poApi.page(q, listMine);
      await countAll(res.total, () =>
        poApi.page({ ...q, page: 1, pageSize: 1 }),
      );
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [
    filters,
    page,
    pageSize,
    sortField,
    sortOrder,
    listMine,
    countAll,
    latest,
  ]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  useEffect(() => {
    poApi
      .stats(mine)
      .then(setStats)
      .catch(() => setStats(undefined));
  }, [mine]);

  const sortOf = (field: string) => (sort.field === field ? sort.order : null);
  /** 切换「我的 / 全部」：「我的」里没有采购员筛选，一并清掉 */
  const onScopeSwitch = () => {
    form.setFieldValue('purchaserId', undefined);
    setFilters((f) => ({ ...f, purchaserId: undefined }));
    setPage(1);
  };

  const noFilter =
    !filters.keyword &&
    !filters.status &&
    !filters.shipProgress &&
    !filters.payStatus &&
    !filters.invoiceStatus &&
    !filters.supplierId &&
    !filters.purchaserId &&
    !filters.stockType &&
    !filters.range;

  const scopeEmpty = mineEmpty({
    scope,
    loading,
    noun: '采购订单',
    unit: '张',
    noFilter,
    onSwitch: onScopeSwitch,
  });

  const columns: TableColumnsType<PoListItem> = [
    {
      title: '采购订单 · 下单日期',
      dataIndex: 'poNo',
      width: 182,
      fixed: 'left',
      render: (_: string | undefined, r) => <PoNoCell row={r} />,
    },
    {
      title: '采购对象',
      dataIndex: 'supplierName',
      ...fillWidth(140),
      render: (v: string | undefined, r) =>
        r.shop ? (
          <SourceCell shopName={r.shopName} channelName={v?.split(' · ')[0]} />
        ) : (
          <SourceCell supplierName={v} />
        ),
    },
    {
      title: '状态 · 发货进度',
      dataIndex: 'status',
      // 「逾期未发」默认多显示预计发货，按 1035 预算收窄（第二行「已发 120/500」加「逾期 12 天」约 150，放得下）
      width: 176,
      render: (_: number, r) => <PoStatusCell row={r} />,
    },
    // 合计与付款并成一列：金额第一行、付款状态第二行（UI-139 第 3 批用户决定：来源单号默认显示后 1366 放得下）
    // lint-ui-ignore num-align: 金额下面一行是进度条或付款状态，整格左对齐
    {
      title: '合计 · 付款',
      dataIndex: 'totalAmount',
      width: 160,
      sorter: true,
      sortOrder: sortOf('totalAmount'),
      render: (_: number, r) => <PoAmountCell row={r} />,
    },
    {
      // 列名写「预计发货」、宽 120（完整日期不折行）：「逾期未发」默认列 182+140+176+160+120+160+96=1034，不超 1035（UI-139 第 7 批复审）
      title: '预计发货',
      dataIndex: 'expectedShipDate',
      width: 120,
      sorter: true,
      sortOrder: sortOf('expectedShipDate'),
      // 逾期天数已写在「状态」第二行（第 7 批），这里只把日期标成错误色，不再重复「已过 N 天」
      render: (v: string | null | undefined, r) =>
        v ? (
          <span
            style={{
              color: r.overdueDays ? palette.redInk : undefined,
              whiteSpace: 'nowrap',
            }}
          >
            {v}
          </span>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    // lint-ui-ignore num-align: 格子里是首个型号带总数量，按型号列左对齐
    {
      // 型号、品牌、品类按单据页统一规范显示（audit UI-098）
      title: '型号 · 数量',
      dataIndex: 'totalQuantity',
      width: 190,
      sorter: true,
      sortOrder: sortOf('totalQuantity'),
      render: (_: number, r) => <PoModelCell row={r} />,
    },
    {
      title: '品牌',
      key: 'brands',
      width: 160,
      render: (_, r) => <TagList values={r.brands ?? []} label="品牌" />,
    },
    {
      title: '品类',
      key: 'categories',
      width: 160,
      render: (_, r) => <TagList values={r.categories ?? []} label="品类" />,
    },
    {
      title: '砍价',
      align: 'right' as const,
      dataIndex: 'bargainAmount',
      width: 130,
      sorter: true,
      sortOrder: sortOf('bargainAmount'),
      render: (v: number | null | undefined, r) =>
        r.missingPriceCount > 0 && r.status === PO_STATUS.DRAFT ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <BargainText amount={v} rate={r.bargainRate} />
        ),
    },
    {
      title: '开票',
      key: 'invoice',
      width: 150,
      render: (_, r) =>
        !r.invoiceStatus ? (
          <span style={{ color: palette.mute }}>不开票</span>
        ) : (
          <div>
            {r.invoiceOverdueDays ? (
              <Pill tone="red">开票逾期 {r.invoiceOverdueDays} 天</Pill>
            ) : r.invoiceStatus === 2 ? (
              <Pill tone="green">已开票</Pill>
            ) : (
              <Pill tone="orange">待开票</Pill>
            )}
            <div style={{ fontSize: 12, color: palette.sub }}>
              {formatAmount(r.invoiceAmount, r.currencyCode)} ·{' '}
              {Number(r.taxPoint ?? 0)}%
            </div>
          </div>
        ),
    },
    {
      title: '付款条件',
      dataIndex: 'paymentTermsText',
      width: 170,
      render: (v?: string) =>
        v || <span style={{ color: palette.mute }}>未填</span>,
    },
    {
      title: '来源单号',
      key: 'orders',
      width: 160,
      render: (_, r) => <PoSourceCell row={r} />,
    },
    ...(mine
      ? []
      : [
          personColumn<PoListItem>({
            title: '采购员',
            dataIndex: 'purchaserName',
          }),
        ]),
    ...auditColumns<PoListItem>(),
    {
      // 单号已能进详情，操作列不再放「查看」；放工作队列的主动作「登记发货」（用户决定 4，UI-139 C9）。
      // 只有已下单、还有未发的行有；没有登记发货权限时不显示操作列
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(0, '登记发货'),
      fixed: 'right',
      ...actionsColumnHidden(canShip),
      render: (_, r) => (
        <RowActions
          primary={
            r.status === PO_STATUS.ORDERED &&
            !r.migrated &&
            (r.shipProgress === 'UNSHIPPED' ||
              r.shipProgress === 'PARTIAL') && {
              key: 'ship',
              label: '登记发货',
              onClick: () => setShipping(r.id),
            }
          }
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('purchase-orders', columns, {
    hidden: [
      // 「逾期未发」视图要看预计发货日期：默认显示（UI-139 C11 按视图定默认列，第 7 批）
      ...(filters.shipProgress === 'OVERDUE' ? [] : ['预计发货']),
      '型号 · 数量',
      '品牌',
      '品类',
      '砍价',
      '开票',
      '付款条件',
      '采购员',
    ],
  });

  const onTableChange: TableProps<PoListItem>['onChange'] = (
    _p,
    _f,
    sorter,
    extra,
  ) => {
    if (extra.action !== 'sort') return;
    const s = Array.isArray(sorter) ? sorter[0] : sorter;
    setSort({
      field: s?.field as string | undefined,
      order: (s?.order ?? undefined) as Sort['order'],
    });
    setPage(1);
  };

  const applyFilters = (f: Filters) => {
    // 进出「逾期未发」视图时排序回到该视图的默认（逾期按预计发货从早到晚），之后点表头以用户为准；
    // 快捷筛选、重置、更多筛选的发货进度都经过这里
    if ((f.shipProgress === 'OVERDUE') !== (filters.shipProgress === 'OVERDUE'))
      setSort(undefined);
    // 没写到的条件一律清空：重置时表单的初始值可能带着地址栏的供应商
    form.setFieldsValue({ ...EMPTY_FILTERS, ...f });
    setFilters(f);
    setPage(1);
  };

  /** 搜索条件里的下拉：标签在上，读屏名称与标签相同 */
  const select = (
    name: keyof Filters,
    label: string,
    options: { value: string | number; label: string }[],
    extra?: React.ComponentProps<typeof Select>,
  ) => (
    <FilterField label={label}>
      <Form.Item name={name} noStyle>
        <Select
          allowClear
          placeholder="全部"
          aria-label={label}
          options={options}
          {...extra}
        />
      </Form.Item>
    </FilterField>
  );
  const search = () => applyFilters(form.getFieldsValue());
  const moreCount = [
    // 「逾期未发」是快捷筛选写进来的，选中状态在快捷按钮上，不算更多筛选
    filters.shipProgress === 'OVERDUE' ? undefined : filters.shipProgress,
    filters.payStatus,
    filters.invoiceStatus,
    filters.supplierId,
    filters.purchaserId,
    filters.stockType,
  ].filter((v) => v != null && v !== '').length;

  return (
    <div>
      {/* 列表指标只走 PageHeader 的 summary（UI-139 C15），数据未到时显示「—」；本月指标不随下单日期筛选变，标题写明「本月」 */}
      <PageHeader
        help={HELP.page}
        extra={<ListScopeSwitch scope={scope} onSwitch={onScopeSwitch} />}
        summary={[
          {
            key: 'ordered',
            label: '本月已下单',
            value: stats?.monthOrderedCny,
            currency: 'CNY',
            sub: stats && `${stats.monthOrderedCount} 张`,
          },
          {
            key: 'bargain',
            label: '本月砍价合计',
            help: HELP.bargain,
            value: stats?.monthBargain,
            currency: 'CNY',
            sub:
              stats?.monthBargainRate == null
                ? undefined
                : `砍价率 ${stats.monthBargainRate.toFixed(2)}%`,
          },
          {
            key: 'pending',
            label: '待发货',
            help: HELP.pendingShip,
            value: stats && `${stats.pendingShip} 张`,
          },
          {
            key: 'stale',
            label: '久放草稿',
            help: HELP.staleDrafts,
            value: stats?.staleDrafts,
          },
          {
            key: 'cancelled',
            label: '来源订单已取消',
            help: HELP.orderCancelled,
            value: stats?.orderCancelled,
          },
        ]}
      />

      <Form form={form} initialValues={start} component={false}>
        <FilterCard
          instant
          onSearch={search}
          onReset={() => {
            form.resetFields();
            applyFilters(defaults);
          }}
          minColumn={130}
          moreCount={moreCount}
          more={
            <>
              {/* 1366 下第一行只放得下 5 格，发货进度收进更多筛选（UI-139 第 3 批用户决定） */}
              {select('shipProgress', '发货进度', SHIP_PROGRESS)}
              {select('payStatus', '付款', [
                { value: 'UNPAID', label: '未付' },
                { value: 'PARTIAL', label: '部分付款' },
                { value: 'PAID', label: '已付清' },
                { value: 'CREDIT', label: '有欠款' },
              ])}
              {select('invoiceStatus', '开票', [
                { value: 'NONE', label: '不开票' },
                { value: 'PENDING', label: '待开票' },
                { value: 'DONE', label: '已开票' },
                { value: 'OVERDUE', label: '开票逾期' },
              ])}
              <FilterField label="供应商">
                <Form.Item name="supplierId" noStyle>
                  <SupplierPicker
                    aria-label="供应商"
                    placeholder="全部"
                    onChange={(v) => form.setFieldValue('supplierId', v)}
                  />
                </Form.Item>
              </FilterField>
              {!mine &&
                select('purchaserId', '采购员', users, {
                  showSearch: { optionFilterProp: 'label' },
                })}
              {select('stockType', '现货 / 期货', [
                { value: 1, label: '现货' },
                { value: 2, label: '期货' },
              ])}
            </>
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="单号、供应商、型号"
                aria-label="关键词"
                onPressEnter={search}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                options={[
                  { value: PO_STATUS.DRAFT, label: '草稿' },
                  { value: PO_STATUS.ORDERED, label: '已下单' },
                  { value: PO_STATUS.CANCELLED, label: '已取消' },
                ].map((o) => ({
                  ...o,
                  count:
                    stats?.statusCounts?.[o.value] ??
                    (o.value === PO_STATUS.DRAFT ? stats?.drafts : undefined),
                }))}
              />
            </Form.Item>
          </FilterField>
          <FilterField
            label="下单日期"
            span={2}
            help={HELP.orderDate}
            htmlFor="po-order-date"
          >
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                id={{ start: 'po-order-date' }}
                style={{ width: '100%' }}
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>

      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !loading && rows.length === 0 && noFilter && !scopeEmpty ? (
        <MainCard>
          <EmptyHint
            title="还没有采购订单"
            description="销售订单生成后会自动排入草稿采购订单，也可以在采购需求里勾选生成"
            actionText="去采购需求"
            onAction={() => history.push(PATHS.requirements)}
          />
        </MainCard>
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          left={<ListScopeTip scope={scope} />}
          unit="张"
          loading={loading}
          quick={
            <QuickFilters
              options={[
                {
                  value: QUICK_OVERDUE,
                  label: '逾期未发',
                  count: stats?.overdueShip,
                  danger: (stats?.overdueShip ?? 0) > 0,
                },
              ]}
              value={filters.shipProgress === 'OVERDUE' ? [QUICK_OVERDUE] : []}
              onChange={(v) => {
                if (v.includes(QUICK_OVERDUE)) {
                  // 同原统计卡：筛逾期未发时只按这一个条件（统计不分日期），方便催货；
                  // 其他条件在搜索条件卡片里一并清空，显示的和实际查询一致
                  applyFilters({
                    keyword: undefined,
                    status: undefined,
                    payStatus: undefined,
                    invoiceStatus: undefined,
                    supplierId: undefined,
                    purchaserId: undefined,
                    stockType: undefined,
                    range: null,
                    shipProgress: 'OVERDUE',
                  });
                } else {
                  // 取消后回到默认视图（最近 3 个月）
                  form.resetFields();
                  applyFilters(defaults);
                }
              }}
            />
          }
        >
          <Table<PoListItem>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            onChange={onTableChange}
            locale={{
              emptyText:
                scopeEmpty ??
                tableEmpty('没有符合条件的采购订单，换个筛选条件试试', loading),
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
      <ShipmentDrawer
        open={shipping !== undefined}
        poId={shipping}
        onClose={closeShipping}
        onSaved={() => {
          setShipping(undefined);
          load();
        }}
      />
    </div>
  );
};

export default PurchaseOrderList;
