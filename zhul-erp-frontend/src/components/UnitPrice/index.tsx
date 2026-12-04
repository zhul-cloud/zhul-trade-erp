import { Tooltip } from 'antd';
import React from 'react';
import { formatMoney, formatUnitPriceFull } from '@/utils/format';

/** 单价超出两位小数的部分是否有意义（存储为 6 位，92.000000 这类不用提示） */
export const hasExtraDigits = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === '') return false;
  const n = Number(value);
  return Number.isFinite(n) && Number(n.toFixed(2)) !== Number(n.toFixed(6));
};

/**
 * 单价：格子里统一显示两位小数、千分位（与金额同一种写法），悬停看全精度（存储 6 位，去掉末尾的 0）。
 * 用户决定 6（2026-12-03）：库存、流水、出库详情的单价原来直接显示 92.000000，像汇率又像出错。
 * 用法：`render: (v: number) => <UnitPrice value={v} />`；币种写在表头「单价（CNY）」。
 * 只有两位以外还有非零小数时才挂悬停提示；空值显示「—」。汇率不用它，用 formatRate（6 位）。
 */
export const UnitPrice: React.FC<{
  value: number | string | null | undefined;
}> = ({ value }) => {
  const text = formatMoney(value);
  if (!hasExtraDigits(value)) return <span className="num">{text}</span>;
  return (
    <Tooltip title={`单价 ${formatUnitPriceFull(value)}`}>
      <span className="num">{text}</span>
    </Tooltip>
  );
};

export default UnitPrice;
