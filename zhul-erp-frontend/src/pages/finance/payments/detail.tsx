import { Link, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Skeleton, Table } from 'antd';
import { CircleX } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CopyText } from '@/components/CopyText';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import { tableEmpty } from '@/components/EmptyState';
import Formula from '@/components/Formula';
import {
  MoreActions,
  PageHeader,
  SummaryInline,
} from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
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
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { PAY_CHANNEL_NAMES } from '../payables/payQr';
import { METHOD, type Payment, paymentApi } from '../payables/service';

type Allocation = Payment['allocations'][number];

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const KIND_NAMES: Record<number, string> = {
  1: '付款',
  2: '供应商退款',
  3: '报销付款',
};
const FROM_NAMES: Record<number, string> = {
  0: '实付',
  1: '欠款抵扣',
  2: '退款冲减',
};
const REIMBURSE_NAMES: Record<number, string> = {
  1: '待报销',
  2: '已进报销单',
};
const methodName = (p: Payment) =>
  p.method === METHOD.ADVANCE
    ? '员工垫付'
    : p.method === METHOD.DEDUCT
      ? '账户扣款'
      : p.method === METHOD.PRIVATE
        ? `私对私${p.payChannel && p.payChannel !== 1 ? ` · ${PAY_CHANNEL_NAMES[p.payChannel]}` : ''}`
        : '公司对公';

