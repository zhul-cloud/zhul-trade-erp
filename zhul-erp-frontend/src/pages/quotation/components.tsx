import React from 'react';
import { Card, Pill } from '@/pages/inquiry/shared/components';
import type { Tone } from '@/pages/inquiry/shared/constants';

export { Card, Pill };

export const STATUS = {
  DRAFT: 1,
  SENT: 2,
  WON: 3,
  LOST: 4,
  VOID: 5,
  PARTIAL: 6,
} as const;

export const STATUS_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '草稿', tone: 'gray' },
  // 颜色按 status-colors.md：已发出为信息色，未成交是终止状态为中性
  2: { label: '已发送', tone: 'info' },
  3: { label: '已成交', tone: 'green' },
  4: { label: '未成交', tone: 'gray' },
  5: { label: '已作废', tone: 'mute' },
  6: { label: '部分成交', tone: 'green' },
};

/** 状态下拉的顺序：按业务先后，不按枚举值（部分成交在已成交前、已作废最后） */
export const STATUS_ORDER = [1, 2, 6, 3, 4, 5] as const;

export const CHANNEL = { TEXT: 1, EXCEL: 2, PDF: 3, IMAGE: 4 } as const;

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'RUB', 'CNY'];

export const PATHS = {
  list: '/quotation/quotations',
  detail: (id: number) => `/quotation/quotations/${id}`,
  pricing: '/quotation/pricing',
};

export const QuotationStatusPill: React.FC<{ status: number }> = ({
  status,
}) => {
  const m = STATUS_META[status] ?? { label: '未知', tone: 'gray' as const };
  return <Pill tone={m.tone}>{m.label}</Pill>;
};
