import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import type { Attachment, DocLog, DocRef } from '@/pages/warehouse/service';
import { saveZip } from '@/utils/saveZip';

/** 财务管理 → 工资管理（openspec payroll）。金额都是人民币，比例、利润点是小数（0.01 = 1%） */
const PAY = '/api/v1/finance/payroll';
const quiet = { skipErrorHandler: true } as const;

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(url: string, data?: unknown, method = 'POST') =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export const SHEET_STATUS = {
  DRAFT: 1,
  SETTLED: 2,
  PARTIAL: 3,
  PAID: 4,
  VOIDED: 9,
} as const;

/** 计薪方式：按职级、固定总额 */
export const PAY_MODE = { GRADE: 1, FIXED: 2 } as const;
export const PART_TIME = 2;
/** 接口里「公共」的筛选值（页面下拉用 0） */
const PUBLIC_QUERY = -1;

export interface PayLine {
  id: number;
  employeeId: number;
  employeeName: string;
  /** 1-全职、2-兼职 */
  employmentType: number;
  gradeCode: string;
  gradeName: string;
  payMode: number;
  fixedWage: number;
  baseWage: number;
  manageAllowance: number;
  overtimeAllowance: number;
  seniorityAllowance: number;
  secrecyWage: number;
  fullAttendance: number;
  performance: number;
  performanceCap: number;
  /** 当月业绩、目标、达标线（计算时的快照）；没有系统账号、没有目标时为空 */
  monthSales?: number;
  monthTarget?: number;
  performanceLine?: number;
  /** 系统判断：0-不达标、1-达标；为空表示还没计算或不计绩效 */
  performanceSys?: number;
  /** 绩效奖金手工改过 */
  performanceManual: number;
  wage: number;
  commissionEnabled: number;
  /** 系统算出的销售额、比例；没有提成计算时为空 */
  sysSales?: number;
  sysRate?: number;
  /** 采用的值 */
  sales?: number;
  margin?: number;
  rate?: number;
  orderCount: number;
  unsettledCount: number;
  unsettledAmount: number;
  commissionNote: string;
  commission: number;
  otherPay: number;
  otherPayNote: string;
  gross: number;
  dueDays: number;
  actualDays: number;
  absence: number;
  absenceManual: number;
  absenceNote: string;
  otherDeduct: number;
  otherDeductNote: string;
  social: number;
  housingFund: number;
  tax: number;
  deduct: number;
  net: number;
  paymentId?: number;
  paymentNo?: string;
  payDate?: string;
  payAccount?: string;
  payee?: string;
}

export interface PaySheet {
  id: number;
  sheetNo: string;
  businessUnitId?: number;
  businessUnitName: string;
  payMonth: string;
  dueDays: number;
  headcount: number;
  wageTotal: number;
  commissionTotal: number;
  grossTotal: number;
  deductTotal: number;
  withheldTotal: number;
  netTotal: number;
  paidTotal: number;
  status: number;
  expenseId?: number;
  settledByName?: string;
  settledAt?: string;
  /** 计划发薪日：次月 10 日 */
  plannedPayDate?: string;
  voidReason?: string;
  remark?: string;
  createTime: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
  quarterEnd?: boolean;
  companyMargin?: number;
  commissionRule?: CommissionRule;
  withheldPaymentId?: number;
  lines?: PayLine[];
  attachments?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
}

export interface CommissionTier {
  salesFrom: number;
  /** 不含；为空表示不封顶 */
  salesTo?: number;
  fullRate: number;
  partRate: number;
}

export interface CommissionRule {
  id?: number;
  /** 如 2026Q4 */
  startQuarter: string;
  marginThreshold: number;
  fullCut: number;
  partCut: number;
  tiers: CommissionTier[];
  updateBy?: string;
  updateTime?: string;
}

