import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Form, Input, Select, Table } from 'antd';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import { EmptyState, hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { partyColumn, personColumn } from '@/components/TableColumns';
import { TagList } from '@/pages/inquiry/customer-inquiry/ModelCells';
import { Pill } from '@/pages/inquiry/shared/components';
import { PR_STATUS_TONE } from '@/pages/sales/after-sales/service';
import { PATHS as SALES_PATHS } from '@/pages/sales/components';
import { useUserOptions } from '@/pages/sales/orders/dialogs';
import { readBizError } from '@/pages/sales/service';
import { TrackingCell } from '@/pages/warehouse/components';
import { searchSuppliers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { auditColumns, PATHS, useSupplierName } from '../components';
import { ShipModal } from './dialogs';
import {
  PR_SOURCE_OPTIONS,
  PR_STATUS,
  type PurchaseReturn,
  prSourceRef,
  purchaseReturnApi,
} from './service';

type Filters = {
  keyword?: string;
  status?: number;
  supplierId?: number;
  sourceType?: number;
  ownerId?: number;
};

/** 帮助文字：help-texts.md「采购退货列表」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '退给供应商的货（售后退货、到货不良退货、多发退回）：寄出、供应商签收后登记退款或抵扣',
  keyword:
    '可搜：退货单号、快递单号、型号、退货入库单号、采购入库单号；采购订单编号、店铺、供应商、采购订单型号',
} as const;

/** 采购管理 → 采购退货（spec purchase/purchase-return） */
const PurchaseReturnsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const url = useUrlFilter();
  const users = useUserOptions();
  const [form] = Form.useForm<Filters>();
  // 默认看待寄出；从别的单据带单号跳来、从供应商详情「在列表中打开」带供应商来时看全部
  const [defaults] = useState<Filters>(() =>
    url.keyword
      ? { keyword: url.keyword }
      : url.supplierId
        ? { supplierId: url.supplierId }
        : { status: PR_STATUS.PENDING },
  );
  // 带来的供应商不在搜索结果里时，下拉用它的名称回显，不显示成 ID
  const urlSupplierName = useSupplierName(url.supplierId);
  const [filters, setFilters] = useState<Filters>(defaults);
  const [supplierOptions, setSupplierOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<PurchaseReturn[]>([]);
  const [total, setTotal] = useState(0);
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 7 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试（UI-139 C6） */
  const [error, setError] = useState<string>();
  const access = useAccess();
  const canEdit = !!access['purchase:purchase-return:edit'];
  /** 正在寄出的退货单 */
  const [shipping, setShipping] = useState<PurchaseReturn>();

  const searchNow = () => {
    setFilters(form.getFieldsValue());
    setPage(1);
  };

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await purchaseReturnApi.page({
        page,
        pageSize,
        status: filters.status,
        supplierId: filters.supplierId,
        sourceType: filters.sourceType,
        ownerId: filters.ownerId,
        keyword: filters.keyword?.trim() || undefined,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, filters, latest]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const searchSup = async (kw: string) => {
    try {
      const res = await searchSuppliers(kw);
      setSupplierOptions(
        res.map((s: { id: number; name: string }) => ({
          value: s.id,
          label: s.name,
        })),
      );
    } catch {
      setSupplierOptions([]);
    }
  };

  const sub = (t?: React.ReactNode) =>
    t ? <div style={{ fontSize: 12, color: palette.mute }}>{t}</div> : null;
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
          {sub(r.createTime?.slice(0, 10))}
        </div>
      ),
    },
    partyColumn({ title: '供应商', dataIndex: 'supplierName', minWidth: 160 }),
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
      render: (v: number | undefined, r) =>
        r.status === PR_STATUS.DONE
          ? formatAmount(v ?? 0, r.currencyCode ?? 'CNY')
          : dash,
    },
    {
      title: '运费',
      align: 'right',
      dataIndex: 'freightCny',
      width: 100,
      render: (v?: number) =>
        Number(v) > 0 ? formatAmount(v ?? 0, 'CNY') : dash,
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
          docLabel={`${r.returnNo} · ${r.supplierName ?? ''}`}
          onOpenDetail={() => history.push(SALES_PATHS.purchaseReturn(r.id))}
        />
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
    { title: '来源类型', dataIndex: 'sourceTypeName', width: 150 },
    {
      title: '采购订单',
      dataIndex: 'poNo',
      width: 160,
      render: (v: string | undefined, r) =>
        v && r.poId ? (
          <CopyText text={v}>
            <Link to={PATHS.order(r.poId)}>{v}</Link>
          </CopyText>
        ) : (
          dash
        ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 160,
      render: (_, r) => <SourceNos refs={[prSourceRef(r)]} />,
    },
    personColumn({ title: '负责人', dataIndex: 'ownerName' }),
    ...auditColumns<PurchaseReturn>(),
    {
      title: '操作',
      key: 'op',
      // 单号已能进详情，操作列不再放「查看」；待寄出的行直接「寄出」，打开详情页同一个弹窗（用户决定 4，UI-139 C9）。
      // 没有编辑权限时不显示操作列
      width: rowActionsWidth(0, '寄出'),
      fixed: 'right',
      ...actionsColumnHidden(canEdit),
      render: (_, r) => (
        <RowActions
          primary={
            r.status === PR_STATUS.PENDING && {
              key: 'ship',
              label: '寄出',
              onClick: () => setShipping(r),
            }
          }
        />
      ),
    },
  ];
  // 默认列按状态定（UI-139 C11，第 7 批）：待寄出要知道寄什么，显示「型号 · 数量」；
  // 只有已完成才有退款或抵扣、寄出后才有快递，按状态筛选后整列是「—」的收起（待寄出默认列约 848，不超 1035）
  const pending = filters.status === PR_STATUS.PENDING;
  const refundEmpty =
    filters.status != null && filters.status !== PR_STATUS.DONE;
  const columnsSet = useColumnSettings('purchase-returns', columns, {
    hidden: [
      ...(refundEmpty ? ['退款或抵扣'] : []),
      '运费',
      ...(pending ? ['快递'] : []),
      '品牌',
      '品类',
      '来源类型',
      '采购订单',
      ...(pending ? [] : ['型号 · 数量']),
      '负责人',
    ],
  });

  return (
    <div>
      <PageHeader help={HELP.page} />
      <Form form={form} initialValues={defaults} component={false}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            // 重置回默认视图：待寄出
            const d = { status: PR_STATUS.PENDING };
            form.resetFields();
            // 初始值可能带着地址栏的单号、供应商，一并清掉
            form.setFieldsValue({
              ...d,
              keyword: undefined,
              supplierId: undefined,
            });
            setFilters(d);
            setPage(1);
          }}
          minColumn={130}
          moreCount={
            [filters.sourceType, filters.ownerId].filter((v) => v != null)
              .length
          }
          more={
            <>
              <FilterField label="来源类型">
                <Form.Item name="sourceType" noStyle>
                  <Select<number>
                    allowClear
                    placeholder="全部"
                    options={PR_SOURCE_OPTIONS}
                    aria-label="来源类型"
                  />
                </Form.Item>
              </FilterField>
              <FilterField label="负责人">
                <Form.Item name="ownerId" noStyle>
                  <Select<number>
                    allowClear
                    showSearch={{ optionFilterProp: 'label' }}
                    placeholder="全部"
                    options={users}
                    aria-label="负责人"
                  />
                </Form.Item>
              </FilterField>
            </>
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="退货单号、型号、快递单号"
                aria-label="关键词"
                onPressEnter={searchNow}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                options={[
                  {
                    value: PR_STATUS.PENDING,
                    label: '待寄出',
                    count: counts?.[PR_STATUS.PENDING],
                  },
                  {
                    value: PR_STATUS.SHIPPED,
                    label: '已寄出',
                    count: counts?.[PR_STATUS.SHIPPED],
                  },
                  {
                    value: PR_STATUS.DONE,
                    label: '已完成',
                    count: counts?.[PR_STATUS.DONE],
                  },
                  {
                    value: PR_STATUS.VOID,
                    label: '已作废',
                    count: counts?.[PR_STATUS.VOID],
                  },
                ]}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="供应商">
            <Form.Item name="supplierId" noStyle>
              <Select<number>
                allowClear
                showSearch={{ filterOption: false, onSearch: searchSup }}
                placeholder="全部"
                options={
                  url.supplierId &&
                  urlSupplierName &&
                  !supplierOptions.some((o) => o.value === url.supplierId)
                    ? [
                        { value: url.supplierId, label: urlSupplierName },
                        ...supplierOptions,
                      ]
                    : supplierOptions
                }
                onFocus={() => supplierOptions.length === 0 && searchSup('')}
                aria-label="供应商"
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<PurchaseReturn>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          locale={{
            // 在默认的「待寄出」里搜单号没搜到：说明是在哪个状态里没找到，给「在全部状态中查找」（UI-139 第 6 批）
            emptyText:
              !loading &&
              !error &&
              filters.keyword &&
              filters.status === PR_STATUS.PENDING ? (
                <EmptyState
                  kind="noResult"
                  title={`在「待寄出」里没找到「${filters.keyword}」`}
                  action={
                    <Button
                      onClick={() => {
                        form.setFieldValue('status', undefined);
                        setFilters((f) => ({ ...f, status: undefined }));
                        setPage(1);
                      }}
                    >
                      在全部状态中查找
                    </Button>
                  }
                />
              ) : (
                listEmpty({
                  loading,
                  error,
                  onRetry: load,
                  // 默认视图（只看待寄出、没有别的条件）为空：都寄出了，给「查看全部」（UI-117、UI-139 C5）
                  done: filters.status === PR_STATUS.PENDING &&
                    !hasFilter({ ...filters, status: undefined }) && {
                      title: '采购退货都已寄出',
                      description:
                        '退货入库去向选「退回供应商」或到货差异选择退货后会出现在这里',
                      onShowAll: () => {
                        form.setFieldValue('status', undefined);
                        setFilters((f) => ({ ...f, status: undefined }));
                        setPage(1);
                      },
                    },
                  filtered: hasFilter(filters),
                  keyword: filters.keyword,
                  noun: '采购退货单',
                  empty: {
                    title: '还没有采购退货单',
                    description:
                      '退货入库去向选「退回供应商」或到货差异选择退货后生成',
                  },
                })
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
      <ShipModal
        data={shipping}
        onClose={() => setShipping(undefined)}
        onDone={() => {
          setShipping(undefined);
          load();
        }}
      />
    </div>
  );
};

export default PurchaseReturnsPage;
