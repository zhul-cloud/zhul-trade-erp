import { history, useAccess, useParams } from '@umijs/max';
import { Button, Skeleton } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  RelatedDocsCard,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import SourceNos, { hasSourceNo } from '@/components/DocFields/SourceNos';
import { DocFilesCard } from '@/components/DocFiles';
import Formula from '@/components/Formula';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { UserName } from '@/components/UserName';
import { Card } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { DOC_PATHS, relatedRows } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime, formatRate } from '@/utils/format';
import {
  DueTag,
  InstallmentTable,
  PayeeTypePill,
  PaymentLineTable,
  PayStatusPill,
  RefundModal,
  RegisterPaymentDrawer,
} from './components';
import { PAY_STATUS, type Payable, payableApi, sourcePath } from './service';

/** 应付单详情（change finance-ap-fx-docs）：金额由来源单据与付款决定，只改备注与附件 */
const PayableDetail: React.FC = () => {
  const id = Number(useParams<{ id: string }>().id);
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const [p, setP] = useState<Payable>();
  const [error, setError] = useState<string>();
  const [paying, setPaying] = useState(false);
  const [refunding, setRefunding] = useState(false);
  usePageTitle(p ? `应付单 ${p.payableNo}` : undefined, p?.payableNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setP(await payableApi.detail(id));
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

  const c = p.currencyCode;
  const canRegister = !!access['finance:payment:register'];
  const open =
    p.status === PAY_STATUS.UNPAID || p.status === PAY_STATUS.PARTIAL;
  // 来源单号只在页头说明行和关联单据卡出现，基本信息不再重复（UI-139 C14）
  const source = (
    <SourceNos mode="inline" refs={[{ no: p.sourceNo, href: sourcePath(p) }]} />
  );
  const voidedCount = p.payments.filter((l) => l.voided).length;

  const main = (
    <>
      <InfoGrid
        items={[
          {
            label: '收款方',
            value: (
              // 名称长时标签换到下一行，不被挤成「供…」（UI-139 第 7 批实测）
              <span
                style={{
                  display: 'inline-flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>{p.payeeName || '—'}</span>
                <PayeeTypePill type={p.payeeType} />
              </span>
            ),
          },
          {
            label: '付款条件',
            value: p.paymentTerms,
            hidden: !p.paymentTerms,
          },
          {
            // 人民币单据汇率恒为 1，不写（UI-139 第 7 批）
            label: '币种 · 汇率',
            value: `${c} · ${formatRate(p.exchangeRate)}`,
            hidden: c === 'CNY',
          },
          // 金额按算式排（公共算式组件，UI-139 第 7 批 C1），数都取后端字段、不在前端重算：
          // 有供应商欠款时 已付 − 应付 = 欠款（后端欠款 = 已付 − 应付）；否则 应付 − 已付 = 未付（后端未付 = 应付 − 已付，不小于 0）。
          // 已关闭且没有欠款的单子剩下的不再付，等号不成立，只列应付和已付
          ...(p.creditAmount > 0
            ? [
                {
                  label: '金额',
                  full: true,
                  value: (
                    <Formula
                      items={[
                        { label: '已付', value: p.paidAmount, currency: c },
                        {
                          op: '-',
                          label: '应付',
                          value: p.amount,
                          currency: c,
                        },
                        {
                          op: '=',
                          label: '供应商欠款',
                          value: p.creditAmount,
                          currency: c,
                          color: palette.orange,
                        },
                      ]}
                    />
                  ),
                },
              ]
            : p.status !== PAY_STATUS.CLOSED
              ? [
                  {
                    label: '金额',
                    full: true,
                    value: (
                      <Formula
                        items={[
                          { label: '应付', value: p.amount, currency: c },
                          {
                            op: '-',
                            label: '已付',
                            value: p.paidAmount,
                            currency: c,
                          },
                          {
                            op: '=',
                            label: '未付',
                            value: p.unpaidAmount,
                            currency: c,
                            color:
                              p.unpaidAmount > 0 ? palette.orange : undefined,
                          },
                        ]}
                      />
                    ),
                  },
                ]
              : [
                  { label: '应付', value: formatAmount(p.amount, c) },
                  { label: '已付', value: formatAmount(p.paidAmount, c) },
                ]),
          {
            label: '已付人民币',
            value: formatAmount(p.paidCny, 'CNY'),
            hidden: c === 'CNY',
          },
          {
            label: '汇兑差异',
            value: formatAmount(p.exchangeDiff ?? 0, 'CNY'),
            hidden: c === 'CNY' || !p.exchangeDiff,
          },
          {
            label: '历史迁移',
            value: '迁移前已线下付清，视为已付',
            hidden: !p.settledByMigration,
          },
        ]}
      />
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle
          extra={
            open && (
              <span style={{ fontSize: 13, color: palette.sub }}>
                下一期{' '}
                <DueTag
                  date={p.nextDueDate}
                  state={p.dueState}
                  days={p.dueDays}
                />
              </span>
            )
          }
        >
          付款计划
        </SectionTitle>
        <InstallmentTable payable={p} />
      </Card>
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <SectionTitle
          extra={
            voidedCount > 0 && (
              <span style={{ fontSize: 13, color: palette.mute }}>
                含 {voidedCount} 笔已作废
              </span>
            )
          }
        >
          付款记录
        </SectionTitle>
        <PaymentLineTable payable={p} showVoided />
      </Card>
      <DocFilesCard
        ownerType="PAYABLE"
        files={p.files ?? []}
        remark={p.remark}
        editable={!!p.editable}
        onAttach={(ids) => payableApi.attach(p.id, ids)}
        onRemove={(fid) => payableApi.removeAttachment(p.id, fid)}
        onRemark={(text) => payableApi.remark(p.id, text)}
        onChanged={load}
      />
    </>
  );

  return (
    <div>
      <PageHeader
        title={p.payableNo}
        tags={<PayStatusPill status={p.status} />}
        sub={
          <>
            {p.payeeName || '—'} ·{' '}
            {hasSourceNo([{ no: p.sourceNo }]) && <>{source} · </>}
            <UserName value={p.createBy} /> ·{' '}
            {formatDateTime(p.createTime).slice(0, 16)} 创建
          </>
        }
        extra={
          open && p.paySheetId
            ? // 工资要对应到人，只在工资表里发放（openspec payroll）；没有工资权限的人只看得到金额
              access.financePayroll && (
                <Button
                  type="primary"
                  onClick={() =>
                    history.push(DOC_PATHS.payroll(p.paySheetId as number))
                  }
                >
                  去工资表发放
                </Button>
              )
            : canRegister && (
                <>
                  {p.creditAmount > 0 && (
                    <Button
                      type="text"
                      style={{ color: palette.link }}
                      onClick={() => setRefunding(true)}
                    >
                      退款
                    </Button>
                  )}
                  {open && (
                    <Button type="primary" onClick={() => setPaying(true)}>
                      付款
                    </Button>
                  )}
                </>
              )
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
        {main}
      </DocColumns>
      <RegisterPaymentDrawer
        open={paying}
        anchorId={p.id}
        onClose={() => setPaying(false)}
        onDone={load}
      />
      <RefundModal
        payable={refunding ? p : undefined}
        onClose={() => setRefunding(false)}
        onDone={load}
      />
    </div>
  );
};

export default PayableDetail;