export interface PayGrade {
  id?: number;
  code: string;
  name: string;
  /** 1-专业线、2-管理线、3-其他 */
  track: number;
  baseWage: number;
  manageAllowance: number;
  overtimeAllowance: number;
  seniorityAllowance: number;
  secrecyWage: number;
  fullAttendance: number;
  performanceCap: number;
  /** 月业绩目标；空表示没有目标，绩效默认达标 */
  monthlyTarget?: number;
  promoteNote?: string;
  demoteNote?: string;
  /** 0-停用、1-启用 */
  status?: number;
  fixedWage?: number;
  maxWage?: number;
  used?: boolean;
}

export interface PayPosition {
  id?: number;
  businessUnitId?: number;
  businessUnitName?: string;
  gradeId: number;
  gradeCode?: string;
  gradeName?: string;
  payMode: number;
  fixedWage?: number;
  baseWage?: number;
  manageAllowance?: number;
  overtimeAllowance?: number;
  seniorityAllowance?: number;
  secrecyWage?: number;
  fullAttendance?: number;
  monthlyWage?: number;
  /** 月业绩目标按人调整；空表示取职级 */
  monthlyTarget?: number;
  commissionEnabled?: boolean;
  startMonth: string;
  endMonth?: string;
}

export interface PayEmployee {
  id: number;
  name: string;
  userId?: number;
  userName?: string;
  employmentType: number;
  hireDate: string;
  leaveDate?: string;
  active: boolean;
  /** 1-支付宝、2-微信、3-银行卡 */
  payeeChannel: number;
  payeeName: string;
  payeeAccountMasked: string;
  payeeBank?: string;
  positions: PayPosition[];
  createTime: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
}

export type SaveEmployee = Pick<
  PayEmployee,
  | 'name'
  | 'userId'
  | 'employmentType'
  | 'hireDate'
  | 'leaveDate'
  | 'payeeChannel'
  | 'payeeName'
  | 'payeeBank'
> & {
  /** 空表示不改原账号 */
  payeeAccount?: string;
  positions: PayPosition[];
};

/** 保存一行工资：performance、sales、margin、rate 为空采用系统值，absence 为空按出勤算 */
export type SaveLine = Pick<
  PayLine,
  | 'fixedWage'
  | 'baseWage'
  | 'manageAllowance'
  | 'overtimeAllowance'
  | 'seniorityAllowance'
  | 'secrecyWage'
  | 'fullAttendance'
  | 'otherPay'
  | 'dueDays'
  | 'actualDays'
  | 'otherDeduct'
  | 'social'
  | 'housingFund'
  | 'tax'
> &
  Partial<
    Pick<
      PayLine,
      | 'performance'
      | 'sales'
      | 'margin'
      | 'rate'
      | 'commissionNote'
      | 'otherPayNote'
      | 'absence'
      | 'absenceNote'
      | 'otherDeductNote'
    >
  >;

export interface SettleCheck {
  blockers: string[];
  expenses: {
    id: number;
    expenseNo: string;
    name: string;
    occurDate: string;
    amountCny: number;
  }[];
  notices: string[];
  comparable: boolean;
  changes: { employeeName: string; note: string; diff: number }[];
  /** 计入业绩或提成、仍没收款且暂不采购的订单 */
  unpaidOrders: {
    soId: number;
    soNo: string;
    employeeName: string;
    salesDate: string;
    customerName: string;
    amount: number;
  }[];
}

export interface CommissionOrder {
  soId: number;
  soNo: string;
  salesDate: string;
  revenue: number;
  refund: number;
  amount: number;
  settled: boolean;
}

/** 一个人的季度提成怎么算来的 */
export interface CommissionDetail {
  employeeName: string;
  employmentType: number;
  salesFrom: number;
  salesTo?: number;
  tierRate: number;
  marginThreshold: number;
  cut: number;
  sysSales: number;
  sysMargin: number;
  sysRate: number;
  sales: number;
  margin: number;
  rate: number;
  /** 按采用的销售额、利润点套规则的比例；与 rate 不同说明比例是手工改的 */
  ruleRate: number;
  note?: string;
  commission: number;
  months: {
    month: string;
    sales: number;
    commission: number;
    orders: CommissionOrder[];
  }[];
  adjustSales?: number;
  adjustCommission?: number;
  /** 确认工资时没有保存明细，按现在的订单显示 */
  live: boolean;
}

