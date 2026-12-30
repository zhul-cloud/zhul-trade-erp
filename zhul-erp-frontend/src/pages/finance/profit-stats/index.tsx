import { history } from '@umijs/max';
import type { TableColumnsType } from 'antd';
import { Segmented, Select, Table, Tooltip } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Calculator, TriangleAlert } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CopyText } from '@/components/CopyText';
import { CustomerCell } from '@/components/DocFields';
import { listEmpty } from '@/components/EmptyState';
import { type StatusCounts, StatusSelect } from '@/components/FilterInputs';
import { signedAmount } from '@/components/Formula';
import {
  FilterCard,
  FilterField,
  HelpTip,
  MainCard,
  PageHeader,
  SummaryBar,
} from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { RowActions, rowActionsWidth } from '@/components/RowActions';
import StatsRangeFilter, {
  presetRange,
  statsEmpty,
} from '@/components/StatsRangeFilter';
import { Pill } from '@/pages/inquiry/shared/components';
import { readBizError } from '@/pages/sales/service';
import { useDutyUsers } from '@/services/zhul/useDutyUsers';
import { useAppTheme } from '@/theme/AppTheme';
import { useProfitColor } from '@/theme/delta';
import { StatsUnitSwitch, useBusinessUnits } from '@/utils/businessUnit';
import { formatAmount, formatMoney } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { tableScrollX } from '@/utils/tableScroll';
import { GainText } from '../fx-differences/parts';
import { OrderProfitSearch, ProfitStatusPill } from './parts';
import {
  orderProfitPath,
  type ProfitGroup,
  type ProfitOrderRow,
  type ProfitQuery,
  type ProfitTotals,
  profitApi,
} from './service';

const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
const nowrap: React.CSSProperties = { whiteSpace: 'nowrap' };
/** 悬停、聚焦看拆分的数字：与 <b> 的全局字重一致（600），光标表示有说明 */
const splitNum: React.CSSProperties = {
  ...num,
  fontWeight: 600,
  cursor: 'help',
};
const cny = (v?: number | null) => formatAmount(v ?? 0, 'CNY');
const rateText = (v?: number | null) => (v == null ? '—' : `${v}%`);

/** 帮助文字：help-texts.md「利润统计」 */
export const HELP = {
  page: '按销售日期汇总订单收入、实际成本与毛利；收入按毛额 × 下单汇率，平台手续费算成本；结汇后利润 = 毛利 + 汇兑差异',
  estimated:
    '货款没收齐、成本还没确定、外币没全部结汇，或汇兑差异单没确认的订单；都完成后自动变为最终',
  fx: '结汇后实际换回的人民币 − 按下单汇率算的人民币；没结汇的部分还没有差异',
  table: '毛利率 = 毛利合计 ÷ 收入合计；按客户时按收入从高到低；点一行展开订单',
} as const;

