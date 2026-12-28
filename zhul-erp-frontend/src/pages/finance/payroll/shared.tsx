import { InputNumber, type InputNumberProps } from 'antd';
import React from 'react';
import { Pill } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { formatAmount } from '@/utils/format';
import { trim } from './calc';
import { PART_TIME, PAY_MODE, type PayLine, SHEET_STATUS } from './service';

export const num: React.CSSProperties = {
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
};

type PillTone = React.ComponentProps<typeof Pill>['tone'];
export const SHEET_META: Record<number, { label: string; tone: PillTone }> = {
  [SHEET_STATUS.DRAFT]: { label: '草稿', tone: 'gray' },
  [SHEET_STATUS.SETTLED]: { label: '待发放', tone: 'orange' },
  [SHEET_STATUS.PARTIAL]: { label: '部分发放', tone: 'orange' },
  [SHEET_STATUS.PAID]: { label: '已发放', tone: 'green' },
  [SHEET_STATUS.VOIDED]: { label: '已作废', tone: 'mute' },
};

export const SheetStatusPill: React.FC<{ status: number }> = ({ status }) => (
  <Pill tone={SHEET_META[status]?.tone ?? 'mute'}>
    {SHEET_META[status]?.label ?? '—'}
  </Pill>
);

/** 表格里的金额：表头已写 CNY，单元格只写数字 */
export const plain = (v?: number | null) =>
  formatAmount(v ?? 0, 'CNY').replace('CNY ', '');

export const CHANNELS: Record<number, string> = {
  1: '支付宝',
  2: '微信',
  3: '银行卡',
};

/** P2 · 全职；固定总额的岗位写「固定总额」 */
export const lineKind = (l: PayLine) =>
  `${l.gradeCode} · ${
    l.payMode === PAY_MODE.FIXED
      ? '固定总额'
      : l.employmentType === PART_TIME
        ? '兼职'
        : '全职'
  }`;

/** 两行单元格：主信息加次要信息 */
export const TwoLine: React.FC<{
  main: React.ReactNode;
  sub?: React.ReactNode;
  strong?: boolean;
}> = ({ main, sub, strong }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      <div style={{ color: palette.ink, fontWeight: strong ? 600 : undefined }}>
        {main}
      </div>
      {sub && <div style={{ fontSize: 12, color: palette.mute }}>{sub}</div>}
    </div>
  );
};

/** 弹窗标题加一行说明对象的小字 */
export const DialogTitle: React.FC<{
  children: React.ReactNode;
  sub?: React.ReactNode;
}> = ({ children, sub }) => {
  const { palette } = useAppTheme();
  return (
    <div>
      {children}
      {sub && (
        <div style={{ fontSize: 13, fontWeight: 400, color: palette.mute }}>
          {sub}
        </div>
      )}
    </div>
  );
};

/** 金额输入：不为负、两位小数 */
export const Money: React.FC<InputNumberProps<number>> = (props) => (
  <InputNumber<number>
    min={0}
    max={99999999}
    precision={2}
    controls={false}
    {...props}
    style={{ width: '100%', ...props.style }}
  />
);

/** 比例输入：界面填百分数，取值是小数（0.6 → 0.006） */
export const PercentInput: React.FC<
  Omit<InputNumberProps<number>, 'value' | 'onChange'> & {
    value?: number | null;
    onChange?: (v: number | null) => void;
  }
> = ({ value, onChange, ...props }) => (
  <InputNumber<number>
    min={0}
    max={100}
    precision={4}
    formatter={(v) => (v == null || `${v}` === '' ? '' : `${Number(v)}`)}
    controls={false}
    suffix="%"
    {...props}
    value={value == null ? null : trim(Number(value) * 100, 4)}
    onChange={(v) => onChange?.(v == null ? null : trim(v / 100, 6))}
    style={{ width: '100%', ...props.style }}
  />
);

export const grid = (cols: number): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
  gap: 12,
});
