import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Skeleton, Table } from 'antd';
import { CircleX } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import { DocFilesCard } from '@/components/DocFiles';
import { classifyError, tableEmpty } from '@/components/EmptyState';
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
import { unitName, useBusinessUnits } from '@/utils/businessUnit';
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import {
  DiffStatusPill,
  deviationText,
  GainText,
} from '../fx-differences/parts';
import { ReceiptWho, SettlePill } from './components';
import { type FxSettlement, fxApi } from './service';

type Allocation = NonNullable<FxSettlement['allocations']>[number];

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** 结汇单详情（change finance-ap-fx-docs）：有效时只改备注与附件，录错作废重登 */
const FxSettlementDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [bu] = useBusinessUnits();
  const [s, setS] = useState<FxSettlement>();
  const [error, setError] = useState<string>();
  const [voiding, setVoiding] = useState(false);
  // 单据打不开时标签写固定的「结汇单（打不开）」，不停在「结汇管理详情」；原因只在页面里显示，
  // 不放进标签和返回条（长原因会撑长标签）（UI-139 C5）
  const missing =
    !s && error && classifyError(error) !== 'error'
      ? '结汇单（打不开）'
      : undefined;
  usePageTitle(s ? `结汇单 ${s.settleNo}` : missing, s?.settleNo ?? missing);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setS(await fxApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  // 从其他页面返回时重新取数（audit UI-055）
  useOnReactivate(load);

  if (error)
    return (
      <ErrorHint
        page
        message={error}
        onRetry={load}
        action={
          <Button onClick={() => history.push('/finance/fx-settlements')}>
            去结汇管理
          </Button>
        }
      />
    );
  if (!s) return <Skeleton active paragraph={{ rows: 12 }} />;

  const cur = s.currencyCode;
  const hasFee = Number(s.feeAmount ?? 0) > 0;
  const valid = s.status === 1;
  const allocations = s.allocations ?? [];
  const blocked = s.migrated
    ? '迁移生成的结汇单不能作废'
    : s.blockingNo
      ? `请先作废之后的结汇单 ${s.blockingNo}`
      : undefined;

  const columns: TableColumnsType<Allocation> = [
    { title: '#', key: 'i', width: 48, render: (_, __, i) => i + 1 },
    {
      // 到账日期、收款单结汇状态并到收款单号下，人民币并到外币下，主栏 664 宽不横向滚动（UI-119）
      title: '收款单号 · 到账日期',
      key: 'no',
      width: 170,
      render: (_, a) => (
        <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
          {a.receipt?.receiptNo ? (
            <Link
              className="zhul-link zhul-link-doc"
              to={`/finance/receipts/${a.receipt.id}`}
            >
              {a.receipt.receiptNo}
            </Link>
          ) : (
            '—'
          )}
          <span
            style={{
              display: 'inline-flex',
              gap: 6,
              alignItems: 'center',
              fontSize: 12,
              color: palette.mute,
            }}
          >
            {a.receipt?.receiptDate}
            <SettlePill status={a.receipt?.settleStatus} />
          </span>
        </div>
      ),
    },
    {
      title: '来源单号 · 客户',
      key: 'pi',
      width: 186,
      render: (_, a) => (a.receipt ? <ReceiptWho r={a.receipt} /> : '—'),
    },
    {
      title: `分摊（${cur} · CNY）`,
      dataIndex: 'amount',
      width: 140,
      align: 'right',
      render: (v: number, a) => (
        <div style={num}>
          <div>{formatMoney(v)}</div>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {formatMoney(a.amountCny)}
          </div>
        </div>
      ),
    },
    ...(hasFee
      ? [
          {
            title: '分摊手续费',
            dataIndex: 'feeAmountCny',
            width: 120,
            align: 'right' as const,
            render: (v?: number) => (
              <span style={num}>{formatAmount(v ?? 0, 'CNY')}</span>
            ),
          },
        ]
      : []),
  ];

  // 折人民币（含手续费）= 入账 + 手续费，两项都是后端已按 HALF_UP 两位入库的数，这里只相加显示，不再舍入
  const grossCny = Number(s.amountCny) + Number(s.feeAmountCny ?? 0);
  const info = (
    <>
      <InfoGrid
        items={[
          { label: '结汇日期', value: s.settleDate },
          {
            label: '所属事业部',
            value: unitName(bu, s.businessUnitId),
            hidden: !bu.enabled,
          },
          // 金额按算式排、结论放最后：结汇金额 × 汇率 ≈ 折人民币 − 手续费 = 入账；
          // 精度：后端按 汇率 = 入账 ÷（结汇金额 − 手续费）算，汇率保留 6 位 HALF_UP，手续费折人民币按该汇率另行 HALF_UP 两位，
          // 所以「结汇金额 × 汇率」只作参考、可能差几分，用约等号；后一个等号（折人民币 = 入账 + 手续费人民币）是精确的（复审补）
          // 币种、入账账户、分摊笔数已在页头和分摊明细标题，不再重复（UI-139 第 6 批 C14、C1）；
          // 用公共算式组件排，两个人民币总数（折人民币与入账）之间的手续费差额写在算式里（UI-139 第 7 批）
          {
            label: '金额',
            full: true,
            value: (
              <Formula
                items={[
                  { label: '结汇', value: s.amount, currency: cur },
                  {
                    op: '×',
                    label: '汇率',
                    value: formatRate(s.exchangeRate),
                  },
                  ...(hasFee
                    ? [
                        {
                          op: '≈' as const,
                          label: '折人民币',
                          value: grossCny,
                          currency: 'CNY',
                        },
                        {
                          op: '-' as const,
                          label: '手续费',
                          value: s.feeAmountCny,
                          currency: 'CNY',
                        },
                      ]
                    : []),
                  {
                    op: hasFee ? '=' : '≈',
                    label: '入账',
                    value: s.amountCny,
                    currency: 'CNY',
                  },
                ]}
              />
            ),
          },
          {
            label: '汇兑差异',
            full: true,
            value: s.difference ? (
              <span
                style={{
                  display: 'inline-flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <Link
                  className="zhul-link zhul-link-doc"
                  to={DOC_PATHS.fxDifference(s.difference.id)}
                >
                  {s.difference.differenceNo}
                </Link>
                <span>
                  CNY <GainText value={s.difference.gainCny} bold />
                </span>
                <DiffStatusPill status={s.difference.status} />
                <span style={{ color: palette.sub }}>
                  账面 {formatAmount(s.difference.bookCny, 'CNY')} · 偏离{' '}
                  {deviationText(s.difference.deviation)}
                </span>
              </span>
            ) : (
              '没有汇兑差异'
            ),
            hidden: !s.difference && !!s.migrated,
          },
          {
            label: '作废原因',
            value: (
              <>
                {s.voidReason ?? ''}
                {s.voidedBy && (
                  <>
                    {' · '}
                    <UserName value={s.voidedBy} />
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
            <b style={num}>
              合计{hasFee ? '（含手续费）' : ''} {formatAmount(s.amount, cur)} ·{' '}
              {formatAmount(grossCny, 'CNY')}
            </b>
          }
        >
          {valid ? '分摊明细' : '分摊明细（作废前）'} {allocations.length} 笔
        </SectionTitle>
        <Table<Allocation>
          rowKey={(a) => a.receipt?.id ?? 0}
          size="middle"
          pagination={false}
          columns={columns}
          dataSource={allocations}
          scroll={{ x: tableScrollX(columns) }}
          locale={{ emptyText: tableEmpty('没有分摊', undefined, true) }}
        />
      </Card>
      <DocFilesCard
        ownerType="FX_SETTLEMENT"
        files={s.files ?? []}
        remark={s.remark}
        editable={!!s.editable}
        onAttach={(ids) => fxApi.attach(s.id, ids)}
        onRemove={(fid) => fxApi.removeAttachment(s.id, fid)}
        onRemark={(text) => fxApi.remark(s.id, text)}
        onChanged={load}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={s.settleNo}
        tags={
          <Pill tone={valid ? 'green' : 'mute'}>
            {valid ? '有效' : '已作废'}
          </Pill>
        }
        sub={
          <>
            {s.outAccountName ? `${s.outAccountName} → ` : ''}
            {s.bankAccountName ?? '—'} · <UserName value={s.createBy} /> ·{' '}
            {formatDateTime(s.createTime).slice(0, 16)} 创建
          </>
        }
        // 入账人民币放页头 SummaryInline 作视觉重心（UI-139 第 6 批 C14）
        extra={
          <>
            <SummaryInline
              items={[
                {
                  label: '入账人民币',
                  value: s.amountCny,
                  currency: 'CNY',
                  sub: `结汇 ${formatAmount(s.amount, cur)}`,
                },
              ]}
              style={{ marginRight: 12 }}
            />
            {valid && !!access['finance:fx:settle'] && (
              <MoreActions
                items={[
                  {
                    key: 'void',
                    label: '作废',
                    icon: <CircleX size={16} />,
                    danger: true,
                    disabledReason: blocked || undefined,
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
            <RelatedDocsCard docs={relatedRows(s.related)} />
            <DocLogCard logs={s.logs} />
          </>
        }
      >
        {info}
        {wideSections}
      </DocColumns>
      <ReasonModal
        open={voiding}
        title={`作废 ${s.settleNo}`}
        description="撤回它的全部分摊，相关到账回到未结汇或部分结汇，订单收入不变；汇兑差异单和它计入的汇兑损益一起作废。金额录错请作废后重新登记。"
        placeholder="如：入账金额填错"
        okText="作废"
        danger
        onCancel={() => setVoiding(false)}
        onOk={async (why) => {
          try {
            await fxApi.voidSettlement(s.id, why);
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

export default FxSettlementDetail;
