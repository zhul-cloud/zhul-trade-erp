import { Link, useAccess } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { App, Button, DatePicker, Select, Skeleton, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Pencil, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import BankAccountLabel from '@/components/BankAccountLabel';
import { SectionTitle } from '@/components/DocFields/DocPage';
import Formula from '@/components/Formula';
import { PageHeader } from '@/components/ListLayout';
import { usePageTitle, useUnsavedGuard } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import { selectionLabels } from '@/components/TableColumns';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import {
  type BankOption,
  bankOptionsApi,
  readBizError,
} from '@/pages/sales/service';
import { DOC_PATHS } from '@/pages/warehouse/components';
import { useAppTheme } from '@/theme/AppTheme';
import { unitName, useBusinessUnits } from '@/utils/businessUnit';
import { canPay, coversUnit, holds } from '@/utils/fundAccount';
import { useLatestRequest } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import { Money, num, plain, TwoLine } from '../../payroll/shared';
import { ResultModal, SubmitModal, totals } from './dialogs';
import {
  initRows,
  type Row,
  registeredOf,
  rowErrors,
  withDefaultAccount,
} from './logic';
import { RowModal } from './RowModal';
import {
  type MonthlyExpense,
  type MonthlyResult,
  monthlyApi,
  PAY_MODE,
} from './service';

export const HELP =
  '每月固定费用一次登记：按上个月的费用单带出，改好金额后提交，每行生成一张费用单并计入经营统计。\n自动付款：同时登记付款，视为已付清。\n之前已付：按年缴过的钱，只计成本，不生成应付和付款。\n稍后付：生成应付，以后再登记付款';

const monthText = (m: string) => `${Number(m.slice(5))} 月`;

/** 月度费用（原型 M1–M4，openspec monthly-expense） */
const MonthlyExpensePage: React.FC = () => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const access = useAccess() as Record<string, boolean>;
  const [bu] = useBusinessUnits();
  const [data, setData] = useState<MonthlyExpense>();
  const [rows, setRows] = useState<Row[]>([]);
  const [payDate, setPayDate] = useState<Dayjs>(dayjs());
  const [accounts, setAccounts] = useState<BankOption[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  /** 点过提交：开始显示各行缺什么 */
  const [tried, setTried] = useState(false);
  const [editing, setEditing] = useState<Partial<Row>>();
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<MonthlyResult>();
  const nextKey = useRef(1000);
  usePageTitle('月度费用');
  useUnsavedGuard(dirty);

  const latest = useLatestRequest();
  const load = useCallback(
    async (month?: string) => {
      const current = latest();
      setLoading(true);
      setError(undefined);
      try {
        const d = await monthlyApi.load(month);
        if (!current()) return;
        setData(d);
        setRows(initRows(d));
        setDirty(false);
        setTried(false);
      } catch (e) {
        if (current()) setError(readBizError(e).message);
      } finally {
        if (current()) setLoading(false);
      }
    },
    [latest],
  );
  useEffect(() => {
    load();
    bankOptionsApi
      .options()
      .then((list) =>
        setAccounts(list.filter((a) => canPay(a) && holds(a, 'CNY'))),
      )
      .catch((e) => message.error(readBizError(e).message));
  }, [load, message]);

  // 没有最近付款账户的行，带出付款方式「私对私 · 银行卡」的默认账户
  useEffect(() => {
    if (data) setRows((l) => l.map((r) => withDefaultAccount(r, accounts)));
  }, [data, accounts]);

  if (error)
    return <ErrorHint page message={error} onRetry={() => load(data?.month)} />;
  if (!data) return <Skeleton active paragraph={{ rows: 12 }} />;

  const patch = (key: number, p: Partial<Row>) => {
    setDirty(true);
    setRows((l) =>
      l.map((r) =>
        r.key === key ? withDefaultAccount({ ...r, ...p }, accounts) : r,
      ),
    );
  };
  const chosen = rows.filter((r) => r.checked);
  const accountsOf = (unit?: number) =>
    accounts.filter((a) => coversUnit(a, unit));
  const changeMonth = (m: Dayjs | null) => {
    if (!m) return;
    const go = () => load(m.format('YYYY-MM'));
    if (!dirty) go();
    else
      modal.confirm({
        title: '换月份会丢掉已填的内容',
        okText: '换月份',
        cancelText: '继续填写',
        onOk: go,
      });
  };
  const submit = () => {
    setTried(true);
    if (chosen.some((r) => Object.keys(rowErrors(r)).length > 0)) {
      message.error('有几行还没填完整');
      return;
    }
    setSubmitting(true);
  };
  /** 提交失败后只更新「已登记」，不动已填的内容；新出现的重复行取消勾选 */
  const refreshRegistered = async () => {
    try {
      const d = await monthlyApi.load(data.month);
      const seen = new Set(data.registered.map((x) => x.id));
      const fresh = d.registered.filter((x) => !seen.has(x.id));
      if (fresh.length === 0) return;
      setData({ ...data, registered: d.registered });
      setRows((l) =>
        l.map((r) =>
          registeredOf(r, fresh).length > 0 ? { ...r, checked: false } : r,
        ),
      );
      setSubmitting(false);
    } catch {
      // 提交的错误已经提示过，这里取不到就保持原样
    }
  };
  const fieldError = (r: Row, k: 'info' | 'amount' | 'account') => {
    const text = tried ? rowErrors(r)[k] : undefined;
    return text ? (
      <div role="alert" style={{ fontSize: 12, color: palette.redInk }}>
        {text}
      </div>
    ) : null;
  };
  const statusOf = (r: Row, k: 'amount' | 'account') =>
    tried && rowErrors(r)[k] ? ('error' as const) : undefined;
  const muted = (r: Row) => (r.checked ? palette.ink : palette.mute);

  const columns: TableColumnsType<Row> = [
    {
      title: '费用 · 类别',
      key: 'name',
      width: 176,
      render: (_, r) => {
        const done = registeredOf(r, data.registered);
        const category =
          data.categories.find((c) => c.code === r.category)?.name ??
          r.category;
        return (
          <div>
            <TwoLine
              strong
              main={
                <span style={{ color: muted(r) }}>{r.name || category}</span>
              }
              sub={
                done.length === 0
                  ? r.name
                    ? category
                    : `${monthText(data.sourceMonth)}没有费用单`
                  : undefined
              }
            />
            {done.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '2px 6px',
                  alignItems: 'center',
                  fontSize: 12,
                }}
              >
                <Pill tone="gray">已登记</Pill>
                {done.map((x) => (
                  <Link
                    key={x.id}
                    className="zhul-link zhul-link-doc"
                    to={DOC_PATHS.expense(x.id)}
                  >
                    {x.expenseNo}
                  </Link>
                ))}
              </div>
            )}
            {fieldError(r, 'info')}
          </div>
        );
      },
    },
    {
      // 事业部放在收款方下面：1366 宽时付款账户才放得下
      title: bu.enabled ? '收款方 · 事业部' : '收款方',
      key: 'payee',
      width: 160,
      render: (_, r) => (
        <TwoLine
          main={
            <span style={{ color: muted(r), overflowWrap: 'anywhere' }}>
              {r.payeeName || '—'}
            </span>
          }
          sub={
            bu.enabled && r.payeeName
              ? unitName(bu, r.businessUnitId)
              : undefined
          }
        />
      ),
    },
    {
      title: `${monthText(data.sourceMonth)} CNY`,
      key: 'last',
      width: 104,
      align: 'right',
      render: (_, r) => (
        <span style={{ ...num, color: palette.sub }}>
          {r.lastAmount == null ? '—' : plain(r.lastAmount)}
        </span>
      ),
    },
    {
      title: `${monthText(data.month)} CNY`,
      key: 'amount',
      width: 132,
      align: 'right',
      render: (_, r) => (
        <>
          <Money
            aria-label={`${r.name || '金额'} 金额`}
            value={r.amount}
            status={statusOf(r, 'amount')}
            styles={{ input: { textAlign: 'right' } }}
            // 空行填了金额就是要登记，自动勾上；清空时不替用户取消
            onChange={(v) =>
              patch(r.key, {
                amount: v,
                checked: r.checked || (r.amount == null && !!v),
              })
            }
          />
          {fieldError(r, 'amount')}
        </>
      ),
    },
    {
      title: '付款',
      key: 'mode',
      width: 128,
      render: (_, r) => (
        <Select<number>
          style={{ width: '100%' }}
          aria-label={`${r.name || '这一行'} 付款处理`}
          value={r.payMode}
          onChange={(v) => patch(r.key, { payMode: v })}
          options={[
            {
              value: PAY_MODE.AUTO,
              label: '自动付款',
              disabled: !data.canPay,
              title: data.canPay ? undefined : '需要「付款登记」权限',
            },
            { value: PAY_MODE.PREPAID, label: '之前已付' },
            { value: PAY_MODE.LATER, label: '稍后付' },
          ]}
        />
      ),
    },
    {
      title: '付款账户',
      key: 'account',
      width: 216,
      render: (_, r) =>
        r.payMode === PAY_MODE.AUTO ? (
          <>
            <Select<number>
              style={{ width: '100%' }}
              aria-label={`${r.name || '这一行'} 付款账户`}
              placeholder="选择账户"
              popupMatchSelectWidth={320}
              status={statusOf(r, 'account')}
              value={r.bankAccountId}
              onChange={(v) => patch(r.key, { bankAccountId: v })}
              options={accountsOf(r.businessUnitId).map((a) => ({
                value: a.id,
                label: <BankAccountLabel account={a} />,
              }))}
              notFoundContent="没有适用这个事业部的人民币账户"
            />
            {fieldError(r, 'account')}
          </>
        ) : (
          <span style={{ color: palette.mute }}>—</span>
        ),
    },
    {
      title: '操作',
      key: 'op',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'edit',
              label: '修改名称、类别、收款方',
              icon: <Pencil size={18} />,
              onClick: () => setEditing(r),
            },
          ]}
        />
      ),
    },
  ];

  const monthStart = `${data.month}-01`;
  const outside: {
    key: string;
    title: string;
    text: string;
    amount?: number;
    link?: { to: string; text: string };
  }[] = [
    {
      key: 'salary',
      title: '人员工资',
      text: '由工资表确认后生成',
      link: access.financePayroll
        ? { to: '/finance/payroll', text: '工资管理' }
        : undefined,
    },
    {
      key: 'other',
      title: '其他支出',
      text: `${monthText(data.month)}已登记 ${data.otherCount} 笔`,
      amount: data.otherAmount,
      link: {
        to: `/finance/expenses?dateFrom=${monthStart}&dateTo=${dayjs(monthStart).endOf('month').format('YYYY-MM-DD')}&category=OTHER&linked=false`,
        text: '查看',
      },
    },
    ...data.amortized.map((a) => ({
      key: `a${a.id}`,
      title: '按月分摊',
      text: `${a.name}，每月自动计入`,
      amount: a.amount,
      link: { to: DOC_PATHS.expense(a.id), text: '查看' },
    })),
  ];

  return (
    <div>
      <PageHeader
        title="月度费用"
        help={HELP}
        tags={
          <DatePicker
            picker="month"
            allowClear={false}
            value={dayjs(monthStart)}
            onChange={changeMonth}
            disabledDate={(d) => d.isAfter(dayjs(), 'month')}
            aria-label="月份"
          />
        }
        extra={
          <Button
            type="primary"
            disabled={chosen.length === 0 || loading}
            onClick={submit}
          >
            提交 {chosen.length} 项
          </Button>
        }
      />
      <Formula variant="strip" items={totals(chosen, '本次登记')} />
      <Card style={{ padding: 16, marginBottom: 16 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
          }}
        >
          <b style={{ color: palette.ink }}>固定费用</b>
          <span style={{ fontSize: 13, color: palette.mute }}>
            按 {monthText(data.sourceMonth)}带出
          </span>
          <span style={{ flex: 1 }} />
          {data.canPay && (
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              <span style={{ fontSize: 13, color: palette.sub }}>付款日期</span>
              <DatePicker
                allowClear={false}
                value={payDate}
                onChange={(d) => d && setPayDate(d)}
                disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                aria-label="付款日期"
              />
            </span>
          )}
          <Button
            icon={<Plus size={16} />}
            onClick={() =>
              setEditing({
                payMode: data.canPay ? PAY_MODE.AUTO : PAY_MODE.LATER,
              })
            }
          >
            添加一行
          </Button>
        </div>
        <Table<Row>
          rowKey="key"
          size="middle"
          loading={loading}
          pagination={false}
          columns={columns}
          dataSource={rows}
          scroll={{ x: tableScrollX(columns) + 48 }}
          rowSelection={{
            ...selectionLabels<Row>((r) => r.name || r.category),
            columnWidth: 48,
            selectedRowKeys: chosen.map((r) => r.key),
            onChange: (keys) => {
              setDirty(true);
              setRows((l) =>
                l.map((r) => ({ ...r, checked: keys.includes(r.key) })),
              );
            },
          }}
        />
      </Card>
      <Card style={{ padding: 20 }}>
        <SectionTitle>不在这里登记</SectionTitle>
        <div style={{ display: 'grid', gap: 12 }}>
          {outside.map((o) => (
            <div
              key={o.key}
              style={{ display: 'flex', gap: 16, alignItems: 'baseline' }}
            >
              <span style={{ width: 72, flex: 'none', color: palette.ink }}>
                {o.title}
              </span>
              <span style={{ flex: 1, minWidth: 0, color: palette.sub }}>
                {o.text}
              </span>
              {o.amount != null && <span style={num}>{plain(o.amount)}</span>}
              <span style={{ width: 64, flex: 'none', textAlign: 'right' }}>
                {o.link && <Link to={o.link.to}>{o.link.text}</Link>}
              </span>
            </div>
          ))}
        </div>
      </Card>
      {editing && (
        <RowModal
          row={editing}
          categories={data.categories}
          units={bu}
          onClose={() => setEditing(undefined)}
          onDone={(info) => {
            const account = accountsOf(info.businessUnitId).some(
              (a) => a.id === editing.bankAccountId,
            )
              ? editing.bankAccountId
              : undefined;
            if (editing.key) {
              patch(editing.key, { ...info, bankAccountId: account });
            } else {
              nextKey.current += 1;
              setDirty(true);
              setRows((l) => [
                ...l,
                {
                  ...info,
                  key: nextKey.current,
                  amount: null,
                  checked: true,
                  payMode: editing.payMode ?? PAY_MODE.LATER,
                },
              ]);
            }
            setEditing(undefined);
          }}
        />
      )}
      {submitting && (
        <SubmitModal
          data={data}
          rows={chosen}
          payDate={payDate.format('YYYY-MM-DD')}
          accounts={accounts}
          onClose={() => setSubmitting(false)}
          onFailed={refreshRegistered}
          onDone={(r) => {
            setSubmitting(false);
            setResult(r);
            load(data.month);
          }}
        />
      )}
      {result && (
        <ResultModal
          result={result}
          units={bu}
          canReport={!!access.financeOperatingReport}
          onClose={() => setResult(undefined)}
        />
      )}
    </div>
  );
};

export default MonthlyExpensePage;
