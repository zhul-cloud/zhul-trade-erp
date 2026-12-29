import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Select,
  Space,
  Table,
} from 'antd';
import type { Dayjs } from 'dayjs';
import {
  ClipboardCopy,
  Eye,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import SourceNos from '@/components/DocFields/SourceNos';
import { tableEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import {
  ListScopeSwitch,
  ListScopeTip,
  mineEmpty,
  useListScope,
} from '@/components/ListScope';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { fillWidth, personColumn } from '@/components/TableColumns';
import {
  FirstModelCell,
  fetchAllModels,
  ModalTitle,
  PagedModelsModal,
  TagList,
} from '@/pages/inquiry/customer-inquiry/ModelCells';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { formatAmount, formatDateTime } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { formatMargin } from './calc';
import {
  CURRENCIES,
  PATHS,
  Pill,
  QuotationStatusPill,
  STATUS,
  STATUS_META,
  STATUS_ORDER,
} from './components';
import { ListTextQuote } from './dialogs';
import NewQuotationModal from './NewQuotationModal';
import {
  type QuotationListItem,
  type QuotationQuery,
  type QuotationStats,
  quotationApi,
  readBizError,
} from './service';

interface Filters {
  keyword?: string;
  status?: number;
  currencyCode?: string;
  ownerId?: number;
  range?: [Dayjs, Dayjs];
}

/** 帮助文字：help-texts.md「报价管理列表」，关键词范围以 search-scope.md 为准，统计口径取自 QuotationServiceImpl.stats() */
export const HELP = {
  keyword:
    '可搜：报价单编号、客户名称或简称、主要联系人、型号（只搜当前版本）。包含匹配，整段文字一起匹配',
  created: '默认最近 3 个月，清空后看全部',
  monthWon:
    '本月成交或部分成交的报价单（按成交时间）；成交金额、净利润按人民币合计',
  monthMargin: '本月成交报价单的毛利率平均值（各单直接平均，不按金额加权）',
  belowFloor: '本月新建的报价单里，有型号毛利率低于定价策略红线的张数',
} as const;

const QuotationList: React.FC = () => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<Filters>();
  // 创建日期默认最近 3 个月，清空日期看全部
  const [defaults] = useState<Filters>(() => ({ range: recentRange() }));
  const [filters, setFilters] = useState<Filters>(defaults);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const scope = useListScope('quotation', 'SALES', filters.keyword);
  const { mine, listMine, countAll } = scope;
  const [rows, setRows] = useState<QuotationListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [stats, setStats] = useState<QuotationStats>();
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  /** 「查看」全部型号的报价单 */
  const [viewing, setViewing] = useState<QuotationListItem>();
  /** 正在打开文字报价的报价单 */
  const [textId, setTextId] = useState<number>();

  /** 型号数、总数量、合计的排序（后端排序，翻页后保持） */
  const [sort, setSort] = useState<{
    field?: string;
    order?: 'ascend' | 'descend';
  }>({});
  const sortOf = (field: string) => (sort.field === field ? sort.order : null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    const q: QuotationQuery = {
      keyword: filters.keyword?.trim() || undefined,
      status: filters.status,
      currencyCode: filters.currencyCode,
      ownerId: filters.ownerId,
      createdFrom: filters.range?.[0]?.format('YYYY-MM-DD'),
      createdTo: filters.range?.[1]?.format('YYYY-MM-DD'),
      sortField: sort.order ? sort.field : undefined,
      sortOrder: sort.order,
      page,
      pageSize,
    };
    try {
      const res = await quotationApi.page(q, listMine);
      await countAll(res.total, () =>
        quotationApi.page({ ...q, page: 1, pageSize: 1 }),
      );
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, sort, listMine, countAll]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  useEffect(() => {
    quotationApi
      .stats(mine)
      .then(setStats)
      .catch(() => setStats(undefined));
  }, [mine]);

  useEffect(() => {
    getUserOptions({ duty: 'SALES', history: true })
      .then((res) =>
        setOwners(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setOwners([]));
  }, []);

  /** 按表单当前的条件查询 */
  const searchNow = () => {
    setFilters(form.getFieldsValue());
    setPage(1);
  };

  const remove = async (id: number) => {
    try {
      await quotationApi.remove(id);
      message.success('草稿已删除');
      load();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  /** 切换「我的 / 全部」：「我的」里没有业务员筛选，一并清掉 */
  const onScopeSwitch = () => {
    form.setFieldValue('ownerId', undefined);
    setFilters((f) => ({ ...f, ownerId: undefined }));
    setPage(1);
  };

  const noFilter =
    !filters.keyword &&
    !filters.status &&
    !filters.currencyCode &&
    !filters.ownerId &&
    !filters.range;

  const scopeEmpty = mineEmpty({
    scope,
    loading,
    noun: '报价单',
    unit: '张',
    noFilter,
    onSwitch: onScopeSwitch,
  });

  const sub = (text: React.ReactNode) => (
    <div style={{ fontSize: 12, color: palette.mute }}>{text}</div>
  );

  const confirmDanger = useConfirmDanger();
  const columns: TableColumnsType<QuotationListItem> = [
    {
      title: '报价单编号 · 创建日期',
      dataIndex: 'quotationNo',
      width: 190,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(PATHS.detail(r.id))}
            >
              {v}
            </button>
          </CopyText>
          {r.editingVersionNo ? (
            <div style={{ marginTop: 4 }}>
              <Pill tone="orange">Rev.{r.editingVersionNo} 编辑中</Pill>
            </div>
          ) : (r.currentVersionNo ?? 1) > 1 ? (
            <div style={{ marginTop: 4 }}>
              <Pill tone="gray">Rev.{r.currentVersionNo}</Pill>
            </div>
          ) : null}
          {sub(r.createTime?.slice(0, 10) ?? '—')}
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
          contact={r.customerContact}
          type={r.customerType}
          // 看全部时业务员写在第二行：单独一列 1366 宽放不下（12-18 反馈）
          extra={!mine && r.ownerName && `业务员 ${r.ownerName}`}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 150,
      render: (v: number, r) => (
        <Space orientation="vertical" size={2}>
          <QuotationStatusPill status={v} />
          {r.lostReasonName && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              {r.lostReasonName.replace(/^【[^】]*】/, '')}
            </span>
          )}
        </Space>
      ),
    },
    {
      title: '合计',
      dataIndex: 'totalAmount',
      sorter: true,
      sortOrder: sortOf('totalAmount'),
      width: 150,
      align: 'right',
      render: (v: number, r) => (
        <b style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatAmount(v, r.currencyCode)}
        </b>
      ),
    },
    {
      title: '发送时间',
      dataIndex: 'sentAt',
      width: 170,
      render: (v?: string) => formatDateTime(v),
    },
    // 型号与总数量分两列（同询盘列表）：主规范要求两者都能排序，合成一列会丢掉一种排序
    // lint-ui-ignore num-align: 格子里是首个型号带件数，按型号列左对齐
    {
      title: '型号',
      dataIndex: 'itemCount',
      sorter: true,
      sortOrder: sortOf('itemCount'),
      width: 190,
      render: (_, r) => (
        <FirstModelCell
          model={r.firstModel}
          count={r.itemCount}
          onView={() => setViewing(r)}
        />
      ),
    },
    {
      title: '总数量',
      dataIndex: 'totalQuantity',
      sorter: true,
      sortOrder: sortOf('totalQuantity'),
      width: 90,
      align: 'right',
      render: (v?: number) => v ?? '—',
    },
    {
      title: '品牌',
      key: 'brands',
      width: 160,
      render: (_, r) => <TagList values={r.brands} label="品牌" />,
    },
    {
      title: '品类',
      key: 'categories',
      width: 160,
      render: (_, r) => <TagList values={r.categories} label="品类" />,
    },
    {
      title: '毛利率',
      dataIndex: 'marginRate',
      width: 90,
      align: 'right',
      render: (v?: number | null) => (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatMargin(v)}
        </span>
      ),
    },
    {
      title: '来源单号',
      key: 'inquiries',
      width: 190,
      render: (_, r) => (
        <SourceNos
          refs={r.inquiries.map((x) => ({
            no: x.no,
            href: `/inquiry/customer-inquiries/${x.id}`,
          }))}
        />
      ),
    },
    ...(mine
      ? []
      : [
          personColumn<QuotationListItem>({
            title: '业务员',
            dataIndex: 'ownerName',
          }),
        ]),
    ...auditColumns<QuotationListItem>(),
    {
      title: '操作',
      key: 'actions',
      // 查看、文字报价（复制给客户）放行内，删除收进「更多」（ui-redesign S6）
      width: rowActionsWidth(3),
      fixed: 'right',
      render: (_, r) => {
        const draft = r.status === STATUS.DRAFT;
        return (
          <RowActions
            inline={[
              {
                key: 'open',
                // 草稿也是打开详情（详情里可编辑）：图标、文字每行一致，不因状态换位（UI-118）
                label: '查看',
                icon: <Eye size={18} />,
                onClick: () => history.push(PATHS.detail(r.id)),
              },
              {
                key: 'text',
                label: '文字报价',
                icon: <ClipboardCopy size={18} />,
                onClick: () => setTextId(r.id),
              },
            ]}
            more={[
              // 只有草稿能删除；「更多」在最后一位，非草稿行不显示也不让前面的图标挪位
              draft && {
                key: 'delete',
                label: '删除',
                icon: <Trash2 size={16} />,
                danger: true,
              },
            ]}
            onMore={() =>
              confirmDanger({
                title: `删除草稿「${r.quotationNo}」？`,
                content: '删除后不能恢复，询盘里的型号可以重新报价',
                onOk: () => remove(r.id),
              })
            }
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('quotation', columns, {
    hidden: ['发送时间', '型号', '总数量', '品牌', '品类', '毛利率', '业务员'],
  });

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

  return (
    <div>
      {/* 列表指标只走 PageHeader 的 summary（UI-139 C15），数据未到时显示「—」 */}
      <PageHeader
        summary={[
          {
            key: 'won',
            label: '本月成交',
            help: HELP.monthWon,
            value: stats?.monthWonCount,
            sub:
              stats &&
              `成交金额 ${formatAmount(stats.monthWonAmountCny, 'CNY')} · 净利润 ${formatAmount(stats.monthWonNetProfitCny, 'CNY')}`,
          },
          {
            key: 'margin',
            label: '本月平均毛利率',
            help: HELP.monthMargin,
            value: stats && formatMargin(stats.monthAvgMargin),
          },
          {
            key: 'floor',
            label: '本月低于红线',
            help: HELP.belowFloor,
            value: stats?.monthBelowFloorCount,
          },
        ]}
        extra={
          <>
            <ListScopeSwitch scope={scope} onSwitch={onScopeSwitch} />
            <Button
              type="text"
              icon={<SlidersHorizontal size={16} />}
              style={{ color: palette.link }}
              onClick={() => history.push(PATHS.pricing)}
            >
              定价策略
            </Button>
            <Button
              type="primary"
              icon={<Plus size={18} />}
              onClick={() => setNewOpen(true)}
            >
              新建报价单
            </Button>
          </>
        }
      />

      <Form form={form} initialValues={defaults} component={false}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            form.resetFields();
            setFilters(defaults);
            setPage(1);
          }}
          // 列宽 110：关键词、状态、创建日期排一行
          minColumn={110}
          moreCount={
            [filters.currencyCode, filters.ownerId].filter(Boolean).length
          }
          more={
            <>
              {select(
                'currencyCode',
                '币种',
                CURRENCIES.map((c) => ({ value: c, label: c })),
              )}
              {!mine &&
                select('ownerId', '业务员', owners, {
                  showSearch: { optionFilterProp: 'label' },
                })}
            </>
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Form.Item name="keyword" noStyle>
              <Input
                allowClear
                prefix={<Search size={16} />}
                placeholder="编号、客户/联系人、型号"
                aria-label="关键词"
                onPressEnter={searchNow}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                options={STATUS_ORDER.map((k) => ({
                  value: k,
                  label: STATUS_META[k].label,
                  count: stats?.statusCounts?.[k],
                }))}
              />
            </Form.Item>
          </FilterField>
          <FilterField
            label="创建日期"
            span={2}
            help={HELP.created}
            htmlFor="quotation-created"
          >
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                id={{ start: 'quotation-created' }}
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
            title="还没有报价单"
            description="从询盘单点「去报价」，或在这里新建报价单，挑选要报的型号"
            actionText="新建报价单"
            onAction={() => setNewOpen(true)}
          />
        </MainCard>
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          left={<ListScopeTip scope={scope} />}
          unit="张"
          loading={loading}
        >
          <Table<QuotationListItem>
            rowKey="id"
            onChange={(_p, _f, sorter, extra) => {
              if (extra.action !== 'sort') return;
              const one = Array.isArray(sorter) ? sorter[0] : sorter;
              setSort({
                field: one?.order ? String(one.field) : undefined,
                order: one?.order ?? undefined,
              });
              setPage(1);
            }}
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              emptyText:
                scopeEmpty ??
                tableEmpty('没有符合条件的报价单，换个筛选条件试试', loading),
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

      <PagedModelsModal
        openId={viewing?.id}
        showPrice
        title={
          <ModalTitle
            count={viewing?.itemCount}
            sub={`${viewing?.quotationNo ?? ''} · ${viewing?.customerName ?? ''}`}
          />
        }
        note="按报价单明细的顺序"
        fetchPage={(p, s) => quotationApi.models(viewing?.id as number, p, s)}
        fetchAll={() =>
          fetchAllModels((p, s) =>
            quotationApi.models(viewing?.id as number, p, s),
          )
        }
        onOpenDetail={() => viewing && history.push(PATHS.detail(viewing.id))}
        onClose={() => setViewing(undefined)}
      />
      <ListTextQuote
        id={textId}
        onClose={() => setTextId(undefined)}
        onSent={load}
      />
      <NewQuotationModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onBatchDone={load}
        onCreated={(q) => {
          setNewOpen(false);
          history.push(PATHS.detail(q.id));
        }}
      />
    </div>
  );
};

export default QuotationList;
