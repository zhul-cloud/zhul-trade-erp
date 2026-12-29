import { history, useAccess, useModel } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, DatePicker, Form, Input, Select, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { Plus, Search } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CountryPending } from '@/components/CountryText';
import { CustomerCell } from '@/components/DocFields';
import EllipsisText from '@/components/EllipsisText';
import { tableEmpty } from '@/components/EmptyState';
import {
  type StatusCounts,
  type StatusOption,
  StatusSelect,
} from '@/components/FilterInputs';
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
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { AutoCloseHint, MigratedPill, Pill, StagePill } from './components';
import { CATEGORY_ACTIVE, CATEGORY_INVALID, LIST_PATH } from './constants';
import { CloseModal } from './dialogs';
import RegisterDrawer from './RegisterDrawer';
import { rate } from './StatsPanel';
import {
  type OpportunityItem,
  type OpportunityQuery,
  type OpportunityStage,
  type OpportunitySummary,
  opportunityApi,
  readBizError,
} from './service';

interface FilterState {
  keyword?: string;
  sourceChannel?: number;
  stage?: string;
  ownerId?: number;
  range?: [Dayjs, Dayjs];
}

const toQuery = (f: FilterState): OpportunityQuery => ({
  keyword: f.keyword?.trim() || undefined,
  sourceChannel: f.sourceChannel,
  stage: f.stage,
  ownerId: f.ownerId,
  from: f.range?.[0]?.format('YYYY-MM-DD'),
  to: f.range?.[1]?.format('YYYY-MM-DD'),
});

const QUICK_TODAY = 'today';
/** 超期自动结束、待补原因（12-04 反馈第 6 条） */
const QUICK_PENDING = 'pending';
const PENDING_REASON = 'PENDING_REASON';

/** 帮助文字：help-texts.md「商机管理列表」，关键词范围以 search-scope.md 为准，口径取自 OpportunityServiceImpl.summary() */
export const HELP = {
  page: '记录每个新客户从首次接触到赢单的过程；老客户的新需求请直接新建询盘',
  keyword:
    '可搜：商机编号；客户编号、名称、联系人、邮箱、WhatsApp。包含匹配，整段文字一起匹配',
  weekNew: '本周（周一起）首次接触的商机数',
  monthValid: '本月首次接触的商机里，进入过「有效商机」阶段的比例',
} as const;

