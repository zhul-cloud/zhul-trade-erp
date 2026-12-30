import { request } from '@umijs/max';
import type { Attachment, DocLog, DocRef } from '@/pages/warehouse/service';

const AP = '/api/v1/finance/payables';
const PY = '/api/v1/finance/payments';
const quiet = { skipErrorHandler: true } as const;

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(url: string, data?: unknown) =>
  request<{ data: T }>(url, { method: 'POST', data, ...quiet }).then(
    (r) => r.data,
  );

/** 应付单与期次状态 */
export const PAY_STATUS = {
  UNPAID: 1,
  PARTIAL: 2,
  PAID: 3,
  CLOSED: 4,
} as const;
/** 收款方类型 */
export const PAYEE = {
  SUPPLIER: 1,
  SHOP: 2,
  FORWARDER: 3,
  OTHER: 4,
  EMPLOYEE: 5,
} as const;
/** 来源类型 */
export const SOURCE = { PO: 1, STATEMENT: 2, EXPENSE: 3 } as const;
/** 来源单据链接：采购订单、运费账单、费用单 */
export const sourcePath = (p: Pick<Payable, 'sourceType' | 'sourceId'>) =>
  p.sourceType === SOURCE.PO
    ? `/purchase/orders/${p.sourceId}`
    : p.sourceType === SOURCE.EXPENSE
      ? `/finance/expenses/${p.sourceId}`
      : '/logistics/statements';

/** 付款方式 */
/** 付款方式：1-公司对公、2-员工垫付、3-私对私、4-账户扣款（平台或银行直接从余额里扣，openspec fund-accounts）、5-之前已付（只用于费用单，openspec monthly-expense） */
export const METHOD = {
  COMPANY: 1,
  ADVANCE: 2,
  PRIVATE: 3,
  DEDUCT: 4,
  PREPAID: 5,
} as const;

/** OVERDUE 已逾期、SOON 7 天内到期、NORMAL 未到期、WAITING 待入库 */
export type DueState = 'OVERDUE' | 'SOON' | 'NORMAL' | 'WAITING';

export interface FileRef {
  id: number;
  fileName: string;
  kind: number;
}

export interface Installment {
  seq: number;
  ratio: number;
  triggerType: number;
  offsetDays?: number;
  triggerName: string;
  amount: number;
  dueDate?: string;
  paidAmount: number;
  status: number;
  dueState?: DueState;
  dueDays?: number;
}

export interface PaymentLine {
  paymentId: number;
  paymentNo: string;
  /** 1-付款、2-供应商退款 */
  kind: number;
  /** 0-实付核销、1-欠款抵扣转入、2-退款冲减、3-欠款抵扣转出 */
  relation: number;
  method: number;
  accountName?: string;
  advanceUser?: string;
  /** 私对私时的付款个人账户 */
  payerAccount?: string;
  /** 对方收款账户快照，只有后四位；未选为空 */
  payeeAccount?: string;
  payDate: string;
  amount: number;
  amountCny: number;
  otherPayableNo?: string;
  voided: boolean;
  createBy?: string;
  attachments: FileRef[];
}

export interface Payable {
  id: number;
  /** 历史迁移视为已付：迁移前已线下付清，没有付款单 */
  settledByMigration?: boolean;
  payableNo: string;
  payeeType: number;
  supplierId?: number;
  shopPlatform?: string;
  shopName?: string;
  payeeName: string;
  /** 约定的付款方式：0-未定、1-对公、2-对私（openspec payable-payment-method） */
  payMethod?: number;
  sourceType: number;
  sourceId: number;
  sourceNo: string;
  /** 工资表生成的：只能在工资表里发放（openspec payroll） */
  paySheetId?: number;
  paySheetNo?: string;
  /** 采购订单对应的销售订单都在同一个事业部时为该事业部；登记付款按它带出默认付款账户（BUS-123） */
  businessUnitId?: number;
  currencyCode: string;
  amount: number;
  exchangeRate: number;
  amountCny: number;
  paidAmount: number;
  paidCny: number;
  unpaidAmount: number;
  creditAmount: number;
  /** 待退款标记时间（openspec po-cancel-refund） */
  refundExpectedAt?: string;
  exchangeDiff?: number;
  status: number;
  nextDueDate?: string;
  dueState?: DueState;
  dueDays?: number;
  /** 当期应付（原币）：登记付款、批量付款的默认金额 */
  dueNowAmount?: number;
  /** 当期应付由哪几期组成，如「第 1 期 30% 下单后，11-10 到期」 */
  dueNowNote?: string;
  paymentTerms?: string;
  installments: Installment[];
  payments: PaymentLine[];
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  /** 以下只在详情返回（change finance-ap-fx-docs） */
  remark?: string;
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
}

