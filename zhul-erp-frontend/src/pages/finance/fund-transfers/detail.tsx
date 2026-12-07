import { history, Link, useAccess, useParams } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, Skeleton, Table } from 'antd';
import { CircleX } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  DocColumns,
  DocLogCard,
  InfoGrid,
  SectionTitle,
} from '@/components/DocFields/DocPage';
import { DocFilesCard } from '@/components/DocFiles';
import { classifyError } from '@/components/EmptyState';
import { MoreActions, PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { UserName } from '@/components/UserName';
import { ledgerPath } from '@/pages/finance/fund-balances';
import {
  type FundTransfer,
  fundApi,
} from '@/pages/finance/fund-balances/service';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { ReasonModal } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount, formatDateTime } from '@/utils/format';
import { tableScrollX } from '@/utils/tableScroll';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

interface Line {
  key: string;
  direction: string;
  accountId: number;
  accountName: string;
  amount: number;
}

/** 转账单详情（单据页统一规范）：表头 + 明细（转出、转入两行），有效时只改备注与附件，录错作废重登 */
const FundTransferDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const id = Number(useParams<{ id: string }>().id);
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [t, setT] = useState<FundTransfer>();
  const [error, setError] = useState<string>();
  const [voiding, setVoiding] = useState(false);
  const missing =
    !t && error && classifyError(error) !== 'error'
      ? '转账单（打不开）'
      : undefined;
  usePageTitle(
    t ? `转账单 ${t.transferNo}` : missing,
    t?.transferNo ?? missing,
  );

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setT(await fundApi.transfer(id));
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
        action={
          <Button onClick={() => history.push('/finance/fund-transfers')}>
            去转账管理
          </Button>
        }
      />
    );
  if (!t) return <Skeleton active paragraph={{ rows: 12 }} />;

  const valid = t.status === 1;
  const cur = t.currencyCode;
  const lines: Line[] = [
    {
      key: 'out',
      direction: '转出',
      accountId: t.outAccountId,
      accountName: t.outAccountName,
      amount: -t.amount,
    },
    {
      key: 'in',
      direction: '转入',
      accountId: t.inAccountId,
      accountName: t.inAccountName,
      amount: t.amount,
    },
  ];
  const columns: TableColumnsType<Line> = [
    { title: '#', key: 'i', width: 48, render: (_, __, i) => i + 1 },
    {
      title: '方向',
      dataIndex: 'direction',
      width: 90,
      render: (v: string) => (
        <Pill tone={v === '转出' ? 'orange' : 'green'}>{v}</Pill>
      ),
    },
    {
      title: '账户',
      key: 'account',
      width: 260,
      render: (_, l) =>
        access.financeFundBalances ? (
          <Link className="zhul-link" to={ledgerPath(l.accountId, cur)}>
            {l.accountName}
          </Link>
        ) : (
          l.accountName
        ),
    },
    {
      title: `金额（${cur}）`,
      dataIndex: 'amount',
      width: 160,
      align: 'right',
      render: (v: number) => (
        <b style={{ ...num, color: v < 0 ? palette.red : palette.green }}>
          {v > 0 ? '+' : ''}
          {formatAmount(v, cur).replace(`${cur} `, '')}
        </b>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t.transferNo}
        tags={
          <Pill tone={valid ? 'green' : 'mute'}>
            {valid ? '有效' : '已作废'}
          </Pill>
        }
        sub={
          <>
            {t.outAccountName} → {t.inAccountName} ·{' '}
            <UserName value={t.createBy} /> ·{' '}
            {formatDateTime(t.createTime).slice(0, 16)} 创建
          </>
        }
        extra={
          valid &&
          !!access['finance:fund:transfer'] && (
            <MoreActions
              items={[
                {
                  key: 'void',
                  label: '作废',
                  icon: <CircleX size={16} />,
                  danger: true,
                },
              ]}
              onClick={() => setVoiding(true)}
            />
          )
        }
      />
      <DocColumns side={<DocLogCard logs={t.logs} />}>
        <InfoGrid
          items={[
            { label: '转账日期', value: t.transferDate },
            { label: '币种', value: cur },
            { label: '金额', value: <b>{formatAmount(t.amount, cur)}</b> },
            { label: '转出账户', value: t.outAccountName },
            { label: '转入账户', value: t.inAccountName },
            {
              label: '作废',
              value: t.voidReason ?? '',
              hidden: valid,
            },
          ]}
        />
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <SectionTitle>{valid ? '明细' : '明细（作废前）'}</SectionTitle>
          <Table<Line>
            rowKey="key"
            size="middle"
            pagination={false}
            columns={columns}
            dataSource={lines}
            scroll={{ x: tableScrollX(columns) }}
          />
        </Card>
        <DocFilesCard
          ownerType="FUND_TRANSFER"
          files={t.files ?? []}
          remark={t.remark}
          editable={!!t.editable}
          onAttach={(ids) => fundApi.transferAttach(t.id, ids)}
          onRemove={(fid) => fundApi.transferRemoveAttachment(t.id, fid)}
          onRemark={(text) => fundApi.transferRemark(t.id, text)}
          onChanged={load}
        />
      </DocColumns>
      <ReasonModal
        open={voiding}
        title={`作废 ${t.transferNo}`}
        description="冲销转出、转入两条流水，两个账户的余额回到转账前。金额或账户录错请作废后重新登记。"
        placeholder="如：转入账户选错"
        okText="作废"
        danger
        onCancel={() => setVoiding(false)}
        onOk={async (why) => {
          try {
            await fundApi.voidTransfer(t.id, why);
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

export default FundTransferDetail;