/** 付款单详情（change finance-cash-docs）：明细为核销的应付单，生效后只改备注与附件 */
const PaymentDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [p, setP] = useState<Payment>();
  const [error, setError] = useState<string>();
  const [voiding, setVoiding] = useState(false);
  usePageTitle(p ? `付款单 ${p.paymentNo}` : undefined, p?.paymentNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setP(await paymentApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!p) return <Skeleton active paragraph={{ rows: 12 }} />;

  const cur = p.currencyCode;
  const valid = !p.voided;
  const refund = p.kind === 2;
  const sources = [
    ...new Set(p.allocations.map((a) => a.sourceNo).filter(Boolean)),
  ];
  const sum = (k: 'amount' | 'amountCny') =>
    p.allocations.reduce((n, a) => n + Number(a[k] ?? 0), 0);

  const allColumns: (TableColumnsType<Allocation>[number] | false)[] = [
    { title: '#', key: 'no', width: 48, render: (_, __, i) => i + 1 },
    {
      // 来源单号并到第二行，主栏 664 宽不横向滚动（UI-117 第 8 批）
      title: '应付单号 · 来源单号',
      dataIndex: 'payableNo',
      width: 170,
      render: (v: string, a) => (
        <div>
          <CopyText text={v}>
            <Link to={DOC_PATHS.payable(a.payableId)}>{v}</Link>
          </CopyText>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {a.sourceNo || '—'}
          </div>
        </div>
      ),
    },
    // 「核销方式」只在有欠款抵扣、退款冲减时出现；全是实付时整列不显示（与「来源单号」撞名，UI-139 第 6 批 C14）
    p.allocations.some((x) => x.fromCredit !== 0) && {
      title: '核销方式',
      dataIndex: 'fromCredit',
      width: 160,
      render: (v: number, a) => (
        <span style={{ color: v === 0 ? undefined : palette.orange }}>
          {FROM_NAMES[v] ?? '—'}
          {a.creditPayableNo && (
            <span style={{ color: palette.mute }}>
              {' '}
              · 来自 {a.creditPayableNo}
            </span>
          )}
        </span>
      ),
    },
    {
      title: `核销金额（${cur}）`,
      dataIndex: 'amount',
      width: 130,
      align: 'right',
      render: (v: number) => <span style={num}>{formatMoney(v)}</span>,
    },
    // 人民币付款时与核销金额相同，只在外币付款时显示
    cur !== 'CNY' && {
      title: '核销人民币',
      dataIndex: 'amountCny',
      width: 130,
      align: 'right',
      render: (v?: number) => (
        <span style={num}>{v == null ? '—' : formatAmount(v, 'CNY')}</span>
      ),
    },
  ];
  const columns = allColumns.filter(Boolean) as TableColumnsType<Allocation>;

  const info = (
    <>
      <InfoGrid
        items={[
          // 普通付款不写类型，只有供应商退款、报销付款这类才显示（UI-139 第 6 批 C14）
          { label: '类型', value: KIND_NAMES[p.kind], hidden: p.kind === 1 },
          { label: refund ? '退款日期' : '付款日期', value: p.payDate },
          {
            label: '付款方式',
            value: methodName(p),
            hidden: refund,
          },
          {
            // 供应商退款的钱退回公司账户
            label: refund
              ? '收款账户'
              : p.method === METHOD.PRIVATE
                ? '付款个人账户'
                : p.method === METHOD.DEDUCT
                  ? '扣款账户'
                  : '付款账户',
            value: p.method === METHOD.PRIVATE ? p.payerAccount : p.accountName,
            hidden: p.method === METHOD.ADVANCE,
          },
          {
            label: '垫付人',
            value: [p.advanceUser, REIMBURSE_NAMES[p.reimburseStatus]]
              .filter(Boolean)
              .join(' · '),
            hidden: p.method !== METHOD.ADVANCE,
          },
          {
            label: '对方收款账户',
            value: p.payeeAccount,
            hidden: !p.payeeAccount,
          },

          {
            // 用了供应商欠款抵扣时按算式排：付款金额 + 欠款抵扣 = 核销合计（后端登记时校验核销合计等于两者之和，
            // 两项都是两位小数，按分相加不再舍入；公共算式组件，UI-139 第 7 批 C1）
            label: '核销',
            full: true,
            value: (
              <Formula
                items={[
                  { label: '付款金额', value: p.amount, currency: cur },
                  {
                    op: '+',
                    label: '欠款抵扣',
                    value: p.creditUsed,
                    currency: cur,
                  },
                  {
                    op: '=',
                    label: '核销合计',
                    value:
                      (Math.round(Number(p.amount) * 100) +
                        Math.round(Number(p.creditUsed) * 100)) /
                      100,
                    currency: cur,
                  },
                ]}
              />
            ),
            hidden: !(p.creditUsed > 0),
          },
          {
            label: '作废',
            value: (
              <>
                {p.voidReason ?? ''}
                {p.voidBy && (
                  <>
                    {' · '}
                    <UserName value={p.voidBy} />
                  </>
                )}
              </>
            ),
            hidden: valid,
          },
        ]}
      />
    </>
  );
  // 明细等宽内容放两栏下方通栏，1366 宽下不被挤出（照销售订单，复审 P18）
  const wideSections = (
    <>
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle
          extra={
            p.allocations.length > 1 && (
              <b style={num}>
                合计 {formatAmount(sum('amount'), cur)}
                {cur !== 'CNY' && ` · ${formatAmount(sum('amountCny'), 'CNY')}`}
              </b>
            )
          }
        >
          明细
        </SectionTitle>
        <Table<Allocation>
          rowKey={(a) =>
            `${a.payableId}-${a.fromCredit}-${a.creditPayableNo ?? ''}`
          }
          size="middle"
          pagination={false}
          columns={columns}
          dataSource={p.allocations}
          scroll={{ x: tableScrollX(columns) }}
          locale={{ emptyText: tableEmpty('没有核销应付单', undefined, true) }}
        />
      </Card>
      <DocFilesCard
        ownerType="PAYMENT"
        files={p.files ?? []}
        remark={p.remark}
        editable={!!p.editable}
        onAttach={(ids) => paymentApi.attach(p.id, ids)}
        onRemove={(fid) => paymentApi.removeAttachment(p.id, fid)}
        onRemark={(text) => paymentApi.remark(p.id, text)}
        onChanged={load}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={p.paymentNo}
        tags={
          <>
            <Pill tone={valid ? 'green' : 'mute'}>
              {valid ? '有效' : '已作废'}
            </Pill>
            {p.proofMissing && <Pill tone="orange">未传截图</Pill>}
          </>
        }
        sub={
          <>
            {p.payeeName} ·{' '}
            {sources.length > 0 && (
              <>
                <SourceNos mode="inline" refs={sources.map((no) => ({ no }))} />{' '}
                ·{' '}
              </>
            )}
            {p.advanceUser || <UserName value={p.createBy} />} ·{' '}
            {formatDateTime(p.createTime).slice(0, 16)} 创建
          </>
        }
        // 付款金额是这张单的结论，放页头 SummaryInline 作视觉重心，基本信息不再重复（UI-139 第 6 批 C14）
        extra={
          <>
            <SummaryInline
              items={[
                {
                  // 供应商退款（kind=2）钱是退回公司的，写「退款金额」「折 CNY」，不写付款、实付（复审补，UI-139 第 6 批）
                  label: refund ? '退款金额' : '付款金额',
                  value: p.amount,
                  currency: cur,
                  // 外币时副文字写人民币和汇率；人民币与金额相同不写
                  sub:
                    cur === 'CNY'
                      ? undefined
                      : `${refund ? '折' : '实付'} ${formatAmount(p.amountCny, 'CNY')} · 汇率 ${formatRate(p.actualRate)}`,
                },
              ]}
              style={{ marginRight: 12 }}
            />
            {valid && (p.canVoid || p.voidBlockedReason) && (
              <MoreActions
                items={[
                  {
                    key: 'void',
                    label: '作废',
                    icon: <CircleX size={16} />,
                    danger: true,
                    disabledReason: p.canVoid ? undefined : p.voidBlockedReason,
                  },
                ]}
                onClick={() => setVoiding(true)}
              />
            )}
          </>
        }
      />
      <DocColumns
        side={
          <>
            <RelatedDocsCard docs={relatedRows(p.related)} />
            <DocLogCard logs={p.logs} />
          </>
        }
      >
        {info}
        {wideSections}
      </DocColumns>
      <ReasonModal
        open={voiding}
        title={`作废 ${p.paymentNo}`}
        description="作废后核销的应付单恢复未付，记录保留；金额录错请作废后重新登记。"
        placeholder="如：金额填错"
        okText="作废"
        danger
        onCancel={() => setVoiding(false)}
        onOk={async (why) => {
          try {
            await paymentApi.voidPayment(p.id, why);
            message.success('已作废');
            setVoiding(false);
            load();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        }}
      />
    </div>
  );
};

export default PaymentDetail;
