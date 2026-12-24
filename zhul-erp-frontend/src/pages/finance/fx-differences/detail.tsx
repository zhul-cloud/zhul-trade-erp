import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Alert, Button, Skeleton, Table } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import { classifyError } from '@/components/EmptyState';
import Formula from '@/components/Formula';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Card } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { DOC_PATHS, relatedRows } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { unitName, useBusinessUnits } from '@/utils/businessUnit';
import {
  formatAmount,
  formatDateTime,
  formatMoney,
  formatRate,
} from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';
import { ReceiptWho } from '../fx-settlements/components';
import { differenceApi, type FxDifference } from '../fx-settlements/service';
import {
  ConfirmDifferenceModal,
  DIFF_CONFIRMED,
  DIFF_PENDING,
  DIFF_VOID,
  DiffStatusPill,
  deviationText,
  deviationTitle,
  GainText,
  useGainFormula,
} from './parts';

type Item = NonNullable<FxDifference['items']>[number];

const LIST = '/finance/fx-settlements?tab=differences';

/** 汇兑差异单详情（spec finance/fx-difference，原型 H2）：由结汇单生成，只能确认、改备注与附件 */
const FxDifferenceDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const formula = useGainFormula();
  const id = Number(useParams<{ id: string }>().id);
  const access = useAccess() as Record<string, boolean>;
  const [bu] = useBusinessUnits();
  const [d, setD] = useState<FxDifference>();
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const missing =
    !d && error && classifyError(error) !== 'error'
      ? '汇兑差异单（打不开）'
      : undefined;
  usePageTitle(
    d ? `汇兑差异单 ${d.differenceNo}` : missing,
    d?.differenceNo ?? missing,
  );

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setD(await differenceApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  if (error)
    return (
      <ErrorHint
        page
        message={error}
        onRetry={load}
        action={<Button onClick={() => history.push(LIST)}>去结汇管理</Button>}
      />
    );
  if (!d) return <Skeleton active paragraph={{ rows: 12 }} />;

  const cur = d.currencyCode;
  const items = d.items ?? [];
  const hasFee = Number(d.feeCny) > 0;
  const hasLegacy = items.some((i) => i.legacy);

  const columns: TableColumnsType<Item> = [
    {
      title: '收款单号',
      key: 'no',
      width: 138,
      render: (_, i) =>
        i.receipt?.receiptNo ? (
          <Link
            className="zhul-link zhul-link-doc"
            to={DOC_PATHS.receiptDoc(i.receipt.id)}
          >
            {i.receipt.receiptNo}
          </Link>
        ) : (
          '—'
        ),
    },
    {
      title: '来源单号 · 客户',
      key: 'who',
      width: 158,
      render: (_, i) => (i.receipt ? <ReceiptWho r={i.receipt} /> : '—'),
    },
    {
      title: `分摊 ${cur} · 汇率`,
      dataIndex: 'amount',
      width: 120,
      align: 'right',
      render: (v: number, i) => (
        <div className="num">
          {formatMoney(v)}
          <div style={{ fontSize: 12, color: palette.mute }}>
            {i.legacy ? '旧口径' : formatRate(i.bookRate)}
          </div>
        </div>
      ),
    },
    {
      title: '实际 · 账面 CNY',
      dataIndex: 'actualCny',
      width: 118,
      align: 'right',
      render: (v: number, i) => (
        <div className="num">
          {formatMoney(v)}
          <div style={{ fontSize: 12, color: palette.mute }}>
            {formatMoney(i.bookCny)}
          </div>
        </div>
      ),
    },
    {
      title: '差额',
      dataIndex: 'diffCny',
      width: 90,
      align: 'right',
      render: (v: number) => <GainText value={v} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title={d.differenceNo}
        tags={<DiffStatusPill status={d.status} />}
        sub={
          <>
            <SourceNos
              mode="inline"
              refs={[
                {
                  no: d.settleNo,
                  href: DOC_PATHS.fxSettlement(d.settlementId),
                },
              ]}
            />
            {bu.enabled && ` · ${unitName(bu, d.businessUnitId)}`} · 结汇日期{' '}
            {d.differenceDate} · {formatDateTime(d.createTime).slice(0, 16)}{' '}
            生成
          </>
        }
        extra={
          d.status === DIFF_PENDING &&
          !!access['finance:fx:confirm'] && (
            <Button type="primary" onClick={() => setConfirming(true)}>
              确认
            </Button>
          )
        }
      />
      {d.status === DIFF_PENDING && d.overLimit && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`${deviationTitle(d.deviation)}，先核对银行水单`}
          description={`本次 ${formatRate(d.settleRate)}，账面平均 ${formatRate(d.bookRate)}。结汇单录错时，请作废结汇单重新登记，这张差异单会一起作废。`}
        />
      )}
      <DocColumns
        side={
          <>
            <RelatedDocsCard docs={relatedRows(d.related)} />
            <DocLogCard logs={d.logs} />
          </>
        }
      >
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle>差异金额</SectionTitle>
          <Formula
            variant="tiles"
            items={formula(d)}
            refs={[
              {
                label: '汇率差额',
                value: d.rateDiffCny,
                currency: 'CNY',
                signed: true,
                color: profitOf(d.rateDiffCny),
              },
              ...(hasFee
                ? [
                    {
                      label: '结汇手续费',
                      value: -Number(d.feeCny),
                      currency: 'CNY',
                      signed: true,
                    },
                  ]
                : []),
              { label: '结汇金额', value: d.amount, currency: cur },
              { label: '结汇汇率', value: formatRate(d.settleRate) },
              { label: '账面平均汇率', value: formatRate(d.bookRate) },
              { label: '偏离', value: deviationText(d.deviation) },
            ]}
          />
        </Card>
        {d.status !== DIFF_PENDING && (
          <InfoGrid
            items={[
              {
                label: '确认人',
                value: `${d.confirmedByName ?? ''} ${formatDateTime(d.confirmedAt).slice(0, 16)}`,
                hidden: !d.confirmedAt,
              },
              {
                label: d.overLimit ? '偏离原因' : '确认说明',
                value: d.confirmNote,
                hidden: !d.confirmNote,
              },
              {
                label: '作废原因',
                value: d.voidReason,
                hidden: d.status !== DIFF_VOID,
              },
            ]}
          />
        )}
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle
            extra={
              <b className="num">
                合计 {formatAmount(d.amount, cur)} · 差额 CNY{' '}
                <GainText value={d.gainCny} bold />
              </b>
            }
          >
            收款单明细 {items.length} 笔
          </SectionTitle>
          <Table<Item>
            rowKey={(i) => i.receipt?.id ?? 0}
            size="middle"
            pagination={false}
            columns={columns}
            dataSource={items}
            scroll={{ x: tableScrollX(columns) }}
          />
          <div style={{ marginTop: 12, fontSize: 13, color: palette.sub }}>
            {d.status === DIFF_CONFIRMED
              ? `已计入 ${d.differenceDate.slice(0, 7)} 的汇兑损益，不影响订单的收入、成本和毛利。`
              : '这些差额不影响订单的收入、成本和毛利。'}
            {hasLegacy &&
              '「旧口径」的收款在启用前已按结汇汇率计入订单，账面按实际人民币计。'}
          </div>
        </Card>
        <DocFilesCard
          ownerType="FX_DIFFERENCE"
          files={d.files ?? []}
          remark={d.remark}
          editable={!!d.editable}
          onAttach={(ids) => differenceApi.attach(d.id, ids)}
          onRemove={(fid) => differenceApi.removeAttachment(d.id, fid)}
          onRemark={(text) => differenceApi.remark(d.id, text)}
          onChanged={load}
        />
      </DocColumns>
      <ConfirmDifferenceModal
        data={confirming ? d : undefined}
        onClose={() => setConfirming(false)}
        onDone={load}
      />
    </div>
  );
};

export default FxDifferenceDetail;
