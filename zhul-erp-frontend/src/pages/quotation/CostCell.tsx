import React from 'react';
import { useQuoteDicts } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { DeltaText } from '@/theme/delta';
import { formatAmount } from '@/utils/format';
import { costDelta, isTaken } from './newCost';
import type { QuotationItem, SaveQuotationItem } from './service';

/**
 * 一行文字写新旧成本价：「CNY 520.00 → CNY 460.00」；价格没变时写「更新了回价，成本价 CNY 520.00 不变」；
 * 货况不同时一起写出来，影响要不要出新版本
 */
export const costChangeText = (src: QuotationItem) => {
  const n = src.newCost;
  if (!n) return '';
  const now = formatAmount(n.costPrice, 'CNY');
  if (src.costPrice == null) return `无货 → ${now}`;
  const price =
    costDelta(src) === 0
      ? `更新了回价，成本价 ${now} 不变`
      : `${formatAmount(src.costPrice, 'CNY')} → ${now}`;
  return !src.noStock && n.itemCondition !== src.itemCondition
    ? `${price}（${src.conditionName || '未填货况'} → ${n.conditionName || '未填货况'}）`
    : price;
};

/**
 * 编辑态的采购成本价：有新成本价时在下面写新价和「取用」，货况、货期会一起变的也写出来；
 * 取用后显示新价，下面写原价并可以撤销，货况、货期的变化保留到保存。src 传没有取用过的原始资料。
 */
export const CostCell: React.FC<{
  src: QuotationItem;
  draft: SaveQuotationItem;
  /** 折成报价币种的成本价；人民币报价时不传 */
  foreign?: string;
  onTake: () => void;
  onUndo: () => void;
}> = ({ src, draft, foreign, onTake, onUndo }) => {
  const { palette } = useAppTheme();
  const { conditionLabel, leadTimeLabel } = useQuoteDicts();
  const n = src.newCost;
  const small: React.CSSProperties = { fontSize: 12, color: palette.mute };
  const cost = (v?: number | null) =>
    v == null ? (
      <span style={{ color: palette.mute }}>{src.noStock ? '无货' : '—'}</span>
    ) : (
      formatAmount(v, 'CNY')
    );
  const link = (text: string, label: string, onClick: () => void) => (
    <button
      type="button"
      className="zhul-link zhul-link-action"
      aria-label={label}
      style={{ padding: '3px 4px', marginRight: -4, fontSize: 12 }}
      onClick={onClick}
    >
      {text}
    </button>
  );
  const line: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 4,
    fontSize: 12,
    whiteSpace: 'nowrap',
  };
  /** 会一起变的货况、货期 */
  const changes = (from?: number | null, to?: number | null) =>
    !n || src.noStock
      ? null
      : [
          n.itemCondition !== src.itemCondition &&
            `${conditionLabel(src.itemCondition) || '未填货况'} → ${conditionLabel(n.itemCondition) || '未填货况'}`,
          (from ?? 0) !== (to ?? 0) &&
            `${leadTimeLabel(from) || '未填货期'} → ${leadTimeLabel(to) || '未填货期'}`,
        ]
          .filter(Boolean)
          .map((c) => (
            <div key={String(c)} style={{ fontSize: 12, color: palette.sub }}>
              {c}
            </div>
          ));
  if (n && isTaken(src, draft)) {
    return (
      <div className="num">
        {cost(n.costPrice)}
        <div style={{ ...line, color: palette.mute }}>
          <span>原 {cost(src.costPrice)}</span>
          {link('撤销', `撤销取用 ${src.model} 的新成本价`, onUndo)}
        </div>
        {changes(src.leadTime, draft.leadTime)}
      </div>
    );
  }
  if (!n) {
    return (
      <div className="num">
        {cost(src.costPrice)}
        {foreign && src.costPrice != null && <div style={small}>{foreign}</div>}
      </div>
    );
  }
  const delta = costDelta(src);
  return (
    <div className="num" title={foreign}>
      {cost(src.costPrice)}
      <div style={line}>
        {delta === 0 ? (
          <span style={{ color: palette.sub }}>成本价不变</span>
        ) : (
          <DeltaText value={delta}>
            {formatAmount(n.costPrice, 'CNY')}
          </DeltaText>
        )}
        {link('取用', `取用 ${src.model} 的新成本价`, onTake)}
      </div>
      {changes(draft.leadTime, n.leadTime)}
    </div>
  );
};