export interface PayableStats {
  monthDue: number;
  monthDueCount: number;
  overdue: number;
  overdueCount: number;
  soon: number;
  soonCount: number;
  credit: number;
  creditCount: number;
  /** 其中待退款的应付单数 */
  refundExpectedCount?: number;
  /** 各状态的应付单数（状态值 → 张数） */
  statusCounts?: Record<number, number>;
}

export interface PayableQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  payeeType?: number;
  /** 约定的付款方式：0-未定、1-对公、2-对私 */
  payMethod?: number;
  status?: number;
  /** OVERDUE、SOON、WAITING、MONTH */
  due?: string;
  hasCredit?: boolean;
  /** 只看待退款 */
  refundExpected?: boolean;
  currencyCode?: string;
  showClosed?: boolean;
}

export interface PayeeOption {
  key: string;
  /** 该收款方的任一张应付单，用来取同一收款方的未付应付单 */
  anchorId: number;
  payeeType: number;
  supplierId?: number;
  shopPlatform?: string;
  shopName?: string;
  payeeName: string;
  currencyCode: string;
  unpaid: number;
  credit: number;
}

export interface Payment {
  id: number;
  paymentNo: string;
  kind: number;
  payeeType: number;
  payeeName: string;
  method: number;
  /** 付款渠道：1-银行卡、2-支付宝、3-微信 */
  payChannel?: number;
  bankAccountId?: number;
  accountName?: string;
  advanceUser?: string;
  /** 私对私时的付款个人账户 */
  payerAccount?: string;
  /** 对方收款账户快照，只有后四位；未选为空 */
  payeeAccount?: string;
  reimburseStatus: number;
  payDate: string;
  currencyCode: string;
  amount: number;
  amountCny: number;
  actualRate: number;
  creditUsed: number;
  remark?: string;
  voided: boolean;
  voidBy?: string;
  voidReason?: string;
  voidAt?: string;
  allocations: {
    payableId: number;
    payableNo: string;
    sourceNo: string;
    amount: number;
    amountCny?: number;
    /** 0-实付、1-欠款抵扣、2-退款冲减 */
    fromCredit: number;
    creditPayableNo?: string;
  }[];
  attachments: FileRef[];
  /** 月度费用自动付款时没传截图、还没补传 */
  proofMissing?: boolean;
  canVoid: boolean;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  /** 以下只在详情返回（change finance-cash-docs） */
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
  /** 不能作废的原因，如已进入报销单 */
  voidBlockedReason?: string;
}

export interface PaymentQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  dateFrom?: string;
  dateTo?: string;
  method?: number;
  advanceUser?: string;
  currencyCode?: string;
  kind?: number;
  showVoid?: boolean;
  /** 收款方为该供应商的付款 */
  supplierId?: number;
}

export interface PaymentStats {
  total: number;
  company: number;
  advance: number;
  /** 私对私 */
  personal: number;
  /** 报销付款：公司付给员工，不计入合计 */
  reimburse: number;
  count: number;
}

/** 对方收款码：图片为临时访问链接 */
export interface PayeeQr {
  payChannel: number;
  label: string;
  url: string;
  createBy?: string;
  createTime?: string;
}

