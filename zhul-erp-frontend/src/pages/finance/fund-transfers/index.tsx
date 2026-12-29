import { history, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Button, Checkbox, DatePicker, Input, Select, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import { ArrowLeftRight } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { CopyText } from '@/components/CopyText';
import { listEmpty } from '@/components/EmptyState';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { dateColumn } from '@/components/TableColumns';
import { auditColumns } from '@/components/UserName';
import { TransferModal } from '@/pages/finance/fund-balances/dialogs';
import {
  type FundTransfer,
  fundApi,
} from '@/pages/finance/fund-balances/service';
import { Pill } from '@/pages/inquiry/shared/components';
import { CURRENCIES } from '@/pages/quotation/components';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { recentRange } from '@/utils/dateRange';
import { formatAmount } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };

interface Filters {
  keyword?: string;
  accountId?: number;
  currency?: string;
  range: [Dayjs, Dayjs] | null;
  includeVoid: boolean;
}
const initial = (): Filters => ({ range: recentRange(), includeVoid: false });

/** 转账管理（openspec fund-accounts D9）：同币种账户之间的调拨，内部单据，类型代码 ZZ */
const FundTransfersPage: React.FC = () => {
  const { palette } = useAppTheme();
  const access = useAccess() as Record<string, boolean>;
  const canTransfer = !!access['finance:fund:transfer'];
  const [rows, setRows] = useState<FundTransfer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [filters, setFilters] = useState<Filters>(initial);
  const [draft, setDraft] = useState<Filters>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [creating, setCreating] = useState(false);
  // 还没设起算日时不能登记转账（起算日前的转账不记流水）；读不到设置（没有权限）时照常显示，由后端拦
  const [noStartDate, setNoStartDate] = useState(false);
  useEffect(() => {
    fundApi
      .settings()
      .then((s) => setNoStartDate(!s.startDate))
      .catch(() => setNoStartDate(false));
  }, []);

  useEffect(() => {
    bankOptionsApi
      .options()
      .then(setAccounts)
      .catch(() => setAccounts([]));
  }, []);

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await fundApi.transfers({
        page,
        pageSize,
        keyword: filters.keyword?.trim() || undefined,
        accountId: filters.accountId,
        currencyCode: filters.currency,
        dateFrom: filters.range?.[0].format('YYYY-MM-DD'),
        dateTo: filters.range?.[1].format('YYYY-MM-DD'),
        includeVoid: filters.includeVoid || undefined,
      });
      if (!current()) return;
      setRows(res.records);
      setTotal(res.total);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [page, pageSize, filters, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  const open = (id: number) => history.push(`/finance/fund-transfers/${id}`);

  const columns: TableColumnsType<FundTransfer> = [
    {
      title: '转账单号',
      dataIndex: 'transferNo',
      width: 160,
      fixed: 'left',
      render: (v: string, r) => (
        <CopyText text={v}>
          <button
            type="button"
            className="zhul-link"
            onClick={() => open(r.id)}
            style={{
              textDecoration: r.status === 2 ? 'line-through' : undefined,
            }}
          >
            {v}
          </button>
        </CopyText>
      ),
    },
    dateColumn({ title: '日期', dataIndex: 'transferDate' }),
    {
      title: '转出账户',
      dataIndex: 'outAccountName',
      width: 200,
      ellipsis: true,
    },
    {
      title: '转入账户',
      dataIndex: 'inAccountName',
      width: 200,
      ellipsis: true,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 150,
      align: 'right',
      render: (v: number, r) => (
        <b style={num}>{formatAmount(v, r.currencyCode)}</b>
      ),
    },
    {
      title: '说明',
      dataIndex: 'remark',
      width: 200,
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (v: number, r) =>
        v === 2 ? (
          <div>
            <Pill tone="mute">已作废</Pill>
            <div style={{ fontSize: 12, color: palette.mute }}>
              {r.voidReason}
            </div>
          </div>
        ) : (
          <Pill tone="green">有效</Pill>
        ),
    },
    ...auditColumns<FundTransfer>(),
  ];
  const columnsSet = useColumnSettings('finance-fund-transfers', columns, {
    hidden: ['说明'],
  });

  return (
    <div>
      <PageHeader
        help="同币种账户之间的调拨，如公司户转到个人卡。换汇请登记结汇单；银行收的转账手续费用费用单「账户扣款」登记"
        extra={
          canTransfer &&
          !noStartDate && (
            <Button
              type="primary"
              icon={<ArrowLeftRight size="1em" />}
              onClick={() => setCreating(true)}
            >
              登记转账
            </Button>
          )
        }
      />
      <FilterCard
        instant
        onSearch={() => {
          setFilters(draft);
          setPage(1);
        }}
        onReset={() => {
          const d = initial();
          setDraft(d);
          setFilters(d);
          setPage(1);
        }}
        moreCount={[draft.includeVoid || undefined].filter(Boolean).length}
        more={
          <FilterField label="已作废">
            <Checkbox
              checked={draft.includeVoid}
              onChange={(e) =>
                setDraft({ ...draft, includeVoid: e.target.checked })
              }
            >
              一并显示
            </Checkbox>
          </FilterField>
        }
      >
        <FilterField label="关键词">
          <Input
            allowClear
            placeholder="转账单号、说明"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            aria-label="关键词"
          />
        </FilterField>
        <FilterField label="日期" span={2}>
          <DatePicker.RangePicker
            style={{ width: '100%' }}
            aria-label="日期"
            value={draft.range}
            onChange={(v) =>
              setDraft({
                ...draft,
                range: v?.[0] && v[1] ? [v[0], v[1]] : null,
              })
            }
          />
        </FilterField>
        <FilterField label="账户">
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="全部"
            aria-label="账户"
            value={draft.accountId}
            onChange={(v) => setDraft({ ...draft, accountId: v })}
            options={accounts.map((a) => ({
              value: a.id,
              label: a.label ?? a.bankName,
            }))}
          />
        </FilterField>
        <FilterField label="币种">
          <Select
            allowClear
            placeholder="全部"
            aria-label="币种"
            value={draft.currency}
            onChange={(v) => setDraft({ ...draft, currency: v })}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        settings={columnsSet.settings}
        count={error ? undefined : total}
        unit="张"
        loading={loading}
      >
        <Table<FundTransfer>
          rowKey="id"
          loading={loading}
          columns={columnsSet.columns}
          dataSource={rows}
          locale={{
            emptyText: listEmpty({
              loading,
              error,
              onRetry: load,
              filtered: true,
              noun: '转账单',
            }),
          }}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          pagination={{
            ...PAGER_STYLE,
            current: page,
            pageSize,
            total,
            onChange: (p, s) => {
              setPage(p);
              setPageSize(s);
            },
          }}
        />
      </MainCard>
      <TransferModal
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(t) => {
          setCreating(false);
          open(t.id);
        }}
      />
    </div>
  );
};

export default FundTransfersPage;
