import { Drawer, Select, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import React, { useEffect, useState } from 'react';
import {
  CardTitle,
  FilterCard,
  FilterField,
  HelpTip,
  MainCard,
  SummaryBar,
} from '@/components/ListLayout';
import { Pill } from '@/components/Pill';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { formatAmount, formatMoney } from '@/utils/format';
import { rate } from './StatsPanel';
import {
  type ChannelRoi,
  opportunityApi,
  type RoiCell,
  readBizError,
} from './service';

const UNASSIGNED = 'unassigned';

/** 帮助文字：口径与后端 ChannelRoiService 一致 */
const HELP = {
  cost: '费用管理里指定了获客渠道的费用，按分摊月数平摊到每月；平台费、营销费没指定渠道的算「未分渠道」',
  profit:
    '商机客户首次接触起 12 个月内的订单（含复购）的毛利，取订单成本明细，含已结算和预估',
  roi: 'ROI = 成交毛利 ÷ 获客投入，每投 1 元带来多少毛利；没有投入的渠道不算',
  table:
    '商机和订单都按首次接触的月份归属，近几个月的商机多数还在跟进，ROI 会随成交继续变化；数据范围随你的数据权限，投入是全公司的',
};

const roiText = (v?: number | null) => (v == null ? '—' : v.toFixed(2));
const money = (v: number) => formatMoney(v);

/**
 * 商机统计 · 投入产出（12-04 反馈第 7 条）：按年看每个获客渠道投入多少、来多少商机、成交多少订单、毛利多少、ROI 多少，
 * 点渠道看按月明细，决定下个月往哪个渠道投。
 */
const RoiPanel: React.FC = () => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const thisYear = dayjs().year();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState<ChannelRoi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<RoiCell | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await opportunityApi.roi(year));
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  const sum = data?.summary;
  const unassigned = data?.rows.find((r) => r.key === UNASSIGNED);
  const signed = (v: number) => (
    <span style={{ color: profitOf(v) }}>{money(v)}</span>
  );
  const dash = (r: RoiCell, v: React.ReactNode) =>
    r.key === UNASSIGNED ? '—' : v;

  const columns: ColumnsType<RoiCell> = [
    {
      title: '渠道',
      dataIndex: 'label',
      width: 130,
      fixed: 'left',
      render: (v: string, r) =>
        r.key === UNASSIGNED ? (
          v
        ) : (
          <button
            type="button"
            className="zhul-link"
            onClick={() => setOpen(r)}
          >
            {v}
          </button>
        ),
    },
    { title: '投入', dataIndex: 'cost', align: 'right', render: money },
    {
      title: '商机',
      dataIndex: 'opportunities',
      align: 'right',
      render: (v, r) => dash(r, v),
    },
    {
      title: '赢单',
      dataIndex: 'won',
      align: 'right',
      render: (v, r) => dash(r, v),
    },
    {
      title: '赢单率',
      key: 'winRate',
      align: 'right',
      render: (_, r) => dash(r, rate(r.won, r.opportunities)),
    },
    {
      title: '每个商机成本',
      dataIndex: 'costPerOpportunity',
      align: 'right',
      render: (v?: number | null) => (v == null ? '—' : money(v)),
    },
    {
      title: '订单',
      dataIndex: 'orders',
      align: 'right',
      render: (v, r) => dash(r, v),
    },
    {
      title: '毛利',
      dataIndex: 'profit',
      align: 'right',
      render: (v: number, r) => dash(r, money(v)),
    },
    {
      title: '毛利 − 投入',
      dataIndex: 'net',
      align: 'right',
      render: signed,
    },
    { title: 'ROI', dataIndex: 'roi', align: 'right', render: roiText },
  ];

  return (
    <div>
      <FilterCard>
        <FilterField label="年份">
          <Select
            value={year}
            onChange={setYear}
            aria-label="年份"
            options={[0, 1, 2, 3].map((d) => ({
              value: thisYear - d,
              label: `${thisYear - d} 年`,
            }))}
          />
        </FilterField>
      </FilterCard>
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : (
        <>
          <SummaryBar
            items={[
              {
                key: 'cost',
                label: '获客投入',
                help: HELP.cost,
                value: sum?.cost,
                currency: 'CNY',
                sub: unassigned?.cost
                  ? `含未分渠道 ${money(unassigned.cost)}`
                  : undefined,
              },
              {
                key: 'opportunities',
                label: '商机',
                value: sum?.opportunities,
                sub: sum ? `有效 ${sum.valid} · 赢单 ${sum.won}` : undefined,
              },
              {
                key: 'profit',
                label: '成交毛利',
                help: HELP.profit,
                value: sum?.profit,
                currency: 'CNY',
                sub: sum
                  ? `${sum.orders} 个订单 · 收入 ${money(sum.revenue)}`
                  : undefined,
              },
              {
                key: 'roi',
                label: 'ROI',
                help: HELP.roi,
                value: sum ? roiText(sum.roi) : undefined,
              },
            ]}
          />
          <MainCard
            left={
              <>
                <CardTitle>按渠道</CardTitle>
                <HelpTip title={HELP.table} />
              </>
            }
          >
            <Table<RoiCell>
              rowKey="key"
              loading={loading}
              pagination={false}
              dataSource={data?.rows ?? []}
              columns={columns}
              scroll={{ x: 960 }}
              summary={() =>
                sum && data?.rows.length ? (
                  <Table.Summary.Row style={{ fontWeight: 600 }}>
                    <Table.Summary.Cell index={0}>合计</Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right">
                      {money(sum.cost)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2} align="right">
                      {sum.opportunities}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="right">
                      {sum.won}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="right">
                      {rate(sum.won, sum.opportunities)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5} align="right">
                      {sum.costPerOpportunity == null
                        ? '—'
                        : money(sum.costPerOpportunity)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={6} align="right">
                      {sum.orders}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={7} align="right">
                      {money(sum.profit)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={8} align="right">
                      {signed(sum.net)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={9} align="right">
                      {roiText(sum.roi)}
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                ) : null
              }
            />
          </MainCard>
        </>
      )}
      <MonthDrawer
        year={year}
        row={open}
        onClose={() => setOpen(null)}
        palette={palette}
      />
    </div>
  );
};

/** 一个渠道的按月明细：今年还没到的月份不列；最近两个月的商机多数还在跟进，ROI 旁标「跟进中」 */
const MonthDrawer: React.FC<{
  year: number;
  row: RoiCell | null;
  onClose: () => void;
  palette: ReturnType<typeof useAppTheme>['palette'];
}> = ({ year, row, onClose, palette }) => {
  const profitOf = useProfitColor();
  const now = dayjs();
  const months = (row?.months ?? []).filter(
    (m) => year < now.year() || (m.month ?? 0) <= now.month() + 1,
  );
  const recent = (m: RoiCell) =>
    year === now.year() && (m.month ?? 0) >= now.month();
  const stat = (label: string, value: React.ReactNode) => (
    <div
      style={{
        flex: 1,
        minWidth: 120,
        padding: '10px 12px',
        borderRadius: 10,
        background: palette.inset,
      }}
    >
      <div style={{ fontSize: 12, color: palette.mute, marginBottom: 4 }}>
        {label}
      </div>
      <div className="num" style={{ fontSize: 16, fontWeight: 600 }}>
        {value}
      </div>
    </div>
  );
  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      size="min(820px, 96vw)"
      title={row ? `${row.label} · ${year} 年按月` : ''}
    >
      {row && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {stat('投入', formatAmount(row.cost, 'CNY'))}
            {stat('商机 / 赢单', `${row.opportunities} / ${row.won}`)}
            {stat('毛利', formatAmount(row.profit, 'CNY'))}
            {stat('ROI', roiText(row.roi))}
          </div>
          <Table<RoiCell>
            rowKey="month"
            size="small"
            pagination={false}
            dataSource={months}
            columns={[
              {
                title: '月份',
                dataIndex: 'month',
                render: (m: number) => `${m} 月`,
              },
              {
                title: '投入',
                dataIndex: 'cost',
                align: 'right',
                render: money,
              },
              { title: '商机', dataIndex: 'opportunities', align: 'right' },
              { title: '有效', dataIndex: 'valid', align: 'right' },
              { title: '赢单', dataIndex: 'won', align: 'right' },
              { title: '订单', dataIndex: 'orders', align: 'right' },
              {
                title: '毛利',
                dataIndex: 'profit',
                align: 'right',
                render: money,
              },
              {
                title: '毛利 − 投入',
                dataIndex: 'net',
                align: 'right',
                render: (v: number) => (
                  <span style={{ color: profitOf(v) }}>{money(v)}</span>
                ),
              },
              {
                title: 'ROI',
                dataIndex: 'roi',
                align: 'right',
                render: (v: number | null, m) =>
                  recent(m) ? <Pill tone="gray">跟进中</Pill> : roiText(v),
              },
            ]}
          />
        </div>
      )}
    </Drawer>
  );
};

export default RoiPanel;
