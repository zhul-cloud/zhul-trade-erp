import type { BankOption } from '@/pages/sales/service';
import type { Attachment } from '@/pages/warehouse/service';
import { PAY_SCENARIO, payDefault } from '@/utils/fundAccount';
import {
  type MonthlyExpense,
  type MonthlyRow,
  PAY_MODE,
  type Registered,
  type SaveMonthlyBody,
} from './service';

/** 页面上的一行 */
export interface Row extends MonthlyRow {
  key: number;
  amount?: number | null;
  checked: boolean;
}

/** 合计与按分相加，避免浮点误差 */
export const sum = (list: { amount?: number | null }[]) =>
  list.reduce((n, r) => n + Math.round(Number(r.amount ?? 0) * 100), 0) / 100;

const payeeKey = (r: {
  payeeType?: number;
  supplierId?: number;
  payeeName?: string;
}) => `${r.payeeType}|${r.supplierId ?? r.payeeName?.trim() ?? ''}`;

/** 识别重复：类别、事业部、收款方都相同（与后端一致） */
const expenseKey = (r: Omit<MonthlyRow, 'payMode'>) =>
  `${r.category}|${r.businessUnitId ?? ''}|${payeeKey(r)}`;

/** 还没填收款方的空行只能按类别提示 */
export const registeredOf = (r: Row, list: Registered[]) =>
  list.filter((x) =>
    r.payeeName ? expenseKey(x) === expenseKey(r) : x.category === r.category,
  );

/** 带出的行：金额默认上月金额；没有上月费用、或本月已登记的默认不勾选 */
export const initRows = (d: MonthlyExpense): Row[] =>
  d.rows.map((r, i) => {
    const row: Row = {
      ...r,
      key: i + 1,
      amount: r.lastAmount == null ? null : Number(r.lastAmount),
      checked: false,
    };
    row.checked =
      row.amount != null && registeredOf(row, d.registered).length === 0;
    return row;
  });

/** 自动付款还没有账户时，带出「私对私 · 银行卡」的默认账户（固定费用平时都用个人银行卡付） */
export const withDefaultAccount = (r: Row, accounts: BankOption[]): Row =>
  r.payMode !== PAY_MODE.AUTO || r.bankAccountId
    ? r
    : {
        ...r,
        bankAccountId: payDefault(
          accounts,
          PAY_SCENARIO.PRIV_BANK,
          r.businessUnitId,
        )?.id,
      };

export type RowField = 'info' | 'amount' | 'account';

/** 勾选的行还缺什么 */
export const rowErrors = (r: Row): Partial<Record<RowField, string>> => {
  if (!r.checked) return {};
  const e: Partial<Record<RowField, string>> = {};
  if (!r.name?.trim() || !r.payeeName?.trim()) e.info = '请补名称和收款方';
  if (!r.amount || r.amount <= 0) e.amount = '请填写金额';
  if (r.payMode === PAY_MODE.AUTO && !r.bankAccountId)
    e.account = '请选择付款账户';
  return e;
};

export interface PayGroup {
  key: string;
  payeeName: string;
  bankAccountId: number;
  rows: Row[];
  amount: number;
}

/** 将登记的付款：同一收款方、同一账户合成一笔 */
export const payGroups = (rows: Row[]): PayGroup[] => {
  const map = new Map<string, PayGroup>();
  for (const r of rows) {
    if (r.payMode !== PAY_MODE.AUTO || !r.bankAccountId) continue;
    const key = `${payeeKey(r)}|${r.bankAccountId}`;
    const g = map.get(key) ?? {
      key,
      payeeName: r.payeeName ?? '',
      bankAccountId: r.bankAccountId,
      rows: [],
      amount: 0,
    };
    g.rows.push(r);
    g.amount = sum(g.rows);
    map.set(key, g);
  }
  return [...map.values()];
};

/** 提交内容；一笔付款的截图挂在这组的第一行上 */
export const toBody = (
  d: MonthlyExpense,
  rows: Row[],
  payDate: string,
  files: Record<string, Attachment[]>,
): SaveMonthlyBody => {
  const proofs = new Map<number, number[]>();
  for (const g of payGroups(rows))
    if (files[g.key]?.length)
      proofs.set(
        g.rows[0].key,
        files[g.key].map((f) => f.id),
      );
  return {
    month: d.month,
    payDate,
    knownExpenseNos: d.registered.map((x) => x.expenseNo),
    rows: rows.map((r) => ({
      category: r.category,
      name: r.name?.trim(),
      businessUnitId: r.businessUnitId,
      payeeType: r.payeeType,
      supplierId: r.supplierId,
      shopChannel: r.shopChannel,
      shopName: r.shopName,
      payeeName: r.payeeName?.trim(),
      payMode: r.payMode,
      bankAccountId: r.payMode === PAY_MODE.AUTO ? r.bankAccountId : undefined,
      amount: Number(r.amount),
      attachmentIds: proofs.get(r.key),
    })),
  };
};
