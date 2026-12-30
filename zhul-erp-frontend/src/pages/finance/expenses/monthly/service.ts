import { request } from '@umijs/max';

const URL = '/api/v1/finance/expenses/monthly';

/** 付款处理：自动付款、之前已付（只计成本）、稍后付 */
export const PAY_MODE = { AUTO: 1, PREPAID: 2, LATER: 3 } as const;

export interface MonthlyRow {
  category: string;
  name?: string;
  businessUnitId?: number;
  payeeType?: number;
  supplierId?: number;
  shopChannel?: number;
  shopName?: string;
  payeeName?: string;
  /** 上月金额；没有上月费用的类别为空 */
  lastAmount?: number;
  payMode: number;
  /** 同一收款方最近一次付款的账户 */
  bankAccountId?: number;
}

export interface Registered {
  id: number;
  expenseNo: string;
  category: string;
  businessUnitId?: number;
  payeeType: number;
  supplierId?: number;
  payeeName: string;
  amount: number;
}

export interface MonthlyExpense {
  month: string;
  sourceMonth: string;
  occurDate: string;
  /** 能否自动付款（有「付款登记」权限） */
  canPay: boolean;
  categories: { code: string; name: string }[];
  rows: MonthlyRow[];
  /** 该月已有的有效公司费用单 */
  registered: Registered[];
  otherCount: number;
  otherAmount: number;
  amortized: { id: number; expenseNo: string; name: string; amount: number }[];
}

export interface SaveMonthlyBody {
  month: string;
  payDate: string;
  knownExpenseNos: string[];
  rows: (Omit<MonthlyRow, 'lastAmount'> & {
    amount: number;
    attachmentIds?: number[];
  })[];
}

export interface MonthlyDoc {
  id: number;
  no: string;
  name: string;
  businessUnitId?: number;
  amount: number;
  proofMissing: boolean;
}

export interface MonthlyResult {
  month: string;
  total: number;
  expenses: MonthlyDoc[];
  payments: MonthlyDoc[];
}

const quiet = { skipErrorHandler: true } as const;

export const monthlyApi = {
  load: (month?: string) =>
    request<{ data: MonthlyExpense }>(URL, {
      method: 'GET',
      params: { month },
      ...quiet,
    }).then((r) => r.data),
  submit: (body: SaveMonthlyBody) =>
    request<{ data: MonthlyResult }>(URL, {
      method: 'POST',
      data: body,
      ...quiet,
    }).then((r) => r.data),
};
