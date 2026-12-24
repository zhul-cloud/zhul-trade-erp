import { request } from '@umijs/max';
import type { ReceiptRow } from '@/pages/sales/service';
import type {
  Attachment,
  Audit,
  DocLog,
  DocRef,
  PageResult,
} from '@/pages/warehouse/service';

const FX = '/api/v1/finance/fx-settlements';
const quiet = { skipErrorHandler: true } as const;

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(url: string, data?: unknown) =>
  request<{ data: T }>(url, { method: 'POST', data, ...quiet }).then(
    (r) => r.data,
  );

export interface FxSettlement {
  id: number;
  settleNo: string;
  /** 所属事业部 */
  businessUnitId?: number;
  currencyCode: string;
  settleDate: string;
  amount: number;
  amountCny: number;
  exchangeRate: number;
  /** 结汇手续费（原币）与折人民币 */
  feeAmount?: number;
  feeAmountCny?: number;
  bankAccountId?: number;
  bankAccountName?: string;
  /** 转出账户（openspec fund-accounts） */
  outAccountId?: number;
  outAccountName?: string;
  remark?: string;
  migrated: boolean;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  voidedBy?: string;
  voidedAt?: string;
  allocationCount: number;
  /** 该币种最新的一张有效结汇单：只有它能作废 */
  latest: boolean;
  allocations?: {
    amount: number;
    amountCny: number;
    feeAmountCny?: number;
    receipt: ReceiptRow;
  }[];
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  /** 以下只在详情返回（change finance-ap-fx-docs） */
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  editable?: boolean;
  /** 不是最新一张有效结汇单时，要先作废的那一张 */
  blockingNo?: string;
  /** 汇兑差异单；没有差额与手续费、旧结汇单为空 */
  difference?: Pick<
    FxDifference,
    | 'id'
    | 'differenceNo'
    | 'bookCny'
    | 'gainCny'
    | 'deviation'
    | 'status'
    | 'statusName'
  >;
}

export interface FxPending {
  /** 所属事业部 */
  businessUnitId?: number;
  currencyCode: string;
  balance: number;
  /** 未结汇部分按各笔记账汇率折的人民币 */
  bookCny: number;
  receipts: ReceiptRow[];
}

export interface FxQuery {
  page: number;
  pageSize: number;
  businessUnitId?: number;
  currencyCode?: string;
  dateFrom?: string;
  dateTo?: string;
  includeVoid?: boolean;
}

export interface FxPreview {
  receiptCount: number;
  settleRate: number;
  bookRate: number;
  bookCny: number;
  gainCny: number;
  feeCny: number;
  /** 结汇汇率比账面平均汇率高（正）、低（负）多少，% */
  deviation: number;
  overLimit: boolean;
  limit: number;
}

/** 汇兑差异单（openspec fx-difference-confirm）；gainCny、rateDiffCny 收益为正、损失为负 */
export interface FxDifference extends Audit {
  id: number;
  differenceNo: string;
  differenceDate: string;
  settlementId: number;
  settleNo: string;
  businessUnitId?: number;
  currencyCode: string;
  amount: number;
  bookRate: number;
  settleRate: number;
  bookCny: number;
  actualCny: number;
  gainCny: number;
  rateDiffCny: number;
  feeCny: number;
  deviation: number;
  overLimit: boolean;
  /** 1-待确认、2-已确认、3-已作废 */
  status: number;
  statusName: string;
  confirmNote?: string;
  confirmedByName?: string;
  confirmedAt?: string;
  voidReason?: string;
  remark?: string;
  items?: {
    receipt?: ReceiptRow;
    amount: number;
    bookRate: number;
    bookCny: number;
    actualCny: number;
    feeCny: number;
    diffCny: number;
    /** 旧口径收款：账面按实际人民币计 */
    legacy?: boolean;
  }[];
  files?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
  confirmable?: boolean;
  editable?: boolean;
}

export interface FxDifferenceQuery {
  page: number;
  pageSize: number;
  status?: number;
  dateFrom?: string;
  dateTo?: string;
  businessUnitId?: number;
  overLimit?: boolean;
  keyword?: string;
}

const HD = '/api/v1/finance/fx-differences';

export const differenceApi = {
  page: (q: FxDifferenceQuery) => get<PageResult<FxDifference>>(HD, q),
  pendingCount: () => get<number>(`${HD}/pending-count`),
  detail: (id: number) => get<FxDifference>(`${HD}/${id}`),
  confirm: (id: number, note?: string) =>
    send<FxDifference>(`${HD}/${id}/confirm`, { note }),
  /** 批量确认：偏离过大的须单独确认；有一张不能确认时整批不生效 */
  confirmBatch: (ids: number[]) => send<number>(`${HD}/confirm`, { ids }),
  remark: (id: number, remark: string) =>
    send<FxDifference>(`${HD}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<FxDifference>(`${HD}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: FxDifference }>(`${HD}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      ...quiet,
    }).then((r) => r.data),
};

export const fxApi = {
  page: (q: FxQuery) => get<{ total: number; records: FxSettlement[] }>(FX, q),
  pending: () => get<FxPending[]>(`${FX}/pending`),
  detail: (id: number) => get<FxSettlement>(`${FX}/${id}`),
  create: (body: {
    settleDate: string;
    currencyCode: string;
    amount: number;
    amountCny: number;
    /** 结汇手续费（原币），银行从结汇金额里扣 */
    feeAmount?: number;
    bankAccountId: number;
    /** 转出账户：资金起算日之后必选 */
    outAccountId?: number;
    remark?: string;
    idempotencyKey: string;
    businessUnitId?: number;
    /** 汇率偏离过大时：已核对银行水单 */
    slipVerified?: boolean;
  }) => send<FxSettlement>(FX, body),
  /** 登记前预览汇兑差异；金额超过待结汇余额等算不出时为空 */
  preview: (q: {
    businessUnitId?: number;
    currencyCode: string;
    amount: number;
    amountCny: number;
    feeAmount?: number;
  }) => get<FxPreview | null | undefined>(`${FX}/preview`, q),
  voidSettlement: (id: number, reason: string) =>
    send<FxSettlement>(`${FX}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<FxSettlement>(`${FX}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<FxSettlement>(`${FX}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: FxSettlement }>(`${FX}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      ...quiet,
    }).then((r) => r.data),
};
