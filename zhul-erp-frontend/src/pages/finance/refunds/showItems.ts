import type { RefundRequestItem } from './service';

/** 型号行：退货的型号、不再发货的型号 */
export const isModelLine = (x: RefundRequestItem) =>
  x.lineType === 1 || x.lineType === 3;

/** 后端自动生成的占位行名称：仅退款没填分项时为「退款」，余额提现为「余额提现」，退款单没有明细时为原因名称 */
const PLACEHOLDER_NAMES = ['退款', '余额提现'];

/**
 * 退款申请、退款单是否显示明细卡（UI-139 C14）。
 * 只有一行后端自动生成的占位行（没有型号、没有说明，名称是「退款」「余额提现」或原因名称）时，
 * 那一行就是原因和金额，和基本信息重复，不显示；业务员手填的分项（哪怕只有一行）照常显示。
 */
export function showRefundItems(
  items: RefundRequestItem[],
  reasonName?: string,
): boolean {
  if (items.length !== 1) return items.length > 1;
  const [x] = items;
  if (isModelLine(x) || x.note?.trim()) return true;
  const name = x.itemName?.trim() ?? '';
  return !(
    PLACEHOLDER_NAMES.includes(name) ||
    (!!reasonName && name === reasonName)
  );
}
