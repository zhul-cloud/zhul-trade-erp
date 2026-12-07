import { useSearchParams } from '@umijs/max';
import { Segmented } from 'antd';
import React from 'react';
import { PageHeader } from '@/components/ListLayout';
import { useAppTheme } from '@/theme/AppTheme';
import RoiPanel from './RoiPanel';
import StatsPanel from './StatsPanel';

type View = 'count' | 'roi';

/** 商机统计：商机数量按首次接触日期看各渠道、各业务员的新增与有效；投入产出按年看各渠道的投入、成交毛利与 ROI */
const OpportunityStatsPage: React.FC = () => {
  const { palette } = useAppTheme();
  const [search, setSearch] = useSearchParams();
  const view: View = search.get('view') === 'roi' ? 'roi' : 'count';
  return (
    <div style={{ color: palette.ink }}>
      <PageHeader
        help={
          view === 'roi'
            ? '按年看每个获客渠道的投入、商机、成交订单、毛利与 ROI，决定下个月往哪里投'
            : '按首次接触日期统计每天各渠道、各业务员新增了多少商机，其中多少无效、多少有效'
        }
        extra={
          <Segmented<View>
            aria-label="视图"
            value={view}
            onChange={(v) => {
              const next = new URLSearchParams(search);
              if (v === 'roi') next.set('view', 'roi');
              else next.delete('view');
              setSearch(next, { replace: true });
            }}
            options={[
              { value: 'count', label: '商机数量' },
              { value: 'roi', label: '投入产出' },
            ]}
          />
        }
      />
      {view === 'roi' ? <RoiPanel /> : <StatsPanel />}
    </div>
  );
};

export default OpportunityStatsPage;
