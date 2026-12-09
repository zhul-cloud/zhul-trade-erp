import { history, Link } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Form, Input, Select, Table } from 'antd';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import { ModelQtyCell } from '@/components/DocFields/DocPage';
import SourceNos, { useUrlFilter } from '@/components/DocFields/SourceNos';
import { hasFilter, listEmpty } from '@/components/EmptyState';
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
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import {
  HANDLING,
  RQ_STATUS_TONE,
  RT_STATUS,
  receiptStage,
  type SalesReturn,
  salesReturnApi,
  TH_STATUS,
  TH_STATUS_TONE,
} from '@/pages/sales/after-sales/service';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { PATHS } from '../components';
import { readBizError } from '../service';

/** 销售管理 → 销售退货（spec sales/after-sales）：售后单生成的销售退货单，确认后生成退货入库单 */
type Filters = {
  keyword?: string;
  status?: number;
  customerId?: number;
  handling?: number;
};

/** 帮助文字：help-texts.md「销售退货列表」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '售后单选「仅退货」或「退货退款」后生成；确认后生成退货入库单',
  keyword: '可搜：退货单号、快递单号、订单编号、售后单号、型号',
} as const;

const SalesReturnsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const url = useUrlFilter();
  const [form] = Form.useForm<Filters>();
  // 默认看待确认；从别的单据带单号跳来时看全部
  const [defaults] = useState<Filters>(() =>
    url.keyword ? { keyword: url.keyword } : { status: TH_STATUS.CONFIRMING },
  );
  const [filters, setFilters] = useState<Filters>(defaults);
  const [customerOptions, setCustomerOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<SalesReturn[]>([]);
  const [total, setTotal] = useState(0);
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 8 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  /** 列表取失败的原因：表格里显示原因加重试（UI-139 C6） */
  const [error, setError] = useState<string>();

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
      const res = await salesReturnApi.page({
        page,
        pageSize,
        status: filters.status,
        handling: filters.handling,
        customerId: filters.customerId,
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
      setCounts(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, filters, latest]);
  useEffect(() => {
    load();
  }, [load]);
  // 在详情里确认、作废后返回，列表与计数跟着更新（audit UI-053）
  useOnReactivate(load);

  const searchCust = async (kw: string) => {
    try {
      const res = await searchCustomers(kw);
      setCustomerOptions(
        res.map((c) => ({ value: c.id, label: c.displayName ?? c.name })),
      );
    } catch {
      setCustomerOptions([]);
    }
  };

  const sub = (t?: React.ReactNode) =>
    t ? <div style={{ fontSize: 12, color: palette.mute }}>{t}</div> : null;

  const columns: TableColumnsType<SalesReturn> = [
    {
      title: '退货单号 · 退货日期',
      dataIndex: 'returnNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <Link to={PATHS.salesReturn(r.id)}>{v}</Link>
          </CopyText>
          {sub(r.createTime?.slice(0, 10))}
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
      title: '状态',
      dataIndex: 'statusName',
      width: 90,
      render: (v: string, r) => (
        <Pill tone={TH_STATUS_TONE[r.status] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '退款',
      align: 'right',
      key: 'refund',
      width: 140,
      render: (_, r) => {
        const q = r.refunds?.[0];
        if (!q) return <span style={{ color: palette.mute }}>—</span>;
        return (
          <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
            <b>{formatAmount(q.amount, q.currencyCode)}</b>
            <Pill tone={RQ_STATUS_TONE[q.status] ?? 'gray'}>
              {q.statusName}
            </Pill>
          </div>
        );
      },
    },
    {
      // 第一行单号（不折行），第二行入库单进度；入库单待处理时写「等仓库处理去向」，
      // 和详情页头同一句话，不和状态列的「已入库」打架（UI-139 第 7 批 N6）；
      // 实收、合格照样显示在下一行，不只放悬停提示（键盘、触屏看不到）
      title: '入库',
      key: 'receipt',
      width: 170,
      render: (_, r) => {
        if (!r.receipt) return <span style={{ color: palette.mute }}>—</span>;
        const qty =
          r.receivedQty != null
            ? `实收 ${r.receivedQty} · 合格 ${r.qualifiedQty ?? 0}`
            : undefined;
        return (
          <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
            <Link
              to={PATHS.returnReceipt(r.receipt.id)}
              style={{ whiteSpace: 'nowrap' }}
            >
              {r.receipt.no}
            </Link>
            {r.receipt.status === RT_STATUS.RECEIVED ? (
              <>
                <CellAlert>{receiptStage(r.receipt.status)}</CellAlert>
                {qty && (
                  <span style={{ fontSize: 12, color: palette.sub }}>
                    {qty}
                  </span>
                )}
              </>
            ) : (
              <span style={{ fontSize: 12, color: palette.sub }}>
                {[r.receipt.statusName, qty].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: '处理方式',
      dataIndex: 'handlingName',
      width: 100,
      render: (v: string, r) => (
        <div>
          {v}
          {r.refundFirst ? sub('先退款') : null}
        </div>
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
          docLabel={`${r.returnNo} · ${r.customerName ?? ''}`}
          onOpenDetail={() => history.push(PATHS.salesReturn(r.id))}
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
    {
      title: '来源单号',
      key: 'source',
      width: 150,
      render: (_, r) => (
        <SourceNos
          refs={[{ no: r.asNo, href: PATHS.afterSales(r.afterSalesId) }]}
        />
      ),
    },
    personColumn({ title: '负责人', dataIndex: 'ownerName' }),
    ...auditColumns<SalesReturn>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('sales-returns', columns, {
    hidden: ['处理方式', '型号 · 数量', '品牌', '品类', '负责人'],
  });

  /** 下拉选项后面带数量（stat-cards.md：状态并入下拉） */
  return (
    <div>
      <PageHeader help={HELP.page} />
      <Form form={form} initialValues={defaults} component={false}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            // 重置回默认视图：待确认
            const d = { status: TH_STATUS.CONFIRMING };
            form.resetFields();
            form.setFieldsValue({ ...d, keyword: undefined });
            setFilters(d);
            setPage(1);
          }}
          // 列宽 110：关键词、状态、客户、处理方式排一行
          minColumn={110}
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="单号、型号"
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
                    value: TH_STATUS.CONFIRMING,
                    label: '待确认',
                    count: counts?.[TH_STATUS.CONFIRMING],
                  },
                  {
                    value: TH_STATUS.PENDING,
                    label: '待入库',
                    count: counts?.[TH_STATUS.PENDING],
                  },
                  {
                    value: TH_STATUS.RECEIVED,
                    label: '已入库',
                    count: counts?.[TH_STATUS.RECEIVED],
                  },
                  {
                    value: TH_STATUS.VOID,
                    label: '已作废',
                    count: counts?.[TH_STATUS.VOID],
                  },
                ]}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="客户">
            <Form.Item name="customerId" noStyle>
              <Select<number>
                allowClear
                showSearch={{ filterOption: false, onSearch: searchCust }}
                placeholder="全部"
                options={customerOptions}
                onFocus={() => customerOptions.length === 0 && searchCust('')}
                aria-label="客户"
              />
            </Form.Item>
          </FilterField>
          <FilterField label="处理方式">
            <Form.Item name="handling" noStyle>
              <Select<number>
                allowClear
                placeholder="全部"
                options={[
                  { value: HANDLING.RETURN, label: '仅退货' },
                  { value: HANDLING.REFUND, label: '退货退款' },
                ]}
                aria-label="处理方式"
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
        <Table<SalesReturn>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              // 默认视图（只看待确认、没有别的条件）为空：都确认了，给「查看全部」（UI-117、UI-139 C5）
              done: filters.status === TH_STATUS.CONFIRMING &&
                !hasFilter({ ...filters, status: undefined }) && {
                  title: '退货都已确认',
                  description:
                    '在售后单选择「仅退货」或「退货退款」后会出现在这里',
                  onShowAll: () => {
                    form.setFieldValue('status', undefined);
                    setFilters((f) => ({ ...f, status: undefined }));
                    setPage(1);
                  },
                  // 都确认了但还有待入库的：给去看的入口
                  action: counts?.[TH_STATUS.PENDING] ? (
                    <Button
                      onClick={() => {
                        form.setFieldValue('status', TH_STATUS.PENDING);
                        setFilters((f) => ({
                          ...f,
                          status: TH_STATUS.PENDING,
                        }));
                        setPage(1);
                      }}
                    >
                      看待入库 · {counts[TH_STATUS.PENDING]}
                    </Button>
                  ) : undefined,
                },
              filtered: hasFilter(filters),
              noun: '销售退货单',
              empty: {
                title: '还没有销售退货单',
                description: '在售后单选择「仅退货」或「退货退款」后生成',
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
    </div>
  );
};

export default SalesReturnsPage;
