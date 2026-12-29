import { request } from '@umijs/max';
import type { Attachment, DocLog, DocRef } from '@/pages/warehouse/service';
import { attrTone } from '@/theme/palette';
import type { FileRef } from '../payables/service';

const BASE = '/api/v1/finance/refunds';
const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const post = <T>(url: string, data?: unknown) =>
  request<{ data: T }>(url, { method: 'POST', data, ...quiet }).then(
    (r) => r.data,
  );

export const DICT_REFUND_REASON = 'refund_reason';

/** 售后退款的去向 */
export const REFUND_METHODS = [
  { value: 1, label: '原路退回平台' },
  { value: 2, label: '银行汇款' },
  { value: 3, label: '转客户余额' },
];

/** 退款去向的属性色：按 REFUND_METHODS 顺序取，同列不重复（D75） */
export const refundMethodTone = (method?: number) => {
  const i = REFUND_METHODS.findIndex((m) => m.value === method);
  return i < 0 ? ('gray' as const) : attrTone(i);
};

/** 退款单类型：售后退款冲减订单利润，余额提现不影响利润 */
export const REFUND_TYPE_AFTER_SALES = 1;
export const REFUND_TYPE_WITHDRAW = 2;
export const REFUND_PLATFORM = 1;
export const REFUND_BANK = 2;
export const REFUND_TO_CREDIT = 3;

export interface Refund {
  /** 历史迁移的单据（只读） */
  migrated?: boolean;
  id: number;
  refundNo: string;
  /** 1-售后退款、2-余额提现 */
  refundType: number;
  soId?: number;
  customerId?: number;
  soNo?: string;
  /** 关联售后单与来源退款申请 */
  afterSalesId?: number | null;
  asNo?: string;
  refundRequestId?: number | null;
  requestNo?: string;
  customerName?: string;
  businessUnitId?: number;
  refundDate: string;
  reason: string;
  reasonName?: string;
  currencyCode: string;
  amount: number;
  exchangeRate: number;
  amountCny: number;
  method: number;
  methodName?: string;
  payeeAccount?: string;
  /** 退款账户（钱从哪个公司账户退出）；本功能上线前的退款单为空 */
  bankAccountId?: number;
  bankAccountLabel?: string;
  remark?: string;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  attachments: FileRef[];
  /** 已抵订单部分取消的金额（原币） */
  cancelOffsetAmount?: number;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  /** 以下只在详情返回（change finance-cash-docs） */
  items?: RefundRequestItem[];
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
}

/** 同一订单上已有的退款单或进行中的退款申请（提出、执行前提示可能重复，UI-139 第 7 批） */
export interface RefundBrief {
  id: number;
  /** 退款单号或申请编号 */
  no: string;
  amount: number;
  /** 退款日期或提出日期 */
  date?: string;
  reasonName?: string;
  /** 申请的状态；退款单为空 */
  statusName?: string;
  /** 退款单由哪张申请执行生成 */
  requestId?: number | null;
  /** 退款单所在订单号（同一 PI 下可能是取消重转前的旧订单）；申请为空 */
  soNo?: string;
}

export interface Refundable {
  soId: number;
  soNo: string;
  currencyCode: string;
  received: number;
  refunded: number;
  refundable: number;
  averageRate: number;
  /** 转客户余额的折算汇率：现金收款的加权到账汇率 */
  creditRate: number;
  /** 有平台收款：不能用银行汇款，可以原路退回或转客户余额 */
  hasPlatformReceipt: boolean;
  /** 原路退回平台时默认的退款账户：最近一笔平台到账的收款账户 */
  defaultBankAccountId?: number;
  /** 已有的有效售后退款单（同一 PI 的订单一起算） */
  refunds?: RefundBrief[];
  /** 这张订单上进行中的退款申请（待验收、待审批、待财务处理）；直接登记退款前也要提示 */
  pendingRequests?: RefundBrief[];
}

