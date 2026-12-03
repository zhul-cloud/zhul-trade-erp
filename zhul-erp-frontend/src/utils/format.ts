import dayjs from 'dayjs';

const numberFormatter = new Intl.NumberFormat('en-US');

/**
 * Format a number with thousand separators.
 * Replaces numeral(val).format('0,0')
 */
export const formatNumber = (val: number | string): string => {
  const parsed = Number(val);
  return Number.isFinite(parsed) ? numberFormatter.format(parsed) : '';
};

/**
 * Format a number as yuan currency string.
 * Replaces `¥ ${numeral(val).format('0,0')}`
 */
export const formatYuan = (val: number | string) => `¥ ${formatNumber(val)}`;

const amountFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * 金额统一显示为「币种代码 金额」：两位小数、千分位，如 CNY 4,120.00、USD -85.56；空值显示「—」。
 * 全系统（询盘、报价、以后的销售单 / 采购订单 / PI）都用它，不再写 ¥ / $ 符号。
 */
export const formatAmount = (
  value: number | string | null | undefined,
  currency = 'CNY',
): string => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${currency} ${amountFormatter.format(n)}`;
};

/**
 * 只有数字的金额（两位小数、千分位，不带币种）：整表或整列是同一币种、币种已写在表头或卡片标题旁时用，
 * 窄列不再因为「CNY 」前缀折行（ui-redesign S12）；空值显示「—」。
 */
export const formatMoney = (
  value: number | string | null | undefined,
): string => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? amountFormatter.format(n) : '—';
};

/**
 * 汇率统一 6 位小数（财务规则「汇率保留 6 位」），不加千分位，如 7.150000；空值显示「—」。
 * 页面不再写 toFixed(4) / toFixed(6)（lint:ui `unit-digits`）。
 */
export const formatRate = (
  value: number | string | null | undefined,
): string => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(6) : '—';
};

const fullPriceFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

/**
 * 单价的全精度（存储 6 位）：至少两位、最多六位小数，末尾的 0 去掉，千分位，如 92.1234；空值「—」。
 * 只给悬停提示用，格子里显示 formatMoney 的两位（用户决定 6，2026-12-03）。用公共 UnitPrice 组件即可。
 */
export const formatUnitPriceFull = (
  value: number | string | null | undefined,
): string => {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? fullPriceFormatter.format(n) : '—';
};

/**
 * Format a datetime as yyyy-MM-dd HH:mm:ss.
 * Unified display format for create_time / update_time across all list pages.
 */
export const formatDateTime = (val?: string | number | Date | null): string =>
  val ? dayjs(val).format('YYYY-MM-DD HH:mm:ss') : '—';
