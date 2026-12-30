import { Link } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Modal, Skeleton, Table } from 'antd';
import React, { useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import Formula from '@/components/Formula';
import { dateColumn } from '@/components/TableColumns';
import { Pill } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { liveRequests } from '@/utils/liveRequests';
import { marginText, percent, quarterOfMonth, tierName } from './calc';
import {
  type CommissionDetail,
  type CommissionOrder,
  PART_TIME,
  type PayLine,
  type PaySheet,
  payrollApi,
} from './service';
import { DialogTitle, num, plain } from './shared';

interface MonthRow {
  key: string;
  name: string;
  sales: number;
  commission: number;
  /** 空表示调整行，不能展开 */
  orders?: CommissionOrder[];
}

const Num: React.FC<{ v: number; strong?: boolean }> = ({ v, strong }) => {
  const { palette } = useAppTheme();
  return (
    <span
      style={{
        ...num,
        fontWeight: strong ? 600 : undefined,
        color: Number(v) === 0 ? palette.mute : palette.ink,
      }}
    >
      {plain(v)}
    </span>
  );
};

const orderColumns: TableColumnsType<CommissionOrder> = [
  {
    title: '销售订单',
    key: 'no',
    render: (_, o) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Link
          className="zhul-link zhul-link-doc"
          to={`/sales/orders/${o.soId}`}
        >
          {o.soNo}
        </Link>
        {!o.settled && <Pill tone="orange">未结算</Pill>}
      </span>
    ),
  },
  dateColumn({ title: '销售日期', dataIndex: 'salesDate' }),
  {
    title: '收入',
    dataIndex: 'revenue',
    width: 110,
    align: 'right',
    render: (v: number) => <Num v={v} />,
  },
  {
    title: '退款',
    dataIndex: 'refund',
    width: 100,
    align: 'right',
    render: (v: number) => <Num v={v} />,
  },
  {
    title: '计入',
    dataIndex: 'amount',
    width: 110,
    align: 'right',
    render: (v: number) => <Num v={v} />,
  },
];

const monthColumns: TableColumnsType<MonthRow> = [
  {
    title: '月份',
    key: 'name',
    render: (_, r) => <b style={{ fontWeight: 600 }}>{r.name}</b>,
  },
  {
    title: '订单',
    key: 'count',
    width: 70,
    align: 'right',
    render: (_, r) => (r.orders ? r.orders.length : ''),
  },
  {
    title: '销售额 CNY',
    dataIndex: 'sales',
    width: 140,
    align: 'right',
    render: (v: number) => <Num v={v} />,
  },
  {
    title: '提成 CNY',
    dataIndex: 'commission',
    width: 120,
    align: 'right',
    render: (v: number) => <Num v={v} strong />,
  },
];

