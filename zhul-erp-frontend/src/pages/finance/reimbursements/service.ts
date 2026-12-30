import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import type { Attachment, DocLog, DocRef } from '@/pages/warehouse/service';
import type { FileRef, Payment } from '../payables/service';

const BX = '/api/v1/finance/reimbursements';
const FE = '/api/v1/finance/expenses';
const quiet = { skipErrorHandler: true } as const;

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

/** 待报销项来源 */
export const ITEM = {
  PAYMENT: 1,
  COURIER: 2,
  RETURN_FREIGHT: 3,
  EXPENSE: 4,
  REFUND: 5,
} as const;

export const ITEM_NAMES: Record<number, string> = {
  1: '采购货款',
  2: '国内快递',
  3: '退货运费',
  4: '费用单',
  5: '收到退款',
};

/** 报销单状态 */
export const BX_STATUS = { PENDING: 1, PAID: 2, WITHDRAWN: 3 } as const;

export interface AdvanceItem {
  sourceType: number;
  sourceId: number;
  sourceNo: string;
  occurDate?: string;
  description: string;
  amount: number;
  /** PAYMENT、COURIER_PROOF、RETURN_PROOF、EXPENSE */
  proofOwnerType: string;
  proofOwnerId: number;
  proofs: FileRef[];
  /** 截图可以在这里补传 */
  proofUploadable: boolean;
  /** 垫付人；看「全部人员」时区分，提交时按它拆成每人一张报销单 */
  advanceUserId?: number;
  advanceUserName?: string;
  /** 是当前用户本人的垫付 */
  mine: boolean;
  /** 可以在这里撤回（作废）：采购货款、收到退款、费用单 */
  withdrawable: boolean;
}

export interface RefundReminder {
  payableId: number;
  payableNo: string;
  payeeName: string;
  sourceNo: string;
  currencyCode: string;
  creditAmount: number;
  days: number;
}

export interface Reimbursement {
  id: number;
  reimburseNo: string;
  applicantId: number;
  applicantName: string;
  submittedAt: string;
  lineCount: number;
  totalAmount: number;
  status: number;
  withdrawReason?: string;
  payAccountId?: number;
  payAccountName?: string;
  /** 付款方式：1-公司对公、3-私对私 */
  payMethod?: number;
  /** 私对私时的付款个人账户 */
  payPayerAccount?: string;
  payDate?: string;
  paidBy?: string;
  paidAt?: string;
  payRemark?: string;
  paymentId?: number;
  paymentNo?: string;
  payProofs: FileRef[];
  lines: AdvanceItem[];
  canWithdraw: boolean;
  /** 以下只在详情返回（change finance-expense-docs） */
  remark?: string;
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface ReimbursementQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  status?: number;
  dateFrom?: string;
  dateTo?: string;
}

