import { history, useAccess } from '@umijs/max';
import type { TableColumnsType, TableProps } from 'antd';
import { DatePicker, Form, Input, Select, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import SourceNos from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { PayStatusText } from '@/pages/finance/payables/components';
import { PAY_STATUS } from '@/pages/finance/payables/service';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { STOCK, useUserOptions } from '@/pages/sales/orders/dialogs';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { formatAmount } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  auditColumns,
  BargainText,
  MigratedPill,
  PATHS,
  Pill,
  PO_STATUS,
  PoStatusPill,
  SHIP_PROGRESS,
  ShipProgressPill,
  SourceCell,
  SupplierPicker,
  sub,
} from '../components';
import {
  type PoListItem,
  type PoQuery,
  type PoStats,
  poApi,
  readBizError,
} from '../service';
import ShipmentDrawer from '../shipments/ShipmentDrawer';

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

/** 快捷筛选：逾期未发 */
const QUICK_OVERDUE = 'overdue';

/** 下拉选项后面带数量（stat-cards.md：状态并入下拉） */
const withCount = (label: string, n?: number) =>
  n ? `${label} · ${n}` : label;

const PurchaseOrderList: React.FC = () => {
  const { palette } = useAppTheme();
  const users = useUserOptions();
  const [form] = Form.useForm<Filters>();
  // 下单日期默认最近 3 个月，清空日期看全部
  const [defaults] = useState<Filters>(() => ({ range: recentRange() }));
  const [filters, setFilters] = useState<Filters>(defaults);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [sort, setSort] = useState<Sort>({});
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

  const load = useCallback(async () => {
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
      sortField: sort.order ? sort.field : undefined,
      sortOrder: sort.order,
      page,
      pageSize,
    };
    try {
      const res = await poApi.page(q);
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, sort]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  useEffect(() => {
    poApi
      .stats()
      .then(setStats)
      .catch(() => setStats(undefined));
  }, []);

  const sortOf = (field: string) => (sort.field === field ? sort.order : null);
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

  const columns: TableColumnsType<PoListItem> = [
    {
      title: '采购订单 · 下单日期',
      dataIndex: 'poNo',
      width: 190,
      fixed: 'left',
      render: (v: string | undefined, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(PATHS.order(r.id))}
            >
              {/* 草稿确认下单后才编号；名称与详情页标题一致 */}
              {v ?? '草稿采购订单'}
            </button>
          </CopyText>
          {r.migrated && (
            <div style={{ marginTop: 4 }}>
              <MigratedPill migrated />
            </div>
          )}
          {r.status === PO_STATUS.DRAFT
            ? sub(
                r.staleDays ? palette.orange : palette.mute,
                `${dayjs(r.createTime).format('MM-DD')} 创建${r.staleDays ? ` · 已放 ${r.staleDays} 天` : ''}`,
              )
            : sub(
                palette.mute,
                // 现货 / 期货并进日期这一行（D40，列顺序方案 B）
                [
                  r.orderDate ?? '—',
                  r.stockType != null &&
                    (r.stockType === STOCK.FUTURES ? '期货' : '现货'),
                ]
                  .filter(Boolean)
                  .join(' · '),
              )}
        </div>
      ),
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
      width: 190,
      render: (v: number, r) => (
        <div>
          <span style={{ display: 'inline-flex', gap: 6 }}>
            <PoStatusPill status={v} />
            <ShipProgressPill code={r.shipProgress} name={r.shipProgressName} />
          </span>
          {r.cancelReason && sub(palette.mute, r.cancelReason)}
          {r.shipProgress === 'SHIPPED' &&
            sub(
              palette.mute,
              r.earliestArrival
                ? `在途，预计 ${dayjs(r.earliestArrival).format('MM-DD')} 到`
                : '在途',
            )}
          {(r.shipProgress === 'UNSHIPPED' || r.shipProgress === 'PARTIAL') &&
            sub(
              palette.mute,
              `已发 ${r.shippedQty ?? 0} / ${r.totalQty ?? 0} 件`,
            )}
        </div>
      ),
    },
    // 合计与付款并成一列：金额第一行、付款状态第二行（UI-139 第 3 批用户决定：来源单号默认显示后 1366 放得下）
    // lint-ui-ignore num-align: 金额下面一行是进度条或付款状态，整格左对齐
    {
      title: '合计 · 付款',
      dataIndex: 'totalAmount',
      width: 160,
      sorter: true,
      sortOrder: sortOf('totalAmount'),
      render: (v: number, r) => (
        <div>
          {r.missingPriceCount > 0 ? (
            <span style={{ color: palette.orange, fontSize: 12 }}>
              {r.missingPriceCount} 行未填单价
            </span>
          ) : (
            <b style={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatAmount(v, r.currencyCode)}
            </b>
          )}
          {r.payStatus !== undefined && (
            // 第二行：付款状态文字，部分付款的金额放悬停；有欠款时后面跟单元格提醒（D21 两行、D75）
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap',
              }}
            >
              <PayStatusText
                status={r.payStatus}
                title={
                  r.payStatus === PAY_STATUS.PARTIAL
                    ? `已付 ${formatAmount(r.paidAmount, r.currencyCode)} / 应付 ${formatAmount(r.payableAmount, r.currencyCode)}`
                    : undefined
                }
              />
              {!!r.creditAmount && r.creditAmount > 0 && (
                <CellAlert
                  title={`欠款 ${formatAmount(r.creditAmount, r.currencyCode)}`}
                >
                  有欠款
                </CellAlert>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '预计发货日期',
      dataIndex: 'expectedShipDate',
      width: 130,
      render: (v: string | null | undefined, r) =>
        v ? (
          <div>
            <span style={{ color: r.overdueDays ? palette.red : undefined }}>
              {v}
            </span>
            {/* 逾期用错误色小字（status-colors.md「逾期 错误」），不用标签（标签 24 高会撑高行，D21） */}
            {r.overdueDays ? (
              <div
                style={{
                  fontSize: 12,
                  lineHeight: '18px',
                  color: palette.red,
                }}
              >
                已过 {r.overdueDays} 天
              </div>
            ) : null}
          </div>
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
      render: (v: number, r) => (
        <div>
          <EllipsisText
            text={r.firstModel ?? '—'}
            style={{ fontWeight: 600 }}
          />
          {sub(
            palette.mute,
            r.itemCount > 1 ? `共 ${r.itemCount} 个型号 · ${v} 件` : `${v} 件`,
          )}
        </div>
      ),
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
      render: (_, r) => (
        <div>
          <SourceNos
            refs={r.orders.map((o) => ({
              no: o.soNo,
              href: PATHS.salesOrder(o.id),
            }))}
          />
          {r.orderCancelledCount > 0 && <Pill tone="red">来源订单已取消</Pill>}
        </div>
      ),
    },
    personColumn({ title: '采购员', dataIndex: 'purchaserName' }),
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
      '预计发货日期',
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
    form.setFieldsValue({ ...f });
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

      <Form form={form} initialValues={defaults} component={false}>
        <FilterCard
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
              {select('purchaserId', '采购员', users, {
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
          {select(
            'status',
            '状态',
            [
              {
                value: PO_STATUS.DRAFT,
                label: withCount('草稿', stats?.drafts),
              },
              { value: PO_STATUS.ORDERED, label: '已下单' },
              { value: PO_STATUS.CANCELLED, label: '已取消' },
            ],
            // 切换状态立即查询（doc-list-unify 状态下拉的写法）
            { onChange: () => search() },
          )}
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
      ) : !loading && rows.length === 0 && noFilter ? (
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
              emptyText: tableEmpty(
                '没有符合条件的采购订单，换个筛选条件试试',
                loading,
              ),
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