const Detail: React.FC<{ d: CommissionDetail }> = ({ d }) => {
  const { palette } = useAppTheme();
  const part = d.employmentType === PART_TIME;
  const salesChanged = Number(d.sales) !== Number(d.sysSales);
  const marginChanged = Number(d.margin) !== Number(d.sysMargin);
  const rateChanged = Math.abs(Number(d.rate) - Number(d.ruleRate)) > 1e-7;
  const low = Number(d.margin) < Number(d.marginThreshold);
  const threshold = percent(d.marginThreshold, 0);
  const basis: [string, string, string][] = [
    [
      '销售额档位',
      `${tierName(d.salesFrom, d.salesTo)}，${part ? '兼职' : '全职'}`,
      percent(d.tierRate),
    ],
    [
      '公司利润点',
      `${marginText(d.margin)}，${low ? `低于 ${threshold}` : `达到 ${threshold}，不减`}${
        marginChanged ? `（系统 ${marginText(d.sysMargin)}，手工修改）` : ''
      }`,
      Number(d.cut) > 0 ? `-${percent(d.cut)}` : percent(0),
    ],
    [
      '采用比例',
      rateChanged ? `系统 ${percent(d.sysRate)}，改为 ${percent(d.rate)}` : '',
      percent(d.rate),
    ],
  ];
  const rows: MonthRow[] = d.months.map((m) => ({
    key: m.month,
    name: `${Number(m.month.slice(5))} 月`,
    sales: m.sales,
    commission: m.commission,
    orders: m.orders,
  }));
  if (d.adjustSales != null)
    rows.push({
      key: 'adjust',
      name: salesChanged ? '手工调整' : '确认后订单变化',
      sales: d.adjustSales,
      commission: d.adjustCommission ?? 0,
    });
  const latest = [...rows].reverse().find((r) => r.orders?.length);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Formula
        variant="tiles"
        items={[
          { label: '季度销售额 CNY', value: plain(d.sales) },
          { op: '×', label: '提成比例', value: percent(d.rate) },
          { op: '=', label: '季度提成 CNY', value: plain(d.commission) },
        ]}
      />
      <dl
        style={{
          margin: 0,
          padding: '12px 16px',
          borderRadius: 8,
          background: palette.inset,
          display: 'grid',
          gridTemplateColumns: '84px minmax(0, 1fr) auto',
          gap: '8px 12px',
          fontSize: 13,
        }}
      >
        {basis.map(([name, text, value], i) => {
          const last = i === basis.length - 1;
          return (
            <React.Fragment key={name}>
              <dt style={{ color: palette.sub }}>{name}</dt>
              <dd style={{ margin: 0, color: palette.ink }}>{text}</dd>
              <dd
                style={{
                  ...num,
                  margin: 0,
                  textAlign: 'right',
                  fontWeight: last ? 600 : undefined,
                  color: palette.ink,
                }}
              >
                {value}
              </dd>
            </React.Fragment>
          );
        })}
        {salesChanged && (
          <>
            <dt style={{ color: palette.sub }}>季度销售额</dt>
            <dd style={{ margin: 0, gridColumn: 'span 2', color: palette.ink }}>
              系统 {plain(d.sysSales)}，手工改为 {plain(d.sales)}
            </dd>
          </>
        )}
        {d.note && (
          <>
            <dt style={{ color: palette.sub }}>修改原因</dt>
            <dd style={{ margin: 0, gridColumn: 'span 2', color: palette.ink }}>
              {d.note}
            </dd>
          </>
        )}
      </dl>
      {d.live && (
        <Callout tone="action">
          确认工资时没有保存明细，按现在的订单显示
        </Callout>
      )}
      <Table<MonthRow>
        rowKey="key"
        size="middle"
        columns={monthColumns}
        dataSource={rows}
        pagination={false}
        expandable={{
          defaultExpandedRowKeys: latest ? [latest.key] : [],
          rowExpandable: (r) => !!r.orders?.length,
          expandRowByClick: true,
          expandedRowRender: (r) => (
            <Table<CommissionOrder>
              rowKey="soId"
              size="small"
              columns={orderColumns}
              dataSource={r.orders}
              pagination={
                (r.orders?.length ?? 0) > 10
                  ? { pageSize: 10, size: 'small', showSizeChanger: false }
                  : false
              }
            />
          ),
        }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} />
            <Table.Summary.Cell index={1}>
              <b style={{ color: palette.ink }}>合计</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <b style={{ ...num, color: palette.ink }}>
                {rows.reduce((n, r) => n + (r.orders?.length ?? 0), 0)}
              </b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">
              <b style={{ ...num, color: palette.ink }}>{plain(d.sales)}</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">
              <b style={{ ...num, color: palette.ink }}>
                {plain(d.commission)}
              </b>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </div>
  );
};

/** 一个人的季度提成怎么算来的（原型 G12）：算式、比例依据、三个月、每月订单 */
export const CommissionModal: React.FC<{
  sheet: PaySheet;
  line?: PayLine;
  /** 修改弹窗里有没保存的提成改动 */
  unsaved?: boolean;
  onClose: () => void;
}> = ({ sheet, line, unsaved, onClose }) => {
  const [d, setD] = useState<CommissionDetail>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const lineId = line?.id;
  useEffect(() => {
    if (!lineId) return undefined;
    const { live, cancel } = liveRequests();
    setD(undefined);
    setError(undefined);
    live(payrollApi.commission(sheet.id, lineId))
      .then(setD)
      .catch((e) => setError(readBizError(e).message));
    return cancel;
  }, [sheet.id, lineId, retry]);
  if (!line) return null;
  return (
    <Modal
      open
      width={760}
      footer={null}
      onCancel={onClose}
      title={
        <DialogTitle sub={`${sheet.payMonth} 工资 · ${sheet.businessUnitName}`}>
          {line.employeeName} · {quarterOfMonth(sheet.payMonth)}提成
        </DialogTitle>
      }
    >
      {unsaved && (
        <Callout style={{ marginBottom: 16 }}>
          刚才的修改还没保存，这里按已保存的数据显示
        </Callout>
      )}
      {error ? (
        <ErrorHint message={error} onRetry={() => setRetry((n) => n + 1)} />
      ) : d ? (
        <Detail d={d} />
      ) : (
        <Skeleton active paragraph={{ rows: 8 }} />
      )}
    </Modal>
  );
};

/** 可点的提成金额 */
export const CommissionLink: React.FC<{
  line: PayLine;
  onClick: () => void;
  children?: React.ReactNode;
}> = ({ line, onClick, children }) => (
  <button
    type="button"
    className="zhul-link zhul-link-action"
    style={num}
    aria-label={`查看 ${line.employeeName} 的提成详情`}
    onClick={onClick}
  >
    {children ?? plain(line.commission)}
  </button>
);