export interface RegisterPaymentBody {
  method: number;
  /** 付款渠道：1-银行卡、2-支付宝、3-微信；只有私对私能选支付宝、微信 */
  payChannel?: number;
  bankAccountId?: number;
  /** 私对私必填 */
  payerAccount?: string;
  /** 对方收款账户（供应商资料的收款账户），选填 */
  payeeAccountId?: number;
  payDate: string;
  amount: number;
  amountCny?: number;
  remark?: string;
  attachmentIds: number[];
  allocations: { payableId: number; amount: number }[];
  credits?: { payableId: number; amount: number }[];
  /** 剩下的未付是供应商优惠：只在单张采购订单付款时使用，同时给采购订单加一行优惠 */
  discount?: { name?: string };
  idempotencyKey: string;
}

/** 供应商资料里的收款账户：登记付款时选择对方账户用，账号为完整账号 */
export interface BatchPaymentBody {
  method: number;
  payDate: string;
  idempotencyKey: string;
  groups: {
    bankAccountId: number;
    payeeAccountId?: number;
    amount: number;
    amountCny?: number;
    attachmentIds: number[];
    payableIds: number[];
  }[];
}

export interface PayeeAccount {
  id: number;
  /** 1-对公、2-对私 */
  accountType: number;
  accountName: string;
  bankName: string;
  accountNo: string;
  payeePhoneMasked?: string;
  defaultAccount: boolean;
}

export interface RefundBody {
  payableId: number;
  amount: number;
  amountCny?: number;
  refundDate: string;
  bankAccountId: number;
  attachmentIds: number[];
  remark?: string;
  idempotencyKey: string;
}

/** 财务管理 → 应付单、付款单 */
export const payableApi = {
  page: (q: PayableQuery) => get<{ total: number; records: Payable[] }>(AP, q),
  stats: () => get<PayableStats>(`${AP}/stats`),
  detail: (id: number) => get<Payable>(`${AP}/${id}`),
  /**
   * 采购订单、运费账单的付款面板；还没有应付单时为 null。
   * 后端返回 null 时全局配置不输出 data 字段，这里统一转成 null，调用方的「undefined = 加载中」不会一直转圈
   */
  bySource: (sourceType: number, sourceId: number) =>
    get<Payable | null>(`${AP}/by-source`, { sourceType, sourceId }).then(
      (d) => d ?? null,
    ),
  payees: (keyword?: string) => get<PayeeOption[]>(`${AP}/payees`, { keyword }),
  /** 与这张应付单同一收款方、同一币种，有未付或欠款的应付单 */
  open: (id: number) => get<Payable[]>(`${AP}/${id}/open`),
  remark: (id: number, remark: string) =>
    send<Payable>(`${AP}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<Payable>(`${AP}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: Payable }>(`${AP}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      ...quiet,
    }).then((r) => r.data),
};

export const paymentApi = {
  page: (q: PaymentQuery) => get<{ total: number; records: Payment[] }>(PY, q),
  stats: (q: Omit<PaymentQuery, 'page' | 'pageSize'>) =>
    get<PaymentStats>(`${PY}/stats`, q),
  register: (body: RegisterPaymentBody) => send<Payment>(PY, body),
  /** 批量付款：每组一个收款方 + 币种，生成一笔付款单，整批同一事务 */
  batch: (body: BatchPaymentBody) => send<Payment[]>(`${PY}/batch`, body),
  /** 这张应付单收款方（供应商、货代）的收款账户，默认账户在前 */
  payeeAccounts: (payableId: number) =>
    get<PayeeAccount[]>(`${PY}/payee-accounts`, { payableId }),
  /** 这张应付单收款方（供应商、货代）在供应商资料里上传的支付宝、微信收款码 */
  payeeQr: (payableId: number) =>
    get<PayeeQr[]>(`${PY}/payee-qr`, { payableId }),
  refund: (body: RefundBody) => send<Payment>(`${PY}/refunds`, body),
  voidPayment: (id: number, reason: string) =>
    send<Payment>(`${PY}/${id}/void`, { reason }),
  detail: (id: number) => get<Payment>(`${PY}/${id}`),
  remark: (id: number, remark: string) =>
    send<Payment>(`${PY}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<Payment>(`${PY}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: Payment }>(`${PY}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      skipErrorHandler: true,
    }).then((r) => r.data),
};

export type { Attachment };
