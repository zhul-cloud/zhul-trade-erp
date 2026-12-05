import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { TriangleAlert, Undo2 } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { ellipsisRender } from '@/components/EllipsisText';
import { listEmpty } from '@/components/EmptyState';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import {
  KeywordInput,
  type StatusCounts,
  StatusSelect,
} from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  type Scope,
  ScopeSwitch,
  SelectionCount,
  SummaryBar,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { RowActions } from '@/components/RowActions';
import {
  dateColumn,
  fillWidth,
  personColumn,
  selectionLabels,
} from '@/components/TableColumns';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import {
  AttachmentWall,
  DOC_PATHS,
  UploadTile,
} from '@/pages/warehouse/components';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatMoney } from '@/utils/format';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { ACCEPT_PROOF, ProofLinks } from '../payables/components';
import {
  keyOf,
  num,
  PayModal,
  STATUS_META,
  StatusPill,
  sourceCell,
} from './components';
import {
  type AdvanceItem,
  BX_STATUS,
  ITEM_NAMES,
  type RefundReminder,
  type Reimbursement,
  reimburseApi,
} from './service';

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** 帮助文字：help-texts.md「报销管理」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '勾选自己的待报销项提交，暂不审批；快递费、退货运费在这里补传截图。供应商退到你手里的钱，登记「已收到退款」后会在报销时冲减',
  allPeople:
    '可以代别人提交：勾选多人的垫付时，每人生成一张报销单，报销人是垫付本人',
  pendingTotal: '数据范围内待付款的报销单合计',
} as const;

/** 登记已收到退款：供应商退到员工手里 */
/** 从待报销撤回：撤回即作废这一项（openspec po-cancel-refund） */

