import { history, useAccess, useSearchParams } from '@umijs/max';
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
  Tooltip,
} from 'antd';
import type { Dayjs } from 'dayjs';
import {
  FileCheck,
  Landmark,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  QuickFilters,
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
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import {
  PATHS,
  PI_STATUS,
  PI_STATUS_META,
  Pill,
  PiStatusPill,
  RECEIPT_META,
  RECEIPT_STATUS,
  ReceiptStatusPill,
} from '../components';
import { ConvertOrderModal } from '../orders/dialogs';
import {
  type Pi,
  type PiListItem,
  type PiQuery,
  type PiStats,
  piApi,
  piReceiptOwner,
  readBizError,
} from '../service';
import { ConfirmReceiptModal, SlipModal } from './dialogs';
import NewPiModal from './NewPiModal';

interface Filters {
  keyword?: string;
  status?: number;
  receiptStatus?: number;
  ownerId?: number;
  range?: [Dayjs, Dayjs];
  /** 只看已过期未收款（工作台「查看全部」带过来） */
  expiredUnpaid?: boolean;
  /** 只看待收款：已发送或已转订单、还没付清（工作台「PI 待收款」带过来） */
  unpaid?: boolean;
}

/** 从工作台跳来时的快捷筛选（不限创建日期，与工作台数字同口径）；没有时返回 undefined，用默认筛选 */
export const quickFromUrl = (search: URLSearchParams): Filters | undefined => {
  if (search.get('expired') === '1') return { expiredUnpaid: true };
  if (search.get('unpaid') === '1') return { unpaid: true };
  return undefined;
};

/** 快捷筛选 */
const QUICK_UNPAID = 'unpaid';
const QUICK_EXPIRED = 'expired';

/** 帮助文字：help-texts.md「形式发票列表」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  keyword:
    '可搜：PI 编号、客户名称或简称、主要联系人、型号。包含匹配，整段文字一起匹配',
  created: '默认最近 3 个月，清空后看全部',
  monthReceived: '本月确认到账的金额（按到账日期），各币种折合人民币合计',
  monthOrders: '本月由 PI 转成的销售订单',
  unpaid: '已发送或已转订单、还没付清的 PI',
  expired: '已发送、过了有效期还没收到水单或到账的 PI',
} as const;

/** 行内动作：上传水单、登记到账、转成订单（复用详情页的弹窗，UI-139 第 7 批） */
type RowKind = 'slip' | 'receipt' | 'convert';

const PiList: React.FC = () => {
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  // 权限同详情页收款卡（sales:pi:receipt-slip、receipt-confirm）；转订单与详情页一样只要能进 PI 菜单
  const canSlip = !!access['sales:pi:receipt-slip'];
  const canConfirm = !!access['sales:pi:receipt-confirm'];
  /** 正在取详情、准备打开弹窗的行动作（`${id}:${kind}`） */
  const [opening, setOpening] = useState<string>();
  /** 已打开的行动作：弹窗要完整的 PI（收款记录、剩余金额、当前版本），点了再取详情 */
  const [acting, setActing] = useState<{ kind: RowKind; pi: Pi }>();
  const { palette } = useAppTheme();
  const [form] = Form.useForm<Filters>();
  const [search] = useSearchParams();
  // 创建日期默认最近 3 个月，清空日期看全部；从工作台「已过期未收款」「PI 待收款」跳来时看全部
  const [defaults] = useState<Filters>(() => ({ range: recentRange() }));
  const [filters, setFilters] = useState<Filters>(
    () => quickFromUrl(search) ?? defaults,
  );
  const [overdueCount, setOverdueCount] = useState<number>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const scope = useListScope('pi', 'SALES', filters.keyword);
  const { mine, listMine, countAll } = scope;
  const [rows, setRows] = useState<PiListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [stats, setStats] = useState<PiStats>();
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  /** 「查看」全部型号的 PI */
  const [viewing, setViewing] = useState<PiListItem>();

  /** 型号数、合计的排序（后端排序，翻页后保持） */
  const [sort, setSort] = useState<{
    field?: string;
    order?: 'ascend' | 'descend';
  }>({});
  const sortOf = (field: string) => (sort.field === field ? sort.order : null);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    const q: PiQuery = {
      keyword: filters.keyword?.trim() || undefined,
      status: filters.status,
      receiptStatus: filters.receiptStatus,
      expiredUnpaid: filters.expiredUnpaid || undefined,
      unpaid: filters.unpaid || undefined,
      ownerId: filters.ownerId,
      createdFrom: filters.range?.[0]?.format('YYYY-MM-DD'),
      createdTo: filters.range?.[1]?.format('YYYY-MM-DD'),
      sortField: sort.order ? sort.field : undefined,
      sortOrder: sort.order,
      page,
      pageSize,
    };
    try {
      const res = await piApi.page(q, listMine);
      await countAll(res.total, () =>
        piApi.page({ ...q, page: 1, pageSize: 1 }),
      );
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [filters, page, pageSize, sort, listMine, countAll, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  useEffect(() => {
    piApi
      .stats(mine)
      .then(setStats)
      .catch(() => setStats(undefined));
    piApi
      .overdue(mine)
      .then((r) => setOverdueCount(r.count))
      .catch(() => setOverdueCount(undefined));
  }, [mine]);

  useEffect(() => {
    getUserOptions({ duty: 'SALES', history: true })
      .then((res) =>
        setOwners(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setOwners([]));
  }, []);

  /** 按表单当前的条件查询（快捷筛选不在表单里，沿用当前选择） */
  const searchNow = () => {
    setFilters({
      ...form.getFieldsValue(),
      expiredUnpaid: filters.expiredUnpaid,
      unpaid: filters.unpaid,
    });
    setPage(1);
  };

  const remove = async (id: number) => {
    try {
      await piApi.remove(id);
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
    !filters.receiptStatus &&
    !filters.expiredUnpaid &&
    !filters.unpaid &&
    !filters.ownerId &&
    !filters.range;

  const scopeEmpty = mineEmpty({
    scope,
    loading,
    noun: '形式发票',
    unit: '张',
    noFilter,
    onSwitch: onScopeSwitch,
  });

  const sub = (text: React.ReactNode) => (
    <div style={{ fontSize: 12, color: palette.mute }}>{text}</div>
  );

  const confirmDanger = useConfirmDanger();

  const openAction = async (r: PiListItem, kind: RowKind) => {
    // 正在取详情时不再响应（「更多」里的项连点会取两次、开两次）
    if (opening) return;
    setOpening(`${r.id}:${kind}`);
    try {
      setActing({ kind, pi: await piApi.detail(r.id) });
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setOpening(undefined);
    }
  };
  const closeAction = () => setActing(undefined);
  /** 收款弹窗的操作对象：保持引用稳定，弹窗按它重置表单，列表重新渲染时不能清掉已填的内容 */
  const receiptOwner = useMemo(
    () => (acting ? piReceiptOwner(acting.pi) : undefined),
    [acting],
  );

  /**
   * 这一行能做的动作，可用条件同详情页：已发送、已转订单的能收款（上传水单、登记到账，按权限）；
   * 已发送的能转订单，新版本还在修改时置灰写原因。主动作按这一步该做的事：已有水单或到账、待转订单的是「转成订单」，
   * 还没收到钱的先收款；其余收进「更多」，已收齐、已关闭、已作废的不放主动作
   */
  const rowActionsOf = (r: PiListItem) => {
    const receivable =
      r.status === PI_STATUS.SENT || r.status === PI_STATUS.CONVERTED;
    const act = (kind: RowKind, label: string, icon: React.ReactNode) => ({
      key: kind,
      label,
      icon,
      loading: opening === `${r.id}:${kind}`,
      onClick: () => openAction(r, kind),
      disabledReason: undefined as string | undefined,
    });
    const slip =
      receivable && canSlip && act('slip', '上传水单', <Upload size={16} />);
    const receipt =
      receivable &&
      canConfirm &&
      act('receipt', '登记到账', <Landmark size={16} />);
    const convert = r.status === PI_STATUS.SENT && {
      ...act('convert', '转成订单', <FileCheck size={16} />),
      disabledReason: r.revising
        ? '新版本还在修改，发送或放弃这个版本后才能转订单'
        : undefined,
    };
    // 还在收款：未付款、待到账、部分到账（已到账、无需收款的不再把收款放在行内）
    const collecting = (
      [
        RECEIPT_STATUS.NONE,
        RECEIPT_STATUS.SLIP_ONLY,
        RECEIPT_STATUS.PARTIAL,
      ] as number[]
    ).includes(r.receiptStatus);
    const primary =
      r.status === PI_STATUS.SENT &&
      (r.receiptStatus !== RECEIPT_STATUS.NONE || (!slip && !receipt))
        ? convert
        : collecting
          ? slip || receipt
          : undefined;
    const all = [slip, receipt, convert];
    type Act = Exclude<(typeof all)[number], false>;
    const rest = all.filter((a): a is Act => !!a && a !== primary);
    return { primary, rest };
  };

  const columns: TableColumnsType<PiListItem> = [
    {
      title: 'PI 编号 · 创建日期',
      dataIndex: 'piNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(PATHS.pi(r.id))}
            >
              {v}
            </button>
          </CopyText>
          {sub(r.createTime?.slice(0, 10) ?? '—')}
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      ...fillWidth(160),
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
      title: 'PI 状态',
      dataIndex: 'status',
      // 加了操作列后默认列要放进 1366 满页时的 1035 宽（UI-139 第 7 批）：状态标签多时换行，不加宽
      width: 156,
      render: (v: number, r) => (
        <Space size={6} wrap>
          <PiStatusPill status={v} />
          {r.expired && (
            <Tooltip
              title={`已过期 ${r.expiredDays} 天 · 有效期至 ${r.validUntil} · 未收到水单或到账`}
            >
              <span>
                <Pill tone="red">已过期</Pill>
              </span>
            </Tooltip>
          )}
          {r.closeReasonName && (
            <span style={{ fontSize: 12, color: palette.mute }}>
              {r.closeReasonName.replace(/^【[^】]+】/, '')}
            </span>
          )}
          {r.currentVersionNo > 1 && (
            <span style={{ fontSize: 12, color: palette.sub }}>
              Rev.{r.currentVersionNo}
            </span>
          )}
          {r.revising && <Pill tone="orange">修改中</Pill>}
        </Space>
      ),
    },
    {
      title: '合计',
      dataIndex: 'totalAmount',
      sorter: true,
      sortOrder: sortOf('totalAmount'),
      width: 140,
      align: 'right',
      render: (v: number, r) => (
        <b style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatAmount(v, r.currencyCode)}
        </b>
      ),
    },
    {
      title: '收款状态',
      dataIndex: 'receiptStatus',
      width: 110,
      render: (v: number, r) =>
        r.status === PI_STATUS.DRAFT ? '—' : <ReceiptStatusPill status={v} />,
    },
    {
      title: '有效期至',
      dataIndex: 'validUntil',
      width: 116,
      render: (v: string | undefined, r) => (
        <span
          style={{
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            color: r.expired
              ? palette.redInk
              : r.status === PI_STATUS.SENT
                ? palette.sub
                : palette.mute,
          }}
        >
          {v ?? '—'}
        </span>
      ),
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
      title: '来源单号',
      key: 'quotations',
      width: 160,
      render: (_, r) => (
        <SourceNos
          refs={r.quotations.map((x) => ({
            no: x.no,
            href: PATHS.quotation(x.id),
          }))}
        />
      ),
    },
    {
      title: '销售订单',
      dataIndex: 'soNo',
      width: 150,
      render: (v: string | undefined, r) =>
        v && r.orderId ? (
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(PATHS.order(r.orderId as number))}
            >
              {v}
            </button>
          </CopyText>
        ) : (
          '—'
        ),
    },
    ...(mine
      ? []
      : [
          personColumn<PiListItem>({ title: '业务员', dataIndex: 'ownerName' }),
        ]),
    {
      title: '最近发送',
      dataIndex: 'sentAt',
      width: 170,
      render: (v?: string) => formatDateTime(v),
    },
    ...auditColumns<PiListItem>(),
    {
      title: '操作',
      key: 'actions',
      // PI 编号已能点进详情（草稿在详情里编辑），不放重复的「查看」（用户决定 4）。这一行该做的事放在行内：
      // 收款、转订单（UI-139 第 7 批）；草稿的删除收进「更多」
      width: rowActionsWidth(1, '转成订单'),
      fixed: 'right',
      render: (_, r) => {
        const draft = r.status === PI_STATUS.DRAFT;
        const { primary, rest } = rowActionsOf(r);
        const byKey = new Map<string, (typeof rest)[number]>(
          rest.map((a) => [a.key, a]),
        );
        return (
          <RowActions
            primary={primary}
            primarySlot="转成订单"
            more={[
              ...rest.map(({ key, label, icon, disabledReason }) => ({
                key,
                label,
                icon,
                disabledReason,
              })),
              draft && {
                key: 'delete',
                label: '删除',
                icon: <Trash2 size={16} />,
                danger: true,
              },
            ]}
            onMore={(key) =>
              key === 'delete'
                ? confirmDanger({
                    title: '删除这张草稿？',
                    content: '删除后不能恢复，报价单里的型号可以重新开 PI',
                    onOk: () => remove(r.id),
                  })
                : byKey.get(key)?.onClick()
            }
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('sales-pi', columns, {
    hidden: [
      '有效期至',
      '型号',
      '总数量',
      '品牌',
      '品类',
      '销售订单',
      '业务员',
      '最近发送',
    ],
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

  /** 下拉选项后面带数量（统计卡片并入状态下拉，stat-cards.md） */
  const withCount = (label: string, n?: number) =>
    n ? `${label} · ${n}` : label;

  return (
    <div>
      <PageHeader
        extra={
          <>
            <ListScopeSwitch scope={scope} onSwitch={onScopeSwitch} />
            <Button
              type="primary"
              icon={<Plus size={18} />}
              onClick={() => setNewOpen(true)}
            >
              新建 PI
            </Button>
          </>
        }
        // 指标始终渲染，数据未到时值传 undefined 显示「—」，不让整排晚出现（UI-139 C15）
        summary={[
          {
            key: 'received',
            label: '本月到账人民币',
            help: HELP.monthReceived,
            value: stats?.monthReceivedCny,
            currency: 'CNY',
            sub:
              stats && Number(stats.monthReceivedUsd) > 0
                ? `其中美元 ${formatAmount(stats.monthReceivedUsd, 'USD')}`
                : undefined,
          },
          {
            key: 'orders',
            label: '本月转订单',
            help: HELP.monthOrders,
            value: stats?.monthOrderCount,
            sub:
              stats && stats.monthOrderUnpaid > 0
                ? `凭水单先转、还未到账 ${stats.monthOrderUnpaid} 张`
                : undefined,
          },
        ]}
      />
      <Form
        form={form}
        initialValues={{ range: filters.range }}
        component={false}
      >
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            form.resetFields();
            form.setFieldsValue(defaults);
            setFilters(defaults);
            setPage(1);
          }}
          moreCount={
            (filters.ownerId ? 1 : 0) + (filters.receiptStatus != null ? 1 : 0)
          }
          more={
            <>
              {/* 1366 下第一行只放得下 5 格；创建日期有默认范围要露在外面，收款状态收进更多筛选（UI-139 第 3 批），选中即查（用户决定 5） */}
              {select(
                'receiptStatus',
                '收款状态',
                Object.entries(RECEIPT_META).map(([k, v]) => ({
                  value: Number(k),
                  label:
                    Number(k) === RECEIPT_STATUS.SLIP_ONLY
                      ? withCount(v.label, stats?.slipOnlyCount)
                      : v.label,
                })),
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
          <FilterField label="PI 状态">
            <Form.Item name="status" noStyle>
              <StatusSelect<number>
                aria-label="PI 状态"
                options={Object.entries(PI_STATUS_META).map(([k, v]) => ({
                  value: Number(k),
                  label: v.label,
                  count:
                    Number(k) === PI_STATUS.DRAFT
                      ? stats?.draftCount
                      : undefined,
                }))}
              />
            </Form.Item>
          </FilterField>
          <FilterField
            label="创建日期"
            span={2}
            help={HELP.created}
            htmlFor="pi-created"
          >
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                id={{ start: 'pi-created' }}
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
            title="还没有 PI"
            description="在已发送的报价单上点「开 PI」，或在这里从客户的多张报价单挑型号"
            actionText="新建 PI"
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
          quick={
            <QuickFilters
              options={[
                {
                  value: QUICK_UNPAID,
                  label: '待收款',
                  count: stats?.unpaidCount,
                },
                {
                  value: QUICK_EXPIRED,
                  label: '已过期未收款',
                  count: overdueCount,
                  danger: (overdueCount ?? 0) > 0,
                },
              ]}
              value={[
                ...(filters.unpaid ? [QUICK_UNPAID] : []),
                ...(filters.expiredUnpaid ? [QUICK_EXPIRED] : []),
              ]}
              onChange={(v) => {
                setFilters((f) => ({
                  ...f,
                  unpaid: v.includes(QUICK_UNPAID) || undefined,
                  expiredUnpaid: v.includes(QUICK_EXPIRED) || undefined,
                }));
                setPage(1);
              }}
            />
          }
        >
          <Table<PiListItem>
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
                tableEmpty('没有符合条件的 PI，换个筛选条件试试', loading),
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
            sub={`${viewing?.piNo ?? ''} · ${viewing?.customerName ?? ''}`}
          />
        }
        note="按 PI 明细的顺序"
        fetchPage={(p, s) => piApi.models(viewing?.id as number, p, s)}
        fetchAll={() =>
          fetchAllModels((p, s) => piApi.models(viewing?.id as number, p, s))
        }
        onOpenDetail={() => viewing && history.push(PATHS.pi(viewing.id))}
        onClose={() => setViewing(undefined)}
      />
      <SlipModal
        owner={acting?.kind === 'slip' ? receiptOwner : undefined}
        open={acting?.kind === 'slip'}
        onClose={closeAction}
        onDone={() => {
          closeAction();
          load();
        }}
      />
      <ConfirmReceiptModal
        owner={acting?.kind === 'receipt' ? receiptOwner : undefined}
        open={acting?.kind === 'receipt'}
        onClose={closeAction}
        onDone={() => {
          closeAction();
          load();
        }}
      />
      <ConvertOrderModal
        pi={acting?.kind === 'convert' ? acting.pi : undefined}
        open={acting?.kind === 'convert'}
        onClose={closeAction}
        onDone={(order) => {
          closeAction();
          message.success(`已生成销售订单 ${order.soNo}`);
          history.push(PATHS.order(order.id));
        }}
      />
      <NewPiModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(pi) => {
          setNewOpen(false);
          history.push(PATHS.pi(pi.id));
        }}
      />
    </div>
  );
};

export default PiList;
