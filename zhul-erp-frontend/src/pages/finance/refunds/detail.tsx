import { useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Skeleton, Table } from 'antd';
import { CircleX } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import DocModelCell, {
  docModelColumn,
} from '@/components/DocFields/DocModelCell';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import {
  MoreActions,
  PageHeader,
  SummaryInline,
} from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { UserName } from '@/components/UserName';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { PATHS } from '@/pages/sales/components';
import { readBizError } from '@/pages/sales/service';
import { ReasonModal, relatedRows } from '@/pages/warehouse/components';
import { unitName, useBusinessUnits } from '@/utils/businessUnit';
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  REFUND_TYPE_WITHDRAW,
  type Refund,
  type RefundRequestItem,
  refundApi,
} from './service';
import { isModelLine, showRefundItems } from './showItems';

/** 退款单详情（change finance-cash-docs）：生效后只改备注与附件，录错作废重开 */
const RefundDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [bu] = useBusinessUnits();
  const [f, setF] = useState<Refund>();
  const [error, setError] = useState<string>();
  const [voiding, setVoiding] = useState(false);
  usePageTitle(f ? `退款单 ${f.refundNo}` : undefined, f?.refundNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setF(await refundApi.detail(id));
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
  if (!f) return <Skeleton active paragraph={{ rows: 12 }} />;

  const cur = f.currencyCode;
  const valid = f.status === 1;
  const withdraw = f.refundType === REFUND_TYPE_WITHDRAW;
  const source = f.refundRequestId
    ? { no: f.requestNo ?? '', href: PATHS.refundRequest(f.refundRequestId) }
    : f.soId
      ? { no: f.soNo ?? '', href: PATHS.order(f.soId) }
      : undefined;

  // 只有一行后端占位行（仅退款、余额提现）时，那一行就是退款原因和金额，和基本信息重复：不显示明细卡；手填分项照常显示（UI-139 C14）
  const items = f.items ?? [];
  const hasModels = items.some(isModelLine);
  const showItems = showRefundItems(items, f.reasonName);
  const columns: TableColumnsType<RefundRequestItem> = [
    {
      title: '#',
      key: 'no',
      width: 48,
      render: (_, __, i) => i + 1,
    },
    docModelColumn<RefundRequestItem>((x) => x, {
      title: hasModels ? '型号 / 项目' : '项目',
      dataIndex: 'itemName',
      width: 220,
      render: (v: string, x) =>
        isModelLine(x) ? <DocModelCell model={v} brand={x.brand} /> : v,
    }),
    ...(hasModels
      ? [
          {
            title: '数量',
            align: 'right' as const,
            dataIndex: 'quantity',
            width: 70,
            render: (v?: number) => v ?? '—',
          },
          {
            title: `单价（${cur}）`,
            align: 'right' as const,
            dataIndex: 'unitPrice',
            width: 120,
            render: (v?: number) => (v == null ? '—' : formatMoney(v)),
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
  ];

  const info = (
    <>
      <InfoGrid
        items={[
          { label: '类型', value: withdraw ? '余额提现' : '售后退款' },
          { label: '退款日期', value: f.refundDate },
          { label: '原因', value: f.reasonName },
          { label: '去向', value: f.methodName },
          {
            label: '抵部分取消',
            value: formatAmount(f.cancelOffsetAmount ?? 0, cur),
            hidden: !Number(f.cancelOffsetAmount ?? 0),
          },
          {
            label: '退款账户',
            value: f.bankAccountLabel,
            hidden: !f.bankAccountLabel,
          },
          {
            label: '收款账户',
            value: f.payeeAccount,
            hidden: !f.payeeAccount,
          },
          {
            label: '所属事业部',
            value: unitName(bu, f.businessUnitId),
            hidden: !bu.enabled,
          },
          { label: '作废原因', value: f.voidReason, hidden: valid },
        ]}
      />
    </>
  );
  // 明细等宽内容放两栏下方通栏，1366 宽下不被挤出（照销售订单，复审 P18）
  const wideSections = (
    <>
      {showItems && (
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle>明细</SectionTitle>
          <Table<RefundRequestItem>
            rowKey={(x) => `${x.id}`}
            size="middle"
            pagination={false}
            columns={columns}
            dataSource={items}
            scroll={{ x: tableScrollX(columns) }}
          />
        </Card>
      )}
      <DocFilesCard
        ownerType="REFUND"
        files={f.files ?? []}
        remark={f.remark}
        editable={!!f.editable}
        onAttach={(ids) => refundApi.attach(f.id, ids)}
        onRemove={(fid) => refundApi.removeAttachment(f.id, fid)}
        onRemark={(text) => refundApi.remark(f.id, text)}
        onChanged={load}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={f.refundNo}
        tags={
          <Pill tone={valid ? 'green' : 'mute'}>
            {valid ? '有效' : '已作废'}
          </Pill>
        }
        sub={
          <>
            {/* 余额提现没有来源单据，不写空的「来源单号 —」 */}
            {f.customerName ?? '—'} ·{' '}
            {source && (
              <>
                <SourceNos mode="inline" refs={[source]} /> ·{' '}
              </>
            )}
            <UserName value={f.createBy} /> ·{' '}
            {formatDateTime(f.createTime).slice(0, 16)} 创建
          </>
        }
        // 退款金额放页头 SummaryInline 作视觉重心，基本信息和明细标题不再重复（UI-139 第 6 批 C14）；
        // 作废收进「更多」；迁移数据不能作废，原因写在菜单项里
        extra={
          <>
            <SummaryInline
              items={[
                {
                  label: withdraw ? '提现金额' : '退款金额',
                  value: f.amount,
                  currency: cur,
                  // 原币是人民币时和金额相同，不写（UI-139 C14）
                  sub:
                    cur === 'CNY'
                      ? undefined
                      : `折 ${formatAmount(f.amountCny, 'CNY')} · 汇率 ${formatRate(f.exchangeRate)}`,
                },
              ]}
              style={{ marginRight: 12 }}
            />
            {valid && !!access['finance:refund:edit'] && (
              <MoreActions
                items={[
                  {
                    key: 'void',
                    label: '作废',
                    icon: <CircleX size={16} />,
                    danger: true,
                    disabledReason: f.migrated
                      ? '历史迁移数据不能修改'
                      : undefined,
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
            <RelatedDocsCard docs={relatedRows(f.related)} />
            <DocLogCard logs={f.logs} />
          </>
        }
      >
        {info}
        {wideSections}
      </DocColumns>
      <ReasonModal
        open={voiding}
        title={`作废 ${f.refundNo}`}
        description={
          withdraw
            ? '作废后客户余额恢复，自动生成的汇兑损益一起作废。'
            : '作废后不再冲减订单毛利，也不再计入经营统计；转客户余额的会撤回这笔余额；由退款申请执行的，申请回到「待财务处理」。'
        }
        placeholder="如：金额录错"
        okText="作废"
        danger
        onCancel={() => setVoiding(false)}
        onOk={async (why) => {
          try {
            await refundApi.voidRefund(f.id, why);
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

export default RefundDetail;