/** 财务管理 → 利润统计：按销售日期汇总订单的收入、实际成本与毛利（只读） */
const ProfitStatsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const profitOf = useProfitColor();
  const users = useDutyUsers('SALES', true);
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => {
    // 经营统计跳转时 URL 带日期范围
    const p = new URLSearchParams(window.location.search);
    const from = p.get('dateFrom');
    const to = p.get('dateTo');
    return from && to ? [dayjs(from), dayjs(to)] : presetRange('month');
  });
  const [bu] = useBusinessUnits();
  const [unit, setUnit] = useState<number | undefined>(() => {
    const v = new URLSearchParams(window.location.search).get('businessUnitId');
    return v == null ? undefined : Number(v);
  });
  const [ownerId, setOwnerId] = useState<number | undefined>(() => {
    // 从销售统计下钻时 URL 带业务员（UI-015）
    const v = Number(
      new URLSearchParams(window.location.search).get('ownerId'),
    );
    return v > 0 ? v : undefined;
  });
  const [customerType, setCustomerType] = useState<number>();
  const [status, setStatus] = useState<'finished' | 'estimated'>();
  const [groupBy, setGroupBy] = useState<ProfitQuery['groupBy']>('MONTH');
  const [summary, setSummary] = useState<ProfitTotals>();
  const [counts, setCounts] = useState<StatusCounts>();
  const [groups, setGroups] = useState<ProfitGroup[]>([]);
  const [loading, setLoading] = useState(true);
  /** 取失败的原因：表格里写原因加重试，汇总回到「—」，不当成「这段时间没有订单」（UI-139 第 6 批 C6） */
  const [error, setError] = useState<string>();

  const latest = useLatestRequest();
  const load = useCallback(async () => {
    const current = latest();
    setLoading(true);
    setError(undefined);
    try {
      const res = await profitApi.stats({
        dateFrom: range[0].format('YYYY-MM-DD'),
        dateTo: range[1].format('YYYY-MM-DD'),
        ownerId,
        customerType,
        finished: status && status === 'finished',
        groupBy,
        businessUnitId: unit,
      });
      if (!current()) return;
      setSummary(res.summary);
      setCounts(res.statusCounts);
      setGroups(res.groups);
    } catch (e) {
      if (!current()) return;
      setSummary(undefined);
      setGroups([]);
      setError(readBizError(e).message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [range, unit, ownerId, customerType, status, groupBy, latest]);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const groupTitle =
    groupBy === 'OWNER' ? '业务员' : groupBy === 'CUSTOMER' ? '客户' : '月份';
  const columns: TableColumnsType<ProfitGroup> = [
    {
      title: groupTitle,
      key: 'label',
      width: groupBy === 'CUSTOMER' ? 200 : 160,
      fixed: 'left',
      render: (_, g) =>
        groupBy === 'CUSTOMER' ? (
          <CustomerCell
            name={g.label}
            country={g.country}
            type={g.customerType}
            contact={g.customerContact}
          />
        ) : (
          <b style={{ color: palette.ink }}>{g.label}</b>
        ),
    },
    {
      title: '订单数',
      key: 'count',
      width: 80,
      render: (_, g) => (
        <div>
          {g.totals.orderCount}
          <div style={{ fontSize: 12, color: palette.mute }}>
            新 {g.totals.newOrderCount} · 老 {g.totals.oldOrderCount}
          </div>
        </div>
      ),
    },
    {
      title: '收入',
      key: 'revenue',
      width: 115,
      align: 'right',
      sorter: (a, b) => a.totals.revenue - b.totals.revenue,
      // 新老客户、线上线下是收入的次要拆分：悬停看，不单占列（统计页分组表各列合起来看、不接列设置，用户决定 6）
      // 数字放在原生 button 里（表格中是墨色、不像链接）：键盘 Tab 到它、触屏点它也能看到拆分（复审：<b> 原来拿不到焦点）
      render: (_, g) => (
        <Tooltip
          trigger={['hover', 'focus']}
          title={
            <div style={{ ...num, ...nowrap }}>
              <div>
                新客户 {cny(g.totals.newRevenue)} · 老客户{' '}
                {cny(g.totals.oldRevenue)}
              </div>
              <div>
                线上 {cny(g.totals.onlineRevenue)} · 线下{' '}
                {cny(g.totals.offlineRevenue)}
              </div>
              {g.totals.unreceivedRevenue > 0 && (
                <div>未到账 {cny(g.totals.unreceivedRevenue)}</div>
              )}
            </div>
          }
        >
          <button type="button" className="zhul-link" style={splitNum}>
            {formatMoney(g.totals.revenue)}
          </button>
        </Tooltip>
      ),
    },
    {
      title: '实际成本',
      key: 'cost',
      width: 115,
      align: 'right',
      render: (_, g) => <span style={num}>{formatMoney(g.totals.cost)}</span>,
    },
    {
      title: '毛利',
      key: 'profit',
      width: 115,
      align: 'right',
      sorter: (a, b) => a.totals.profit - b.totals.profit,
      render: (_, g) => (
        <Tooltip
          trigger={['hover', 'focus']}
          title={
            <div style={{ ...num, ...nowrap }}>
              新客户 {cny(g.totals.newProfit)} · 老客户{' '}
              {cny(g.totals.oldProfit)}
            </div>
          }
        >
          <button
            type="button"
            className="zhul-link"
            style={{ ...splitNum, color: profitOf(g.totals.profit) }}
          >
            {formatMoney(g.totals.profit)}
          </button>
        </Tooltip>
      ),
    },
    {
      title: '毛利率',
      key: 'rate',
      width: 85,
      align: 'right',
      sorter: (a, b) => (a.totals.profitRate ?? 0) - (b.totals.profitRate ?? 0),
      render: (_, g) => rateText(g.totals.profitRate),
    },
    {
      title: '汇兑差异',
      key: 'fxDiff',
      width: 95,
      align: 'right',
      render: (_, g) => <GainText value={g.totals.fxDiff} />,
    },
    {
      title: '结汇后利润',
      key: 'profitAfterFx',
      width: 115,
      align: 'right',
      sorter: (a, b) => a.totals.profitAfterFx - b.totals.profitAfterFx,
      render: (_, g) => (
        <b style={{ ...num, color: profitOf(g.totals.profitAfterFx) }}>
          {formatMoney(g.totals.profitAfterFx)}
        </b>
      ),
    },
    {
      title: '暂估',
      align: 'right' as const,
      key: 'estimated',
      width: 60,
      render: (_, g) =>
        g.totals.estimatedCount ? (
          <Pill tone="orange">{g.totals.estimatedCount}</Pill>
        ) : (
          <span style={{ color: palette.mute }}>0</span>
        ),
    },
  ];

  // 展开的订单子表（UI-139 第 6 批 C10）：原来 1290 宽、可见约 993，毛利率和结算在屏幕外、单号滚走后不知道是哪张。
  // 销售日期与业务员并到单号下、毛利率并到毛利下，还差的项收进悬停：1366 宽从收入到利润状态都看得到，算式不断开
  const orderColumns: TableColumnsType<ProfitOrderRow> = [
    {
      title: '订单 · 日期 · 业务员',
      dataIndex: 'soNo',
      width: 170,
      fixed: 'left',
      render: (v: string, r) => (
        <div style={{ whiteSpace: 'nowrap' }}>
          <CopyText text={v}>
            <button
              type="button"
              className="zhul-link"
              onClick={() => history.push(`/sales/orders/${r.soId}`)}
            >
              {v}
            </button>
          </CopyText>
          <div style={{ fontSize: 12, color: palette.mute }}>
            {[r.salesDate, r.ownerName].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      title: '客户',
      dataIndex: 'customerName',
      width: 190,
      render: (v: string | undefined, r) => (
        <CustomerCell
          name={v}
          country={r.customerCountry}
          type={r.customerType}
          contact={r.customerContact}
        />
      ),
    },
    {
      title: '收入',
      dataIndex: 'revenue',
      width: 95,
      align: 'right',
      render: (v: number) => <span style={num}>{formatMoney(v)}</span>,
    },
    {
      title: '实际成本',
      dataIndex: 'cost',
      width: 95,
      align: 'right',
      render: (v: number) => <span style={num}>{formatMoney(v)}</span>,
    },
    {
      title: '毛利 · 毛利率',
      dataIndex: 'profit',
      width: 105,
      align: 'right',
      render: (v: number, r) => (
        <div style={{ color: profitOf(v) }}>
          <b style={num}>{formatMoney(v)}</b>
          <div style={{ ...num, fontSize: 12 }}>{rateText(r.profitRate)}</div>
        </div>
      ),
    },
    {
      title: '汇兑差异',
      dataIndex: 'fxDiff',
      width: 85,
      align: 'right',
      render: (v: number) => <GainText value={v} />,
    },
    {
      title: '结汇后利润',
      dataIndex: 'profitAfterFx',
      width: 100,
      align: 'right',
      render: (v: number) => (
        <b style={{ ...num, color: profitOf(v) }}>{formatMoney(v)}</b>
      ),
    },
    {
      title: '利润状态',
      key: 'finished',
      width: 95,
      render: (_, r) => (
        <div>
          <ProfitStatusPill finished={r.finished} />
          {!r.finished && (
            <Tooltip
              trigger={['hover', 'focus']}
              title={r.pending.map((x) => <div key={x}>{x}</div>)}
            >
              <button
                type="button"
                className="zhul-link"
                style={{
                  display: 'block',
                  fontSize: 12,
                  color: palette.mute,
                  cursor: 'help',
                }}
              >
                还差 {r.pending.length} 项
              </button>
            </Tooltip>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: rowActionsWidth(1),
      fixed: 'right',
      render: (_, r) => (
        <RowActions
          inline={[
            {
              key: 'detail',
              label: '利润明细',
              icon: <Calculator size={18} />,
              onClick: () => history.push(orderProfitPath(r.soId)),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader help={HELP.page} extra={<OrderProfitSearch />} />
      {/* 统计条件选了就生效 */}
      <FilterCard
        moreCount={customerType == null ? 0 : 1}
        more={
          <FilterField label="新 / 老客户">
            <Select
              allowClear
              placeholder="全部"
              aria-label="新 / 老客户"
              value={customerType}
              onChange={setCustomerType}
              options={[
                { value: 1, label: '新客户' },
                { value: 2, label: '老客户' },
              ]}
            />
          </FilterField>
        }
      >
        <FilterField label="统计期间" span="auto">
          <StatsRangeFilter value={range} onChange={setRange} />
        </FilterField>
        <FilterField label="业务员">
          <Select
            allowClear
            placeholder="全部"
            aria-label="业务员"
            value={ownerId}
            onChange={setOwnerId}
            options={users}
            showSearch={{ optionFilterProp: 'label' }}
          />
        </FilterField>
        <FilterField label="利润状态">
          <StatusSelect<'finished' | 'estimated'>
            aria-label="利润状态"
            value={status}
            onChange={setStatus}
            options={[
              {
                value: 'finished',
                label: '最终',
                count: counts?.finished,
              },
              { value: 'estimated', label: '暂估', count: counts?.estimated },
            ]}
          />
        </FilterField>
        {/* 事业部放在业务员后面：期间加业务员在 1366 宽排满第一行，事业部分段放不下时整格换到第二行（C12） */}
        {bu.enabled && (
          <FilterField label="事业部" span="auto">
            <StatsUnitSwitch info={bu} value={unit} onChange={setUnit} />
          </FilterField>
        )}
      </FilterCard>
      {/* 汇总条始终渲染，数据未到或取失败时显示「—」，不晚出现把表格顶下去（UI-139 C15） */}
      <SummaryBar
        items={[
          {
            key: 'revenue',
            label: '收入',
            value: summary?.revenue,
            currency: 'CNY',
            sub:
              summary &&
              `线上 ${cny(summary.onlineRevenue)} · 线下 ${cny(summary.offlineRevenue)}`,
          },
          {
            key: 'cost',
            op: '-',
            label: '实际成本',
            value: summary?.cost,
            currency: 'CNY',
          },
          {
            key: 'profit',
            op: '=',
            label: '毛利',
            value: summary && (
              <span style={{ color: profitOf(summary.profit) }}>
                {cny(summary.profit)}
              </span>
            ),
            sub: summary && `毛利率 ${rateText(summary.profitRate)}`,
          },
          {
            key: 'fxDiff',
            op: '+',
            label: '汇兑差异',
            help: HELP.fx,
            value: summary && (
              <span style={{ color: profitOf(summary.fxDiff) }}>
                {signedAmount(summary.fxDiff, 'CNY')}
              </span>
            ),
          },
          {
            key: 'profitAfterFx',
            op: '=',
            label: '结汇后利润',
            value: summary && (
              <span style={{ color: profitOf(summary.profitAfterFx) }}>
                {cny(summary.profitAfterFx)}
              </span>
            ),
          },
          {
            key: 'orders',
            label: '订单数',
            value: summary?.orderCount,
            sub: summary && `成交客户 ${summary.customerCount}`,
          },
          {
            key: 'estimated',
            label: '暂估',
            help: HELP.estimated,
            value: !summary ? undefined : summary.estimatedCount ? (
              <Pill tone="orange">
                <TriangleAlert size="1em" /> {summary.estimatedCount} 单
              </Pill>
            ) : (
              '0 单'
            ),
          },
        ]}
      />
      <MainCard
        left={
          <>
            <span>分组</span>
            <HelpTip title={HELP.table} />
            {/* 整表都是人民币：币种写在标题旁，单元格只写数字（S12） */}
            <span
              style={{ fontSize: 12, fontWeight: 400, color: palette.mute }}
            >
              金额单位 CNY
            </span>
          </>
        }
        right={
          <Segmented<string>
            aria-label="分组方式"
            value={groupBy}
            onChange={(v) => setGroupBy(v as ProfitQuery['groupBy'])}
            options={[
              { label: '按月份', value: 'MONTH' },
              { label: '按业务员', value: 'OWNER' },
              { label: '按客户', value: 'CUSTOMER' },
            ]}
          />
        }
      >
        <Table<ProfitGroup>
          rowKey="key"
          loading={loading}
          columns={columns}
          dataSource={groups}
          pagination={false}
          scroll={{ x: tableScrollX(columns) }}
          locale={{
            emptyText: error
              ? listEmpty({ error, onRetry: load })
              : statsEmpty('这段时间没有订单', loading, range, setRange),
          }}
          expandable={{
            expandRowByClick: true,
            expandedRowRender: (g) => (
              <Table<ProfitOrderRow>
                rowKey="soId"
                size="small"
                columns={orderColumns}
                dataSource={g.orders}
                pagination={{
                  pageSize: 10,
                  hideOnSinglePage: true,
                  showSizeChanger: false,
                  showTotal: (t) => `共 ${t} 条`,
                }}
                scroll={{ x: tableScrollX(orderColumns) }}
              />
            ),
          }}
        />
      </MainCard>
    </div>
  );
};

export default ProfitStatsPage;
