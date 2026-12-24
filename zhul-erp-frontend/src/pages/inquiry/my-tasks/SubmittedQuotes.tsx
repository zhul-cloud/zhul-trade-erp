import { Button } from 'antd';
import dayjs from 'dayjs';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import React from 'react';
import { ProofLinks } from '@/pages/finance/payables/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import {
  ConditionPill,
  LeadTimeText,
  Pill,
  TaxHint,
} from '../shared/components';
import { channelLabel, noStockText } from '../shared/constants';
import type { MyQuote, MyTaskItem } from '../shared/service';
import { rejectedSupplements } from './SupplementModal';

/** 已提交的回价：已提交，或兼职提交后待审核 */
export const isSubmitted = (q: MyQuote) => q.status === 2 || q.status === 3;

/**
 * 型号已提交的回价（只读）。报给客户后补充的记录标「报价后补充」，没被报价单取用时可以删除；
 * 兼职补充后被退回的单独成块，写明原因并在这里重新提交。
 */
const SubmittedQuotes: React.FC<{
  item: MyTaskItem;
  /** 回价需要审核（兼职采购） */
  review: boolean;
  onRemove: (q: MyQuote) => void;
  /** 补充新渠道，或修改被退回的补充 */
  onAdd: () => void;
}> = ({ item, review, onRemove, onAdd }) => {
  const { palette } = useAppTheme();
  const submitted = item.quotes.filter(isSubmitted);
  const rejected = item.locked ? rejectedSupplements(item) : [];
  const small = { color: palette.mute, fontSize: 12 };
  const row = (q: MyQuote) => (
    <div
      key={q.id}
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '4px 12px',
        padding: '6px 12px',
        borderRadius: 10,
        background: palette.inset,
        fontSize: 13,
      }}
    >
      {q.noStock ? (
        <span style={{ color: palette.mute }}>
          {noStockText(q.noStockReasonName, q.note)}
        </span>
      ) : (
        <>
          <b style={{ color: palette.ink, minWidth: 90 }}>
            {formatAmount(q.unitPrice)}
          </b>
          <TaxHint
            taxIncluded={q.taxIncluded}
            taxRate={q.taxRate}
            unitPrice={q.unitPrice}
          />
          <ConditionPill value={q.itemCondition} />
          <span>
            {channelLabel(q.channel)} · {q.shopName || '—'}
          </span>
          <span style={{ color: palette.sub }}>
            <LeadTimeText value={q.leadTime} fallback="" />
          </span>
          {q.recommended && (
            <Pill tone="green">{review ? '负责人选为推荐' : '推荐'}</Pill>
          )}
          {q.supplement && <Pill tone="gray">报价后补充</Pill>}
          {q.supplement && q.status === 3 && <Pill tone="orange">待审核</Pill>}
          {q.freeShipping === false && <Pill tone="orange">不包邮</Pill>}
        </>
      )}
      {(q.attachments?.length ?? 0) > 0 && (
        <ProofLinks files={q.attachments ?? []} />
      )}
      {q.supplement && q.usedByQuotationNo && (
        <span style={{ ...small, marginLeft: 'auto' }}>
          {q.usedByQuotationNo} 已取用
        </span>
      )}
      {q.deletable && (
        <Button
          size="small"
          type="text"
          style={{ marginLeft: 'auto' }}
          icon={<Trash2 size="1em" />}
          aria-label={`删除补充的报价 ${formatAmount(q.unitPrice)}`}
          onClick={() => onRemove(q)}
        />
      )}
    </div>
  );
  const first = rejected[0];
  const waitingOwner =
    item.costManual &&
    submitted.some(
      (q) => q.supplement && q.recommended && !q.usedByQuotationNo,
    );
  // 被退回的先在下面的「修改」里处理，不同时给两个入口
  const addable = item.supplementAllowed && !first;
  if (submitted.length === 0 && !first && !addable && !item.supplementBlocked)
    return null;
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
      {(submitted.length > 0 || addable) && (
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 24 }}>
          {submitted.length > 0 && <span style={small}>已提交</span>}
          {addable && (
            <Button
              size="small"
              style={{ marginLeft: 'auto' }}
              icon={<Plus size="1em" />}
              onClick={onAdd}
            >
              补充新渠道
            </Button>
          )}
        </div>
      )}
      {submitted.map(row)}
      {waitingOwner && (
        <span style={{ color: palette.sub, fontSize: 12 }}>
          成本价由采购负责人指定，需要时请负责人改选
        </span>
      )}
      {first && (
        <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              color: palette.ink,
            }}
          >
            <TriangleAlert
              size={14}
              aria-hidden
              style={{ flex: 'none', color: palette.orange }}
            />
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              补充的报价被退回：{first.reviewNote}
            </span>
            {item.reviewedByName && (
              <span style={{ ...small, flex: 'none' }}>
                {item.reviewedByName}
                {item.reviewedAt
                  ? ` · ${dayjs(item.reviewedAt).format('MM-DD HH:mm')}`
                  : ''}
              </span>
            )}
            {item.supplementAllowed && (
              <Button
                size="small"
                style={{ marginLeft: 'auto', flex: 'none' }}
                onClick={onAdd}
              >
                修改
              </Button>
            )}
          </div>
          {rejected.map(row)}
        </div>
      )}
      {item.supplementBlocked && (
        <span style={small}>{item.supplementBlocked}</span>
      )}
    </div>
  );
};

export default SubmittedQuotes;