export interface PayBody {
  lineIds: number[];
  withheld: boolean;
  expectedAmount: number;
  bankAccountId: number;
  payDate: string;
  attachmentIds: number[];
  idempotencyKey: string;
}

export type ExportFormat = 'pdf' | 'xlsx' | 'jpg';

const SHEET = `${PAY}/sheets`;
export const payrollApi = {
  page: (q: {
    monthFrom?: string;
    monthTo?: string;
    /** 0 为公共 */
    unit?: number;
    status?: number;
    page: number;
    pageSize: number;
  }) => {
    const { unit, ...rest } = q;
    return get<{
      total: number;
      records: PaySheet[];
      statusCounts?: StatusCounts;
    }>(SHEET, { ...rest, businessUnitId: unit === 0 ? PUBLIC_QUERY : unit });
  },
  detail: (id: number) => get<PaySheet>(`${SHEET}/${id}`),
  create: (businessUnitId: number | undefined, payMonth: string) =>
    send<PaySheet>(SHEET, { businessUnitId, payMonth }),
  saveLine: (id: number, lineId: number, body: SaveLine) =>
    send<PaySheet>(`${SHEET}/${id}/lines/${lineId}`, body, 'PUT'),
  commission: (id: number, lineId: number) =>
    get<CommissionDetail>(`${SHEET}/${id}/lines/${lineId}/commission`),
  dueDays: (id: number, dueDays: number) =>
    send<PaySheet>(`${SHEET}/${id}/due-days`, { dueDays }, 'PUT'),
  recalculate: (id: number) => send<PaySheet>(`${SHEET}/${id}/recalculate`),
  voidSheet: (id: number, reason: string) =>
    send<PaySheet>(`${SHEET}/${id}/void`, { reason }),
  check: (id: number) => get<SettleCheck>(`${SHEET}/${id}/settle-check`),
  settle: (id: number, expectedNet: number, checkedOrderIds: number[]) =>
    send<PaySheet>(`${SHEET}/${id}/settle`, { expectedNet, checkedOrderIds }),
  unsettle: (id: number, reason: string) =>
    send<PaySheet>(`${SHEET}/${id}/unsettle`, { reason }),
  pay: (id: number, body: PayBody) =>
    send<PaySheet>(`${SHEET}/${id}/payments`, body),
  remark: (id: number, remark: string) =>
    send<PaySheet>(`${SHEET}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<PaySheet>(`${SHEET}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<PaySheet>(
      `${SHEET}/${id}/attachments/${attachmentId}`,
      undefined,
      'DELETE',
    ),
  /** lineIds 为空导出整张工资表；一人直接下载，多人打包 */
  exportFile: (id: number, lineIds: number[], format: ExportFormat) =>
    saveZip(
      `${SHEET}/${id}/export`,
      {},
      `工资.${lineIds.length > 1 ? 'zip' : format}`,
      { lineIds, format },
    ),

  employees: (q?: { keyword?: string; unit?: number }) =>
    get<PayEmployee[]>(`${PAY}/employees`, {
      keyword: q?.keyword,
      businessUnitId: q?.unit === 0 ? PUBLIC_QUERY : q?.unit,
    }),
  saveEmployee: (id: number | undefined, body: SaveEmployee) =>
    id
      ? send<PayEmployee>(`${PAY}/employees/${id}`, body, 'PUT')
      : send<PayEmployee>(`${PAY}/employees`, body),
  setting: () => get<{ performanceLine: number }>(`${PAY}/settings`),
  saveSetting: (performanceLine: number) =>
    send(`${PAY}/settings`, { performanceLine }, 'PUT'),
  grades: () => get<PayGrade[]>(`${PAY}/grades`),
  saveGrade: (body: PayGrade) => send<PayGrade>(`${PAY}/grades`, body),
  deleteGrade: (id: number) =>
    send<void>(`${PAY}/grades/${id}`, undefined, 'DELETE'),
  rules: () => get<CommissionRule[]>(`${PAY}/commission-rules`),
  saveRule: (body: CommissionRule) =>
    send<CommissionRule>(`${PAY}/commission-rules`, body),
};
