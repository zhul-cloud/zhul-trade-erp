import { Alert, Button } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { REFUND_BANK, REFUND_METHODS, REFUND_TO_CREDIT } from './service';

/** 有平台收款的订单不能走银行汇款（spec finance/customer-refund）；登记、申请、退货三处共用 */
export const refundMethodDisabled = (
  info: { hasPlatformReceipt: boolean } | undefined,
  method: number,
) => !!info?.hasPlatformReceipt && method === REFUND_BANK;

/**
 * 可退金额与收款渠道没加载出来：说明原因并可重试。这时不能提交——不知道有没有平台收款，
 * 默认去向和「先核对平台」的提醒都不成立（登记、申请、退货三处共用）
 */
export const RefundInfoError: React.FC<{
  error?: string;
  onRetry: () => void;
}> = ({ error, onRetry }) =>
  error ? (
    <Alert
      type="error"
      showIcon
      title={`可退金额没能加载：${error}`}
      action={
        <Button size="small" onClick={onRetry}>
          重试
        </Button>
      }
    />
  ) : null;

/** 平台收款转客户余额时的提醒：平台上还有进行中的退款会退两次 */
export const PlatformCreditAlert: React.FC<{
  info?: { hasPlatformReceipt: boolean };
  method: number;
}> = ({ info, method }) =>
  info?.hasPlatformReceipt && method === REFUND_TO_CREDIT ? (
    <Alert
      type="warning"
      showIcon
      title="先确认平台上没有进行中的退款，避免退两次"
    />
  ) : null;

/** 退款去向：三张卡片点选，登记退款与申请退款共用 */
export const RefundMethodCards: React.FC<{
  info?: { hasPlatformReceipt: boolean };
  value: number;
  onChange: (method: number) => void;
  /** 每个去向的一句说明 */
  hints: Record<number, string>;
}> = ({ info, value, onChange, hints }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 10,
        }}
      >
        {REFUND_METHODS.map((m) => {
          const disabled = refundMethodDisabled(info, m.value);
          const on = value === m.value;
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onChange(m.value)}
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: 12,
                cursor: disabled ? 'not-allowed' : 'pointer',
                ...choiceCard(palette, on, { bg: palette.inset }),
                // 不能选时只把标题置灰，原因要看得清，不整卡降透明度
                color: disabled ? palette.faint : palette.ink,
                font: 'inherit',
              }}
            >
              <div style={{ fontWeight: 600 }}>{m.label}</div>
              <div style={{ fontSize: 12, color: palette.mute }}>
                {disabled ? '平台收款的订单不能用' : hints[m.value]}
              </div>
            </button>
          );
        })}
      </div>
      <PlatformCreditAlert info={info} method={value} />
    </div>
  );
};