/** 登记退款时可选的订单：有效且已有到账；refundable 为 0 表示已全部退完 */
export interface RefundableOrder {
  soId: number;
  soNo: string;
  customerId?: number;
  customerName?: string;
  currencyCode: string;
  totalAmount: number;
  received: number;
  refundable: number;
}

export interface RefundTotals {
  afterSales: number;
  toCredit: number;
  afterSalesCount: number;
  withdraw: number;
  withdrawCount: number;
}

export interface RefundQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  reason?: string;
  dateFrom?: string;
  dateTo?: string;
  showVoid?: boolean;
  refundType?: number;
  method?: number;
}

export const refundApi = {
  page: (q: RefundQuery) => get<{ total: number; records: Refund[] }>(BASE, q),
  total: (q: Omit<RefundQuery, 'page' | 'pageSize'>) =>
    get<number>(`${BASE}/total`, q),
  totals: (q: Omit<RefundQuery, 'page' | 'pageSize'>) =>
    get<RefundTotals>(`${BASE}/totals`, q),
  refundable: (soId: number) => get<Refundable>(`${BASE}/refundable/${soId}`),
  /** 登记退款选订单：后端按「有效 + 已有到账」过滤，按订单号、PI 编号或客户搜索，分页 */
  refundableOrders: (q: { keyword?: string; page: number; pageSize: number }) =>
    get<{ total: number; records: RefundableOrder[] }>(
      `${BASE}/refundable-orders`,
      q,
    ),
  create: (body: {
    soId: number;
    refundDate: string;
    reason: string;
    amount: number;
    amountCny?: number;
    method: number;
    bankAccountId?: number;
    remark?: string;
    attachmentIds: number[];
    afterSalesId?: number;
  }) => post<Refund>(BASE, body),
  voidRefund: (id: number, reason: string) =>
    post<Refund>(`${BASE}/${id}/void`, { reason }),
  detail: (id: number) => get<Refund>(`${BASE}/${id}`),
  remark: (id: number, remark: string) =>
    post<Refund>(`${BASE}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    post<Refund>(`${BASE}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: Refund }>(`${BASE}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      ...quiet,
    }).then((r) => r.data),
};

// ---------------------------------------------------------------- 退款申请（spec finance/refund-request）

const RQ = '/api/v1/finance/refund-requests';

export const RQ_STATUS = {
  PENDING_RECEIPT: 0,
  PENDING_APPROVAL: 1,
  PENDING_FINANCE: 2,
  EXECUTED: 3,
  REJECTED: 4,
  WITHDRAWN: 5,
} as const;

export interface RefundRequestItem {
  id: number;
  /** 1-退货型号、2-其他（仅退款手填）、3-不再发货的型号（执行时取消） */
  lineType: number;
  soItemId?: number;
  salesReturnItemId?: number;
  itemName: string;
  brand?: string;
  category?: string;
  quantity?: number;
  unitPrice?: number;
  amount: number;
  note?: string;
}

export interface RefundRequest {
  id: number;
  requestNo: string;
  /** 退货退款时的销售退货单 */
  salesReturnId?: number | null;
  /** 来源单号：销售退货单号，没有时为售后单号 */
  sourceNo?: string;
  /** 1-先退款 */
  refundFirst?: number;
  /** 实收少于退货数量时的提示 */
  receivedHint?: string;
  items?: RefundRequestItem[];
  /** 详情：不再发货的型号已经取消过（退款单作废后重新执行），再执行时只退款 */
  itemsCancelled?: boolean;
  /** 详情且型号已取消过时：这次最多能退的金额 */
  maxAmount?: number | null;
  attachments?: Attachment[];
  logs?: {
    id: number;
    action: string;
    content?: string;
    operatorName?: string;
    createTime: string;
  }[];
  afterSalesId?: number | null;
  asNo?: string;
  soId: number;
  soNo?: string;
  customerName?: string;
  customerContact?: string;
  customerCountry?: string;
  currencyCode: string;
  amount: number;
  reason: string;
  reasonName?: string;
  method: number;
  methodName?: string;
  payeeInfo?: string;
  remark?: string;
  /** 0-待验收、1-待审批、2-待财务处理、3-已执行、4-已驳回、5-已撤回 */
  status: number;
  statusName: string;
  applicantName?: string;
  approverName?: string;
  approvedAt?: string;
  handlerName?: string;
  handledAt?: string;
  rejectReason?: string;
  refundId?: number | null;
  refundNo?: string;
  /** 详情、还没处理完时：同订单其他有效退款单与进行中的申请 */
  otherRefunds?: RefundBrief[];
  otherRequests?: RefundBrief[];
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface RequestRefundable {
  soId: number;
  soNo: string;
  currencyCode: string;
  received: number;
  refunded: number;
  pending: number;
  available: number;
  hasPlatformReceipt: boolean;
  approvalRequired: boolean;
  refunds?: RefundBrief[];
  /** 这张订单上进行中的退款申请 */
  pendingRequests?: RefundBrief[];
  cancellableItems?: CancellableItem[];
  /** 有没出库的型号但当前用户不能选的原因 */
  cancelNote?: string | null;
}

/** 还没出库、可以取消的型号 */
export interface CancellableItem {
  itemId: number;
  brand?: string;
  model: string;
  quantity: number;
  cancellable: number;
  unitPrice: number;
}

export const refundRequestApi = {
  page: (q: {
    page: number;
    pageSize: number;
    status?: number;
    keyword?: string;
  }) => post<{ total: number; records: RefundRequest[] }>(`${RQ}/page`, q),
  counts: () =>
    get<{
      pendingReceipt: number;
      pendingApproval: number;
      pendingFinance: number;
      approvalRequired: number;
    }>(`${RQ}/counts`),
  detail: (id: number) => get<RefundRequest>(`${RQ}/${id}`),
  refundable: (soId: number) =>
    get<RequestRefundable>(`${RQ}/refundable/${soId}`),
  ofOrder: (soId: number) => get<RefundRequest[]>(`${RQ}/order/${soId}`),
  apply: (body: {
    soId: number;
    afterSalesId?: number;
    amount: number;
    reason: string;
    method: number;
    payeeInfo?: string;
    remark?: string;
    /** 不填时生成一行「退款」；填写时合计须等于金额 */
    lines?: { itemName: string; amount: number; note?: string }[];
    /** 不再发货的型号，执行时取消 */
    cancelItems?: { itemId: number; quantity: number }[];
    /** 只退钱，型号照常发货 */
    keepItems?: boolean;
  }) => post<RefundRequest>(RQ, body),
  withdraw: (id: number) => post<RefundRequest>(`${RQ}/${id}/withdraw`, {}),
  approve: (id: number) => post<RefundRequest>(`${RQ}/${id}/approve`, {}),
  rejectApproval: (id: number, reason: string) =>
    post<RefundRequest>(`${RQ}/${id}/reject-approval`, { reason }),
  reject: (id: number, reason: string) =>
    post<RefundRequest>(`${RQ}/${id}/reject`, { reason }),
  execute: (
    id: number,
    body: {
      refundDate: string;
      reason: string;
      amount: number;
      amountCny?: number;
      method: number;
      bankAccountId?: number;
      remark?: string;
      attachmentIds: number[];
    },
  ) => post<RefundRequest>(`${RQ}/${id}/execute`, body),
  remark: (id: number, remark: string) =>
    post<RefundRequest>(`${RQ}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    post<RefundRequest>(`${RQ}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: RefundRequest }>(
      `${RQ}/${id}/attachments/${attachmentId}`,
      {
        method: 'DELETE',
        skipErrorHandler: true,
      },
    ).then((r) => r.data),
};

/** 订单的售后单（退款单、费用单关联用） */
export const afterSalesOptions = (soId: number) =>
  get<{ id: number; asNo: string; statusName: string; symptom: string }[]>(
    `/api/v1/sales/after-sales/order/${soId}`,
  );
