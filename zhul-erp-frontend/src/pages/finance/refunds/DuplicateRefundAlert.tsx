import { Link } from '@umijs/max';
import { Alert } from 'antd';
import React from 'react';
import { formatAmount } from '@/utils/format';
import type { RefundBrief } from './service';

/** 一条已有记录：单号 · 金额 · 原因 · 状态 · 日期 */
export const refundBriefText = (b: RefundBrief, currency: string) =>
  [
    formatAmount(b.amount, currency),
    b.reasonName,
    b.statusName,
    b.date?.slice(0, 10),
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * 同一订单已有退款单或进行中的退款申请时的警告（UI-139 第 7 批 N7：同订单已经退过 USD 18.50，
 * 又来一张同金额同原因的申请，原来只在 12 号灰字里写「已退 USD 18.50」）。
 * 写明单号与金额，让人确认不是同一笔；提出申请、执行退款、登记退款和申请详情共用。
 * links 为 true 时单号可以点开（页面上用；弹窗里点开会离开弹窗，只写文字）。
 * 退款单按同一 PI 下所有订单算（含取消重转前的旧订单），不在本单（soNo）上的写出所在订单号。
 */
export const DuplicateRefundAlert: React.FC<{
  refunds?: RefundBrief[];
  requests?: RefundBrief[];
  currency: string;
  /** 确认后要做的事：提交、审批、执行、登记 */
  verb: string;
  /** 本单订单号：退款单不在本单上时写出它所在的订单 */
  soNo?: string;
  links?: boolean;
  style?: React.CSSProperties;
}> = ({ refunds = [], requests = [], currency, verb, soNo, links, style }) => {
  if (refunds.length === 0 && requests.length === 0) return null;
  const elsewhere = (b: RefundBrief) =>
    Boolean(soNo && b.soNo && b.soNo !== soNo);
  const what = [
    refunds.length > 0 && `退款单 ${refunds.length} 张`,
    requests.length > 0 && `进行中的退款申请 ${requests.length} 张`,
  ]
    .filter(Boolean)
    .join('、');
  const no = (b: RefundBrief, href: string) =>
    links ? <Link to={href}>{b.no}</Link> : <b>{b.no}</b>;
  return (
    <Alert
      type="warning"
      showIcon
      style={style}
      title={`这张订单${refunds.some(elsewhere) ? '（含同一 PI 的旧订单）' : ''}已有${what}，确认不是同一笔再${verb}`}
      description={
        <div style={{ display: 'grid', gap: 2 }}>
          {refunds.map((b) => (
            <div key={`f${b.id}`}>
              退款单 {no(b, `/finance/refunds/${b.id}`)} ·{' '}
              {elsewhere(b) && `订单 ${b.soNo} · `}
              {refundBriefText(b, currency)}
            </div>
          ))}
          {requests.map((b) => (
            <div key={`q${b.id}`}>
              退款申请 {no(b, `/finance/refunds/requests/${b.id}`)} ·{' '}
              {refundBriefText(b, currency)}
            </div>
          ))}
        </div>
      }
    />
  );
};

export default DuplicateRefundAlert;
