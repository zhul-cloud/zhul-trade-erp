import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { DatePicker, Segmented, Table } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import React, { useCallback, useEffect, useState } from 'react';
import { listEmpty, tableEmpty } from '@/components/EmptyState';
import {
  CardTitle,
  FilterCard,
  FilterField,
  MainCard,
  SummaryBar,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { personColumn } from '@/components/TableColumns';
import { PATHS } from '@/pages/inquiry/shared/constants';
import { readBizError } from '@/pages/sales/service';
import { useAppTheme } from '@/theme/AppTheme';
import { DeltaText } from '@/theme/delta';
import { formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import {
  type NoStockCustomer,
  type NoStockGroup,
  type NoStockSales,
  type NoStockStats,
  noStockApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const rateText = (v?: number | null) =>
  v == null ? '—' : `${Number(v).toFixed(1)}%`;

/** 较上期：按方向着色并配上下箭头（ui-design-patterns「涨跌颜色」），持平只写文字 */
const delta = (cur?: number | null, prev?: number | null, points = false) => {
  if (cur == null || prev == null) return undefined;
  const d = Math.round((cur - prev) * 10) / 10;
  const unit = points ? ' 个百分点' : '';
  return d === 0 ? (
    '与上期持平'
  ) : (
    <DeltaText value={d}>
      较上期 {d > 0 ? '+' : '-'}
      {Math.abs(d)}
      {unit}
    </DeltaText>
  );
};

/** 询价统计 → 无货分析：按周 / 按月看询价过的型号里无货的品牌、品类与走势（原型 V3） */
const NoStockPanel: React.FC = () => {
  const { palette } = useAppTheme();
  const [period, setPeriod] = useState<'WEEK' | 'MONTH'>('WEEK');
  const [day, setDay] = useState<Dayjs>(dayjs());
  const [data, setData] = useState<NoStockStats>();
  const [loading, setLoading] = useState(true);

  /** 取失败的原因：表格里写原因加重试，不说成「期间内没有…」；切期间只认最后一次请求（UI-139 第 6 批 C6） */
  const [error, setError] = useState<string>();
  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await noStockApi.stats({
        period,
        date: day.format('YYYY-MM-DD'),
      });
      if (current()) setData(res);
    } catch (e) {
      if (!current()) return;
      setData(undefined);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [period, day, latest]);

  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  /** 点无货数：跳到询价记录，带上回价=无货、品牌 / 品类 / 客户 / 业务员、这一期的日期 */
  const go = (extra: Record<string, string>) => {
    if (!data) return;
    const q = new URLSearchParams({
      noStock: '1',
      dateFrom: data.dateFrom,
      dateTo: data.dateTo,
      ...extra,
    });
    history.push(`${PATHS.history}?${q.toString()}`);
  };
  const open = (g: NoStockGroup, by: 'brand' | 'category') => {
    if (by === 'brand') go({ brand: g.name });
    else if (g.categoryId)
      go({ categoryId: String(g.categoryId), categoryName: g.name });
  };
  const countLink = (v: number, label: string, onClick: () => void) => (
    <button
      type="button"
      className="zhul-link"
      aria-label={`${label} 的无货型号`}
      style={{ ...num, fontWeight: 600 }}
      onClick={onClick}
    >
      {v}
    </button>
  );

  const t = data?.totals;
  const p = data?.previous;

  const rateCell = (v?: number | null) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span style={{ ...num, width: 56 }}>{rateText(v)}</span>
      <span
        style={{
          width: 60,
          height: 6,
          borderRadius: 3,
          background: palette.hairline,
          overflow: 'hidden',
        }}
      >
        <span
          style={{
            display: 'block',
            width: `${Math.min(100, ((v ?? 0) / 30) * 100)}%`,
            height: '100%',
            background: palette.chart,
          }}
        />
      </span>
    </span>
  );

  const columns = (
    by: 'brand' | 'category',
  ): TableColumnsType<NoStockGroup> => [
    {
      title: by === 'brand' ? '品牌' : '品类',
      dataIndex: 'name',
      width: by === 'brand' ? 110 : 160,
      render: (v: string) => <b style={{ color: palette.ink }}>{v}</b>,
    },
    {
      title: '询价型号',
      dataIndex: 'models',
      width: 80,
      align: 'right',
      render: (v: number) => <span style={num}>{v}</span>,
    },
    {
      title: '无货',
      dataIndex: 'noStock',
      width: 60,
      align: 'right',
      render: (v: number, g) =>
        by === 'category' && !g.categoryId ? (
          <b style={num}>{v}</b>
        ) : (
          <button
            type="button"
            className="zhul-link"
            style={{ ...num, fontWeight: 600 }}
            onClick={() => open(g, by)}
          >
            {v}
          </button>
        ),
    },
    {
      title: '无货率',
      dataIndex: 'rate',
      width: by === 'brand' ? 132 : 160,
      render: rateCell,
    },
    ...(by === 'brand'
      ? [
          {
            title: '主要原因',
            key: 'reasons',
            width: 120,
            render: (_: unknown, g: NoStockGroup) => (
              <span style={{ color: palette.sub, fontSize: 12 }}>
                {g.reasons
                  .slice(0, 2)
                  .map((r) => `${r.name} ${r.count}`)
                  .join(' · ')}
              </span>
            ),
          },
        ]
      : []),
  ];

  const unit = period === 'WEEK' ? '周' : '月';

  const numCol = (title: string, dataIndex: string, width = 80) => ({
    title,
    dataIndex,
    width,
    align: 'right' as const,
    render: (v: number) => <span style={num}>{v}</span>,
  });

  const customerColumns: TableColumnsType<NoStockCustomer> = [
    {
      title: '客户',
      dataIndex: 'name',
      width: 200,
      fixed: 'left',
      ellipsis: true,
      render: (v: string) => <b style={{ color: palette.ink }}>{v || '—'}</b>,
    },
    personColumn<NoStockCustomer>({
      title: '业务员',
      dataIndex: 'ownerName',
      render: (v?: string | null) => v || '—',
    }),
    numCol('询价型号', 'models'),
    {
      title: '无货',
      dataIndex: 'noStock',
      width: 60,
      align: 'right',
      render: (v: number, c) =>
        countLink(v, c.name, () =>
          go({ customerId: String(c.customerId), customerName: c.name }),
        ),
    },
    {
      title: '无货率',
      dataIndex: 'rate',
      width: 80,
      align: 'right',
      render: (v) => <span style={num}>{rateText(v)}</span>,
    },
    ...(data?.amountVisible
      ? [
          {
            title: `本${unit}成交额（CNY）`,
            dataIndex: 'salesAmount',
            width: 140,
            align: 'right' as const,
            render: (v?: number | null) => (
              <span style={num}>{v ? formatMoney(v) : '—'}</span>
            ),
          },
          {
            title: '成交额占比',
            dataIndex: 'salesShare',
            width: 96,
            align: 'right' as const,
            render: (v: number | null | undefined, c: NoStockCustomer) => (
              <span style={num}>{c.salesAmount ? rateText(v) : '—'}</span>
            ),
          },
        ]
      : []),
  ];

  const salesColumns: TableColumnsType<NoStockSales> = [
    personColumn<NoStockSales>({
      title: '业务员',
      dataIndex: 'name',
      fixed: 'left',
      render: (v?: string | null) => (
        <b style={{ color: palette.ink }}>{v || '—'}</b>
      ),
    }),
    numCol('询价型号', 'models'),
    {
      title: '无货',
      dataIndex: 'noStock',
      width: 60,
      align: 'right',
      render: (v: number, s) =>
        countLink(v, s.name ?? '业务员', () =>
          go({ ownerId: String(s.ownerId), ownerName: s.name ?? '' }),
        ),
    },
    {
      title: '无货率',
      dataIndex: 'rate',
      width: 80,
      align: 'right',
      render: (v) => <span style={num}>{rateText(v)}</span>,
    },
    numCol('客户数', 'customers', 72),
  ];

  const emptyText = (what: string) =>
    error ? listEmpty({ error, onRetry: load }) : tableEmpty(what, loading);

  const maxRate = Math.max(1, ...(data?.trend ?? []).map((x) => x.rate ?? 0));

  const rankCard = (
    title: string,
    by: 'brand' | 'category',
    rows: NoStockGroup[],
  ) => {
    const cols = columns(by);
    return (
      <div style={{ flex: '1 1 480px', minWidth: 0 }}>
        <MainCard left={<CardTitle>{title}</CardTitle>}>
          <Table<NoStockGroup>
            rowKey="key"
            size="small"
            loading={loading}
            columns={cols}
            dataSource={rows}
            pagination={false}
            scroll={{ x: tableScrollX(cols), y: 400 }}
            locale={{
              emptyText: error
                ? listEmpty({ error, onRetry: load })
                : tableEmpty(`这${unit}没有无货的型号`, loading),
            }}
          />
        </MainCard>
      </div>
    );
  };

  return (
    <div>
      {/* 统计条件选了就生效 */}
      <FilterCard>
        <FilterField label="周期">
          <Segmented
            aria-label="周期"
            value={period}
            onChange={(v) => setPeriod(v as 'WEEK' | 'MONTH')}
            options={[
              { value: 'WEEK', label: '按周' },
              { value: 'MONTH', label: '按月' },
            ]}
          />
        </FilterField>
        <FilterField label={period === 'WEEK' ? '周' : '月份'} span={2}>
          <DatePicker
            picker={period === 'WEEK' ? 'week' : 'month'}
            value={day}
            allowClear={false}
            onChange={(d) => d && setDay(d)}
            format={(d) =>
              period === 'WEEK'
                ? `${d.startOf('week').format('YYYY-MM-DD')} ~ ${d.endOf('week').format('MM-DD')}`
                : d.format('YYYY-MM')
            }
            style={{ width: 240 }}
            aria-label={period === 'WEEK' ? '选择周' : '选择月份'}
          />
        </FilterField>
      </FilterCard>
      <SummaryBar
        items={[
          {
            key: 'models',
            label: '询价型号',
            value: t?.models,
            sub: delta(t?.models, p?.models),
          },
          {
            key: 'noStock',
            label: '无货',
            value: t?.noStock,
            sub: delta(t?.noStock, p?.noStock),
          },
          {
            key: 'rate',
            label: '无货率',
            value: rateText(t?.rate),
            sub: delta(t?.rate, p?.rate, true),
          },
          {
            key: 'brands',
            label: '涉及品牌',
            value: t?.brandCount,
            sub: t?.topBrand
              ? `无货最多：${t.topBrand} ${t.topBrandNoStock}`
              : undefined,
          },
        ]}
      />
      <div
        style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}
      >
        {rankCard('品牌', 'brand', data?.brands ?? [])}
        {rankCard('品类（一级）', 'category', data?.categories ?? [])}
      </div>
      <div
        style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}
      >
        {data?.customersVisible !== false && (
          <div style={{ flex: '1 1 100%', minWidth: 0 }}>
            <MainCard
              left={<CardTitle>客户排行</CardTitle>}
              right={
                data?.amountVisible ? (
                  <span style={{ color: palette.mute, fontSize: 12 }}>
                    成交额为本{unit}销售订单本位币金额，占比 = 该客户 ÷ 本{unit}
                    全部客户
                  </span>
                ) : undefined
              }
            >
              <Table<NoStockCustomer>
                rowKey="customerId"
                size="small"
                loading={loading}
                columns={customerColumns}
                dataSource={data?.customers ?? []}
                pagination={false}
                scroll={{ x: tableScrollX(customerColumns), y: 400 }}
                locale={{ emptyText: emptyText(`这${unit}没有无货的客户`) }}
              />
            </MainCard>
          </div>
        )}
        <div style={{ flex: '1 1 100%', minWidth: 0 }}>
          <MainCard left={<CardTitle>业务员排行</CardTitle>}>
            <Table<NoStockSales>
              rowKey="ownerId"
              size="small"
              loading={loading}
              columns={salesColumns}
              dataSource={data?.sales ?? []}
              pagination={false}
              scroll={{ x: tableScrollX(salesColumns), y: 400 }}
              locale={{ emptyText: emptyText(`这${unit}没有无货的业务员`) }}
            />
          </MainCard>
        </div>
      </div>
      {/* 单系列柱图：用图表第一个系列色（主题色），本期实色、往期浅色 */}
      <MainCard left={<CardTitle>无货率走势</CardTitle>}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            height: 160,
            padding: '0 12px',
          }}
        >
          {(data?.trend ?? []).map((x, i, all) => {
            const last = i === all.length - 1;
            return (
              <div
                key={x.dateFrom}
                title={`${x.dateFrom} ~ ${x.dateTo}：询价 ${x.models} 个型号，无货 ${x.noStock}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    ...num,
                    fontSize: 12,
                    fontWeight: 600,
                    color: last ? palette.ink : palette.sub,
                  }}
                >
                  {rateText(x.rate)}
                </span>
                <span
                  style={{
                    width: 32,
                    height: Math.max(4, ((x.rate ?? 0) / maxRate) * 100),
                    borderRadius: 6,
                    background: last ? palette.chart : palette.mute,
                  }}
                />
                <span style={{ ...num, fontSize: 12, color: palette.mute }}>
                  {x.label}
                </span>
              </div>
            );
          })}
        </div>
      </MainCard>
    </div>
  );
};

export default NoStockPanel;
