import React from 'react';
import { CellAlert } from '@/components/CellAlert';
import { Pill } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { PAY_WAY_TONE } from '../payables/payMethod';
import { PAY_CHANNEL_NAMES } from '../payables/payQr';
import { METHOD, type Payment } from '../payables/service';

/**
 * 付款单的单元格：付款列表和供应商详情「付款」页签共用（UI-139 第 4 批，原型 R46 方案 B），两处同一套写法。
 */

/** 状态：有效 / 已作废，作废的第二行写原因；月度费用自动付款没传截图的提醒补传 */
export const PaymentStatusCell: React.FC<{ row: Payment }> = ({ row: r }) => {
  const { palette } = useAppTheme();
  return r.voided ? (
    <div>
      <Pill tone="mute">已作废</Pill>
      <div style={{ fontSize: 12, color: palette.mute }}>{r.voidReason}</div>
    </div>
  ) : (
    <div>
      <Pill tone="green">有效</Pill>
      {r.proofMissing && (
        <div>
          <CellAlert>未传截图</CellAlert>
        </div>
      )}
    </div>
  );
};

/** 付款方式：公司对公 / 员工垫付 / 私对私（· 支付宝、微信）/ 账户扣款；退款没有付款方式写「—」 */
export const PaymentMethodCell: React.FC<{ row: Payment }> = ({ row: r }) =>
  r.kind === 2 ? (
    <>—</>
  ) : r.method === METHOD.ADVANCE ? (
    <Pill tone={PAY_WAY_TONE.advance}>员工垫付</Pill>
  ) : r.method === METHOD.DEDUCT ? (
    <Pill tone={PAY_WAY_TONE.deduct}>账户扣款</Pill>
  ) : r.method === METHOD.PRIVATE ? (
    <Pill tone={PAY_WAY_TONE.private}>
      私对私
      {r.payChannel && r.payChannel !== 1
        ? ` · ${PAY_CHANNEL_NAMES[r.payChannel]}`
        : ''}
    </Pill>
  ) : (
    <Pill tone={PAY_WAY_TONE.public}>公司对公</Pill>
  );
