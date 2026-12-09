import { Landmark, Store, UserRound } from 'lucide-react';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { METRIC_FAMILY, type MetricFamily } from '@/theme/palette';
import { FUND_CATEGORY } from '@/utils/fundAccount';

/** 资金账户三类的图标与色系：平台蓝、个人青、公司紫，全站一致（类别图标块用多色，CLAUDE.md「配色」） */
export const FUND_CATEGORY_LOOK: Record<
  number,
  { icon: React.FC<{ size?: number }>; family: MetricFamily }
> = {
  [FUND_CATEGORY.PLATFORM]: { icon: Store, family: 'blue' },
  [FUND_CATEGORY.PERSONAL]: { icon: UserRound, family: 'cyan' },
  [FUND_CATEGORY.COMPANY]: { icon: Landmark, family: 'purple' },
};

/** 分类图标块：分组标题、账户流水页头用 */
export const FundCategoryIcon: React.FC<{
  category: number;
  size?: number;
}> = ({ category, size = 24 }) => {
  const { mode } = useAppTheme();
  const look = FUND_CATEGORY_LOOK[category] ?? FUND_CATEGORY_LOOK[3];
  const [color, soft] = METRIC_FAMILY[mode][look.family];
  const Icon = look.icon;
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: Math.round(size / 3.5),
        display: 'grid',
        placeItems: 'center',
        background: soft,
        color,
      }}
    >
      <Icon size={Math.round(size * 0.58)} />
    </span>
  );
};

export default FundCategoryIcon;
