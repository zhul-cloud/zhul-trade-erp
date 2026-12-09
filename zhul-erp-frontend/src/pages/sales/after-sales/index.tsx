import { history, useSearchParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Form, Input, Select, Table } from 'antd';
import dayjs from 'dayjs';
import { Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import SourceNos from '@/components/DocFields/SourceNos';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { fillWidth, personColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import { searchCustomers } from '@/services/zhul/masterdata';
import { useAppTheme } from '@/theme/AppTheme';
import { useDictTexts } from '@/utils/dict';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { readBizError } from '../service';
import { CreateAfterSalesModal, useOwnerOptions } from './dialogs';
import {
  type AfterSales,
  AS_STATUS,
  AS_STATUS_TONE,
  AS_UNCLOSED,
  AS_UNCLOSED_STATUSES,
  afterSalesApi,
  DICT_LEVEL,
  DICT_REASON,
  LEVEL_TONE,
  levelShort,
} from './service';
import { DUE_TONE, dueLeftText } from './sla';

type Filters = {
  keyword?: string;
  status?: number;
  customerId?: number;
  levelCode?: string;
  reasonCode?: string;
  ownerId?: number;
};

/** 快捷筛选：已逾期（需要更新客户）、已逾期或快到期（工作台带过来的口径） */
const QUICK_OVERDUE = 'overdue';
const QUICK_SOON = 'soon';

/** 帮助文字：help-texts.md「售后管理列表」，口径取自 AfterSalesService.counts() */
export const HELP = {
  page: '客户收货后的问题：跟进进度、退货、退款和费用都记在售后单上',
  closedThisMonth: '这个月已结案的售后单数',
  quick:
    '数量按上面除状态以外的条件算，和点开后看到的条数一致（点快捷筛选会放开状态）。\n需要更新客户：处理中、待客户确认里已过截止时间的；\n截止时间指首次响应、更新客户，或负责人填的下次更新时间；\n已逾期或快到期：再加上 1 小时内到期的',
  keyword: '可搜：售后单号、订单编号、型号',
} as const;

/** 销售管理 → 售后管理（spec sales/after-sales） */
const AfterSalesPage: React.FC = () => {
  const { palette } = useAppTheme();
  const levels = useDictTexts(DICT_LEVEL);
  const reasons = useDictTexts(DICT_REASON);
  const owners = useOwnerOptions();
  const [search] = useSearchParams();
  const [form] = Form.useForm<Filters>();
  /** 工作台带过来：overdue=1 只看逾期，overdue=soon 已逾期或快到期 */
  const [due, setDue] = useState<'overdue' | 'soon' | undefined>(() => {
    const v = search.get('overdue');
    return v === '1' ? 'overdue' : v === 'soon' ? 'soon' : undefined;
  });
  // 默认看未结案（处理中 + 待客户确认）；从工作台带逾期条件跳来时看全部状态。
  // 工作台「售后要更新客户」带上本人，列表与待办数字同口径（audit UI-081）
  const [defaults] = useState<Filters>(() => {
    const owner = Number(search.get('ownerId'));
    return {
      status: search.get('overdue') ? undefined : AS_UNCLOSED,
      ownerId: Number.isInteger(owner) && owner > 0 ? owner : undefined,
    };
  });
  const [filters, setFilters] = useState<Filters>(defaults);
  const [customerOptions, setCustomerOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<AfterSales[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState<{
    open: number;
    waiting: number;
    overdue: number;
    dueSoon: number;
    closedThisMonth: number;
  }>();
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（含快捷筛选，UI-139 第 8 批） */
  const [statusCounts, setStatusCounts] = useState<StatusCounts>();
  /** 快捷筛选的数量：按当前除状态外的条件算 */
  const [quickCounts, setQuickCounts] = useState<{
    overdue: number;
    soon: number;
  }>();
  const [creating, setCreating] = useState(false);
  /** 列表取失败的原因：表格里显示原因加重试（UI-139 C6） */
  const [error, setError] = useState<string>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    // 顶部「本月结案」单独取：取不到只是显示「—」，不让整张表变空
    afterSalesApi
      .counts()
      .then(setCounts)
      .catch(() => setCounts(undefined));
    try {
      const res = await afterSalesApi.page({
        page,
        pageSize,
        ...(filters.status === AS_UNCLOSED
          ? { statuses: AS_UNCLOSED_STATUSES }
          : { status: filters.status }),
        keyword: filters.keyword?.trim() || undefined,
        customerId: filters.customerId,
        levelCode: filters.levelCode,
        reasonCode: filters.reasonCode,
        ownerId: filters.ownerId,
        overdue: due === 'overdue' || undefined,
        dueSoon: due === 'soon' || undefined,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setStatusCounts(res.statusCounts);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      // 总数也清掉，分页不按上次的总数显示页码
      setTotal(0);
      setStatusCounts(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, filters, due, latest]);

  const searchNow = () => {
    setFilters(form.getFieldsValue());
    setPage(1);
  };

  // 快捷筛选的数量跟当前条件走（UI-139 第 7 批）：点快捷筛选会放开状态，这里也不带状态，
  // 数字和点开后的条数一致；取不到只是不带数。只依赖除状态外的条件，翻页、切快捷筛选不重取
  const latestQuick = useLatestRequest();
  const { keyword, customerId, levelCode, reasonCode, ownerId } = filters;
  const loadQuickCounts = useCallback(() => {
    const current = latestQuick();
    const quickBase = {
      keyword: keyword?.trim() || undefined,
      customerId,
      levelCode,
      reasonCode,
      ownerId,
    };
    Promise.all([
      afterSalesApi.dueCount({ ...quickBase, overdue: true }),
      afterSalesApi.dueCount({ ...quickBase, dueSoon: true }),
    ])
      .then(([overdue, soon]) => {
        if (current()) setQuickCounts({ overdue, soon });
      })
      // 快捷筛选的数量取不到只是不带数，列表照常
      .catch(() => current() && setQuickCounts(undefined));
  }, [keyword, customerId, levelCode, reasonCode, ownerId, latestQuick]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadQuickCounts();
  }, [loadQuickCounts]);

  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(() => {
    load();
    loadQuickCounts();
  });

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

  const sub = (t?: React.ReactNode, color?: string) =>
    t ? (
      <div style={{ fontSize: 12, color: color ?? palette.mute }}>{t}</div>
    ) : null;

  const columns: TableColumnsType<AfterSales> = [
    {
      title: '售后单号 · 收到日期',
      dataIndex: 'asNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(`/sales/after-sales/${r.id}`)}
            >
              {v}
            </button>
          </CopyText>
          {sub(r.receivedAt?.slice(0, 10))}
        </div>
      ),
    },
    {
      title: '客户',
      key: 'customer',
      ...fillWidth(150),
      render: (_, r) => (
        <CustomerCell
          name={r.customerName}
          country={r.customerCountry}
          contact={r.customerContact}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'statusName',
      width: 110,
      render: (v: string, r) => (
        <Pill tone={AS_STATUS_TONE[r.status] ?? 'gray'}>{v}</Pill>
      ),
    },
    {
      title: '下一步 · 截止',
      key: 'next',
      width: 230,
      render: (_, r) => {
        const tone = r.dueState ? DUE_TONE[r.dueState] : 'gray';
        const color =
          tone === 'red'
            ? palette.redInk
            : tone === 'orange'
              ? palette.orange
              : undefined;
        return (
          <div>
            <div style={{ color: palette.sub }}>{r.nextAction || '—'}</div>
            {r.dueAt ? (
              <div style={{ marginTop: 2 }}>
                <Pill tone={tone}>{r.dueTypeName}</Pill>
                {sub(
                  `${dayjs(r.dueAt).format('MM-DD HH:mm')}${r.dueState === 'NORMAL' ? '' : ` · ${dueLeftText(r)}`}`,
                  color,
                )}
              </div>
            ) : (
              r.status === AS_STATUS.WAITING &&
              sub('待客户确认 · 没有手填时间，不提醒')
            )}
          </div>
        );
      },
    },
    {
      title: '等级',
      dataIndex: 'levelCode',
      // 「等级待定」四个字的标签要 96 才放得下
      width: 96,
      render: (v: string) => (
        <Pill tone={LEVEL_TONE[v] ?? 'gray'}>{levelShort(v)}</Pill>
      ),
    },
    {
      title: '原因 · 方案',
      key: 'reason',
      width: 170,
      render: (_, r) => (
        <div>
          <div
            style={{
              color:
                r.reasonCode === 'INVESTIGATING' ? palette.orange : palette.sub,
            }}
          >
            {r.reasonName}
          </div>
          {sub(r.solutionNames.join('、') || '还没定方案')}
        </div>
      ),
    },
    {
      title: '型号',
      dataIndex: 'itemSummary',
      width: 200,
      ellipsis: true,
      render: (v?: string, r?: AfterSales) => (
        <div>
          <div>{v || '—'}</div>
          {sub(r?.symptom)}
        </div>
      ),
    },
    {
      title: '来源单号',
      key: 'source',
      width: 150,
      render: (_, r) => (
        <SourceNos
          refs={[
            {
              no: r.soNo,
              href: r.soId ? `/sales/orders/${r.soId}` : undefined,
            },
          ]}
        />
      ),
    },
    personColumn({ title: '负责人', dataIndex: 'ownerName' }),
    ...auditColumns<AfterSales>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('sales-after-sales', columns, {
    hidden: ['型号', '等级', '负责人'],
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
  /** 下拉选项后面带数量（stat-cards.md：状态并入下拉） */
  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          <Button
            type="primary"
            icon={<Plus size={18} />}
            onClick={() => setCreating(true)}
          >
            新建售后单
          </Button>
        }
        // 指标始终渲染，数据未到时值传 undefined 显示「—」，不让整排晚出现（UI-139 C15）
        summary={[
          {
            key: 'closed',
            label: '本月结案',
            help: HELP.closedThisMonth,
            value: counts?.closedThisMonth,
          },
        ]}
      />
      <Form form={form} initialValues={defaults} component={false}>
        <FilterCard
          instant
          onSearch={searchNow}
          onReset={() => {
            // 重置回默认视图：未结案，不带逾期条件
            const d = { status: AS_UNCLOSED };
            form.resetFields();
            form.setFieldsValue({ ...d, ownerId: undefined });
            setFilters(d);
            setDue(undefined);
            setPage(1);
          }}
          // 列宽 110：关键词、状态、客户排一行
          minColumn={110}
          moreCount={
            [filters.levelCode, filters.reasonCode, filters.ownerId].filter(
              (v) => v != null,
            ).length
          }
          more={
            <>
              {select(
                'levelCode',
                '等级',
                levels.map((l) => ({ value: l.code, label: l.name })),
              )}
              {select(
                'reasonCode',
                '原因',
                reasons.map((r) => ({ value: r.code, label: r.name })),
              )}
              {select('ownerId', '负责人', owners, {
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
                placeholder="售后单号、订单编号、型号"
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
                    value: AS_UNCLOSED,
                    label: '未结案',
                    count:
                      statusCounts &&
                      (statusCounts[AS_STATUS.OPEN] ?? 0) +
                        (statusCounts[AS_STATUS.WAITING] ?? 0),
                  },
                  {
                    value: AS_STATUS.OPEN,
                    label: '处理中',
                    count: statusCounts?.[AS_STATUS.OPEN],
                  },
                  {
                    value: AS_STATUS.WAITING,
                    label: '待客户确认',
                    count: statusCounts?.[AS_STATUS.WAITING],
                  },
                  {
                    value: AS_STATUS.CLOSED,
                    label: '已结案',
                    count: statusCounts?.[AS_STATUS.CLOSED],
                  },
                  {
                    value: AS_STATUS.CANCELLED,
                    label: '已撤销',
                    count: statusCounts?.[AS_STATUS.CANCELLED],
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
        </FilterCard>
      </Form>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
        quick={
          <QuickFilters
            help={HELP.quick}
            options={[
              {
                value: QUICK_OVERDUE,
                label: '需要更新客户',
                count: quickCounts?.overdue,
                danger: (quickCounts?.overdue ?? 0) > 0,
              },
              {
                value: QUICK_SOON,
                label: '已逾期或快到期',
                count: quickCounts?.soon,
              },
            ]}
            value={due ? [due] : []}
            onChange={(v) => {
              // 两个条件互斥，取刚点的那个；逾期单可能在处理中或待客户确认，状态放开看全部
              const next = v.find((x) => x !== due) as typeof due;
              setDue(next);
              if (next) {
                // 只放开状态，其他条件仍按上次查询的（没点查询的输入不生效，同 PI 列表）
                form.setFieldValue('status', undefined);
                setFilters((f) => ({ ...f, status: undefined }));
              }
              setPage(1);
            }}
          />
        }
      >
        <Table<AfterSales>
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
              // 默认视图（未结案、没有别的条件）为空：都结案或撤销了，给「查看全部」（UI-117、UI-139 C5）
              done: filters.status === AS_UNCLOSED &&
                !due &&
                !hasFilter({ ...filters, status: undefined }) && {
                  title: '没有未结案的售后单',
                  description: '客户反馈问题时新建，或在订单详情点「售后」',
                  onShowAll: () => {
                    form.setFieldValue('status', undefined);
                    setFilters((f) => ({ ...f, status: undefined }));
                    setPage(1);
                  },
                },
              filtered: hasFilter(filters) || !!due,
              keyword: filters.keyword,
              noun: '售后单',
              empty: {
                title: '还没有售后单',
                description: '客户反馈问题时新建，或在订单详情点「售后」',
                action: (
                  <Button
                    icon={<Plus size="1em" />}
                    onClick={() => setCreating(true)}
                  >
                    新建售后单
                  </Button>
                ),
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
      <CreateAfterSalesModal
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(a) => {
          setCreating(false);
          history.push(`/sales/after-sales/${a.id}`);
        }}
      />
    </div>
  );
};

export default AfterSalesPage;
