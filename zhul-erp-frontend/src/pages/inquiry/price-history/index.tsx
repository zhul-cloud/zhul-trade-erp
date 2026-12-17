import { history, useAccess, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, DatePicker, Form, Input, Select, Table, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { UnitPrice } from '@/components/UnitPrice';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { formatMoney } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import {
  AgeText,
  ConditionPill,
  LeadTimeText,
  SupplierText,
  TaxHint,
  useQuoteDicts,
} from '../shared/components';
import { CHANNEL_OPTIONS, PATHS } from '../shared/constants';
import QuoteExtras from '../shared/QuoteExtras';
import {
  type PriceHistoryGroup,
  type PriceRecord,
  priceHistoryApi,
  readBizError,
} from '../shared/service';
import TextQuoteModal from './TextQuoteModal';

interface Filters {
  model?: string;
  brand?: string;
  itemCondition?: number;
  channel?: number;
  stock?: 'priced' | 'none';
  range?: [Dayjs, Dayjs];
  /** 一级品类：从无货分析点品类跳过来时带上 */
  categoryId?: number;
  categoryName?: string;
  /** 询盘客户、负责人：从无货分析点客户 / 业务员跳过来时带上 */
  customerId?: number;
  customerName?: string;
  ownerId?: number;
  ownerName?: string;
}

/** 只从链接带来的筛选（不在表单里，用标签显示、可单独去掉）：点查询时保留，重置时清空 */
const LINKED = [
  { id: 'categoryId', name: 'categoryName', label: '品类' },
  { id: 'customerId', name: 'customerName', label: '客户' },
  { id: 'ownerId', name: 'ownerName', label: '业务员' },
] as const;

const positive = (v: string | null) => {
  const n = Number(v);
  return n > 0 ? n : undefined;
};

/** 从链接带的筛选（无货分析点数字跳过来）：noStock=1、brand、categoryId / customerId / ownerId 带名称、dateFrom、dateTo */
const fromSearch = (search: URLSearchParams): Filters => {
  const from = search.get('dateFrom');
  const to = search.get('dateTo');
  return {
    brand: search.get('brand') ?? undefined,
    stock: search.get('noStock') === '1' ? 'none' : undefined,
    range: from && to ? [dayjs(from), dayjs(to)] : undefined,
    categoryId: positive(search.get('categoryId')),
    categoryName: search.get('categoryName') ?? undefined,
    customerId: positive(search.get('customerId')),
    customerName: search.get('customerName') ?? undefined,
    ownerId: positive(search.get('ownerId')),
    ownerName: search.get('ownerName') ?? undefined,
  };
};

/** 帮助文字：help-texts.md「询价记录」 */
export const HELP = {
  page: '同一型号以前问到的价格都在这里，询价和报价前先查一查',
  model: '同品牌、型号写法不同（大小写、空格、连字符）也会归到一起',
} as const;

/** 询价记录：同一型号以前问到的价格，询价和报价前先查一查 */
const PriceHistoryPage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canSeeSupplier = !!access['inquiry:supplier:view'];
  /** 能进客户询盘页就能新建询盘单（那页的「新建询盘单」不另设按钮权限） */
  const canInquire = !!access.inquiryCustomerInquiry;
  /** 能做报价的人才能直接按记录报价 */
  const canQuote = !!access.quotationList;
  const [quoting, setQuoting] = useState<{
    record: PriceRecord;
    model: string;
  }>();
  const { conditionOptions } = useQuoteDicts();
  const [form] = Form.useForm<Filters>();
  const [params] = useSearchParams();
  const searchKey = params.toString();
  const [filters, setFilters] = useState<Filters>(() => fromSearch(params));
  // 查询时保留从链接带来的品类、客户、业务员
  const search = () => {
    setPage(1);
    setFilters({
      ...form.getFieldsValue(),
      categoryId: filters.categoryId,
      categoryName: filters.categoryName,
      customerId: filters.customerId,
      customerName: filters.customerName,
      ownerId: filters.ownerId,
      ownerName: filters.ownerName,
    });
  };
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const reset = () => {
    form.resetFields();
    setPage(1);
    setFilters({});
  };
  const [rows, setRows] = useState<PriceHistoryGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await priceHistoryApi.page({
        model: filters.model?.trim() || undefined,
        brand: filters.brand?.trim() || undefined,
        itemCondition: filters.itemCondition,
        channel: filters.channel,
        noStock: filters.stock ? filters.stock === 'none' : undefined,
        categoryId: filters.categoryId,
        customerId: filters.customerId,
        ownerId: filters.ownerId,
        dateFrom: filters.range?.[0]?.format('YYYY-MM-DD'),
        dateTo: filters.range?.[1]?.format('YYYY-MM-DD'),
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
  }, [filters, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  // 首次打开和标签页已打开时再从别处带筛选跳过来，都按链接填表单并重新筛（不用 initialValues，重置才回到空）
  useEffect(() => {
    if (!searchKey) return;
    const f = fromSearch(new URLSearchParams(searchKey));
    form.resetFields();
    form.setFieldsValue(f);
    setPage(1);
    setFilters(f);
  }, [searchKey]);

  const columns: TableColumnsType<PriceHistoryGroup> = [
    {
      title: '品牌 / 型号',
      render: (_, r) => (
        <span style={{ display: 'inline-flex', flexDirection: 'column' }}>
          <span style={{ color: palette.ink, fontWeight: 600 }}>{r.model}</span>
          <span style={{ color: palette.mute, fontSize: 12 }}>
            {r.brand}
            {r.category ? ` · ${r.category}` : ''}
          </span>
        </span>
      ),
    },
    {
      // 整列都是人民币：币种写在表头，单元格只写数字；最低价不是状态，不用绿色（UI-117）
      title: '最低价（CNY）',
      align: 'right',
      width: 140,
      render: (_, r) =>
        r.minPriceCny == null ? (
          <span style={{ color: palette.mute }}>无货</span>
        ) : (
          <b style={{ color: palette.ink }}>{formatMoney(r.minPriceCny)}</b>
        ),
    },
    {
      title: '最高价（CNY）',
      align: 'right',
      width: 140,
      render: (_, r) =>
        r.maxPriceCny == null ? '—' : formatMoney(r.maxPriceCny),
    },
    { title: '记录数', dataIndex: 'recordCount', width: 90, align: 'right' },
    {
      title: '最近询价',
      width: 190,
      render: (_, r) =>
        r.daysAgo == null ? (
          '—'
        ) : (
          <AgeText days={r.daysAgo} date={r.lastQuotedAt} />
        ),
    },
  ];

  // 展开的子记录：表头与每行同一套栅格（UI-139：原来没有列标题，价格、货况、渠道、交期靠猜）
  const subGrid: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `100px 90px 1fr 100px 70px 160px 130px${canQuote ? ' 60px' : ''}`,
    gap: 12,
    alignItems: 'center',
    borderBottom: `1px solid ${palette.hairline}`,
  };
  const expanded = (g: PriceHistoryGroup) => (
    <div style={{ display: 'grid', gap: 2, padding: '0 12px' }}>
      <div
        role="presentation"
        style={{
          ...subGrid,
          padding: '6px 0',
          fontSize: 12,
          color: palette.mute,
          whiteSpace: 'nowrap',
        }}
      >
        <span>单价（CNY）</span>
        <span>货况</span>
        <span>渠道 · 含税</span>
        <span>交期 / 备注</span>
        <span>询价人</span>
        <span>询价日期</span>
        <span>来源</span>
        {canQuote && <span style={{ textAlign: 'right' }}>操作</span>}
      </div>
      {g.records.map((q) => (
        <div key={q.id} style={{ ...subGrid, padding: '8px 0' }}>
          <b style={{ color: q.noStock ? palette.mute : palette.ink }}>
            {q.noStock ? '无货' : <UnitPrice value={q.unitPriceCny} />}
          </b>
          <span>
            {q.noStock ? '' : <ConditionPill value={q.itemCondition} />}
          </span>
          <span>
            <SupplierText channel={q.channel} shopName={q.shopName} />
            {!q.noStock && (
              <span style={{ marginLeft: 6 }}>
                <TaxHint
                  taxIncluded={q.taxIncluded}
                  taxRate={q.taxRate}
                  unitPrice={q.unitPrice}
                />
                <QuoteExtras quote={q} />
              </span>
            )}
          </span>
          <span style={{ color: palette.sub }}>
            {q.noStock ? q.note : <LeadTimeText value={q.leadTime} />}
          </span>
          <span style={{ color: palette.sub }}>{q.quotedByName ?? '—'}</span>
          {/* 没有日期时和外层「最近询价」一样写「—」，子表已有列标题，不另写说明 */}
          {q.daysAgo == null ? (
            <span style={{ color: palette.mute }}>—</span>
          ) : (
            <AgeText days={q.daysAgo} date={q.quotedAt} />
          )}
          <span>
            {q.customerInquiryId && (
              <button
                type="button"
                className="zhul-link"
                style={{ fontSize: 12 }}
                onClick={() =>
                  history.push(`${PATHS.inquiries}/${q.customerInquiryId}`)
                }
              >
                {q.customerInquiryCode}
              </button>
            )}
          </span>
          {canQuote && (
            <span style={{ textAlign: 'right' }}>
              {!q.noStock && q.unitPriceCny != null && (
                <Button
                  size="small"
                  onClick={() => setQuoting({ record: q, model: g.model })}
                >
                  报价
                </Button>
              )}
            </span>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader help={HELP.page} />
      <Form form={form} component={false}>
        <FilterCard
          instant
          onSearch={search}
          onReset={reset}
          minColumn={130}
          moreCount={
            [
              canSeeSupplier ? filters.channel : undefined,
              filters.range,
            ].filter((v) => v != null).length
          }
          more={
            <>
              {canSeeSupplier && (
                <FilterField label="渠道">
                  <Form.Item name="channel" noStyle>
                    <Select
                      allowClear
                      placeholder="全部"
                      aria-label="渠道"
                      options={CHANNEL_OPTIONS}
                    />
                  </Form.Item>
                </FilterField>
              )}
              <FilterField label="询价日期" span={2} htmlFor="ph-date">
                <Form.Item name="range" noStyle>
                  <DatePicker.RangePicker
                    id={{ start: 'ph-date' }}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </FilterField>
            </>
          }
        >
          <FilterField label="型号" span={2} help={HELP.model}>
            <Form.Item name="model" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="型号的一部分，如 HG-SN"
                aria-label="型号"
                onPressEnter={search}
              />
            </Form.Item>
          </FilterField>
          <FilterField
            label="品牌"
            help="英文名或中文名都可以，如 Mitsubishi 或 三菱"
          >
            <Form.Item name="brand" noStyle>
              <Input
                allowClear
                placeholder="如 三菱"
                aria-label="品牌"
                onPressEnter={search}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="回价">
            <Form.Item name="stock" noStyle>
              <Select
                allowClear
                placeholder="全部"
                aria-label="回价"
                options={[
                  { value: 'priced', label: '有价' },
                  { value: 'none', label: '无货' },
                ]}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="货况">
            <Form.Item name="itemCondition" noStyle>
              <Select
                allowClear
                placeholder="全部"
                aria-label="货况"
                options={conditionOptions}
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          count={total}
          unit="个型号"
          loading={loading}
          quick={
            LINKED.some((l) => filters[l.id])
              ? LINKED.filter((l) => filters[l.id]).map((l) => (
                  <Tag
                    key={l.id}
                    closable
                    onClose={() => {
                      setPage(1);
                      setFilters((f) => ({
                        ...f,
                        [l.id]: undefined,
                        [l.name]: undefined,
                      }));
                    }}
                  >
                    {l.label}：{filters[l.name] || filters[l.id]}
                  </Tag>
                ))
              : undefined
          }
        >
          <Table<PriceHistoryGroup>
            rowKey={(r) => `${r.brandKey}|${r.modelKey}`}
            columns={columns}
            dataSource={rows}
            loading={loading}
            expandable={{ expandedRowRender: expanded }}
            locale={{
              // 任何条件生效时都按「无结果」写，只有完全没条件才是首次使用（UI-139 第 6 批 C5）；
              // 型号框是关键词：填了才写「没有找到「…」」，只按品牌等筛时写「换个条件」（复审：原来只按品牌也说「这个型号还没询过价」）
              emptyText: listEmpty({
                loading,
                filtered: hasFilter(filters),
                keyword: filters.model,
                noun: '询价记录',
                onClear: reset,
                // 按型号搜不到：这个型号还没询过价，直接去新建询盘单，询盘内容带上品牌和型号（UI-139 第 7 批）
                filteredAction: canInquire && filters.model?.trim() && (
                  <Button
                    type="primary"
                    onClick={() =>
                      history.push(
                        `${PATHS.inquiries}?newContent=${encodeURIComponent(
                          [filters.brand?.trim(), filters.model?.trim()]
                            .filter(Boolean)
                            .join(' '),
                        )}`,
                      )
                    }
                  >
                    发起询价
                  </Button>
                ),
                empty: {
                  title: '还没有询价记录',
                  description: '采购提交回价后会出现在这里',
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
      <TextQuoteModal
        record={quoting?.record}
        model={quoting?.model ?? ''}
        onClose={() => setQuoting(undefined)}
      />
    </div>
  );
};

export default PriceHistoryPage;
