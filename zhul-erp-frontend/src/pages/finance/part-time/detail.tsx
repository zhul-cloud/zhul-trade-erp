import { useAccess, useParams } from '@umijs/max';
import { App, Skeleton, Table } from 'antd';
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
import { tableEmpty } from '@/components/EmptyState';
import { MoreActions, PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { UserName } from '@/components/UserName';
import { Card, Pill, useWide } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { ReasonModal, relatedRows } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { pieceColumns } from './components';
import { type PtPiece, type PtSettlement, ptApi } from './service';

/** 兼职结算单详情（原型 J5、J6）：主栏基本信息 → 计件明细 → 附件与备注；侧栏关联单据、操作日志 */
const PartTimeSettlementDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const wide = useWide();
  const [s, setS] = useState<PtSettlement>();
  const [error, setError] = useState<string>();
  const [voiding, setVoiding] = useState(false);
  usePageTitle(s ? `兼职结算单 ${s.settleNo}` : undefined, s?.settleNo);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setS(await ptApi.detail(id));
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!s) return <Skeleton active paragraph={{ rows: 12 }} />;

  const valid = s.status === 1;
  const canSettle = !!access['finance:part-time:settle'];
  const pieces = s.pieces ?? [];
  const cols = pieceColumns(palette.mute);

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
            {s.userName} · 来源单号 — · <UserName value={s.createBy} /> ·{' '}
            {formatDateTime(s.createTime).slice(0, 16)} 创建
          </>
        }
        extra={
          valid &&
          canSettle && (
            <MoreActions
              items={[
                {
                  key: 'void',
                  label: '作废',
                  icon: <CircleX size={16} />,
                  danger: true,
                  disabledReason: s.paymentId
                    ? `请先在付款单里作废这笔私对私付款（${s.paymentNo}）`
                    : undefined,
                },
              ]}
              onClick={() => setVoiding(true)}
            />
          )
        }
      />
      <DocColumns
        wide={wide}
        side={
          <>
            <RelatedDocsCard docs={relatedRows(s.related)} />
            <DocLogCard logs={s.logs} />
          </>
        }
      >
        <InfoGrid
          items={[
            { label: '结算期间', value: `${s.periodFrom} ～ ${s.periodTo}` },
            {
              label: '件数 · 金额',
              value: (
                <b>
                  {s.pieceCount} 件 · {formatAmount(s.amount, 'CNY')}
                </b>
              ),
            },
            { label: '付款日期', value: s.payDate },
            { label: '我方付款账户', value: s.bankAccountName },
            {
              label: '对方收款账户',
              value: [
                s.payeeChannelName,
                s.payeeAccountName,
                s.payeeAccountNoMasked,
              ]
                .filter(Boolean)
                .join(' · '),
            },
            { label: '费用', value: '人员工资 · 公共' },
            { label: '作废原因', value: s.voidReason, hidden: valid },
          ]}
        />
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle
            extra={
              <span style={{ color: palette.mute, fontSize: 13 }}>
                {pieces.length} 件
              </span>
            }
          >
            {valid ? '计件明细' : '计件明细（作废前）'}
          </SectionTitle>
          <Table<PtPiece>
            rowKey="id"
            size="middle"
            columns={cols}
            dataSource={pieces}
            pagination={
              pieces.length > 20 ? { pageSize: 20, size: 'small' } : false
            }
            locale={{ emptyText: tableEmpty('没有计件', false, true) }}
          />
        </Card>
        <DocFilesCard
          ownerType="PART_TIME"
          files={s.attachments ?? []}
          remark={s.remark}
          editable={valid && canSettle}
          onAttach={(ids) => ptApi.attach(s.id, ids)}
          onRemove={(fid) => ptApi.removeAttachment(s.id, fid)}
          onRemark={(text) => ptApi.remark(s.id, text)}
          onChanged={load}
        />
      </DocColumns>
      <ReasonModal
        open={voiding}
        title={`作废 ${s.settleNo}`}
        description="生成的费用单随之作废，这些计件回到待结算。"
        placeholder="如：金额算错"
        okText="作废"
        danger
        onCancel={() => setVoiding(false)}
        onOk={async (why) => {
          try {
            await ptApi.voidSettlement(s.id, why);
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

export default PartTimeSettlementDetail;