export const reimburseApi = {
  /** all：有「报销付款」权限时看所有人的待报销 */
  pending: (all?: boolean) =>
    get<AdvanceItem[]>(`${BX}/pending`, all ? { all: true } : undefined),
  reminders: () => get<RefundReminder[]>(`${BX}/reminders`),
  addProof: (sourceType: number, sourceId: number, attachmentIds: number[]) =>
    send<AdvanceItem>('POST', `${BX}/proofs`, {
      sourceType,
      sourceId,
      attachmentIds,
    }),
  refundReceived: (body: {
    payableId: number;
    amount: number;
    amountCny?: number;
    receivedDate: string;
    attachmentIds: number[];
    remark?: string;
    idempotencyKey: string;
  }) => send<Payment>('POST', `${BX}/refunds`, body),
  /** 撤回待报销项：撤回即作废（openspec po-cancel-refund） */
  withdrawItem: (sourceType: number, sourceId: number, reason: string) =>
    send<void>('POST', `${BX}/items/withdraw`, {
      sourceType,
      sourceId,
      reason,
    }),
  submit: (items: { sourceType: number; sourceId: number }[]) =>
    send<Reimbursement[]>('POST', BX, { items }),
  page: (q: ReimbursementQuery) =>
    get<{
      total: number;
      records: Reimbursement[];
      /** 各状态的条数，按除状态外的同一组条件计（UI-139 第 7 批） */
      statusCounts?: StatusCounts;
    }>(BX, q),
  pendingTotal: () => get<number>(`${BX}/pending-total`),
  detail: (id: number) => get<Reimbursement>(`${BX}/${id}`),
  withdraw: (id: number, reason: string) =>
    send<Reimbursement>('POST', `${BX}/${id}/withdraw`, { reason }),
  pay: (
    id: number,
    body: {
      /** 1-公司对公（默认）、3-私对私 */
      method?: number;
      bankAccountId?: number;
      payerAccount?: string;
      payDate: string;
      attachmentIds: number[];
      remark?: string;
    },
  ) => send<Reimbursement>('POST', `${BX}/${id}/pay`, body),
  /** 批量登记已付：每张报销单各生成一张报销付款单，共用截图；任一张不是待付款时整批不登记 */
  batchPay: (body: {
    ids: number[];
    method?: number;
    bankAccountId?: number;
    payDate: string;
    attachmentIds: number[];
    remark?: string;
  }) => send<Reimbursement[]>('POST', `${BX}/batch-pay`, body),
  unpay: (id: number, reason: string) =>
    send<Reimbursement>('POST', `${BX}/${id}/unpay`, { reason }),
  remark: (id: number, remark: string) =>
    send<Reimbursement>('POST', `${BX}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<Reimbursement>('POST', `${BX}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<Reimbursement>('DELETE', `${BX}/${id}/attachments/${attachmentId}`),
};

// ---------------------------------------------------------------- 费用单

export interface ExpenseAlloc {
  soId: number;
  soNo?: string;
  soItemId: number;
  model?: string;
  brand?: string;
  amount: number;
  amountCny?: number;
}

export interface Expense {
  /** 历史迁移的单据（只读） */
  migrated?: boolean;
  id: number;
  expenseNo: string;
  /** 关联售后单 */
  afterSalesId?: number | null;
  asNo?: string;
  /** 兼职结算生成的：来源结算单（openspec part-time-sourcing-settlement） */
  partTimeSettlementId?: number;
  partTimeSettlementNo?: string;
  /** 工资表确认后生成的：来源工资表（openspec payroll） */
  paySheetId?: number;
  paySheetNo?: string;
  name: string;
  /** 所属事业部；为空表示「公共」 */
  businessUnitId?: number;
  category: string;
  categoryName?: string;
  amortizeMonths: number;
  /** 获客渠道（字典 crm_source_channel），0 为不是获客投入 */
  sourceChannel?: number;
  sourceChannelName?: string;
  /** 关联了订单型号；不关联的是运营成本 */
  linked?: boolean;
  occurDate: string;
  /** 1-供应商、2-线上店铺、3-货代、4-其他 */
  payeeType: number;
  supplierId?: number;
  shopPlatform?: string;
  shopName?: string;
  payeeName: string;
  currencyCode: string;
  amount: number;
  exchangeRate: number;
  amountCny: number;
  /** 1-公司对公、2-员工垫付、3-私对私 */
  method: number;
  advanceUserId?: number;
  advanceUserName?: string;
  remark?: string;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  /** 私对私：保存时登记的付款单与账户快照（详情返回；付款单作废后为空） */
  paymentId?: number;
  paymentNo?: string;
  payDate?: string;
  payerAccount?: string;
  payeeAccount?: string;
  payableId?: number;
  payStatus?: number;
  paidAmount?: number;
  reimbursementId?: number;
  reimburseNo?: string;
  reimburseStatus?: number;
  locked: boolean;
  allocations: ExpenseAlloc[];
  attachments: FileRef[];
  /** 以下只在详情返回（change finance-expense-docs） */
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface SoItemOption {
  soId: number;
  soNo: string;
  soItemId: number;
  lineNo: number;
  model: string;
  brand?: string;
  quantity: number;
}

export interface SaveExpenseBody {
  name: string;
  /** 所属事业部；为空表示「公共」 */
  businessUnitId?: number;
  category?: string;
  amortizeMonths?: number;
  /** 获客渠道；不传或 0 表示不是获客投入 */
  sourceChannel?: number;
  occurDate: string;
  payeeType: number;
  supplierId?: number;
  shopChannel?: number;
  shopName?: string;
  payeeName?: string;
  currencyCode: string;
  amount: number;
  method: number;
  advanceUserId?: number;
  /** 私对私：我方对私付款账户、对方收款方式（1-支付宝、2-微信、3-银行卡）、户名、账号 */
  bankAccountId?: number;
  payeeChannel?: number;
  payeeAccountName?: string;
  payeeAccountNo?: string;
  remark?: string;
  attachmentIds: number[];
  allocations: { soItemId: number; amount: number }[];
  /** 关联售后单（选填，须是分摊订单的售后单） */
  afterSalesId?: number;
}

export interface ExpenseQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  soNo?: string;
  dateFrom?: string;
  dateTo?: string;
  method?: number;
  /** 所属事业部筛选：0 表示「公共」 */
  businessUnitId?: number;
  category?: string;
  /** true 只看关联订单的；false 只看运营成本 */
  linked?: boolean;
  showVoid?: boolean;
}

export const expenseApi = {
  page: (q: ExpenseQuery) => get<{ total: number; records: Expense[] }>(FE, q),
  monthTotal: (q: Omit<ExpenseQuery, 'page' | 'pageSize'>) =>
    get<number>(`${FE}/month-total`, q),
  detail: (id: number) => get<Expense>(`${FE}/${id}`),
  soItems: (keyword?: string) =>
    get<SoItemOption[]>(`${FE}/so-items`, { keyword }),
  create: (body: SaveExpenseBody) => send<Expense>('POST', FE, body),
  update: (id: number, body: SaveExpenseBody) =>
    send<Expense>('PUT', `${FE}/${id}`, body),
  voidExpense: (id: number, reason: string) =>
    send<Expense>('POST', `${FE}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<Expense>('POST', `${FE}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<Expense>('POST', `${FE}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<Expense>('DELETE', `${FE}/${id}/attachments/${attachmentId}`),
};