export const WithdrawItemModal: React.FC<{
  target?: AdvanceItem;
  onClose: () => void;
  onDone: () => void;
}> = ({ target, onClose, onDone }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (target) setReason('');
  }, [target]);
  const submit = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await reimburseApi.withdrawItem(
        target.sourceType,
        target.sourceId,
        reason.trim(),
      );
      message.success(`已撤回 ${target.sourceNo}`);
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!target}
      title={`从待报销撤回 · ${target?.sourceNo ?? ''}`}
      width={520}
      onCancel={onClose}
      okText="撤回"
      cancelText="取消"
      okButtonProps={{
        danger: true,
        disabled: !reason.trim(),
        loading: saving,
      }}
      onOk={submit}
    >
      {target && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px solid ${palette.hairline}`,
            }}
          >
            <div style={{ fontWeight: 600 }}>
              {ITEM_NAMES[target.sourceType]} · {target.description}
            </div>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {formatAmount(target.amount, 'CNY')} · {target.occurDate ?? ''}
              {target.advanceUserName ? ` · ${target.advanceUserName}` : ''}
            </div>
          </div>
          <Callout>
            {target.sourceType === 4
              ? '撤回即作废这张费用单，不再报销'
              : target.sourceType === 5
                ? '撤回即作废这条退款登记，应付单的欠款随之恢复'
                : '撤回即作废这笔垫付，不再报销；应付单的已付相应减少'}
          </Callout>
          <Input.TextArea
            value={reason}
            maxLength={200}
            placeholder="撤回原因，如采购已取消、店铺已原路退款"
            onChange={(e) => setReason(e.target.value)}
            aria-label="撤回原因"
          />
        </div>
      )}
    </Modal>
  );
};

const RefundReceivedModal: React.FC<{
  target?: RefundReminder;
  onClose: () => void;
  onDone: () => void;
}> = ({ target, onClose, onDone }) => {
  const { message } = App.useApp();
  const [amount, setAmount] = useState<number | null>(null);
  const [amountCny, setAmountCny] = useState<number | null>(null);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [files, setFiles] = useState<Attachment[]>([]);
  const [remark, setRemark] = useState('');
  const [key, setKey] = useState(newKey);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!target) return;
    setAmount(target.creditAmount);
    setAmountCny(null);
    setDate(dayjs());
    setFiles([]);
    setRemark('');
    setKey(newKey());
  }, [target]);
  const errs = useFieldErrors(
    {
      amount: !amount && '请填写退款金额',
      files: files.length === 0 && '请上传收款截图',
    },
    target,
  );
  const submit = async () => {
    if (!errs.validate() || !target || !amount) return;
    setSaving(true);
    try {
      await reimburseApi.refundReceived({
        payableId: target.payableId,
        amount,
        amountCny:
          target.currencyCode !== 'CNY' ? (amountCny ?? undefined) : undefined,
        receivedDate: date.format('YYYY-MM-DD'),
        attachmentIds: files.map((f) => f.id),
        remark: remark.trim() || undefined,
        idempotencyKey: key,
      });
      message.success('已登记，退款会在报销时冲减');
      onDone();
      onClose();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!target}
      title={`登记已收到退款 · ${target?.payeeName ?? ''}`}
      okText="登记"
      confirmLoading={saving}
      onOk={submit}
      onCancel={onClose}
      destroyOnHidden
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <div style={{ fontSize: 13 }}>
          {target?.payableNo}（{target?.sourceNo}）欠款{' '}
          {formatAmount(target?.creditAmount, target?.currencyCode)}
        </div>
        <div>
          <FieldLabel required>退款金额</FieldLabel>
          <InputNumber<number>
            status={errs.status('amount')}
            aria-label="退款金额"
            min={0.01}
            max={target?.creditAmount}
            precision={2}
            style={{ width: '100%' }}
            value={amount}
            onChange={setAmount}
            prefix={target?.currencyCode}
          />
          {errs.error('amount')}
        </div>
        {target && target.currencyCode !== 'CNY' && (
          <div>
            <FieldLabel>收到的人民币</FieldLabel>
            <InputNumber<number>
              aria-label="收到的人民币"
              min={0}
              precision={2}
              style={{ width: '100%' }}
              value={amountCny}
              onChange={setAmountCny}
              prefix="CNY"
            />
          </div>
        )}
        <div>
          <FieldLabel required>收款日期</FieldLabel>
          <DatePicker
            value={date}
            onChange={(d) => d && setDate(d)}
            disabledDate={(d) => d.isAfter(dayjs(), 'day')}
            allowClear={false}
          />
        </div>
        <div>
          <FieldLabel required>收款截图</FieldLabel>
          <AttachmentWall
            ownerType="PAYMENT"
            value={files}
            onChange={setFiles}
            max={10}
            accept={ACCEPT_PROOF}
          />
          {errs.error('files')}
        </div>
        <Input
          placeholder="说明（选填）"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          maxLength={500}
        />
      </Space>
    </Modal>
  );
};

/** 待报销：本人的垫付，勾选提交；快递费、退货运费在这里补传截图 */
const PendingTab: React.FC<{
  onSubmitted: () => void;
  onCount: (n: number) => void;
  /** 我的 / 全部：页头右侧的范围切换，有「报销付款」权限才有「全部」 */
  scope: Scope;
}> = ({ onSubmitted, onCount, scope }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [person, setPerson] = useState<number>();
  const [keyword, setKeyword] = useState('');
  const [items, setItems] = useState<AdvanceItem[]>([]);
  const [reminders, setReminders] = useState<RefundReminder[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refund, setRefund] = useState<RefundReminder>();
  const [withdrawing, setWithdrawing] = useState<AdvanceItem>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, rem] = await Promise.all([
        reimburseApi.pending(scope === 'all'),
        reimburseApi.reminders(),
      ]);
      setItems(list);
      setReminders(rem);
      // 标签上的数字只算本人的
      onCount(list.filter((i) => i.mine).length);
      setSelected((s) => s.filter((k) => list.some((i) => keyOf(i) === k)));
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [message, onCount, scope]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const people = useMemo(() => {
    const m = new Map<number, string>();
    for (const i of items) {
      if (i.advanceUserId != null && !m.has(i.advanceUserId)) {
        m.set(i.advanceUserId, i.advanceUserName || '—');
      }
    }
    return [...m].map(([value, label]) => ({ value, label }));
  }, [items]);
  // 待报销是一次取全的短列表，在本页过滤、改了就生效（规范「搜索条件区」前端过滤的例外）
  const shown = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items.filter(
      (i) =>
        (scope !== 'all' || person == null || i.advanceUserId === person) &&
        (!kw || `${i.sourceNo} ${i.description}`.toLowerCase().includes(kw)),
    );
  }, [items, scope, person, keyword]);
  const chosen = useMemo(
    () => items.filter((i) => selected.includes(keyOf(i))),
    [items, selected],
  );
  const chosenPeople = new Set(chosen.map((i) => i.advanceUserId)).size;
  const total = chosen.reduce((s, i) => s + i.amount, 0);
  const missing = chosen.filter((i) => i.proofs.length === 0).length;

  const submit = async () => {
    setSaving(true);
    try {
      const list = await reimburseApi.submit(
        chosen.map((i) => ({ sourceType: i.sourceType, sourceId: i.sourceId })),
      );
      message.success(
        `已提交报销单 ${list.map((b) => b.reimburseNo).join('、')}`,
      );
      setSelected([]);
      load();
      onSubmitted();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumnsType<AdvanceItem> = [
    ...(scope === 'all'
      ? [
          {
            title: '垫付人',
            key: 'person',
            width: 120,
            render: (_: unknown, i: AdvanceItem) => (
              <span style={{ whiteSpace: 'nowrap' }}>
                {i.advanceUserName || '—'}
                {i.mine && <span style={{ color: palette.mute }}>（我）</span>}
              </span>
            ),
          },
        ]
      : []),
    { title: '来源单号', key: 'source', width: 240, render: sourceCell },
    // 日期不折行；说明吃剩余宽度（UI-139 C10）
    dateColumn<AdvanceItem>({ title: '日期', dataIndex: 'occurDate' }),
    {
      title: '说明',
      ...fillWidth(200),
      render: ellipsisRender,
      dataIndex: 'description',
    },
    {
      title: '金额（CNY）',
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number) => (
        <b style={{ ...num, color: v < 0 ? palette.green : palette.ink }}>
          {formatAmount(v, 'CNY')}
        </b>
      ),
    },
    {
      title: '截图',
      key: 'proof',
      width: 150,
      render: (_, i) =>
        i.proofs.length > 0 ? (
          <ProofLinks files={i.proofs} />
        ) : i.proofUploadable ? (
          <Space size={6}>
            <UploadTile
              ownerType={i.proofOwnerType as 'COURIER_PROOF'}
              accept={ACCEPT_PROOF}
              size={34}
              onUploaded={async (a) => {
                try {
                  await reimburseApi.addProof(i.sourceType, i.sourceId, [a.id]);
                  message.success('截图已补传');
                  load();
                } catch (e) {
                  message.error(readBizError(e).message);
                }
              }}
            />
            <CellAlert>还没截图</CellAlert>
          </Space>
        ) : (
          <CellAlert>原单据没有截图</CellAlert>
        ),
    },
    {
      title: '操作',
      key: 'op',
      width: 120,
      render: (_, i) =>
        i.withdrawable ? (
          <RowActions
            inline={[
              {
                key: 'withdraw',
                label: '撤回',
                icon: <Undo2 size={18} />,
                onClick: () => setWithdrawing(i),
              },
            ]}
          />
        ) : (
          <span
            style={{ color: palette.mute, fontSize: 12, whiteSpace: 'nowrap' }}
          >
            {i.sourceType === 2
              ? '随快递单处理'
              : i.sourceType === 3
                ? '随退货单处理'
                : '—'}
          </span>
        ),
    },
  ];

  return (
    <div>
      <FilterCard
        onReset={() => {
          setKeyword('');
          setPerson(undefined);
        }}
      >
        <FilterField label="关键词" span={2}>
          <KeywordInput
            placeholder="来源单号、说明"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </FilterField>
        {scope === 'all' && (
          <FilterField label="垫付人" help={HELP.allPeople}>
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="全部"
              aria-label="垫付人"
              value={person}
              onChange={setPerson}
              options={people}
            />
          </FilterField>
        )}
      </FilterCard>
      {reminders.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<TriangleAlert size="1em" />}
          style={{ marginBottom: 16 }}
          title={`有 ${reminders.length} 笔供应商欠款还没退回`}
          description={
            <Space orientation="vertical" style={{ width: '100%' }}>
              {reminders.map((r) => (
                <div
                  key={r.payableId}
                  style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                >
                  <span>
                    {r.payeeName} · {r.payableNo}（{r.sourceNo}）欠款{' '}
                    <b>{formatAmount(r.creditAmount, r.currencyCode)}</b> · 已{' '}
                    {r.days} 天
                  </span>
                  <Button size="small" onClick={() => setRefund(r)}>
                    登记已收到退款
                  </Button>
                </div>
              ))}
            </Space>
          }
        />
      )}
      {/* 勾选后批量操作条在表格上方：已选、合计和「提交报销单」一眼看到，不用滚到表格底部（UI-139，规范「主内容区」） */}
      <MainCard
        count={chosen.length > 0 ? undefined : shown.length}
        unit="项"
        loading={loading}
        left={
          chosen.length > 0 && (
            <SelectionCount
              count={chosen.length}
              unit="项"
              onClear={() => setSelected([])}
              extra={
                <>
                  {chosenPeople > 1 && (
                    <span>
                      {chosenPeople} 人，将生成 {chosenPeople} 张报销单
                    </span>
                  )}
                  <span>
                    合计{' '}
                    <b style={{ ...num, color: palette.ink }}>
                      {formatAmount(total, 'CNY')}
                    </b>
                  </span>
                  {missing > 0 && (
                    <CellAlert>{missing} 项还没截图，补传后才能提交</CellAlert>
                  )}
                </>
              }
            />
          )
        }
        right={
          chosen.length > 0 && (
            <div role="toolbar" aria-label="批量操作">
              <ReasonButton
                loading={saving}
                disabledReason={
                  // 左侧已写明几项缺截图，按钮原因只写一句，不重复
                  missing > 0
                    ? '有项目缺截图'
                    : total <= 0
                      ? '合计须大于 0 才能提交'
                      : undefined
                }
                onClick={submit}
              >
                提交报销单
              </ReasonButton>
            </div>
          )
        }
      >
        <Table<AdvanceItem>
          rowKey={keyOf}
          loading={loading}
          columns={columns}
          dataSource={shown}
          pagination={false}
          rowSelection={{
            ...selectionLabels((r: AdvanceItem) => r.sourceNo),
            selectedRowKeys: selected,
            onChange: (keys) => setSelected(keys as string[]),
          }}
          locale={{
            emptyText: listEmpty({
              loading,
              noun: '垫付',
              filtered: !!keyword.trim() || (scope === 'all' && person != null),
              onClear: () => {
                setKeyword('');
                setPerson(undefined);
              },
              empty: { title: '没有待报销的垫付' },
            }),
          }}
          scroll={{ x: tableScrollX(columns) }}
        />
      </MainCard>
      <RefundReceivedModal
        target={refund}
        onClose={() => setRefund(undefined)}
        onDone={load}
      />
      <WithdrawItemModal
        target={withdrawing}
        onClose={() => setWithdrawing(undefined)}
        onDone={load}
      />
    </div>
  );
};

/** 报销单列表；详情、撤回、单张登记已付与撤销已付在详情页（change finance-expense-docs） */
const _ListTab: React.FC<{ refreshSignal: number }> = ({ refreshSignal }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canPay = !!access['finance:reimburse:pay'];
  const [status, setStatus] = useState<number>();
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<Reimbursement[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingTotal, setPendingTotal] = useState(0);
  /** 状态下拉的数量：随列表返回，按除状态外的同一组条件计（UI-139 第 7 批） */
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState<Reimbursement[]>();
  const [picked, setPicked] = useState<Reimbursement[]>([]);
  const search = () => {
    setQuery(keyword.trim());
    setPage(1);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, t] = await Promise.all([
        reimburseApi.page({
          page,
          pageSize,
          status,
          keyword: query || undefined,
        }),
        reimburseApi.pendingTotal(),
      ]);
      setRows(res.records);
      // 已勾选的换成最新数据，已不是待付款的剔除，批量登记已付不会带上已撤回、已付的（audit UI-055）
      setPicked((cur) =>
        cur.flatMap((p) => {
          const fresh = res.records.find((r) => r.id === p.id);
          if (!fresh) return [p];
          return fresh.status === BX_STATUS.PENDING ? [fresh] : [];
        }),
      );
      setTotal(res.total);
      setCounts(res.statusCounts);
      setPendingTotal(t);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, status, query, message]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  // 从详情撤回、登记或撤销已付后返回时重新取数（audit UI-055）
  useOnReactivate(load);

  const columns: TableColumnsType<Reimbursement> = [
    {
      title: '报销单号',
      dataIndex: 'reimburseNo',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <CopyText text={v}>
          <Link to={DOC_PATHS.reimbursement(r.id)}>{v}</Link>
        </CopyText>
      ),
    },
    personColumn({ title: '提交人', dataIndex: 'applicantName' }),
    {
      title: '提交时间',
      dataIndex: 'submittedAt',
      width: 166,
      render: (v: string) => formatDateTime(v).slice(0, 16),
    },
    {
      title: '项数',
      align: 'right' as const,
      dataIndex: 'lineCount',
      width: 70,
    },
    {
      title: '合计（CNY）',
      dataIndex: 'totalAmount',
      width: 130,
      align: 'right',
      render: (v: number) => <b style={num}>{formatMoney(v)}</b>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) => <StatusPill status={v} />,
    },
    {
      title: '付款日期',
      dataIndex: 'payDate',
      width: 122,
      render: (v?: string) => v || '—',
    },
    ...auditColumns<Reimbursement>(),
    // 操作列只有「查看」，和可点的单号重复，去掉（用户决定 4，UI-139 C9）
  ];
  const columnsSet = useColumnSettings('finance-reimbursements', columns);

  return (
    <div>
      <SummaryBar
        items={[
          {
            key: 'pendingTotal',
            label: '待付款合计',
            help: HELP.pendingTotal,
            value: pendingTotal,
            currency: 'CNY',
          },
        ]}
      />
      <FilterCard
        instant
        onSearch={search}
        onReset={() => {
          setKeyword('');
          setQuery('');
          setStatus(undefined);
          setPage(1);
        }}
      >
        <FilterField label="关键词" span={2}>
          <KeywordInput
            placeholder="报销单号、提交人"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={search}
          />
        </FilterField>
        <FilterField label="状态">
          <StatusSelect<number>
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={Object.entries(STATUS_META).map(([k, m]) => ({
              value: Number(k),
              label: m.label,
              count: counts?.[k],
            }))}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        // 结果数交给 MainCard：第一次加载中不显示「共 0 条」，带千分位（UI-139 harden）
        count={picked.length > 0 ? undefined : total}
        unit="张"
        loading={loading}
        // 批量操作条与「待报销」同一写法：已选用 SelectionCount，批量动作用默认按钮（规范：主按钮只在页头）
        left={
          picked.length > 0 && (
            <SelectionCount
              count={picked.length}
              unit="张"
              onClear={() => setPicked([])}
              extra={
                <>
                  <span>
                    {new Set(picked.map((r) => r.applicantId)).size} 人
                  </span>
                  <span>
                    合计{' '}
                    <b style={{ ...num, color: palette.ink }}>
                      {formatAmount(
                        picked.reduce((s, r) => s + r.totalAmount, 0),
                        'CNY',
                      )}
                    </b>
                  </span>
                  {picked.length > 50 && <CellAlert>一次最多 50 张</CellAlert>}
                </>
              }
            />
          )
        }
        right={
          picked.length > 0 && (
            <div role="toolbar" aria-label="批量操作">
              <ReasonButton
                disabledReason={
                  picked.length > 50 ? '一次最多 50 张，请减少勾选' : undefined
                }
                onClick={() => setPaying(picked)}
              >
                批量登记已付
              </ReasonButton>
            </div>
          )
        }
      >
        <Table<Reimbursement>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          rowSelection={
            canPay
              ? {
                  selectedRowKeys: picked.map((r) => r.id),
                  preserveSelectedRowKeys: true,
                  ...selectionLabels(
                    (r: Reimbursement) => r.reimburseNo,
                    (r: Reimbursement) => ({
                      disabled: r.status !== BX_STATUS.PENDING,
                    }),
                  ),
                  onChange: (_, list) => setPicked(list.filter(Boolean)),
                }
              : undefined
          }
          scroll={{ x: tableScrollX(columnsSet.columns) }}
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
      <PayModal
        targets={paying}
        onClose={() => setPaying(undefined)}
        onDone={() => {
          setPicked([]);
          load();
        }}
      />
    </div>
  );
};

/** 财务管理 → 报销单：员工提交本人的垫付，财务登记已付 */
const ReimbursementPage: React.FC = () => {
  const access = useAccess() as Record<string, boolean>;
  // 有「报销付款」权限（管理员、财务）的可以看所有人的垫付，并代别人提交
  const canAll = !!access['finance:reimburse:pay'];
  const [scope, setScope] = useState<Scope>('mine');
  const [tab, setTab] = useState('pending');
  const [count, setCount] = useState<number>();
  const [signal, setSignal] = useState(0);
  const onCount = useCallback((n: number) => setCount(n), []);
  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          canAll && tab === 'pending' ? (
            <ScopeSwitch value={scope} onChange={setScope} />
          ) : undefined
        }
      />
      <ViewTabs
        // 工作队列：数量为 0 也写出来，表示这一项处理完了（用户决定 7）
        queue
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'pending',
            label: '待报销',
            count,
            children: (
              <PendingTab
                key={scope}
                scope={scope}
                onCount={onCount}
                onSubmitted={() => {
                  setSignal((s) => s + 1);
                }}
              />
            ),
          },
          {
            key: 'list',
            label: '报销单',
            children: <_ListTab refreshSignal={signal} />,
          },
        ]}
      />
    </div>
  );
};

export default ReimbursementPage;
