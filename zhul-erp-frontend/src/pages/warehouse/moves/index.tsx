import { history, useLocation } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Checkbox, DatePicker, Form, Input, Select, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import SourceNos from '@/components/DocFields/SourceNos';
import EllipsisText from '@/components/EllipsisText';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { FilterField, MainCard, PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RANGE_PRESETS, recentDays } from '@/components/StatsRangeFilter';
import { UnitPrice } from '@/components/UnitPrice';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime, formatMoney } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  bizText,
  FilterCard,
  ModelCell,
  SignedQty,
  StockStatusPill,
  useWarehouses,
} from '../inventoryParts';
import {
  BIZ_OPTIONS,
  docHref,
  type InvMove,
  OP_OPTIONS,
  stockApi,
} from '../inventoryService';
import { readBizError } from '../service';

const OP_TONE: Record<number, 'green' | 'red' | 'violet' | 'accent' | 'gray'> =
  {
    1: 'green',
    2: 'red',
    3: 'violet',
    4: 'violet',
    5: 'accent',
    6: 'accent',
    7: 'gray',
    8: 'gray',
  };

interface Filters {
  range: [Dayjs, Dayjs] | null;
  keyword?: string;
  warehouseId?: number;
  opType?: number;
  bizType?: string;
}

/** 流水类列表默认看近 30 天（UI-139 C4，用户决定 2）：月初默认当月常常是空表 */
const defaultRange = () => recentDays(30);

const isDefaultRange = (range?: [Dayjs, Dayjs] | null) => {
  if (!range) return false;
  const [a, b] = defaultRange();
  return range[0].isSame(a, 'day') && range[1].isSame(b, 'day');
};

