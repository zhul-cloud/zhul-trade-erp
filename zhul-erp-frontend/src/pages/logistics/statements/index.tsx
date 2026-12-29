import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  App,
  Button,
  DatePicker,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Select,
  Skeleton,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Check, ClipboardCheck, Download, Eye, Info, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { CopyText } from '@/components/CopyText';
import { listEmpty } from '@/components/EmptyState';
import { StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { dateColumn } from '@/components/TableColumns';
import {
  PayablePanel,
  PayStatusPill,
} from '@/pages/finance/payables/components';
import { SOURCE } from '@/pages/finance/payables/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { auditColumns } from '@/pages/purchase/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { LOGISTICS_PATHS, StatementStatusPill } from '../components';
import {
  type Forwarder,
  forwarderApi,
  readBizError,
  type Statement,
  statementApi,
} from '../service';

type Line = NonNullable<Statement['lines']>[number];

const money = (v?: number | null) => formatAmount(v, 'CNY');
const diffText = (v: number) => (v > 0 ? `+${money(v)}` : money(v));

/**
 * 新建账单的默认对账月份：货代账单月初才到，每月 1–10 日默认上个月，之后默认当月
 * （规范「统计期间」：按月补录的单据，月初默认上个月）
 */
const defaultPeriod = () =>
  dayjs().date() <= 10 ? dayjs().subtract(1, 'month') : dayjs();

// ---------------------------------------------------------------- 新建

const CreateModal: React.FC<{
  open: boolean;
  forwarders: Forwarder[];
  onClose: () => void;
  onDone: (s: Statement) => void;
}> = ({ open, forwarders, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [forwarderId, setForwarderId] = useState<number>();
  const [month, setMonth] = useState<Dayjs>(defaultPeriod);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForwarderId(forwarders.length === 1 ? forwarders[0].id : undefined);
      setMonth(defaultPeriod());
    }
  }, [open, forwarders]);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="新建运费账单"
      destroyOnHidden
      okText="新建"
      okButtonProps={{ disabled: !forwarderId, loading: busy }}
      onOk={async () => {
        if (!forwarderId) return;
        setBusy(true);
        try {
          onDone(
            await statementApi.create(forwarderId, month.format('YYYY-MM')),
          );
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <div>
          <div style={{ color: palette.sub, marginBottom: 6 }}>货代</div>
          <Select
            value={forwarderId}
            onChange={setForwarderId}
            placeholder="选择货代"
            options={forwarders.map((f) => ({ value: f.id, label: f.name }))}
            style={{ width: '100%' }}
            aria-label="货代"
          />
        </div>
        <div>
          <div style={{ color: palette.sub, marginBottom: 6 }}>对账月份</div>
          <DatePicker
            picker="month"
            value={month}
            allowClear={false}
            disabledDate={(d) => d.isAfter(dayjs(), 'month')}
            onChange={(d) => d && setMonth(d)}
            style={{ width: '100%' }}
            aria-label="对账月份"
          />
        </div>
        <div style={{ fontSize: 12, color: palette.mute }}>
          列出这个月已出运、还没对账的出运单，对账金额默认等于登记的运费。
        </div>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- 核对

const StatementDrawer: React.FC<{
  id?: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}> = ({ id, canEdit, onClose, onChanged }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const [st, setSt] = useState<Statement>();
  const [error, setError] = useState<string>();
  const [edits, setEdits] = useState<
    Record<number, { amount: number | null; note: string }>
  >({});
  const [busy, setBusy] = useState(false);

  const show = useCallback((s: Statement) => {
    setSt(s);
    setEdits(
      Object.fromEntries(
        (s.lines ?? []).map((l) => [
          l.id,
          { amount: l.statementAmount, note: l.note ?? '' },
        ]),
      ),
    );
  }, []);

  /** 请求序号：换账单、关闭或重新加载后，之前迟到的回包作废（UI-017 同型） */
  const seq = useRef(0);
  /** 抽屉当前打开的账单 */
  const current = useRef(id);
  current.current = id;
  const load = useCallback(() => {
    const mine = ++seq.current;
    if (id === undefined) return;
    setBusy(false);
    setSt(undefined);
    setError(undefined);
    statementApi
      .detail(id)
      .then((s) => {
        if (seq.current === mine) show(s);
      })
      .catch((e) => {
        if (seq.current === mine) setError(readBizError(e).message);
      });
  }, [id, show]);
  useEffect(load, [load]);

  const draft = st?.status === 1 && canEdit;
  const lines = st?.lines ?? [];
  const amountOf = (l: Line) =>
    draft ? (edits[l.id]?.amount ?? 0) : l.statementAmount;
  const ourTotal = lines.reduce((n, l) => n + Number(l.ourFreight), 0);
  const total = lines.reduce((n, l) => n + Number(amountOf(l)), 0);
  const diffLines = lines.filter(
    (l) => Math.abs(amountOf(l) - l.ourFreight) > 0.001,
  );
  const missingNote = draft && diffLines.find((l) => !edits[l.id]?.note.trim());
  const body = () =>
    lines.map((l) => ({
      id: l.id,
      statementAmount: edits[l.id]?.amount ?? 0,
      note: edits[l.id]?.note.trim(),
    }));

  const run = async (fn: () => Promise<Statement>, ok: string) => {
    const target = id;
    setBusy(true);
    try {
      const saved = await fn();
      // 保存期间换了账单或关了抽屉：只提示和刷新列表，不改写当前抽屉（UI-017）
      if (current.current === target) show(saved);
      message.success(ok);
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      if (current.current === target) setBusy(false);
    }
  };

  const confirm = () => {
    if (!st) return;
    modal.confirm({
      title: '确认对账？',
      content: `${lines.length} 票出运单标记「已对账」，${
        diffLines.length
          ? `${diffLines.length} 票按对账金额更新运费并重新分摊，`
          : ''
      }确认后运费不能再改。`,
      okText: '确认对账',
      onOk: () => run(() => statementApi.confirm(st.id, body()), '对账已确认'),
    });
  };

  const stat = (
    title: string,
    value: React.ReactNode,
    hint: React.ReactNode,
  ) => (
    <div
      style={{
        padding: '14px 18px',
        borderRadius: 12,
        background: palette.inset,
      }}
    >
      <div style={{ fontSize: 13, color: palette.sub }}>{title}</div>
      <div
        style={{
          fontSize: 24,
          fontWeight: 600,
          color: palette.ink,
          margin: '4px 0',
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 12 }}>{hint}</div>
    </div>
  );

  const columns: TableColumnsType<Line> = [
    {
      title: '出运单',
      dataIndex: 'shNo',
      width: 150,
      render: (v: string, l) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            onClick={() =>
              history.push(`${LOGISTICS_PATHS.shipments}/${l.logisticsId}`)
            }
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    dateColumn({ title: '出运日期', dataIndex: 'shippedDate' }),
    {
      title: '运单号',
      key: 'waybill',
      width: 150,
      render: (_, l) => (
        <div>
          <b style={{ color: palette.ink }}>{l.carrier}</b>
          <div style={{ fontSize: 12, color: palette.mute }}>{l.waybillNo}</div>
        </div>
      ),
    },
    { title: '客户', dataIndex: 'customerName', width: 180 },
    {
      title: '我们登记的运费',
      dataIndex: 'ourFreight',
      width: 130,
      align: 'right',
      render: (v: number) => money(v),
    },
    {
      title: '对账金额',
      key: 'amount',
      width: 140,
      align: 'right',
      render: (_, l) =>
        draft ? (
          <InputNumber
            value={edits[l.id]?.amount}
            min={0}
            precision={2}
            onChange={(v) =>
              setEdits((m) => ({
                ...m,
                [l.id]: { ...m[l.id], amount: v === null ? null : Number(v) },
              }))
            }
            style={{ width: 120 }}
            aria-label={`${l.shNo} 对账金额`}
          />
        ) : (
          money(l.statementAmount)
        ),
    },
    {
      title: '差额',
      key: 'diff',
      width: 110,
      align: 'right',
      render: (_, l) => {
        const d = Math.round((amountOf(l) - l.ourFreight) * 100) / 100;
        return d === 0 ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <span style={{ color: palette.orange }}>{diffText(d)}</span>
        );
      },
    },
    {
      title: '说明',
      width: 240,
      key: 'note',
      render: (_, l) =>
        draft ? (
          <Input
            value={edits[l.id]?.note}
            maxLength={200}
            status={
              missingNote && missingNote.id === l.id ? 'error' : undefined
            }
            placeholder={
              Math.abs(amountOf(l) - l.ourFreight) > 0.001
                ? '有差额，请写原因'
                : ''
            }
            onChange={(e) =>
              setEdits((m) => ({
                ...m,
                [l.id]: { ...m[l.id], note: e.target.value },
              }))
            }
            aria-label={`${l.shNo} 说明`}
          />
        ) : (
          l.note || <span style={{ color: palette.mute }}>—</span>
        ),
    },
  ];

  return (
    <Drawer
      open={id !== undefined}
      onClose={onClose}
      size="min(1180px, 96vw)"
      destroyOnHidden
      title={
        st
          ? `${st.forwarderName} · ${st.period.replace('-', ' 年 ')} 月`
          : '运费账单'
      }
      extra={
        st && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              icon={<Download size="1em" />}
              onClick={() =>
                statementApi
                  .export(st.id)
                  .catch((e) => message.error(readBizError(e).message))
              }
            >
              导出明细
            </Button>
            {draft && (
              <>
                <Button
                  loading={busy}
                  onClick={() =>
                    run(() => statementApi.save(st.id, body()), '已保存')
                  }
                >
                  保存
                </Button>
                <Button
                  type="primary"
                  icon={<Check size="1em" />}
                  loading={busy}
                  disabled={
                    !!missingNote ||
                    lines.some((l) => edits[l.id]?.amount === null)
                  }
                  onClick={confirm}
                >
                  确认对账
                </Button>
              </>
            )}
          </div>
        )
      }
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !st ? (
        <Skeleton active />
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 12,
            }}
          >
            {stat(
              '出运单',
              `${lines.length} 票`,
              <span style={{ color: palette.mute }}>{st.period} 已出运</span>,
            )}
            {stat(
              '我们登记',
              money(ourTotal),
              <span style={{ color: palette.mute }}>每票登记的运费</span>,
            )}
            {stat(
              '对账合计',
              money(total),
              diffLines.length ? (
                <span style={{ color: palette.orange }}>
                  差额 {diffText(Math.round((total - ourTotal) * 100) / 100)}（
                  {diffLines.length} 票）
                </span>
              ) : (
                <span style={{ color: palette.greenInk }}>没有差额</span>
              ),
            )}
          </div>
          <Table<Line>
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={lines}
            columns={columns}
          />
          <div style={{ fontSize: 12, color: palette.mute }}>
            <Info size="1em" />{' '}
            {st.status === 2
              ? `${st.confirmedByName ?? ''} 于 ${formatDateTime(st.confirmedAt)} 确认；这些出运单已对账，运费不能再改。`
              : '确认后这些出运单标记「已对账」，有差额的按对账金额更新运费并重新分摊，运费不能再改；有差额的必须写说明。确认时生成货代应付，月结付款在「财务管理 → 应付单」登记。'}
          </div>
          {st.status === 2 && (
            <PayablePanel
              key={`${st.id}-${st.updateTime ?? ''}`}
              sourceType={SOURCE.STATEMENT}
              sourceId={st.id}
            />
          )}
          {draft && (
            <div>
              <Button
                danger
                type="text"
                onClick={() =>
                  confirmDanger({
                    title: '删除这张草稿？',
                    content: '出运单回到「未对账」，可以重新建运费账单。',
                    onOk: async () => {
                      try {
                        await statementApi.remove(st.id);
                        message.success('已删除');
                        onChanged();
                        onClose();
                      } catch (e) {
                        message.error(readBizError(e).message);
                      }
                    },
                  })
                }
              >
                删除草稿
              </Button>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
};

// ---------------------------------------------------------------- 列表

const Statements: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess();
  const canEdit = !!access['logistics:statement:edit'];
  const [forwarders, setForwarders] = useState<Forwarder[]>([]);
  const [forwarderId, setForwarderId] = useState<number>();
  const [status, setStatus] = useState<number>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Statement[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<number>();

  useEffect(() => {
    forwarderApi
      .list()
      .then(setForwarders)
      .catch(() => setForwarders([]));
  }, []);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await statementApi.page({
        page,
        pageSize,
        forwarderId,
        status,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      if (!current()) return;
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, forwarderId, status, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const columns: TableColumnsType<Statement> = [
    {
      title: '货代 · 月份',
      key: 'name',
      width: 200,
      fixed: 'left',
      render: (_, r) => (
        <button
          type="button"
          className="zhul-link"
          onClick={() => setViewing(r.id)}
        >
          {r.forwarderName} · {r.period}
        </button>
      ),
    },
    {
      title: '出运单',
      align: 'right' as const,
      dataIndex: 'shipmentCount',
      width: 80,
      render: (v: number) => `${v} 票`,
    },
    {
      title: '我们登记',
      align: 'right' as const,
      dataIndex: 'ourTotal',
      width: 130,
      render: (v: number) => money(v),
    },
    {
      title: '对账合计',
      align: 'right' as const,
      dataIndex: 'statementTotal',
      width: 130,
      render: (v: number) => money(v),
    },
    {
      title: '差额',
      align: 'right' as const,
      dataIndex: 'diffTotal',
      width: 150,
      render: (v: number, r) =>
        Number(v) === 0 ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <span style={{ color: palette.orange }}>
            {diffText(Number(v))}（{r.diffCount} 票）
          </span>
        ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number, r) => (
        <StatementStatusPill value={v}>{r.statusName}</StatementStatusPill>
      ),
    },
    {
      title: '付款',
      key: 'pay',
      width: 150,
      render: (_, r) =>
        r.payStatus ? (
          <div>
            <PayStatusPill status={r.payStatus} />
            {r.payStatus === 2 && (
              <div style={{ fontSize: 12, color: palette.sub }}>
                {formatAmount(r.paidAmount, 'CNY')} /{' '}
                {formatAmount(r.payableAmount, 'CNY')}
              </div>
            )}
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '确认',
      key: 'confirmed',
      width: 170,
      render: (_, r) =>
        r.confirmedAt ? (
          <div>
            {r.confirmedByName}
            <div style={{ fontSize: 12, color: palette.mute }}>
              {formatDateTime(r.confirmedAt)}
            </div>
          </div>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    ...auditColumns<Statement>(),
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => {
        const check = r.status === 1 && canEdit;
        return (
          <RowActions
            inline={[
              {
                key: 'view',
                label: check ? '核对' : '查看',
                icon: check ? <ClipboardCheck size={18} /> : <Eye size={18} />,
                onClick: () => setViewing(r.id),
              },
            ]}
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('logistics-statements', columns, {
    hidden: ['出运单', '我们登记'],
  });

  return (
    <div>
      <PageHeader
        help="按货代的月结账单逐票核对运费；有差额的确认后更新运费并重新分摊"
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<Plus size="1em" />}
              onClick={() => setCreating(true)}
            >
              新建运费账单
            </Button>
          )
        }
      />
      {/* 条件只有两个下拉，改了就查（取数随条件变化重跑），不放「查询」（用户决定 5） */}
      <FilterCard
        onReset={() => {
          setForwarderId(undefined);
          setStatus(undefined);
          setPage(1);
        }}
      >
        <FilterField label="状态">
          {/* lint-ui-ignore status-count: 列表接口还没返回 statusCounts，待补（UI-139 第 7 批未列入的同类页） */}
          <StatusSelect<number>
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: 1, label: '草稿' },
              { value: 2, label: '已确认' },
            ]}
          />
        </FilterField>
        <FilterField label="货代">
          <Select
            allowClear
            value={forwarderId}
            onChange={(v) => {
              setForwarderId(v);
              setPage(1);
            }}
            placeholder="全部"
            options={forwarders.map((f) => ({ value: f.id, label: f.name }))}
            aria-label="货代"
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <MainCard
          settings={columnsSet.settings}
          count={total}
          unit="张"
          loading={loading}
        >
          <Table<Statement>
            rowKey="id"
            columns={columnsSet.columns}
            dataSource={rows}
            loading={loading}
            scroll={{ x: tableScrollX(columnsSet.columns) }}
            locale={{
              // 首次为空给「新建运费账单」，按货代筛选后为空给「清空筛选」（UI-139 C5）
              emptyText: listEmpty({
                loading,
                filtered: forwarderId != null || status != null,
                noun: '运费账单',
                empty: {
                  title: '还没有运费账单',
                  description: '月底收到货代账单后新建，逐票核对运费',
                  action: canEdit && (
                    <Button
                      icon={<Plus size="1em" />}
                      onClick={() => setCreating(true)}
                    >
                      新建运费账单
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
              onChange: (p: number, s: number) => {
                setPage(p);
                setPageSize(s);
              },
            }}
          />
        </MainCard>
      )}
      <CreateModal
        open={creating}
        forwarders={forwarders}
        onClose={() => setCreating(false)}
        onDone={(s) => {
          setCreating(false);
          load();
          setViewing(s.id);
        }}
      />
      <StatementDrawer
        id={viewing}
        canEdit={canEdit}
        onClose={() => setViewing(undefined)}
        onChanged={load}
      />
    </div>
  );
};

export default Statements;
