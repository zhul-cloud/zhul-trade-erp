import { history } from '@umijs/max';
import { Segmented } from 'antd';
import dayjs from 'dayjs';
import React, { useState } from 'react';
import { DeltaPill } from '@/components/MetricCard';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import type { Block } from './BlockWidget';
import { fmt } from './BlockWidget';
import TrendBars from './TrendBars';
import { MoreLink, useWidgetData, WidgetCard } from './WidgetCard';

/** 柱图上的短金额：一万以上写「4.7万」 */
const short = (v: number) =>
  v >= 10000
    ? `${Number((v / 10000).toFixed(1)).toLocaleString('zh-CN')}万`
    : Math.round(v).toLocaleString('zh-CN');

/**
 * 每日下单（openspec feedback-1202-insights，原型 P1）：左边今天的单数、下单金额（较昨天）、预计毛利与毛利率，
 * 右边每天的下单金额（默认本月，可切到近 30 天，12-04 反馈第 12 条），悬停看当天单数、金额与预计毛利。
 * 老板看板按所选事业部，业务负责人看板按团队范围。
 */
const DailyOrdersWidget: React.FC = () => {
  const { palette } = useAppTheme();
  const { data, error, reload } = useWidgetData<{ blocks: Block[] }>(
    'daily-orders',
  );
  const blocks = data?.blocks ?? [];
  const metrics = blocks.find((b) => b.type === 'metrics')?.metrics ?? [];
  const pick = (label: string) => metrics.find((m) => m.label === label);
  const count = Number(pick('今天下单')?.value ?? 0);
  const yesterdayCount = Number(pick('昨天下单')?.value ?? 0);
  const amount = pick('下单金额');
  const profit = pick('预计毛利');
  const rate = pick('预计毛利率');
  const bars = blocks.find((b) => b.type === 'bars')?.bars;
  const [range, setRange] = useState<'month' | '30d'>('month');
  // 接口返回近 30 天与本月的并集，最后一根是今天：按所选范围取末尾的天数
  const n = range === 'month' ? dayjs().date() : 30;
  const tail = <T,>(list?: T[]) => (list ?? []).slice(-n);
  const rangeName = range === 'month' ? '本月' : '近 30 天';
  const today = dayjs().format('YYYY-MM-DD');
  const label: React.CSSProperties = { fontSize: 13, color: palette.mute };
  const money: React.CSSProperties = {
    fontSize: 16,
    fontWeight: 600,
    color: palette.ink,
  };
  return (
    <WidgetCard
      title="每日下单"
      help="进行中与已完成的销售订单按销售日期计入，不含售后补发、已取消；金额按订单汇率折人民币；预计毛利与订单详情的订单毛利同口径"
      extra={
        <MoreLink
          onClick={() =>
            history.push(`/sales/orders?dateFrom=${today}&dateTo=${today}`)
          }
        >
          查看今天的订单
        </MoreLink>
      }
      loading={!data}
      error={error}
      onRetry={reload}
      // 今天和本月、近 30 天都没有下单时折成一行空态（用户决定 4）；只有今天为 0 时照常画柱图
      empty={
        !!data &&
        count === 0 &&
        (bars?.values ?? []).every((v) => !(Number(v) > 0)) && {
          text: '本月和近 30 天还没有下单',
        }
      }
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 32,
          minHeight: 0,
        }}
      >
        <div
          style={{
            flex: '0 0 260px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={label}>今天</div>
          {count > 0 ? (
            <>
              <div
                className="num"
                style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}
              >
                <span
                  style={{
                    fontSize: 28,
                    fontWeight: 600,
                    lineHeight: '35px',
                    color: palette.ink,
                  }}
                >
                  {count}
                </span>
                <span style={label}>单</span>
              </div>
              <div>
                <div style={label}>下单金额</div>
                <div
                  className="num"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <span style={money}>
                    {formatAmount(Number(amount?.value ?? 0), 'CNY')}
                  </span>
                  {amount?.delta !== null && amount?.delta !== undefined && (
                    <DeltaPill
                      value={amount.delta}
                      text={`${Math.abs(amount.delta)}%`}
                      suffix="较昨天"
                    />
                  )}
                </div>
              </div>
              <div>
                <div style={label}>预计毛利</div>
                <div
                  className="num"
                  style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}
                >
                  <span style={money}>
                    {formatAmount(Number(profit?.value ?? 0), 'CNY')}
                  </span>
                  <span style={{ fontSize: 12, color: palette.mute }}>
                    毛利率 {fmt(rate?.value, 'percent')}
                  </span>
                </div>
              </div>
            </>
          ) : (
            // 今天还没下单（原型 P1c）：标题 20/600 靠上，下面一行昨天的单数与金额作参照
            <div>
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 600,
                  lineHeight: '28px',
                  color: palette.ink,
                }}
              >
                今天还没有下单
              </div>
              <div style={{ ...label, marginTop: 4 }}>
                {yesterdayCount > 0
                  ? `昨天 ${yesterdayCount} 单 · ${formatAmount(Number(amount?.previous ?? 0), 'CNY')}`
                  : '昨天也没有下单'}
              </div>
            </div>
          )}
          <span style={{ flex: 1 }} />
          <div style={{ fontSize: 12, color: palette.mute }}>
            采购、运费结算前按估算成本计算
          </div>
        </div>
        <div
          style={{
            flex: '1 1 360px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span style={label}>{rangeName}下单金额</span>
            <Segmented<'month' | '30d'>
              size="small"
              value={range}
              onChange={setRange}
              aria-label="统计范围"
              options={[
                { value: 'month', label: '本月' },
                { value: '30d', label: '近 30 天' },
              ]}
            />
          </div>
          <TrendBars
            name={`${rangeName}下单金额`}
            labels={tail(bars?.labels)}
            values={tail(bars?.values).map(Number)}
            tips={bars?.tips ? tail(bars.tips) : undefined}
            short={short}
            full={(v) => fmt(v, 'money')}
            emptyText={
              // 月初本月还没有下单、近 30 天有：给下一步，不只留一句话（UI-139 决定 4 与 12-03 决定 2「空态给看上个月」）
              range === 'month' &&
              (bars?.values ?? []).slice(-30).some((v) => Number(v) > 0) ? (
                <span>
                  本月还没有下单 ·{' '}
                  <button
                    type="button"
                    className="zhul-link"
                    onClick={() => setRange('30d')}
                  >
                    看近 30 天
                  </button>
                </span>
              ) : (
                `${rangeName}还没有下单`
              )
            }
            ends
          />
        </div>
      </div>
    </WidgetCard>
  );
};

export default DailyOrdersWidget;