/** 仓库管理 → 库存流水（spec warehouse/inventory「库存流水」，原型 I2）：只增不改，作废、冲销生成反向流水 */
const MovesPage: React.FC = () => {
  const { palette } = useAppTheme();
  const location = useLocation();
  const url = new URLSearchParams(location.search);
  const urlProduct = url.get('productId')
    ? Number(url.get('productId'))
    : undefined;
  const urlModel = url.get('model') ?? '';
  const warehouses = useWarehouses();
  const [form] = Form.useForm();
  const initial = (): Filters => ({
    // 从库存查询点「流水」进来看这个商品的全部流水，不限时间
    range: url.get('from')
      ? [dayjs(url.get('from')), dayjs(url.get('to') ?? undefined)]
      : urlProduct
        ? null
        : defaultRange(),
    keyword: url.get('keyword') ?? undefined,
    warehouseId: url.get('warehouseId')
      ? Number(url.get('warehouseId'))
      : undefined,
  });
  const [filters, setFilters] = useState<Filters>(initial);
  const [productId, setProductId] = useState(urlProduct);
  const [withReservation, setWithReservation] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<InvMove[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const query = {
    dateFrom: filters.range?.[0]?.format('YYYY-MM-DD'),
    dateTo: filters.range?.[1]?.format('YYYY-MM-DD'),
    keyword: filters.keyword?.trim() || undefined,
    warehouseId: filters.warehouseId,
    opType: filters.opType,
    bizType: filters.bizType,
    productId,
    includeReservation: withReservation || undefined,
  };
  const queryKey = JSON.stringify(query);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const res = await stockApi.moves({
        ...JSON.parse(queryKey),
        page,
        pageSize,
      });
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [queryKey, page, pageSize]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const columns: TableColumnsType<InvMove> = [
    {
      title: '发生时间',
      dataIndex: 'moveTime',
      width: 150,
      fixed: 'left',
      render: (v: string) => formatDateTime(v).slice(0, 16),
    },
    {
      title: '业务类型',
      dataIndex: 'bizName',
      width: 110,
      render: (_: string, r) => (
        <b style={{ color: palette.ink }}>{bizText(r)}</b>
      ),
    },
    {
      title: '操作类型',
      dataIndex: 'opName',
      width: 90,
      render: (v: string, r) => (
        <Pill tone={OP_TONE[r.opType] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '来源单号',
      dataIndex: 'docNo',
      width: 162,
      render: (v: string | undefined, r) => {
        const href = docHref(r.docType, r.docId);
        return (
          <div>
            {/* 单号用公共 SourceNos，与其他单据列表同一写法（UI-139） */}
            {v ? (
              <CopyText text={v}>
                <SourceNos refs={[{ no: v, href: href ?? undefined }]} />
              </CopyText>
            ) : (
              <SourceNos refs={[]} />
            )}
            {r.targetNo && (
              <div style={{ fontSize: 12, color: palette.mute }}>
                {r.targetType === 1 ? '订单' : '退货单'} {r.targetNo}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '品牌 · 型号',
      dataIndex: 'model',
      width: 180,
      render: (_, r) => (
        <ModelCell model={r.model} brand={r.brand} category={r.category} />
      ),
    },
    // 批次并到仓库下面一行（D77 的并列写法），查账时默认看得到批次，1366 下不横向滚动（UI-139 C11）
    {
      title: '仓库 · 批次',
      dataIndex: 'warehouseName',
      width: 170,
      render: (v: string, r) => (
        <div style={{ minWidth: 0 }}>
          <EllipsisText text={v} />
          <EllipsisText
            text={r.batchNo}
            style={{ fontSize: 12, color: palette.mute }}
          />
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'stockStatus',
      width: 70,
      render: (v: number, r) => (
        <StockStatusPill status={v} name={r.stockStatusName} />
      ),
    },
    {
      title: '数量',
      align: 'right' as const,
      dataIndex: 'quantity',
      width: 70,
      render: (v: number) => <SignedQty value={v} />,
    },
    {
      title: '单价（CNY）',
      align: 'right' as const,
      dataIndex: 'unitPriceCny',
      width: 110,
      render: (v: number) => <UnitPrice value={v ?? 0} />,
    },
    {
      title: '金额（CNY）',
      align: 'right',
      dataIndex: 'amountCny',
      width: 120,
      render: (v: number) => formatMoney(v),
    },
    {
      title: '操作人',
      dataIndex: 'operatorName',
      width: 110,
      render: (v?: string) => v || '系统',
    },
  ];
  // 1366 宽默认列放得下（列表页统一规范第 2 条）：次要列默认收进「列」，宽屏自动补回
  const columnsSet = useColumnSettings('warehouse-moves', columns, {
    hidden: ['操作类型', '单价（CNY）', '操作人'],
  });

  const apply = (f: Filters) => {
    setFilters(f);
    setPage(1);
  };

  return (
    <div>
      <PageHeader help="流水只增不改；作废、冲销会生成一笔反向流水" />
      <FilterCard
        instant
        form={form}
        initialValues={initial()}
        onSearch={(v) => apply(v as unknown as Filters)}
        onReset={() => {
          setProductId(undefined);
          history.replace('/warehouse/moves');
          apply({ range: defaultRange() });
          form.setFieldsValue({ range: defaultRange() });
        }}
        moreCount={
          [filters.bizType, filters.opType].filter((v) => v != null).length
        }
        more={
          <>
            <FilterField label="操作类型">
              <Form.Item name="opType" noStyle>
                <Select
                  aria-label="操作类型"
                  allowClear
                  placeholder="全部"
                  options={OP_OPTIONS.filter(
                    (o) => withReservation || o.value < 7,
                  )}
                />
              </Form.Item>
            </FilterField>
            <FilterField label="业务类型">
              <Form.Item name="bizType" noStyle>
                <Select
                  aria-label="业务类型"
                  allowClear
                  placeholder="全部"
                  options={BIZ_OPTIONS}
                />
              </Form.Item>
            </FilterField>
          </>
        }
      >
        <FilterField label="时间" span={2} htmlFor="wh-move-range">
          <Form.Item name="range" noStyle>
            <DatePicker.RangePicker
              id={{ start: 'wh-move-range' }}
              style={{ width: '100%' }}
              presets={RANGE_PRESETS}
            />
          </Form.Item>
        </FilterField>
        <FilterField label="关键词" span={2}>
          <Form.Item name="keyword" noStyle>
            <Input
              aria-label="关键词"
              allowClear
              prefix={<Search size="1em" />}
              onPressEnter={() => form.submit()}
              placeholder="型号、单号、批次号"
            />
          </Form.Item>
        </FilterField>
        <FilterField label="仓库">
          <Form.Item name="warehouseId" noStyle>
            <Select
              aria-label="仓库"
              allowClear
              placeholder="全部仓库"
              options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
            />
          </Form.Item>
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          count={total}
          loading={loading}
          settings={columnsSet.settings}
          chips={
            productId
              ? [
                  {
                    key: 'product',
                    label: `只看 ${urlModel || '这个商品'}`,
                    onRemove: () => {
                      setProductId(undefined);
                      setPage(1);
                    },
                  },
                ]
              : undefined
          }
          right={
            <Checkbox
              checked={withReservation}
              onChange={(e) => {
                setWithReservation(e.target.checked);
                setPage(1);
              }}
            >
              含预占变动
            </Checkbox>
          }
        >
          <Table<InvMove>
            rowKey="id"
            loading={loading}
            columns={columnsSet.columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 默认视图（近 30 天、没有别的条件）为空时给「查看全部时间」；「清空筛选」回到近 30 天，不再回到同一个空视图打转
              emptyText: listEmpty({
                loading,
                noun: '流水',
                filtered:
                  hasFilter({ ...filters, range: undefined, productId }) ||
                  (!!filters.range && !isDefaultRange(filters.range)),
                onClear: () => {
                  setProductId(undefined);
                  history.replace('/warehouse/moves');
                  form.resetFields();
                  form.setFieldsValue({
                    range: defaultRange(),
                    keyword: undefined,
                    warehouseId: undefined,
                  });
                  apply({ range: defaultRange() });
                },
                empty: filters.range
                  ? {
                      title: '近 30 天没有库存流水',
                      action: (
                        <Button
                          onClick={() => {
                            form.setFieldsValue({ range: null });
                            apply({ ...filters, range: null });
                          }}
                        >
                          查看全部时间
                        </Button>
                      ),
                    }
                  : { title: '还没有库存流水' },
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
    </div>
  );
};

export default MovesPage;
