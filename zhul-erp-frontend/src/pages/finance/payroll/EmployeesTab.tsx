import type { TableColumnsType } from 'antd';
import { Select, Table } from 'antd';
import { Pencil } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useColumnSettings } from '@/components/ColumnSettings';
import { listEmpty } from '@/components/EmptyState';
import { KeywordInput, StatusSelect } from '@/components/FilterInputs';
import { FilterCard, FilterField, MainCard } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import {
  actionsColumnHidden,
  RowActions,
  rowActionsWidth,
} from '@/components/RowActions';
import { Pill } from '@/pages/inquiry/shared/components';
import { auditColumns } from '@/pages/purchase/components';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { type BusinessUnitInfo, unitFilterOptions } from '@/utils/businessUnit';
import { useLatestRequest } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import { EmployeeModal } from './EmployeeModal';
import {
  PAY_MODE,
  type PayEmployee,
  type PayGrade,
  type PayPosition,
  payrollApi,
} from './service';
import { CHANNELS, num, plain, TwoLine } from './shared';

interface Filters {
  keyword?: string;
  unit?: number;
  /** 1-在职、2-离职 */
  status?: number;
}
const INITIAL: Filters = { status: 1 };

/** 薪资档案（原型 G9）：一人一行，多个岗位逐行列出 */
export const EmployeesTab: React.FC<{
  units: BusinessUnitInfo;
  canEdit: boolean;
  creating: boolean;
  onCreated: () => void;
}> = ({ units, canEdit, creating, onCreated }) => {
  const { palette } = useAppTheme();
  const [draft, setDraft] = useState(INITIAL);
  const [query, setQuery] = useState(INITIAL);
  const [rows, setRows] = useState<PayEmployee[]>();
  const [grades, setGrades] = useState<PayGrade[]>([]);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<PayEmployee>();
  // 员工不多、一次取全：状态在页面里筛，下拉的数量按除状态外的条件数
  const shown = rows?.filter(
    (r) => !query.status || r.active === (query.status === 1),
  );
  const activeCount = rows?.filter((r) => r.active).length ?? 0;
  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setError(undefined);
    try {
      const [list, g] = await Promise.all([
        payrollApi.employees({
          keyword: query.keyword?.trim() || undefined,
          unit: query.unit,
        }),
        payrollApi.grades(),
      ]);
      if (!current()) return;
      setRows(list);
      setGrades(g);
    } catch (e) {
      if (!current()) return;
      setRows([]);
      setError(readBizError(e).message);
    }
  }, [query, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(() => {
    if (!editing && !creating) load();
  });
  /** 多个岗位时逐行对齐显示 */
  const each = (
    r: PayEmployee,
    f: (p: PayPosition) => React.ReactNode,
  ): React.ReactNode => (
    <div style={{ display: 'grid', gap: 4 }}>
      {r.positions.map((p) => (
        <div key={p.id}>{f(p)}</div>
      ))}
    </div>
  );
  const columns: TableColumnsType<PayEmployee> = [
    {
      title: '姓名 · 系统账号',
      key: 'name',
      width: 150,
      fixed: 'left',
      render: (_, r) => (
        <TwoLine strong main={r.name} sub={r.userName ?? '没有系统账号'} />
      ),
    },
    {
      title: '事业部 · 职级',
      key: 'unit',
      width: 240,
      render: (_, r) =>
        each(r, (p) => (
          <>
            {p.businessUnitName}{' '}
            <span style={{ color: palette.mute }}>
              · {p.gradeCode} {p.gradeName}
            </span>
          </>
        )),
    },
    {
      title: '全职 / 兼职',
      dataIndex: 'employmentType',
      width: 100,
      render: (v: number) => (v === 2 ? '兼职' : '全职'),
    },
    {
      title: '计薪方式',
      key: 'mode',
      width: 100,
      render: (_, r) =>
        each(r, (p) => (p.payMode === PAY_MODE.FIXED ? '固定总额' : '按职级')),
    },
    {
      title: '每月工资 CNY',
      key: 'wage',
      width: 130,
      align: 'right',
      render: (_, r) =>
        each(r, (p) => <span style={num}>{plain(p.monthlyWage)}</span>),
    },
    {
      title: '提成',
      key: 'commission',
      width: 80,
      render: (_, r) => each(r, (p) => (p.commissionEnabled ? '参与' : '—')),
    },
    {
      title: '收款账户',
      key: 'payee',
      width: 170,
      render: (_, r) => (
        <span style={num}>
          {CHANNELS[r.payeeChannel]} {r.payeeAccountMasked}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'active',
      width: 80,
      render: (v: boolean) => (
        <Pill tone={v ? 'green' : 'mute'}>{v ? '在职' : '离职'}</Pill>
      ),
    },
    ...auditColumns<PayEmployee>(),
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(1),
      fixed: 'right',
      ...actionsColumnHidden(canEdit),
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'edit',
              label: '修改',
              icon: <Pencil size={18} />,
              onClick: () => setEditing(r),
            },
          ]}
        />
      ),
    },
  ];
  const columnsSet = useColumnSettings('finance-payroll-employees', columns, {
    hidden: ['全职 / 兼职'],
  });
  const reset = () => {
    setDraft(INITIAL);
    setQuery(INITIAL);
  };
  return (
    <>
      <FilterCard instant onSearch={() => setQuery(draft)} onReset={reset}>
        <FilterField label="关键词" span={2}>
          <KeywordInput
            placeholder="搜索姓名"
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={() => setQuery(draft)}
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
            options={[
              { value: 1, label: '在职', count: activeCount },
              {
                value: 2,
                label: '离职',
                count: (rows?.length ?? 0) - activeCount,
              },
            ]}
          />
        </FilterField>
      </FilterCard>
      <MainCard
        count={error ? undefined : shown?.length}
        unit="人"
        loading={!rows}
        settings={columnsSet.settings}
      >
        <Table<PayEmployee>
          rowKey="id"
          loading={!rows}
          columns={columnsSet.columns}
          dataSource={shown ?? []}
          pagination={false}
          scroll={{ x: tableScrollX(columnsSet.columns) }}
          locale={{
            emptyText: listEmpty({
              loading: !rows,
              error,
              onRetry: load,
              filtered: true,
              noun: '员工',
            }),
          }}
        />
      </MainCard>
      <EmployeeModal
        open={creating || !!editing}
        employee={editing}
        units={units}
        grades={grades}
        onClose={() => {
          setEditing(undefined);
          onCreated();
        }}
        onDone={() => {
          setEditing(undefined);
          onCreated();
          load();
        }}
      />
    </>
  );
};
