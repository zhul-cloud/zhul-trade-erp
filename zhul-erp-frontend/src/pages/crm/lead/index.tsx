import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Select,
  Table,
} from 'antd';
import type { Dayjs } from 'dayjs';
import {
  ChartColumn,
  RotateCcw,
  Search,
  Settings,
  TriangleAlert,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { CountryText } from '@/components/CountryText';
import EllipsisText from '@/components/EllipsisText';
import { hasFilter, listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  QuickFilters,
  type Scope,
  ScopeSwitch,
  SelectionCount,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { refreshMenuCount } from '@/components/Shell/MenuCount';
import { selectionLabels } from '@/components/TableColumns';
import { useUndoMessage } from '@/components/UndoMessage';
import { readBizError } from '@/pages/crm/opportunity/service';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { getUserOptions } from '@/services/zhul/users';
import { useAppTheme } from '@/theme/AppTheme';
import { DICT_SOURCE_CHANNEL, useDictOptions } from '@/utils/dict';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import AccuracyDrawer from './AccuracyDrawer';
import { Dot, LeadStatusPill } from './components';
import {
  ACTIONS,
  ago,
  CREATED,
  IGNORE_REASONS,
  IGNORED,
  LIST_PATH,
  leadName,
  MATCH_SUSPECT,
  MATCHES,
  PENDING,
  RECOGNIZING,
  shortTime,
  TYPE_FILTERS,
  typeFilterQuery,
  typeLabel,
  VIEW_SUGGEST_IGNORE,
  VIEWS,
} from './constants';
import MailboxDrawer from './MailboxDrawer';
import {
  type AutoClass,
  autoApi,
  type LeadItem,
  type LeadQuery,
  leadApi,
  type Mailbox,
  mailboxApi,
  type PendingCount,
} from './service';
import { canUndoAuto, useAutoUndo } from './useAutoUndo';

interface FilterState {
  keyword?: string;
  view?: number;
  channel?: number;
  leadType?: number;
  ownerId?: number;
  range?: [Dayjs, Dayjs];
}

const DEFAULTS: FilterState = { view: PENDING };

const toQuery = (f: FilterState): LeadQuery => ({
  keyword: f.keyword?.trim() || undefined,
  view: f.view,
  channel: f.channel,
  ...typeFilterQuery(f.leadType),
  ownerId: f.ownerId,
  receivedFrom: f.range?.[0]?.format('YYYY-MM-DD'),
  receivedTo: f.range?.[1]?.format('YYYY-MM-DD'),
});

type Quick = 'unassigned' | 'suspect' | 'unrecognized' | 'auto';

const LeadPage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const undo = useUndoMessage();
  const access = useAccess() as Record<string, boolean>;
  const canAssign = !!access['crm:lead:assign'];
  const canMailbox = !!access['crm:lead:mailbox'];
  const { options: channelOptions, labelOf: channelLabel } =
    useDictOptions(DICT_SOURCE_CHANNEL);

  const [form] = Form.useForm<FilterState>();
  const [query, setQuery] = useState<LeadQuery>(toQuery(DEFAULTS));
  const [quick, setQuick] = useState<Quick[]>([]);
  const [scope, setScope] = useState<Scope>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<LeadItem[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<StatusCounts>();
  const [pending, setPending] = useState<PendingCount>();
  const [autoClasses, setAutoClasses] = useState<AutoClass[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [owners, setOwners] = useState<{ value: number; label: string }[]>([]);
  const [mailboxes, setMailboxes] = useState<Mailbox[]>();
  const [accuracyOpen, setAccuracyOpen] = useState(false);
  const [mailboxOpen, setMailboxOpen] = useState(false);
  const [mailboxId, setMailboxId] = useState<number>();
  const latest = useLatestRequest();
  const mine = canAssign && scope === 'mine';
  const ignoring = query.view === VIEW_SUGGEST_IGNORE;

  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError('');
    try {
      const res = await leadApi.page({
        ...query,
        mine: mine || undefined,
        ...Object.fromEntries(quick.map((q) => [q, true])),
        page,
        pageSize,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
      setCounts(res.statusCounts);
      setSelected([]);
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [query, quick, mine, page, pageSize, latest]);

  const loadAround = useCallback(() => {
    leadApi
      .pendingCount(mine)
      .then(setPending)
      // 快捷筛选的数量取不到时只是不带数，不影响列表
      .catch(() => setPending(undefined));
    autoApi
      .list()
      .then(setAutoClasses)
      // 取不到时只是不写哪几类开了
      .catch(() => setAutoClasses(undefined));
    if (canAssign || canMailbox)
      mailboxApi
        .list()
        .then(setMailboxes)
        // 收信状态取不到时不显示，不影响列表
        .catch(() => setMailboxes(undefined));
  }, [mine, canAssign, canMailbox]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadAround();
  }, [loadAround]);
  useEffect(() => {
    if (!canAssign) return;
    getUserOptions({ duty: 'SALES', history: true })
      .then((res) =>
        setOwners(res.map((u) => ({ value: u.id, label: u.name }))),
      )
      .catch(() => setOwners([]));
  }, [canAssign]);
  const reload = () => {
    load();
    loadAround();
    refreshMenuCount(LIST_PATH);
  };
  useOnReactivate(reload);
  const undoAuto = useAutoUndo(reload);

  const search = () => {
    const next = toQuery(form.getFieldsValue());
    // 自动处理的都不在待处理里，其余几项只针对待处理
    setQuick((q) =>
      q.filter((x) => (x === 'auto') === (next.view !== PENDING)),
    );
    setPage(1);
    setQuery(next);
  };
  const reset = () => {
    form.resetFields();
    setQuick([]);
    setPage(1);
    setQuery(toQuery(DEFAULTS));
  };
  const showAll = () => {
    form.setFieldValue('view', undefined);
    search();
  };
  /** 「自动处理」和其余几项针对不同状态，选一边就换到对应的状态 */
  const pickQuick = (next: Quick[]) => {
    const added = next.find((q) => !quick.includes(q));
    const auto = added ? added === 'auto' : next.includes('auto');
    setQuick(next.filter((q) => (q === 'auto') === auto));
    setPage(1);
    const view =
      auto && query.view === PENDING
        ? undefined
        : !auto && query.view === undefined
          ? PENDING
          : query.view;
    if (view !== query.view) {
      form.setFieldValue('view', view);
      setQuery({ ...query, view });
    }
  };
  const open = (r: LeadItem) => history.push(`${LIST_PATH}/${r.id}`);
  const openMailbox = (id?: number) => {
    setMailboxId(id);
    setMailboxOpen(true);
  };

  const restore = async (r: LeadItem) => {
    try {
      await leadApi.restore(r.id);
      message.success('已转到待处理');
      reload();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const ignoreSelected = async () => {
    const ids = selected;
    try {
      const { count } = await leadApi.ignore(ids);
      reload();
      undo({
        key: 'lead-ignore',
        text: `已忽略 ${count} 条`,
        onUndo: () =>
          leadApi
            .undoIgnore(ids)
            .then(reload)
            .catch((e) => message.error(readBizError(e).message)),
      });
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const small: React.CSSProperties = { fontSize: 12, color: palette.mute };
  const warn: React.CSSProperties = {
    color: palette.orange,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
  };
  const two = (first: React.ReactNode, second?: React.ReactNode) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ color: palette.ink }}>{first}</div>
      {second && <div style={small}>{second}</div>}
    </div>
  );

  const nameCell = (r: LeadItem) => {
    const n = leadName(r);
    const contact = r.contactName !== n.name ? r.contactName : '';
    return (
      <div style={{ minWidth: 0 }}>
        <CopyText text={n.name}>
          <button
            type="button"
            className="zhul-link zhul-link-doc"
            style={{ display: 'block', minWidth: 0, textAlign: 'start' }}
            onClick={() => open(r)}
          >
            <EllipsisText text={n.name} style={{ color: 'inherit' }} />
          </button>
        </CopyText>
        <div style={{ ...small, display: 'flex', gap: 4, minWidth: 0 }}>
          {n.from === 'sender' ? (
            '发件人'
          ) : n.from === 'subject' ? (
            '邮件标题'
          ) : (
            <>
              {r.country ? (
                <CountryText value={r.country} />
              ) : (
                <span style={{ color: palette.orange }}>国家待补</span>
              )}
              {contact && <EllipsisText text={`· ${contact}`} />}
            </>
          )}
        </div>
      </div>
    );
  };

  const advice = (r: LeadItem) => {
    if (r.recognizeFailed)
      return two(
        <span style={warn}>
          <TriangleAlert size={14} aria-hidden />
          请人工填写
        </span>,
        '识别失败',
      );
    if (r.matchType === MATCH_SUSPECT)
      return two(
        <span style={warn}>
          <TriangleAlert size={14} aria-hidden />
          请选择客户
        </span>,
        `疑似重复 · ${r.candidateCount} 个客户`,
      );
    return two(
      <b>{ACTIONS[r.suggestAction] ?? '请选择动作'}</b>,
      MATCHES[r.matchType],
    );
  };

  const outcome = (r: LeadItem) => {
    // 系统处理的已有「自动」标签，只写时间
    const by = [r.auto ? '' : r.handledByName, shortTime(r.handledAt)]
      .filter(Boolean)
      .join(' ');
    const second =
      r.status === PENDING
        ? ACTIONS[r.suggestAction] && `建议${ACTIONS[r.suggestAction]}`
        : r.status === CREATED
          ? [r.inquiryCode ?? r.opportunityCode, by].filter(Boolean).join(' · ')
          : r.status === IGNORED
            ? [IGNORE_REASONS[r.ignoreReason], by].filter(Boolean).join(' · ')
            : by;
    return (
      <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
        <span style={{ display: 'inline-flex', gap: 6 }}>
          <LeadStatusPill status={r.status} />
          {r.auto && <Pill tone="gray">自动</Pill>}
        </span>
        {second && <EllipsisText text={second} style={small} />}
      </div>
    );
  };

  const received: TableColumnsType<LeadItem>[number] = {
    title: '收到',
    dataIndex: 'receivedAt',
    width: 110,
    render: (v: string) => (
      <span className="num">{two(shortTime(v), ago(v))}</span>
    ),
  };
  const actionCol = (label: string): TableColumnsType<LeadItem>[number] => ({
    title: '操作',
    key: 'action',
    fixed: 'right',
    width: rowActionsWidth(0, label),
    render: (_, r) => {
      if (canUndoAuto(r))
        return (
          <RowActions
            primary={{ key: 'undo', label: '撤销', onClick: () => undoAuto(r) }}
          />
        );
      if (r.status === IGNORED || ignoring)
        return (
          <RowActions
            primary={{
              key: 'restore',
              label: ignoring ? '转待处理' : '恢复',
              icon: <RotateCcw size={16} />,
              onClick: () => restore(r),
            }}
          />
        );
      if (r.status === PENDING)
        return (
          <RowActions
            primary={{ key: 'open', label: '处理', onClick: () => open(r) }}
          />
        );
      return null;
    },
  });

  const columns: TableColumnsType<LeadItem> = [
    {
      title: '客户',
      key: 'name',
      width: 210,
      fixed: 'left',
      render: (_, r) => nameCell(r),
    },
    {
      title: '渠道 · 类型',
      key: 'channel',
      width: 140,
      render: (_, r) =>
        r.status === RECOGNIZING
          ? '—'
          : two(
              r.channel ? channelLabel(r.channel) : '—',
              typeLabel(r.leadType, r.inquiryKind),
            ),
    },
    {
      title: '需求',
      dataIndex: 'demandSummary',
      width: 210,
      render: (v: string) => <EllipsisText text={v} />,
    },
    query.view === PENDING
      ? {
          title: '建议',
          key: 'advice',
          width: 185,
          render: (_, r) => advice(r),
        }
      : {
          title: '结果',
          key: 'outcome',
          width: 185,
          render: (_, r) => outcome(r),
        },
    {
      title: '负责人',
      dataIndex: 'ownerName',
      width: 110,
      render: (v: string | undefined, r) =>
        v ? (
          <EllipsisText text={v} />
        ) : r.status === PENDING ? (
          <span style={{ color: palette.orange }}>未分配</span>
        ) : (
          '—'
        ),
    },
    received,
    ...auditColumns<LeadItem>(),
    actionCol('处理'),
  ];
  const ignoreColumns: TableColumnsType<LeadItem> = [
    {
      title: '标题',
      key: 'subject',
      width: 360,
      fixed: 'left',
      render: (_, r) => (
        <button
          type="button"
          className="zhul-link zhul-link-doc"
          style={{ display: 'block', maxWidth: '100%', textAlign: 'start' }}
          onClick={() => open(r)}
        >
          <EllipsisText
            text={r.subject || '（没有标题）'}
            style={{ color: 'inherit' }}
          />
        </button>
      ),
    },
    {
      title: '发件人',
      dataIndex: 'senderAddress',
      width: 220,
      render: (v: string) => <EllipsisText text={v} />,
    },
    {
      title: '类型',
      dataIndex: 'leadType',
      width: 110,
      render: (v: number, r) => typeLabel(v, r.inquiryKind),
    },
    received,
    ...auditColumns<LeadItem>(),
    actionCol('转待处理'),
  ];
  const cols = useColumnSettings(
    ignoring ? 'crm-lead-ignore' : 'crm-lead',
    ignoring ? ignoreColumns : columns,
  );

  const abnormal = mailboxes?.filter((m) => m.abnormal) ?? [];
  const enabled = mailboxes?.filter((m) => m.status === 1) ?? [];
  // 多个邮箱时取最早的一次，不把慢的那个藏起来
  const checkedAt = enabled
    .map((m) => m.lastSuccessAt ?? '')
    .sort()
    .at(0);
  const opened = autoClasses?.filter((c) => c.enabled) ?? [];
  const autoNote = !autoClasses
    ? ''
    : opened.length > 0
      ? `自动处理已开启：${opened.map((c) => c.label).join('、')}。`
      : '自动处理都没有开启。';
  const picked = quick.includes('auto');
  const quickOptions = [
    ...(query.view === PENDING || (picked && query.view === undefined)
      ? [
          ...(canAssign && !mine
            ? [
                {
                  value: 'unassigned',
                  label: '未分配',
                  count: pending?.unassigned,
                },
              ]
            : []),
          { value: 'suspect', label: '疑似重复', count: pending?.suspect },
          {
            value: 'unrecognized',
            label: '未识别',
            count: pending?.unrecognized,
          },
        ]
      : []),
    // 一直没开过的公司不显示
    ...(!ignoring &&
    query.view !== RECOGNIZING &&
    (picked || opened.length > 0 || !!pending?.auto)
      ? [{ value: 'auto', label: '自动处理', count: pending?.auto }]
      : []),
  ];
  const filters = { ...query, mine: mine || undefined, quick };
  const filtered = hasFilter(filters, { view: PENDING });
  const neverUsed =
    !loading &&
    !error &&
    mailboxes?.length === 0 &&
    !filtered &&
    Object.values(counts ?? {}).every((n) => !n);

  const select = (
    name: keyof FilterState,
    label: string,
    options: { value: number; label: string }[],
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
      <PageHeader
        extra={
          <>
            {enabled.length > 0 && (
              <span
                className="num"
                style={{ fontSize: 13, color: palette.sub, marginInlineEnd: 8 }}
              >
                {abnormal.length > 0 ? (
                  <Dot color={palette.red} ink={palette.redInk}>
                    {abnormal.length} 个邮箱收信异常
                  </Dot>
                ) : (
                  <Dot color={palette.green}>
                    收信正常 · {ago(checkedAt)}检查
                  </Dot>
                )}
              </span>
            )}
            {canAssign && (
              <Button
                type="text"
                icon={<ChartColumn size={16} />}
                onClick={() => setAccuracyOpen(true)}
              >
                准确率
              </Button>
            )}
            {canMailbox && (
              <Button
                type="text"
                icon={<Settings size={16} />}
                onClick={() => openMailbox()}
              >
                收信设置
              </Button>
            )}
            {canAssign && (
              <ScopeSwitch
                value={scope}
                onChange={(v) => {
                  setScope(v);
                  setPage(1);
                  // 只看自己的时没有「未分配」
                  setQuick((q) => q.filter((x) => x !== 'unassigned'));
                }}
              />
            )}
          </>
        }
      />
      {abnormal.map((m) => (
        <Alert
          key={m.id}
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`${m.address} 收信异常：${m.lastError || '连接失败'}。${
            m.lastSuccessAt
              ? `${shortTime(m.lastSuccessAt)} 以后的邮件还没收到，`
              : ''
          }恢复后自动补收`}
          action={
            canMailbox && (
              <Button size="small" onClick={() => openMailbox(m.id)}>
                去处理
              </Button>
            )
          }
        />
      ))}
      {neverUsed ? (
        <MainCard>
          <EmptyHint
            title="还没有收信邮箱"
            description={
              canMailbox
                ? '添加后，新到的客户邮件会自动变成线索'
                : '请有「收信设置」权限的同事添加，新到的客户邮件会自动变成线索'
            }
            actionText={canMailbox ? '添加邮箱' : undefined}
            onAction={() => openMailbox()}
          />
        </MainCard>
      ) : (
        <>
          <Form<FilterState>
            form={form}
            component={false}
            initialValues={DEFAULTS}
          >
            <FilterCard
              instant
              onSearch={search}
              onReset={reset}
              moreCount={
                [query.ownerId, query.receivedFrom].filter(Boolean).length
              }
              more={
                <>
                  {canAssign &&
                    select('ownerId', '负责人', owners, {
                      showSearch: { optionFilterProp: 'label' },
                    })}
                  <FilterField
                    label="收到日期"
                    span={2}
                    htmlFor="lead-received"
                  >
                    <Form.Item name="range" noStyle>
                      <DatePicker.RangePicker
                        id={{ start: 'lead-received' }}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </FilterField>
                </>
              }
            >
              <FilterField
                label="关键词"
                span={2}
                help="可搜：客户名称、联系人、需求内容、邮件标题、发件邮箱。包含匹配"
              >
                <Form.Item name="keyword" noStyle>
                  <Input
                    allowClear
                    prefix={<Search size={16} />}
                    placeholder="客户、邮箱、型号"
                    aria-label="关键词"
                    onPressEnter={search}
                  />
                </Form.Item>
              </FilterField>
              <FilterField label="状态">
                <Form.Item name="view" noStyle>
                  <StatusSelect<number>
                    options={VIEWS.map((v) => ({
                      ...v,
                      count: counts?.[v.value],
                    }))}
                  />
                </Form.Item>
              </FilterField>
              {select('channel', '渠道', [
                ...channelOptions.filter((o) => [1, 2, 3].includes(o.value)),
                { value: 0, label: '未识别' },
              ])}
              {select('leadType', '类型', TYPE_FILTERS)}
            </FilterCard>
          </Form>
          {error ? (
            <ErrorHint message={error} onRetry={load} page />
          ) : (
            <MainCard
              count={selected.length ? undefined : total}
              loading={loading}
              settings={cols.settings}
              left={
                selected.length > 0 && (
                  <SelectionCount
                    count={selected.length}
                    unit="条"
                    onClear={() => setSelected([])}
                  />
                )
              }
              right={
                selected.length > 0 && (
                  <Button onClick={ignoreSelected}>忽略</Button>
                )
              }
              quick={
                quickOptions.length > 0 && (
                  <QuickFilters
                    help={`「自动处理」按全部线索统计，其余按全部待处理的线索统计，不跟着上面的搜索条件变。${autoNote}`}
                    options={quickOptions}
                    value={quick}
                    onChange={(v) => {
                      pickQuick(v as Quick[]);
                    }}
                  />
                )
              }
            >
              <Table<LeadItem>
                rowKey="id"
                loading={loading}
                columns={cols.columns}
                dataSource={rows}
                scroll={{ x: tableScrollX(cols.columns) }}
                rowSelection={
                  ignoring
                    ? {
                        ...selectionLabels<LeadItem>((r) => r.subject),
                        selectedRowKeys: selected,
                        onChange: (keys) => setSelected(keys as number[]),
                      }
                    : undefined
                }
                locale={{
                  emptyText: listEmpty({
                    loading,
                    done: !filtered &&
                      query.view === PENDING && {
                        title: '线索都已处理',
                        onShowAll: showAll,
                      },
                    filtered: filtered || query.view !== undefined,
                    keyword: query.keyword,
                    noun: '线索',
                    empty: { title: '还没有线索' },
                  }),
                }}
                onRow={(r) => ({
                  style: { cursor: 'pointer' },
                  onDoubleClick: () => open(r),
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
        </>
      )}
      <AccuracyDrawer
        open={accuracyOpen}
        onClose={() => setAccuracyOpen(false)}
      />
      <MailboxDrawer
        open={mailboxOpen}
        editId={mailboxId}
        onClose={() => setMailboxOpen(false)}
        onChanged={loadAround}
      />
    </div>
  );
};

export default LeadPage;
