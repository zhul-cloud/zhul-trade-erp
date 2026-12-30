import { Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Skeleton, Table } from 'antd';
import {
  CalendarDays,
  CircleX,
  Download,
  Landmark,
  Pencil,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import {
  DocColumns,
  DocLogCard,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import { DocFilesCard } from '@/components/DocFiles';
import { tableEmpty } from '@/components/EmptyState';
import Formula from '@/components/Formula';
import {
  MoreActions,
  PageHeader,
  SelectionCount,
} from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { selectionLabels } from '@/components/TableColumns';
import { UserName } from '@/components/UserName';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import {
  DOC_PATHS,
  ReasonModal,
  relatedRows,
} from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { CommissionLink, CommissionModal } from './CommissionModal';
import { LineModal } from './LineModal';
import { DueDaysModal, ExportModal, PayModal, SettleModal } from './modals';
import {
  type PayLine,
  type PaySheet,
  payrollApi,
  SHEET_STATUS,
} from './service';
import { lineKind, num, plain, SheetStatusPill, TwoLine } from './shared';

type Dialog =
  | 'settle'
  | 'dueDays'
  | 'void'
  | 'unsettle'
  | 'pay'
  | 'withheld'
  | 'export';

/** 工资表详情（原型 G2–G7）：草稿逐人修改、确认工资；确认后逐人登记发放 */
const PaySheetDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [s, setS] = useState<PaySheet>();
  const [error, setError] = useState<string>();
  const [dialog, setDialog] = useState<Dialog>();
  const [editing, setEditing] = useState<PayLine>();
  const [commission, setCommission] = useState<PayLine>();
  const [picked, setPicked] = useState<number[]>([]);
  /** 工资条要导出的人 */
  const [slips, setSlips] = useState<number[]>();
  const [recalculating, setRecalculating] = useState(false);
  usePageTitle(s ? `工资表 ${s.sheetNo}` : undefined, s?.sheetNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setS(await payrollApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(() => {
    // 弹窗开着时不刷新，以免冲掉正在填的内容
    if (!editing && !dialog) load();
  });

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!s) return <Skeleton active paragraph={{ rows: 12 }} />;

  const lines = s.lines ?? [];
  const draft = s.status === SHEET_STATUS.DRAFT;
  const voided = s.status === SHEET_STATUS.VOIDED;
  const canEdit = draft && !!access['finance:payroll:edit'];
  const canSettle = !!access['finance:payroll:settle'];
  const canPay =
    !!access['finance:payment:register'] &&
    canSettle &&
    (s.status === SHEET_STATUS.SETTLED || s.status === SHEET_STATUS.PARTIAL);
  const payable = (l: PayLine) => !l.paymentId && Number(l.net) > 0;
  const chosen = lines.filter((l) => picked.includes(l.id) && payable(l));
  const paid = lines.filter((l) => l.paymentId);
  const waiting = lines.filter(payable);
  const withheld = Number(s.withheldTotal);
  const close = () => setDialog(undefined);
  const done = (next: PaySheet, text: string) => {
    setS(next);
    setDialog(undefined);
    message.success(text);
  };
  const recalculate = async () => {
    setRecalculating(true);
    try {
      done(await payrollApi.recalculate(s.id), '已按最新的数据重新计算');
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setRecalculating(false);
    }
  };

  const amount = (v: number, strong = false) => (
    <span
      style={{
        ...num,
        fontWeight: strong ? 600 : undefined,
        color: Number(v) === 0 ? palette.mute : palette.ink,
      }}
    >
      {plain(v)}
    </span>
  );
  const person: TableColumnsType<PayLine>[number] = {
    title: '姓名 · 职级',
    key: 'name',
    fixed: 'left',
    width: 130,
    render: (_, l) => (
      <TwoLine strong main={l.employeeName} sub={lineKind(l)} />
    ),
  };
  const gross: TableColumnsType<PayLine>[number] = {
    title: '应发 CNY',
    dataIndex: 'gross',
    width: 110,
    align: 'right',
    render: (v: number) => amount(v),
  };
  const deduct: TableColumnsType<PayLine>[number] = {
    title: '应扣 CNY',
    key: 'deduct',
    width: 180,
    align: 'right',
    render: (_, l) => {
      const parts = [
        ['缺勤', l.absence],
        ['其他', l.otherDeduct],
        ['代扣', Number(l.social) + Number(l.housingFund) + Number(l.tax)],
      ].filter(([, v]) => Number(v) > 0);
      return (
        <div>
          {amount(l.deduct)}
          {parts.length > 0 && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              {parts.map(([n, v]) => `${n} ${plain(Number(v))}`).join(' · ')}
            </div>
          )}
        </div>
      );
    },
  };
  const net: TableColumnsType<PayLine>[number] = {
    title: '实发 CNY',
    dataIndex: 'net',
    width: 110,
    align: 'right',
    render: (v: number) => amount(v, true),
  };

  const draftColumns: TableColumnsType<PayLine> = [
    person,
    {
      title: '工资 CNY',
      dataIndex: 'wage',
      width: 110,
      align: 'right',
      render: (v: number, l) => (
        <div>
          {amount(v)}
          {l.performanceSys != null && Number(l.performance) === 0 && (
            <div>
              <CellAlert>绩效未达标</CellAlert>
            </div>
          )}
        </div>
      ),
    },
    {
      title: '提成 CNY',
      key: 'commission',
      width: 130,
      align: 'right',
      render: (_, l) =>
        l.sysSales == null ? (
          <span style={{ color: palette.mute }}>—</span>
        ) : (
          <div>
            <CommissionLink line={l} onClick={() => setCommission(l)} />
            {l.unsettledCount > 0 && (
              <div>
                <CellAlert>含 {l.unsettledCount} 单未结算</CellAlert>
              </div>
            )}
          </div>
        ),
    },
    gross,
    {
      title: '出勤 · 天',
      key: 'days',
      width: 100,
      align: 'right',
      render: (_, l) =>
        Number(l.actualDays) >= Number(l.dueDays) ? (
          '全勤'
        ) : (
          <span style={{ ...num, color: palette.orange }}>
            {Number(l.actualDays)} / {Number(l.dueDays)}
          </span>
        ),
    },
    deduct,
    net,
    ...(canEdit
      ? [
          {
            title: '操作',
            key: 'op',
            width: rowActionsWidth(1),
            fixed: 'right' as const,
            render: (_: unknown, l: PayLine) => (
              <RowActions
                inline={[
                  {
                    key: 'edit',
                    label: '修改',
                    icon: <Pencil size={18} />,
                    onClick: () => setEditing(l),
                  },
                ]}
              />
            ),
          },
        ]
      : []),
  ];
  const paidColumns: TableColumnsType<PayLine> = [
    person,
    {
      ...gross,
      width: 130,
      render: (v: number, l) => (
        <div>
          {amount(v)}
          {l.sysSales != null && (
            <div style={{ fontSize: 12, color: palette.mute }}>
              提成 <CommissionLink line={l} onClick={() => setCommission(l)} />
            </div>
          )}
        </div>
      ),
    },
    deduct,
    net,
    {
      title: '发放',
      key: 'paid',
      width: 84,
      render: (_, l) =>
        l.paymentId ? (
          <Pill tone="green">已发放</Pill>
        ) : Number(l.net) === 0 ? (
          <Pill tone="mute">无需发放</Pill>
        ) : (
          <Pill tone="gray">未发放</Pill>
        ),
    },
    {
      title: '付款日期 · 账户',
      key: 'date',
      width: 150,
      render: (_, l) =>
        l.paymentId ? <TwoLine main={l.payDate} sub={l.payAccount} /> : '—',
    },
    {
      title: '付款单',
      key: 'payment',
      width: 140,
      render: (_, l) =>
        l.paymentId ? (
          <Link
            className="zhul-link zhul-link-doc"
            style={{ whiteSpace: 'nowrap' }}
            to={DOC_PATHS.payment(l.paymentId)}
          >
            {l.paymentNo}
          </Link>
        ) : (
          '—'
        ),
    },
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, l) => (
        <RowActions
          inline={[
            {
              key: 'slip',
              label: '导出工资条',
              icon: <Download size={18} />,
              onClick: () => {
                setSlips([l.id]);
                setDialog('export');
              },
            },
          ]}
        />
      ),
    },
  ];
  const editable = draft || voided;
  const columns = editable ? draftColumns : paidColumns;
  // 合计行按列的 key 填，勾选列多占一格
  const totals: Record<string, React.ReactNode> = {
    name: `合计 ${lines.length} 人`,
    wage: plain(s.wageTotal),
    commission: plain(s.commissionTotal),
    gross: plain(s.grossTotal),
    deduct: plain(s.deductTotal),
    net: plain(s.netTotal),
  };
  const selectable = canPay && waiting.length > 0;

  return (
    <div>
      <PageHeader
        title={`${s.payMonth} 工资 · ${s.businessUnitName}`}
        tags={<SheetStatusPill status={s.status} />}
        sub={
          <>
            {s.sheetNo} ·{' '}
            {s.settledAt && !draft && !voided ? (
              <>
                {s.settledByName} · {formatDateTime(s.settledAt).slice(0, 16)}{' '}
                确认
              </>
            ) : (
              <>
                <UserName value={s.createBy} /> ·{' '}
                {formatDateTime(s.createTime).slice(0, 16)} 创建
              </>
            )}
            {!voided && s.plannedPayDate && ` · 计划 ${s.plannedPayDate} 发薪`}
          </>
        }
        extra={
          <>
            {!voided && (
              <Button
                icon={<Download size={16} />}
                onClick={() => {
                  setSlips(undefined);
                  setDialog('export');
                }}
              >
                导出
              </Button>
            )}
            <MoreActions
              items={[
                canPay &&
                  withheld > 0 &&
                  !s.withheldPaymentId && {
                    key: 'withheld',
                    label: `缴纳代扣款 ${formatAmount(withheld, 'CNY')}`,
                    icon: <Landmark size={16} />,
                  },
                canEdit && {
                  key: 'void',
                  label: '作废',
                  icon: <CircleX size={16} />,
                  danger: true,
                },
                canSettle &&
                  !draft &&
                  !voided && {
                    key: 'unsettle',
                    label: '撤销确认',
                    icon: <Undo2 size={16} />,
                    danger: true,
                    disabledReason: paid.length
                      ? `已有 ${paid.length} 人发放，请先作废付款单`
                      : s.withheldPaymentId
                        ? '代扣款已缴纳，请先作废付款单'
                        : undefined,
                  },
              ]}
              onClick={(k) => setDialog(k as Dialog)}
            />
            {draft && canSettle && (
              <Button type="primary" onClick={() => setDialog('settle')}>
                确认工资
              </Button>
            )}
          </>
        }
      />
      {editable ? (
        <Formula
          variant="strip"
          items={[
            { label: '工资 CNY', value: plain(s.wageTotal) },
            { op: '+', label: '提成', value: plain(s.commissionTotal) },
            ...(Number(s.grossTotal) !==
            Number(s.wageTotal) + Number(s.commissionTotal)
              ? [
                  {
                    op: '+' as const,
                    label: '其他应发',
                    value: plain(
                      lines.reduce(
                        (n, l) => n + Math.round(Number(l.otherPay) * 100),
                        0,
                      ) / 100,
                    ),
                  },
                ]
              : []),
            { op: '-', label: '应扣', value: plain(s.deductTotal) },
            { op: '=', label: '实发合计', value: plain(s.netTotal) },
          ]}
        />
      ) : (
        <Formula
          variant="strip"
          items={[
            { label: '实发合计 CNY', value: plain(s.netTotal) },
            {
              op: '-',
              label: `已发放 ${paid.length} 人`,
              value: plain(s.paidTotal),
            },
            {
              op: '=',
              label: `还要发 ${waiting.length} 人`,
              value: plain(
                waiting.reduce(
                  (n, l) => n + Math.round(Number(l.net) * 100),
                  0,
                ) / 100,
              ),
            },
          ]}
        />
      )}
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <SectionTitle
          extra={
            canEdit ? (
              <span style={{ display: 'inline-flex', gap: 8 }}>
                <Button
                  size="small"
                  icon={<CalendarDays size={14} />}
                  onClick={() => setDialog('dueDays')}
                >
                  改应到天数
                </Button>
                <Button
                  size="small"
                  icon={<RefreshCw size={14} />}
                  loading={recalculating}
                  onClick={recalculate}
                >
                  重新计算
                </Button>
              </span>
            ) : chosen.length > 0 ? (
              <span
                style={{
                  display: 'inline-flex',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <SelectionCount
                  count={chosen.length}
                  unit="人"
                  extra={
                    <span style={{ ...num, color: palette.sub }}>
                      实发合计{' '}
                      {formatAmount(
                        chosen.reduce(
                          (n, l) => n + Math.round(Number(l.net) * 100),
                          0,
                        ) / 100,
                        'CNY',
                      )}
                    </span>
                  }
                  onClear={() => setPicked([])}
                />
                <Button type="primary" onClick={() => setDialog('pay')}>
                  登记发放
                </Button>
              </span>
            ) : selectable ? (
              <Button
                type="primary"
                onClick={() => setPicked(waiting.map((l) => l.id))}
              >
                选择未发放的 {waiting.length} 人
              </Button>
            ) : undefined
          }
        >
          逐人明细{' '}
          <span
            style={{
              marginLeft: 8,
              fontSize: 13,
              fontWeight: 400,
              color: palette.sub,
            }}
          >
            应到 {Number(s.dueDays)} 天{s.quarterEnd ? ' · 含本季度提成' : ''}
          </span>
        </SectionTitle>
        <Table<PayLine>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={lines}
          pagination={false}
          scroll={{ x: tableScrollX(columns) }}
          locale={{ emptyText: tableEmpty('没有人员', false, true) }}
          rowSelection={
            selectable
              ? {
                  selectedRowKeys: chosen.map((l) => l.id),
                  ...selectionLabels(
                    (l: PayLine) => l.employeeName,
                    (l: PayLine) => ({ disabled: !payable(l) }),
                  ),
                  onChange: (keys) => setPicked(keys as number[]),
                }
              : undefined
          }
          summary={() =>
            lines.length > 0 && (
              <Table.Summary.Row>
                {selectable && <Table.Summary.Cell index={0} />}
                {columns.map((c, i) => {
                  const key = String(
                    c.key ?? (c as { dataIndex?: string }).dataIndex,
                  );
                  return (
                    <Table.Summary.Cell
                      key={key}
                      index={i + (selectable ? 1 : 0)}
                      align={c.align}
                    >
                      <b style={{ ...num, color: palette.ink }}>
                        {totals[key]}
                      </b>
                    </Table.Summary.Cell>
                  );
                })}
              </Table.Summary.Row>
            )
          }
        />
      </Card>
      <DocColumns
        side={
          <>
            {(s.related?.length ?? 0) > 0 && (
              <RelatedDocsCard docs={relatedRows(s.related)} />
            )}
            <DocLogCard logs={s.logs} />
          </>
        }
      >
        {voided && s.voidReason && (
          <Card style={{ padding: 20, marginBottom: 16 }}>
            <SectionTitle>作废原因</SectionTitle>
            {s.voidReason}
          </Card>
        )}
        <DocFilesCard
          ownerType="PAY_SHEET"
          files={s.attachments ?? []}
          remark={s.remark}
          editable={!voided && (canSettle || !!access['finance:payroll:edit'])}
          onAttach={(ids) => payrollApi.attach(s.id, ids)}
          onRemove={(fid) => payrollApi.removeAttachment(s.id, fid)}
          onRemark={(text) => payrollApi.remark(s.id, text)}
          onChanged={load}
        />
      </DocColumns>

      <LineModal
        sheet={s}
        line={editing}
        onClose={() => setEditing(undefined)}
        onDone={(next) => {
          setS(next);
          setEditing(undefined);
        }}
      />
      <CommissionModal
        sheet={s}
        line={commission}
        onClose={() => setCommission(undefined)}
      />
      <DueDaysModal
        open={dialog === 'dueDays'}
        sheet={s}
        onClose={close}
        onDone={(n) => done(n, `应到天数已改为 ${Number(n.dueDays)} 天`)}
      />
      <SettleModal
        open={dialog === 'settle'}
        sheet={s}
        onClose={close}
        onDone={(n) => done(n, '已确认，工资已计入经营成本')}
      />
      <PayModal
        open={dialog === 'pay' || dialog === 'withheld'}
        withheld={dialog === 'withheld'}
        sheet={s}
        lines={chosen}
        onClose={close}
        onDone={(n) => {
          setPicked([]);
          done(n, dialog === 'withheld' ? '已登记缴纳' : '已登记发放');
        }}
      />
      <ExportModal
        open={dialog === 'export'}
        sheet={s}
        initial={slips}
        onClose={close}
      />
      <ReasonModal
        open={dialog === 'void'}
        title={`作废 ${s.sheetNo}`}
        description="作废后可以重新新建这个月的工资表。"
        placeholder="如：人员有误，重新新建"
        okText="作废"
        danger
        onCancel={close}
        onOk={async (why) => {
          try {
            done(await payrollApi.voidSheet(s.id, why), '已作废');
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
      <ReasonModal
        open={dialog === 'unsettle'}
        title="撤销确认"
        description="生成的费用单和应付单会作废，工资表回到草稿。"
        placeholder="如：提成有误"
        okText="撤销确认"
        danger
        onCancel={close}
        onOk={async (why) => {
          try {
            done(await payrollApi.unsettle(s.id, why), '已撤销，可以继续修改');
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
    </div>
  );
};

export default PaySheetDetail;