const OpportunityPage: React.FC = () => {
  const { options: sourceOptions, labelOf: sourceLabel } = useDictOptions(
    DICT_SOURCE_CHANNEL,
    '未设置',
  );
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const { initialState } = useModel('@@initialState');
  const canAdd = !!access['crm:opportunity:add'];

  const [form] = Form.useForm<FilterState>();
  const [query, setQuery] = useState<OpportunityQuery>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const scope = useListScope('crm-opportunity', 'SALES', query.keyword);
  const { mine, listMine, countAll } = scope;
  const [rows, setRows] = useState<OpportunityItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<OpportunitySummary | null>(null);
  const [stages, setStages] = useState<OpportunityStage[]>([]);
  /** 阶段下拉的数量（阶段编码 → 条数）：随列表返回，按除阶段外的同一组条件计（UI-139 第 7 批） */
  const [stageCounts, setStageCounts] = useState<StatusCounts>();
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [todayOnly, setTodayOnly] = useState(false);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [filling, setFilling] = useState<OpportunityItem | null>(null);
  const canEdit = !!access['crm:opportunity:edit'];

  useEffect(() => {
    opportunityApi
      .stages()
      .then(setStages)
      .catch(() => undefined);
    // 负责人筛选：有用户管理权限时才能取到名单，取不到就不显示这个筛选项
    getUserOptions({ duty: 'SALES', history: true })
      .then((res) =>
        setOwners(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setOwners([]));
  }, []);

  const loadSummary = useCallback(() => {
    opportunityApi
      .summary(mine)
      .then(setSummary)
      // lint-ui-ignore swallow-error: 页头汇总取不到时显示「—」，不影响列表
      .catch(() => setSummary(null));
  }, [mine]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // 快捷筛选「今日新增」：首次接触日期取今天，与汇总口径一致
      const today = dayjs().format('YYYY-MM-DD');
      const q = {
        ...query,
        ...(todayOnly ? { from: today, to: today } : {}),
        ...(pendingOnly ? { stage: PENDING_REASON } : {}),
        page,
        pageSize,
      };
      const res = await opportunityApi.page(q, listMine);
      await countAll(res.total, () =>
        opportunityApi.page({ ...q, page: 1, pageSize: 1 }),
      );
      setRows(res.records);
      setTotal(res.total);
      setStageCounts(res.statusCounts);
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [query, todayOnly, pendingOnly, page, pageSize, listMine, countAll]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时表格与顶部统计卡片一起重新取数（audit UI-055）
  useOnReactivate(() => {
    load();
    loadSummary();
  });

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const activeIndex = (code: string) =>
    stages
      .filter((s) => s.category === CATEGORY_ACTIVE)
      .findIndex((s) => s.code === code);

  const search = () => {
    setPage(1);
    setQuery(toQuery(form.getFieldsValue()));
  };
  /** 切换「我的 / 全部」：「我的」里没有负责人筛选，一并清掉 */
  const onScopeSwitch = () => {
    form.setFieldValue('ownerId', undefined);
    setQuery(({ ownerId: _ownerId, ...q }) => q);
    setPage(1);
  };
  const reset = () => {
    form.resetFields();
    setTodayOnly(false);
    setPendingOnly(false);
    setPage(1);
    setQuery({});
  };

  const columns: TableColumnsType<OpportunityItem> = [
    {
      title: '商机编号 · 首次接触',
      dataIndex: 'opportunityCode',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(`${LIST_PATH}/${r.id}`)}
            >
              {v}
            </button>
          </CopyText>
          {r.migrated && (
            <div style={{ marginTop: 4 }}>
              <MigratedPill migrated />
            </div>
          )}
          <div className="num" style={{ fontSize: 12, color: palette.mute }}>
            {r.firstContactDate}
          </div>
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      width: 260,
      render: (_, r) => (
        <div style={{ minWidth: 0 }}>
          {/* 客户名可跳客户详情，并能返回（UI-139） */}
          <CustomerCell
            name={r.customerName}
            country={r.country}
            contact={r.customerContact}
            href={r.customerId ? `/customer/list/${r.customerId}` : undefined}
          />
          {(r.customerNameMissing || !r.country) && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 4,
                marginTop: 4,
              }}
            >
              {r.customerNameMissing && <Pill tone="orange">未填客户名称</Pill>}
              {!r.country && <CountryPending />}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '来源渠道',
      dataIndex: 'sourceChannel',
      width: 160,
      render: (v: number, r) => (
        <EllipsisText
          text={
            r.aliLevel ? `${sourceLabel(v)} · ${r.aliLevel}` : sourceLabel(v)
          }
        />
      ),
    },
    {
      title: '阶段',
      dataIndex: 'stageCode',
      width: 140,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
          <StagePill
            code={r.stageCode}
            name={r.stageName}
            category={r.stageCategory}
            index={activeIndex(r.stageCode)}
          />
          {r.autoCloseOn && <AutoCloseHint on={r.autoCloseOn} />}
          {r.pendingReason && <Pill tone="orange">超期未确认</Pill>}
          {r.pendingReason && canEdit && (
            <Button
              type="link"
              size="small"
              style={{ padding: 0, height: 'auto', fontSize: 12 }}
              onClick={(e) => {
                e.stopPropagation();
                setFilling(r);
              }}
            >
              补填原因
            </Button>
          )}
        </div>
      ),
    },
    {
      title: '需求摘要',
      dataIndex: 'demandSummary',
      width: 260,
      render: (v: string) => <EllipsisText text={v} />,
    },
    ...(mine
      ? []
      : [
          {
            title: '负责人',
            dataIndex: 'ownerName',
            width: 110,
            render: (v?: string) => <EllipsisText text={v || '未分配'} />,
          },
        ]),
    ...auditColumns<OpportunityItem>(),
    // 操作列只有「查看」，和可点的商机编号重复；列表上没有可复用的行内动作，去掉操作列（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('crm-opportunity', columns, {
    // 需求摘要是最宽的一列：本页都没填时收起，不占位置显示一列「—」（UI-139 C11）
    hidden: [
      '来源渠道',
      ...(rows.some((r) => r.demandSummary) ? [] : ['需求摘要']),
    ],
  });

  /**
   * 阶段下拉：按「进行中 / 已结束」分组，每组第一项是整组，后面是各阶段；只写阶段名称、不写阶段编码，
   * 数量取列表返回的各阶段条数；整组取后端的 ACTIVE / CLOSED 合计，和整组筛选同一口径
   * （已结束含阶段配置里已删除的历史阶段，组内各项相加可能少几条；UI-139 第 7 批）
   */
  const stageGroup = (active: boolean, group: string) => {
    const list = stages.filter(
      (s) => (s.category === CATEGORY_ACTIVE) === active,
    );
    const options: StatusOption<string>[] = list.map((s) => ({
      value: s.code,
      label: s.name,
      count: stageCounts?.[s.code],
      group,
    }));
    const all = active ? 'ACTIVE' : 'CLOSED';
    return [
      {
        value: all,
        label: `全部${group}`,
        count: stageCounts?.[all],
        group,
      },
      ...options,
    ];
  };
  const stageOptions = [
    ...stageGroup(true, '进行中'),
    ...stageGroup(false, '已结束'),
  ];

  /** 搜索条件里的下拉：标签在上，读屏名称与标签相同 */
  const select = (
    name: keyof FilterState,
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

  const noQuery =
    !Object.values(query).some(Boolean) && !todayOnly && !pendingOnly;
  const scopeEmpty = mineEmpty({
    scope,
    loading,
    noun: '商机',
    unit: '条',
    noFilter: noQuery,
    onSwitch: onScopeSwitch,
  });

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          <>
            <ListScopeSwitch scope={scope} onSwitch={onScopeSwitch} />
            {canAdd && (
              <Button
                type="primary"
                icon={<Plus size={18} />}
                onClick={() => setDrawerOpen(true)}
              >
                登记商机
              </Button>
            )}
          </>
        }
        // 指标始终渲染，数据未到时值传 undefined 显示「—」，不让整排晚出现（UI-139 C15）
        summary={[
          {
            key: 'week',
            label: '本周新增',
            help: HELP.weekNew,
            value: summary?.weekNew,
            sub: summary && `上周 ${summary.lastWeekNew}`,
          },
          {
            key: 'valid',
            label: '本月有效率',
            help: HELP.monthValid,
            value: summary && rate(summary.monthValid, summary.monthNew),
          },
        ]}
      />
      <Form<FilterState> form={form} component={false}>
        <FilterCard
          instant
          onSearch={search}
          onReset={reset}
          // 列宽 110：关键词、阶段、首次接触日期排一行
          minColumn={110}
          moreCount={
            [query.sourceChannel, query.ownerId].filter(Boolean).length
          }
          more={
            <>
              {select('sourceChannel', '来源渠道', sourceOptions)}
              {!mine &&
                owners.length > 0 &&
                select('ownerId', '负责人', owners, {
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
                placeholder="商机编号、客户、联系人"
                aria-label="关键词"
                onPressEnter={search}
              />
            </Form.Item>
          </FilterField>
          <FilterField label="阶段">
            <Form.Item name="stage" noStyle>
              <StatusSelect<string> aria-label="阶段" options={stageOptions} />
            </Form.Item>
          </FilterField>
          <FilterField
            label="首次接触日期"
            span={2}
            htmlFor="opportunity-first-contact"
          >
            <Form.Item name="range" noStyle>
              <DatePicker.RangePicker
                id={{ start: 'opportunity-first-contact' }}
                style={{ width: '100%' }}
                // 「今日新增」打开时日期固定取今天，日期框置灰，避免看起来还按这里的范围查
                disabled={todayOnly}
              />
            </Form.Item>
          </FilterField>
        </FilterCard>
      </Form>

      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !loading && total === 0 && noQuery && !scopeEmpty ? (
        <MainCard>
          <EmptyHint
            title="还没有商机"
            description="接到新客户时登记一条商机，每天各渠道的新增和有效情况会自动统计。"
            actionText={canAdd ? '登记商机' : undefined}
            onAction={canAdd ? () => setDrawerOpen(true) : undefined}
          />
        </MainCard>
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          left={<ListScopeTip scope={scope} />}
          loading={loading}
          quick={
            <QuickFilters
              options={[
                {
                  value: QUICK_TODAY,
                  label: '今日新增',
                  count: summary?.todayNew,
                },
                {
                  value: QUICK_PENDING,
                  label: '待补原因',
                  count: summary?.pendingReason,
                },
              ]}
              value={[
                ...(todayOnly ? [QUICK_TODAY] : []),
                ...(pendingOnly ? [QUICK_PENDING] : []),
              ]}
              onChange={(v) => {
                setTodayOnly(v.includes(QUICK_TODAY));
                setPendingOnly(v.includes(QUICK_PENDING));
                setPage(1);
              }}
            />
          }
        >
          <Table<OpportunityItem>
            rowKey="id"
            loading={loading}
            columns={columnsSet.columns}
            dataSource={rows}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              emptyText:
                scopeEmpty ??
                tableEmpty('没有符合条件的商机，换个筛选条件试试', loading),
            }}
            onRow={(r) => ({
              style: { cursor: 'pointer' },
              onDoubleClick: () => history.push(`${LIST_PATH}/${r.id}`),
            })}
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
      <CloseModal
        detail={filling ?? ({} as OpportunityItem)}
        fill
        kind={
          filling
            ? filling.stageCategory === CATEGORY_INVALID
              ? 'INVALID'
              : 'LOST'
            : null
        }
        onClose={() => setFilling(null)}
        onDone={() => {
          setFilling(null);
          load();
          loadSummary();
        }}
      />
      <RegisterDrawer
        open={drawerOpen}
        ownerName={initialState?.currentUser?.name}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => {
          load();
          loadSummary();
        }}
      />
    </div>
  );
};

export default OpportunityPage;
