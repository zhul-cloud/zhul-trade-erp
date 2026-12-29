import { type CommissionRule, PART_TIME, PAY_MODE } from './service';

/**
 * 修改工资时的即时预览（spec finance/payroll「工资计算」、finance/sales-commission）。
 * 结果以后端保存后的为准；这里用「分」的整数计算，四舍五入（HALF_UP）到分，与后端一致。
 */
const cents = (v?: number | null) => Math.round(Number(v ?? 0) * 100);
const yuan = (c: number) => c / 100;
/** 整数相除四舍五入（a ≥ 0，b > 0） */
const divRound = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b));

export interface CalcInput {
  payMode: number;
  fixedWage?: number | null;
  baseWage?: number | null;
  manageAllowance?: number | null;
  overtimeAllowance?: number | null;
  seniorityAllowance?: number | null;
  secrecyWage?: number | null;
  fullAttendance?: number | null;
  performance?: number | null;
  commission?: number;
  otherPay?: number | null;
  dueDays?: number | null;
  actualDays?: number | null;
  /** 手工改的缺勤扣款；空表示按出勤算 */
  absence?: number | null;
  otherDeduct?: number | null;
  social?: number | null;
  housingFund?: number | null;
  tax?: number | null;
}

export const calcLine = (i: CalcInput) => {
  const wage =
    i.payMode === PAY_MODE.FIXED
      ? cents(i.fixedWage)
      : [
          i.baseWage,
          i.manageAllowance,
          i.overtimeAllowance,
          i.seniorityAllowance,
          i.secrecyWage,
          i.fullAttendance,
          i.performance,
        ].reduce<number>((s, v) => s + cents(v), 0);
  const due = Math.round(Number(i.dueDays ?? 0) * 2);
  const missing = Math.max(due - Math.round(Number(i.actualDays ?? 0) * 2), 0);
  const auto = due > 0 ? divRound(wage * missing, due) : 0;
  const absence = i.absence == null ? auto : cents(i.absence);
  const gross = wage + cents(i.commission) + cents(i.otherPay);
  const deduct =
    absence +
    cents(i.otherDeduct) +
    cents(i.social) +
    cents(i.housingFund) +
    cents(i.tax);
  return {
    wage: yuan(wage),
    /** 按出勤算出的缺勤扣款 */
    autoAbsence: yuan(auto),
    absence: yuan(absence),
    gross: yuan(gross),
    deduct: yuan(deduct),
    net: yuan(gross - deduct),
  };
};

/** 绩效判断的依据：达标率、离达标线还差多少；没有业绩或目标时为空 */
export const performanceOf = (
  sales?: number | null,
  target?: number | null,
  line?: number | null,
) => {
  if (sales == null || target == null || line == null) return undefined;
  // 目标以分、达标线以百万分之一计，相乘后再取整到分，避免小数尾差
  const need = Math.ceil(
    (cents(target) * Math.round(Number(line) * 1e6)) / 1_000_000,
  );
  return {
    ratio: Number(sales) / Number(target),
    gap: yuan(Math.max(need - cents(sales), 0)),
  };
};

/** 按销售额、利润点套提成规则：档位比例、下调、采用的比例 */
export const rateOf = (
  sales: number,
  margin: number,
  employmentType: number,
  rule?: CommissionRule,
) => {
  const base = Math.max(Number(sales), 0);
  const part = employmentType === PART_TIME;
  const tier = rule?.tiers.find(
    (t) =>
      base >= Number(t.salesFrom) &&
      (t.salesTo == null || base < Number(t.salesTo)),
  );
  const tierRate = Number((part ? tier?.partRate : tier?.fullRate) ?? 0);
  const low = !!rule && Number(margin) < Number(rule.marginThreshold);
  const cut = low ? Number(part ? rule.partCut : rule.fullCut) : 0;
  return {
    tierRate,
    cut,
    low,
    rate: Math.max(trim(tierRate - cut, 6), 0),
  };
};

export const commissionOf = (sales: number, rate: number) =>
  yuan(
    divRound(
      Math.max(cents(sales), 0) * Math.round(Number(rate) * 1e6),
      1_000_000,
    ),
  );

/** 0.006 → 0.60%；多于两位小数的照实写 */
export const percent = (v?: number | null, digits = 2) => {
  if (v == null) return '—';
  const n = trim(Number(v) * 100, 4);
  const own = String(n).split('.')[1]?.length ?? 0;
  return `${n.toFixed(Math.max(digits, own))}%`;
};

/** 公司利润点只看到两位小数 */
export const marginText = (v?: number | null) =>
  v == null ? '—' : percent(trim(Number(v), 4));

/** 2026Q4 → 2026 年第四季度 */
export const quarterName = (q: string) =>
  `${q.slice(0, 4)} 年第${'一二三四'.charAt(Number(q.slice(5)) - 1)}季度`;

/** 2026-12 → 第四季度 */
export const quarterOfMonth = (month: string) =>
  `第${'一二三四'.charAt(Math.ceil(Number(month.slice(5)) / 3) - 1)}季度`;

/** 200000 → 20 万；不足一万的写原数 */
/** 去掉小数运算的尾差：比例保留 6 位、百分数保留 4 位 */
export const trim = (v: number, digits: number) =>
  Math.round(v * 10 ** digits) / 10 ** digits;

export const wan = (v: number) => {
  const n = Number(v);
  return n >= 10000 ? `${trim(n / 10000, 6)} 万` : String(n);
};

export const tierName = (from: number, to?: number | null) => {
  if (to == null) return Number(from) > 0 ? `${wan(from)}（含）以上` : '不限';
  return Number(from) > 0
    ? `${wan(from)}（含）至 ${wan(to)}`
    : `${wan(to)}以下`;
};
