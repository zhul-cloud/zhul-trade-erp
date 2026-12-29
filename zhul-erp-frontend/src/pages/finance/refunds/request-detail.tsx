import { history, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Skeleton, Table } from 'antd';
import { TriangleAlert, Undo2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { BlockerCallout, Callout, type DocBlocker } from '@/components/Callout';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  type RelatedDoc,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos, { hasSourceNo } from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import EllipsisText from '@/components/EllipsisText';
import { MoreActions, PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  RQ_STATUS_TONE,
  RT_STATUS_TONE,
  type SalesReturn,
  salesReturnApi,
  TH_STATUS_TONE,
} from '@/pages/sales/after-sales/service';
import { PATHS } from '@/pages/sales/components';
import { readBizError } from '@/pages/sales/service';
import { ReasonModal } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatMoney } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import DuplicateRefundAlert from './DuplicateRefundAlert';
import RefundModal from './RefundModal';
import { refundSourceRef } from './RequestsTab';
import {
  type RefundRequest,
  type RefundRequestItem,
  RQ_STATUS,
  refundRequestApi,
} from './service';
import { isModelLine, showRefundItems } from './showItems';

/** 退款申请详情（spec finance/refund-request）：明细、审批、执行、驳回、撤回 */
const RefundRequestDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { message, modal } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const [q, setQ] = useState<RefundRequest>();
  const [th, setTh] = useState<SalesReturn>();
  // 销售退货单取回来（或确定取不到）之前不显示阻塞提醒，免得先出现兜底文字再变成单号
  const [thReady, setThReady] = useState(false);
  const [error, setError] = useState<string>();
  const [dialog, setDialog] = useState<
    'execute' | 'reject' | 'rejectApproval'
  >();
  usePageTitle(q ? `退款申请 ${q.requestNo}` : undefined, q?.requestNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const x = await refundRequestApi.detail(id);
      setQ(x);
      if (x.salesReturnId)
        salesReturnApi
          .detail(x.salesReturnId)
          .then(setTh)
          // 没有销售退货的查看权限时不显示退货入库单
          .catch(() => setTh(undefined))
          .finally(() => setThReady(true));
      else setThReady(true);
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
  if (!q) return <Skeleton active paragraph={{ rows: 12 }} />;

  const canEdit = !!access['finance:refund:edit'];
  const canApprove = !!access['finance:refund-request:approve'];
  const canApply = !!access.salesAfterSales || !!access.salesOrders;
  const open =
    q.status === RQ_STATUS.PENDING_RECEIPT ||
    q.status === RQ_STATUS.PENDING_APPROVAL ||
    q.status === RQ_STATUS.PENDING_FINANCE;
  const cur = q.currencyCode;
  const done = () => {
    setDialog(undefined);
    load();
  };

  // 只有一行后端占位行（仅退款没填分项）时，那一行就是原因和金额，和基本信息重复：不显示明细卡；手填分项照常显示（UI-139 C14）
  const items = q.items ?? [];
  const hasModels = items.some(isModelLine);
  const showItems = showRefundItems(items, q.reasonName);
  const columns: TableColumnsType<RefundRequestItem> = [
    {
      title: '#',
      fixed: 'left' as const,
      key: 'no',
      width: 48,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<RefundRequestItem>((x) => x, {
      title: hasModels ? '型号' : '项目',
      dataIndex: 'itemName',
      width: 200,
      render: (v: string, x) =>
        isModelLine(x) ? <DocModelCell model={v} brand={x.brand} /> : v,
    }),
    // 「项目」列去掉（型号格已能区分退货型号与其他费用），单价并到数量后，主栏 664 宽不横向滚动（UI-119）；
    // 全是非型号的行时没有数量、单价，整列不显示
    ...(hasModels
      ? [
          {
            title: `数量 × 单价（${cur}）`,
            align: 'right' as const,
            dataIndex: 'quantity',
            width: 140,
            render: (v: number | undefined, x: RefundRequestItem) =>
              v == null ? (
                '—'
              ) : (
                <span className="num">
                  {v} × {x.unitPrice == null ? '—' : formatMoney(x.unitPrice)}
                </span>
              ),
          },
        ]
      : []),
    {
      title: `金额（${cur}）`,
      align: 'right',
      dataIndex: 'amount',
      width: 120,
      render: (v: number) => <b>{formatMoney(v)}</b>,
    },
    {
      title: '说明',
      dataIndex: 'note',
      width: 108,
      render: (v?: string) => (v ? <EllipsisText text={v} /> : '—'),
    },
  ];

  // 上游的售后单、销售订单也放进关联单据（原来只放在基本信息，关联单据写「暂无」，UI-139 C14）
  const related: RelatedDoc[] = [
    {
      label: '售后单',
      no: q.asNo,
      href: q.afterSalesId ? PATHS.afterSales(q.afterSalesId) : undefined,
    },
    { label: '销售订单', no: q.soNo, href: PATHS.order(q.soId) },
    ...(th
      ? [
          {
            label: '销售退货单',
            no: th.returnNo,
            href: PATHS.salesReturn(th.id),
            statusName: th.statusName,
            tone: TH_STATUS_TONE[th.status],
          },
          ...(th.receipt
            ? [
                {
                  label: '退货入库单',
                  no: th.receipt.no,
                  href: PATHS.returnReceipt(th.receipt.id),
                  statusName: th.receipt.statusName,
                  tone: RT_STATUS_TONE[th.receipt.status],
                },
              ]
            : []),
        ]
      : []),
    ...(q.refundNo
      ? [
          {
            label: '退款单',
            no: q.refundNo,
            href: q.refundId ? `/finance/refunds/${q.refundId}` : undefined,
            statusName: '已执行',
            tone: 'green' as const,
          },
        ]
      : []),
  ];

  /**
   * 挡住「执行」的单据：仓库还没验收退货（规范「单据页统一规范 · 页头」）。
   * 有退货入库单时指向它，还没入库时指向销售退货单；没有销售退货的查看权限时只写文字。
   * 只给看得到「执行」的人（有退款执行权限）显示
   */
  const receiptBlockers: DocBlocker[] =
    q.status !== RQ_STATUS.PENDING_RECEIPT || !canEdit || !thReady
      ? []
      : th?.receipt
        ? [
            {
              key: 'receipt',
              doc: `退货入库单 ${th.receipt.no}`,
              state: th.receipt.statusName,
              onOpen: () =>
                th.receipt && history.push(PATHS.returnReceipt(th.receipt.id)),
            },
          ]
        : th
          ? [
              {
                key: 'return',
                doc: `销售退货单 ${th.returnNo}`,
                state: th.statusName,
                onOpen: () => history.push(PATHS.salesReturn(th.id)),
              },
            ]
          : [{ key: 'receipt', doc: '退货入库', state: '仓库还没验收' }];

  const info = (
    <>
      {q.receivedHint && q.status !== RQ_STATUS.PENDING_RECEIPT && (
        <div
          role="status"
          style={{
            padding: '12px 16px',
            borderRadius: 12,
            marginBottom: 16,
            background: palette.orangeSoft,
            color: palette.orange,
          }}
        >
          <TriangleAlert size="1em" /> {q.receivedHint}，执行前请核对退款金额
        </div>
      )}
      <InfoGrid
        items={[
          { label: '金额合计', value: formatAmount(q.amount, cur) },
          { label: '原因', value: q.reasonName },
          { label: '建议去向', value: q.methodName },
          {
            label: '先退款',
            value: q.refundFirst ? '是' : '否',
            hidden: !q.salesReturnId,
          },
          { label: '客户收款信息', value: q.payeeInfo },
          {
            label: '审批',
            value: q.approverName
              ? `${q.approverName} ${formatDateTime(q.approvedAt).slice(0, 16)}`
              : undefined,
            hidden: !q.approverName,
          },
          {
            label: '财务处理',
            value: q.handlerName
              ? `${q.handlerName} ${formatDateTime(q.handledAt).slice(0, 16)}`
              : undefined,
            hidden: !q.handlerName,
          },
          {
            label: '驳回原因',
            value: q.rejectReason,
            hidden: q.status !== RQ_STATUS.REJECTED,
          },
        ]}
      />
    </>
  );
  // 明细等宽内容放两栏下方通栏，1366 宽下不被挤出（照销售订单，复审 P18）
  const wideSections = (
    <>
      {showItems && (
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle extra={<b>合计 {formatAmount(q.amount, cur)}</b>}>
            明细
          </SectionTitle>
          {open && items.some((x) => x.lineType === 3) && (
            <Callout style={{ marginBottom: 12 }}>
              {q.itemsCancelled
                ? '标「不再发货」的型号已经从订单里取消，再执行时只退款'
                : '标「不再发货」的型号，执行退款时会一起从订单里取消'}
            </Callout>
          )}
          <Table<RefundRequestItem>
            rowKey="id"
            size="middle"
            pagination={false}
            columns={columns}
            dataSource={items}
            scroll={{ x: tableScrollX(columns) }}
          />
        </Card>
      )}
      <DocFilesCard
        ownerType="REFUND_REQUEST"
        files={q.attachments ?? []}
        remark={q.remark}
        editable={open && (canApply || canEdit)}
        onAttach={(ids) => refundRequestApi.attach(q.id, ids)}
        onRemove={(fid) => refundRequestApi.removeAttachment(q.id, fid)}
        onRemark={(text) => refundRequestApi.remark(q.id, text)}
        onChanged={load}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={q.requestNo}
        tags={
          <Pill tone={RQ_STATUS_TONE[q.status] ?? 'gray'}>{q.statusName}</Pill>
        }
        sub={
          <>
            {q.customerName} ·{' '}
            {/* 直接从销售订单申请的退款没有售后单、退货单，不写空的「来源单号 —」 */}
            {hasSourceNo([refundSourceRef(q)]) && (
              <>
                <SourceNos mode="inline" refs={[refundSourceRef(q)]} /> ·{' '}
              </>
            )}
            {q.applicantName ?? '—'} ·{' '}
            {formatDateTime(q.createTime).slice(0, 16)} 创建
          </>
        }
        extra={
          <>
            {/* 照原型 B1：文字按钮 → 更多 → 主按钮 */}
            {q.status === RQ_STATUS.PENDING_APPROVAL && canApprove && (
              // 否定动作用中性色文字按钮，与列表一致（UI-139 C9）
              <Button type="text" onClick={() => setDialog('rejectApproval')}>
                驳回
              </Button>
            )}
            {q.status === RQ_STATUS.PENDING_FINANCE && canEdit && (
              <Button type="text" onClick={() => setDialog('reject')}>
                驳回
              </Button>
            )}
            <MoreActions
              items={[
                open &&
                  canApply && {
                    key: 'withdraw',
                    label: '撤回',
                    icon: <Undo2 size={16} />,
                    danger: true,
                  },
              ]}
              onClick={() =>
                confirmDanger({
                  title: `撤回 ${q.requestNo}？`,
                  content: '撤回后申请结束，需要时可以重新提出。',
                  okText: '撤回',
                  onOk: async () => {
                    try {
                      await refundRequestApi.withdraw(q.id);
                      message.success('已撤回');
                      load();
                    } catch (e) {
                      message.error(readBizError(e).message);
                    }
                  },
                })
              }
            />
            {q.status === RQ_STATUS.PENDING_APPROVAL && canApprove && (
              <Button
                type="primary"
                onClick={() =>
                  modal.confirm({
                    title: `通过 ${q.requestNo}？`,
                    content: `${formatAmount(q.amount, cur)}，通过后交财务处理。`,
                    okText: '通过',
                    onOk: async () => {
                      try {
                        await refundRequestApi.approve(q.id);
                        message.success('已通过');
                        load();
                      } catch (e) {
                        message.error(readBizError(e).message);
                      }
                    },
                  })
                }
              >
                通过
              </Button>
            )}
            {(q.status === RQ_STATUS.PENDING_FINANCE ||
              q.status === RQ_STATUS.PENDING_RECEIPT) &&
              canEdit && (
                <ReasonButton
                  type="primary"
                  disabledReason={
                    q.status === RQ_STATUS.PENDING_RECEIPT
                      ? '先办完下面 1 张单据才能执行'
                      : undefined
                  }
                  onClick={() => setDialog('execute')}
                >
                  执行
                </ReasonButton>
              )}
          </>
        }
      />
      <BlockerCallout step="执行" blockers={receiptBlockers} />
      {/* 同订单已有其他退款或进行中的申请：和挡住执行的单据放在同一位置，审批、执行前先核对（UI-139 第 7 批 N7） */}
      <DuplicateRefundAlert
        refunds={q.otherRefunds}
        requests={q.otherRequests}
        currency={cur}
        soNo={q.soNo}
        verb={q.status === RQ_STATUS.PENDING_APPROVAL ? '审批' : '执行'}
        links
        style={{ marginBottom: 16 }}
      />
      <DocColumns
        side={
          <>
            <RelatedDocsCard docs={related} />
            <DocLogCard logs={q.logs} />
          </>
        }
      >
        {info}
        {wideSections}
      </DocColumns>
      <RefundModal
        open={dialog === 'execute'}
        soId={q.soId}
        request={q}
        onClose={() => setDialog(undefined)}
        onDone={done}
      />
      <ReasonModal
        open={dialog === 'reject' || dialog === 'rejectApproval'}
        title={`驳回 ${q.requestNo}`}
        description={
          dialog === 'rejectApproval'
            ? '驳回后申请结束，业务员可以重新提出。'
            : '驳回后申请结束，不生成退款单。'
        }
        okText="驳回"
        danger
        onCancel={() => setDialog(undefined)}
        onOk={async (why) => {
          // 申请可能已被别人执行、撤回或审批，失败要提示原因（audit UI-077）
          try {
            if (dialog === 'rejectApproval')
              await refundRequestApi.rejectApproval(q.id, why);
            else await refundRequestApi.reject(q.id, why);
          } catch (e) {
            message.error(readBizError(e).message);
            return;
          }
          message.success('已驳回');
          done();
        }}
      />
    </div>
  );
};

export default RefundRequestDetail;
