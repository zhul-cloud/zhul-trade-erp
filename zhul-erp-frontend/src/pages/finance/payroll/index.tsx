import { history, Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, DatePicker, Select, Table } from 'antd';
import type { Dayjs } from 'dayjs';
import { Plus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import {
  FilterCard,
  FilterField,
  MainCard,
  PageHeader,
  ViewTabs,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { unitFilterOptions, useBusinessUnits } from '@/utils/businessUnit';
import { useLatestRequest } from '@/utils/liveRequests';
import { PAGER_STYLE, usePageSize } from '@/utils/pageSize';
import { tableScrollX } from '@/utils/tableScroll';
import { EmployeesTab } from './EmployeesTab';
import { CreateModal } from './modals';
import { RulesTab } from './RulesTab';
import { type PaySheet, payrollApi, SHEET_STATUS } from './service';
import { num, plain, SHEET_META, SheetStatusPill } from './shared';

interface Filters {
  range: [Dayjs, Dayjs] | null;
  unit?: number;
  status?: number;
}
const EMPTY: Filters = { range: null };

/** 财务管理 → 工资管理（openspec payroll，原型 G1–G11）：工资表、薪资档案、职级与提成 */
const Payroll: React.FC = () => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = !!access['finance:payroll:edit'];
  const canSettle = !!access['finance:payroll:settle'];
  const canPay = canSettle && !!access['finance:payment:register'];
  const [units] = useBusinessUnits();
  const [tab, setTab] = useState('sheets');
  const [creating, setCreating] = useState<'sheet' | 'employee'>();

  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [query, setQuery] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize(20);
  const [rows, setRows] = useState<PaySheet[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<StatusCounts>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const r = await payrollApi.page({
        monthFrom: query.range?.[0].format('YYYY-MM'),
        monthTo: query.range?.[1].format('YYYY-MM'),
        unit: query.unit,
        status: query.status,
        page,
        pageSize,
      });
      if (!current()) return;
      setRows(r.records);
      setTotal(r.total);
      setCounts(r.statusCounts);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setTotal(0);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [query, page, pageSize, latest]);
  useEffect(() => {
    if (tab === 'sheets') load();
  }, [tab, load]);
  useOnReactivate(() => {
    if (tab === 'sheets') load();
  });
  const search = (f: Filters) => {
    setQuery(f);
    setPage(1);
  };

  const money =
    (strong = false) =>
    (v: number, r: PaySheet) => (
      <span
        style={{
          ...num,
          fontWeight: strong ? 600 : undefined,
          color: r.status === SHEET_STATUS.VOIDED ? palette.faint : undefined,
        }}
      >
        {plain(v)}
      </span>
    );
  const columns: TableColumnsType<PaySheet> = [
    {
      title: '月份 · 单号',
      key: 'no',
      width: 150,
      fixed: 'left',
      render: (_, r) => (
        <div>
          <Link
            className="zhul-link zhul-link-doc"
            to={`/finance/payroll/${r.id}`}
          >
            {r.payMonth} 工资
          </Link>
          <div style={{ ...num, fontSize: 12, color: palette.mute }}>
            {r.sheetNo}
          </div>
        </div>
      ),
    },
    { title: '事业部', dataIndex: 'businessUnitName', width: 160 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 92,
      render: (v: number) => <SheetStatusPill status={v} />,
    },
    {
      title: '人数',
      dataIndex: 'headcount',
      width: 72,
      align: 'right',
      render: (v: number) => <span style={num}>{v}</span>,
    },
    {
      title: '应发 CNY',
      dataIndex: 'grossTotal',
      width: 112,
      align: 'right',
      render: money(),
    },
    {
      title: '应扣 CNY',
      dataIndex: 'deductTotal',
      width: 110,
      align: 'right',
      render: money(),
    },
    {
      title: '实发 CNY',
      dataIndex: 'netTotal',
      width: 112,
      align: 'right',
      render: money(true),
    },
    {
      title: '已发放 CNY',
      dataIndex: 'paidTotal',
      width: 112,
      align: 'right',
      render: money(),
    },
    ...auditColumns<PaySheet>(),
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(0, '确认工资'),
      fixed: 'right',
      ...actionsColumnHidden(canSettle),
      render: (_, r) => {
        // 确认、发放都要先看过逐人明细，这里进详情再操作
        const label =
          r.status === SHEET_STATUS.DRAFT
            ? '确认工资'
            : canPay &&
                (r.status === SHEET_STATUS.SETTLED ||
                  r.status === SHEET_STATUS.PARTIAL)
              ? '发放'
              : undefined;
        return (
          <RowActions
            primarySlot="确认工资"
            primary={
              label && {
                key: 'go',
                label,
                onClick: () => history.push(`/finance/payroll/${r.id}`),
              }
            }
          />
        );
      },
    },
  ];
  const columnsSet = useColumnSettings('finance-payroll', columns);

  return (
    <div>
      <PageHeader
        extra={
          canEdit &&
          (tab === 'sheets' ? (
            <Button
              type="primary"
              icon={<Plus size={16} />}
              onClick={() => setCreating('sheet')}
            >
              新建工资表
            </Button>
          ) : tab === 'employees' ? (
            <Button
              type="primary"
              icon={<Plus size={16} />}
              onClick={() => setCreating('employee')}
            >
              新建员工
            </Button>
          ) : undefined)
        }
      />
      <ViewTabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'sheets',
            label: '工资表',
            children: (
              <>
                <FilterCard
                  instant
                  onSearch={() => search(draft)}
                  onReset={() => {
                    setDraft(EMPTY);
                    search(EMPTY);
                  }}
                >
                  <FilterField label="月份" span={2}>
                    <DatePicker.RangePicker
                      picker="month"
                      style={{ width: '100%' }}
                      aria-label="月份"
                      value={draft.range}
                      onChange={(v) =>
                        setDraft({
                          ...draft,
                          range: v?.[0] && v[1] ? [v[0], v[1]] : null,
                        })
                      }
                    />
                  </FilterField>
                  {units.enabled && (
                    <FilterField label="事业部">
                      <Select
                        allowClear
                        placeholder="全部"
                        aria-label="事业部"
                        value={draft.unit}
                        onChange={(v) => setDraft({ ...draft, unit: v })}
                        options={unitFilterOptions(units)}
                      />
                    </FilterField>
                  )}
                  <FilterField label="状态">
                    <StatusSelect<number>
                      value={draft.status}
                      onChange={(v) => setDraft({ ...draft, status: v })}
                      options={Object.entries(SHEET_META).map(([k, m]) => ({
                        value: Number(k),
                        label: m.label,
                        count: counts?.[k],
                      }))}
                    />
                  </FilterField>
                </FilterCard>
                <MainCard
                  count={error ? undefined : total}
                  unit="张"
                  loading={loading}
                  settings={columnsSet.settings}
                >
                  <Table<PaySheet>
                    rowKey="id"
                    loading={loading}
                    columns={columnsSet.columns}
                    dataSource={rows}
                    scroll={{ x: tableScrollX(columnsSet.columns) }}
                    locale={{
                      emptyText: listEmpty({
                        loading,
                        error,
                        onRetry: load,
                        filtered:
                          !!query.range ||
                          query.unit !== undefined ||
                          query.status !== undefined,
                        noun: '工资表',
                      }),
                    }}
                    pagination={{
                      ...PAGER_STYLE,
                      current: page,
                      pageSize,
                      total,
                      onChange: (p, size) => {
                        setPage(p);
                        setPageSize(size);
                      },
                    }}
                  />
                </MainCard>
              </>
            ),
          },
          {
            key: 'employees',
            label: '薪资档案',
            children: (
              <EmployeesTab
                units={units}
                canEdit={canEdit}
                creating={creating === 'employee'}
                onCreated={() => setCreating(undefined)}
              />
            ),
          },
          {
            key: 'rules',
            label: '职级与提成',
            children: <RulesTab canEdit={!!access['finance:payroll:rule']} />,
          },
        ]}
      />
      <CreateModal
        open={creating === 'sheet'}
        units={units}
        onClose={() => setCreating(undefined)}
        onDone={(s) => {
          setCreating(undefined);
          message.success(`已新建 ${s.sheetNo}，带出 ${s.headcount} 人`);
          history.push(`/finance/payroll/${s.id}`);
        }}
      />
    </div>
  );
};

export default Payroll;
