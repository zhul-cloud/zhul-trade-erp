import dayjs from 'dayjs';
import type React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import TrendBars from './TrendBars';
import { useWidgetData, WidgetCard } from './WidgetCard';

/** 近 30 天每天的件数（后端 WarehouseWidgets.trend：含今天，没有的日子为 0） */
interface QtyTrend {
  trend: { date: string; qty: number }[];
  total: number;
}

/**
 * 仓库看板的近 30 天入库 / 出库（openspec warehouse-workbench）：
 * 与「近 30 天回价」同一画法，往期浅色、只亮今天，横轴只写首尾，标题行写合计。
 */
const qtyTrendWidget = (opts: {
  key: string;
  title: string;
  help: string;
  /** 读屏名称 */
  name: string;
  /** 近 30 天都是 0 时柱图里的一句话 */
  empty: string;
}): React.FC => {
  const QtyTrendWidget: React.FC = () => {
    const { palette } = useAppTheme();
    const { data, error, reload } = useWidgetData<QtyTrend>(opts.key);
    const trend = data?.trend ?? [];
    return (
      <WidgetCard
        title={opts.title}
        help={opts.help}
        extra={
          data && (
            <span style={{ color: palette.mute, fontSize: 12 }}>
              共 {data.total} 件
            </span>
          )
        }
        loading={!data}
        error={error}
        onRetry={reload}
        // 近 30 天都是 0 时折成一行空态（用户决定 4）
        empty={
          !!data && trend.every((d) => !(d.qty > 0)) && { text: opts.empty }
        }
      >
        <div style={{ flex: 1, display: 'flex' }}>
          <TrendBars
            name={opts.name}
            labels={trend.map((d, i) =>
              i === trend.length - 1 ? '今天' : dayjs(d.date).format('M月D日'),
            )}
            values={trend.map((d) => d.qty)}
            short={(v) => String(Math.round(v))}
            full={(v) => `${v} 件`}
            emptyText={opts.empty}
            ends
            minHeight={150}
          />
        </div>
      </WidgetCard>
    );
  };
  return QtyTrendWidget;
};

export const WarehouseInboundWidget = qtyTrendWidget({
  key: 'warehouse-inbound',
  title: '近 30 天入库',
  help: '每天验收入库的实收件数；已冲销的、直发货代由货代代收的不算',
  name: '近 30 天每天入库的件数',
  empty: '近 30 天还没有入库',
});

export const WarehouseOutboundWidget = qtyTrendWidget({
  key: 'warehouse-outbound',
  title: '近 30 天出库',
  help: '每天打包的件数；已撤回的、直发货代的不算',
  name: '近 30 天每天打包的件数',
  empty: '近 30 天还没有打包',
});
