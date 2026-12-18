import { useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Dropdown, Skeleton, Table } from 'antd';
import { CircleX, Ellipsis, Pencil } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { docByline } from '@/components/DocFields';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
  StageNote,
} from '@/components/DocFields/DocPage';
import SourceNos, { hasSourceNo } from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { round2 } from '@/pages/purchase/calc';
import {
  HANDLING,
  RQ_STATUS_TONE,
  RT_STATUS,
  RT_STATUS_TONE,
  receiptStage,
  type SalesReturn,
  type SalesReturnItem,
  salesReturnApi,
  TH_STATUS,
  TH_STATUS_TONE,
} from '@/pages/sales/after-sales/service';
import { ReasonModal } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatMoney } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { PATHS } from '../components';
import { readBizError } from '../service';
import { ConfirmReturnModal, EditReturnModal, lineRefund } from './dialogs';

/** 销售退货单详情（spec sales/after-sales「销售退货单」）：确认、修改、作废 */
const SalesReturnDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const [r, setR] = useState<SalesReturn>();
  const [error, setError] = useState<string>();
  const [dialog, setDialog] = useState<'confirm' | 'edit' | 'void'>();
  usePageTitle(r ? `销售退货单 ${r.returnNo}` : undefined, r?.returnNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setR(await salesReturnApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）；弹窗开着时不刷新，以免改过的退款金额被恢复成默认值（audit UI-065）
  useOnReactivate(() => {
    if (!dialog) load();
  });

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!r) return <Skeleton active paragraph={{ rows: 12 }} />;

  const refund = r.handling === HANDLING.REFUND;
  const cur = r.currencyCode ?? 'USD';
  const voided = r.status === TH_STATUS.VOID;
  // 待入库且仓库还没验收：还能补填快递、作废
  const receiptPending = r.status === TH_STATUS.PENDING && !r.receivedDate;
  const refundTotal = refund
    ? r.refunds?.length
      ? r.refunds
          .filter((q) => q.status !== 4 && q.status !== 5)
          .reduce((s, q) => s + q.amount, 0)
      : r.items.reduce((s, i) => s + lineRefund(i.quantity, i.unitPrice), 0)
    : 0;
  const done = () => {
    setDialog(undefined);
    load();
  };
  // 页头写当前卡在哪一步（UI-139 C14）：退货单「已入库」后，不良品去向和退款还在下游单据上等着
  const waitingRefunds = (r.refunds ?? []).filter((q) => q.status <= 2);
  const stage =
    r.status === TH_STATUS.PENDING
      ? '等仓库收货'
      : r.status === TH_STATUS.RECEIVED
        ? [
            r.receipt?.status === RT_STATUS.RECEIVED &&
              receiptStage(r.receipt.status),
            ...waitingRefunds.map((q) => `退款${q.statusName}`),
          ]
            .filter(Boolean)
            .join(' · ') || undefined
        : undefined;

  const columns: TableColumnsType<SalesReturnItem> = [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 48,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<SalesReturnItem>((x) => x, {
      title: '型号',
      dataIndex: 'model',
      width: 200,
      render: (_, x) => <DocModelCell model={x.model} brand={x.brand} />,
    }),
    {
      title: '退货数量',
      align: 'right' as const,
      dataIndex: 'quantity',
      width: 90,
    },
    // 单价并到金额下面（单据页统一规范「单价并到金额下」）；金额 = 退货数量 × 成交单价，四舍五入 2 位（同 lineRefund）
    {
      title: `金额（${cur}）`,
      align: 'right',
      dataIndex: 'unitPrice',
      width: 130,
      render: (v: number | undefined, x) =>
        v == null ? (
          '—'
        ) : (
          <div>
            <b>{formatMoney(lineRefund(x.quantity, v))}</b>
            <div style={{ fontSize: 12, color: palette.mute }}>
              单价 {formatMoney(v)}
            </div>
          </div>
        ),
    },
    ...(refund && r.status === TH_STATUS.CONFIRMING
      ? [
          {
            title: `预计退款（${cur}）`,
            align: 'right' as const,
            key: 'refund',
            width: 120,
            render: (_: unknown, x: SalesReturnItem) =>
              formatMoney(lineRefund(x.quantity, x.unitPrice)),
          },
        ]
      : []),
    // 验收结果：实收一行，合格、不良一行（原来只有实收、合格，看不到不良）；待确认时还没收货，不显示
    ...(r.status === TH_STATUS.CONFIRMING
      ? []
      : [
          {
            title: '验收',
            align: 'right' as const,
            key: 'check',
            width: 120,
            render: (_: unknown, x: SalesReturnItem) =>
              x.receivedQty == null ? (
                <span style={{ color: palette.mute }}>未收货</span>
              ) : (
                <div>
                  实收 {x.receivedQty}
                  <div style={{ fontSize: 12, color: palette.mute }}>
                    合格 {x.qualifiedQty ?? 0} · 不良{' '}
                    {Math.max(0, x.receivedQty - (x.qualifiedQty ?? 0))}
                  </div>
                </div>
              ),
          },
        ]),
  ];
  // 精度：每行 lineRefund 已四舍五入（HALF_UP）到 2 位，相加后再舍一次，去掉浮点相加的尾差
  const goodsTotal = round2(
    r.items.reduce(
      (s, i) =>
        s + (i.unitPrice == null ? 0 : lineRefund(i.quantity, i.unitPrice)),
      0,
    ),
  );

  const info = (
    <>
      {/* 销售订单放关联单据卡，退货日期、负责人在页头说明行，基本信息不再重复（UI-139 C14） */}
      <InfoGrid
        items={[
          // 退货原因取自售后单（原因 · 问题现象），备注写「同样问题」时看得懂（UI-139 第 6 批）
          {
            label: '退货原因',
            value:
              [r.reasonName, r.symptom].filter(Boolean).join(' · ') ||
              undefined,
            full: true,
          },
          { label: '处理方式', value: r.handlingName },
          {
            label: '先退款',
            value: r.refundFirst ? '是' : '否',
            hidden: !refund,
          },
          {
            label: '退款金额',
            value: formatAmount(refundTotal, cur),
            hidden: !refund,
          },
          {
            label: '客户寄回快递',
            value:
              r.carrier || r.trackingNo ? (
                <>
                  {r.carrier || '—'} ·{' '}
                  {r.trackingNo || (
                    <span style={{ color: palette.orange }}>待补填</span>
                  )}
                </>
              ) : undefined,
          },
          {
            label: '确认',
            value: r.confirmedAt
              ? `${r.confirmedByName ?? ''} ${formatDateTime(r.confirmedAt).slice(0, 16)}`
              : undefined,
            hidden: !r.confirmedAt,
          },
          { label: '作废原因', value: r.voidReason, hidden: !voided },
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
            <b style={{ fontVariantNumeric: 'tabular-nums' }}>
              合计 {formatAmount(goodsTotal, cur)}
            </b>
          }
        >
          明细
        </SectionTitle>
        <Table<SalesReturnItem>
          rowKey="id"
          size="middle"
          pagination={false}
          columns={columns}
          dataSource={r.items}
          scroll={{ x: tableScrollX(columns) }}
        />
      </Card>
      <DocFilesCard
        ownerType="SALES_RETURN"
        files={r.attachments ?? []}
        remark={r.remark}
        editable={!voided}
        onAttach={(ids) => salesReturnApi.attach(r.id, ids)}
        onRemove={(fid) => salesReturnApi.removeAttachment(r.id, fid)}
        onRemark={(text) => salesReturnApi.remark(r.id, text)}
        onChanged={load}
      />
    </>
  );

  const related = [
    { label: '售后单', no: r.asNo, href: PATHS.afterSales(r.afterSalesId) },
    { label: '销售订单', no: r.soNo, href: PATHS.order(r.soId) },
    ...(r.receipt
      ? [
          {
            label: '退货入库单',
            no: r.receipt.no,
            href: PATHS.returnReceipt(r.receipt.id),
            statusName: r.receipt.statusName,
            tone: RT_STATUS_TONE[r.receipt.status],
          },
        ]
      : []),
    ...(r.refunds ?? []).map((q) => ({
      label: '退款申请',
      no: q.requestNo,
      href: PATHS.refundRequest(q.id),
      statusName: q.statusName,
      tone: RQ_STATUS_TONE[q.status],
      extra: (
        <span style={{ color: palette.sub }}>
          {formatAmount(q.amount, q.currencyCode)}
        </span>
      ),
    })),
  ];

  const side = (
    <>
      <RelatedDocsCard docs={related} />
      <DocLogCard logs={r.logs} />
    </>
  );

  return (
    <div>
      <PageHeader
        title={r.returnNo}
        tags={
          <>
            {/* 页头只放一个流程状态；属性写在说明行（ui-redesign S14） */}
            <Pill tone={TH_STATUS_TONE[r.status] ?? 'gray'}>
              {r.statusName}
            </Pill>
            {stage && <StageNote>{stage}</StageNote>}
          </>
        }
        sub={
          <>
            {r.handlingName} · {r.customerName} ·{' '}
            {hasSourceNo([{ no: r.asNo }]) && (
              <>
                <SourceNos
                  mode="inline"
                  refs={[
                    { no: r.asNo, href: PATHS.afterSales(r.afterSalesId) },
                  ]}
                />{' '}
                ·{' '}
              </>
            )}
            {docByline('负责人', r.ownerName, r.createTime)}
          </>
        }
        // 页头操作（照销售订单详情）：一个主按钮，编辑、补填快递为文字按钮，作废收进「更多」
        extra={
          <>
            {(r.status === TH_STATUS.CONFIRMING || receiptPending) && (
              <Button
                type="text"
                icon={<Pencil size={16} />}
                style={{ color: palette.link }}
                onClick={() => setDialog('edit')}
              >
                {receiptPending ? '补填快递' : '编辑'}
              </Button>
            )}
            {(r.status === TH_STATUS.CONFIRMING || receiptPending) && (
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: [
                    {
                      key: 'void',
                      icon: <CircleX size={16} />,
                      label: '作废',
                      danger: true,
                    },
                  ],
                  onClick: () => setDialog('void'),
                }}
              >
                <Button
                  type="text"
                  shape="circle"
                  icon={<Ellipsis size={18} />}
                  aria-label="更多操作"
                />
              </Dropdown>
            )}
            {r.status === TH_STATUS.CONFIRMING && (
              <Button type="primary" onClick={() => setDialog('confirm')}>
                确认退货
              </Button>
            )}
          </>
        }
      />
      <DocColumns side={side}>
        {info}
        {wideSections}
      </DocColumns>
      <ConfirmReturnModal
        data={dialog === 'confirm' ? r : undefined}
        onClose={() => setDialog(undefined)}
        onDone={done}
      />
      <EditReturnModal
        data={dialog === 'edit' ? r : undefined}
        onClose={() => setDialog(undefined)}
        onDone={done}
      />
      <ReasonModal
        danger
        open={dialog === 'void'}
        title={`作废 ${r.returnNo}`}
        description={
          r.status === TH_STATUS.PENDING
            ? '退货入库单随之作废，还没执行的退款申请自动撤回。'
            : '作废后可在售后单重新发起。'
        }
        okText="作废"
        onCancel={() => setDialog(undefined)}
        onOk={async (why) => {
          await salesReturnApi.voidReturn(r.id, why);
          message.success('已作废');
          done();
        }}
      />
    </div>
  );
};

export default SalesReturnDetail;
