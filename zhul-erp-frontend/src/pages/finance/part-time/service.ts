import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import type { Attachment, DocLog, DocRef } from '@/pages/warehouse/service';

/** 财务管理 → 兼职结算（openspec part-time-sourcing-settlement） */
const PT = '/api/v1/finance/part-time-settlements';
const quiet = { skipErrorHandler: true } as const;

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(url: string, data?: unknown, method = 'POST') =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

/** 待结算：一个兼职一行 */
export interface PtPending {
  userId: number;
  userName: string;
  pieceCount: number;
  amount: number;
  firstDate?: string;
  lastDate?: string;
  lastSettlementId?: number;
  lastSettleNo?: string;
  lastPayDate?: string;
  lastAmount?: number;
}

/** 一件计件：一个询价任务、一个兼职 */
export interface PtPiece {
  id: number;
  approvedDate: string;
  taskId: number;
  taskCode?: string;
  inquiryId?: number;
  inquiryCode?: string;
  brand?: string;
  category?: string;
  itemCount?: number;
  unitPrice: number;
  settlementId?: number;
}

export interface PtCell {
  count: number;
  amount: number;
}

export interface PtDaily {
  people: { userId: number; userName: string }[];
  rows: { date: string; cells: Record<number, PtCell>; total: PtCell }[];
  totals: Record<number, PtCell>;
  total: PtCell;
}

export interface PtSettlement {
  id: number;
  settleNo: string;
  userId: number;
  userName: string;
  periodFrom: string;
  periodTo: string;
  pieceCount: number;
  currencyCode: string;
  amount: number;
  payDate: string;
  bankAccountId: number;
  bankAccountName?: string;
  payeeChannel: number;
  payeeChannelName?: string;
  payeeAccountName: string;
  payeeAccountNoMasked: string;
  expenseId?: number;
  expenseNo?: string;
  paymentId?: number;
  paymentNo?: string;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  remark?: string;
  operatorName?: string;
  createTime: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
  pieces?: PtPiece[];
  attachments?: Attachment[];
  related?: DocRef[];
  logs?: DocLog[];
}

export interface PtPayee {
  settleNo: string;
  bankAccountId?: number;
  payeeChannel: number;
  payeeAccountName: string;
  payeeAccountNo: string;
}

export interface SettleBody {
  userId: number;
  cutoff: string;
  expectedCount: number;
  expectedAmount: number;
  payDate: string;
  bankAccountId: number;
  payeeChannel: number;
  payeeAccountName: string;
  payeeAccountNo: string;
  attachmentIds: number[];
  remark?: string;
}

export const ptApi = {
  pending: (q?: { userId?: number; from?: string; to?: string }) =>
    get<PtPending[]>(`${PT}/pending`, q),
  pieces: (q: {
    userId?: number;
    settlementId?: number;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }) => get<{ total: number; records: PtPiece[] }>(`${PT}/pieces`, q),
  daily: (q?: { userId?: number; from?: string; to?: string }) =>
    get<PtDaily>(`${PT}/daily`, q),
  price: () => get<{ price: number }>(`${PT}/price`),
  setPrice: (price: number) =>
    send<{ price: number }>(`${PT}/price`, { price }, 'PUT'),
  lastPayee: (userId: number) =>
    get<PtPayee | null>(`${PT}/last-payee`, { userId }),
  settle: (body: SettleBody) => send<PtSettlement>(PT, body),
  page: (q: {
    keyword?: string;
    status?: number;
    payFrom?: string;
    payTo?: string;
    page: number;
    pageSize: number;
  }) =>
    get<{
      total: number;
      records: PtSettlement[];
      /** 各状态的条数，按除状态外的同一组条件计（UI-139 第 7 批） */
      statusCounts?: StatusCounts;
    }>(PT, q),
  detail: (id: number) => get<PtSettlement>(`${PT}/${id}`),
  voidSettlement: (id: number, reason: string) =>
    send<PtSettlement>(`${PT}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<PtSettlement>(`${PT}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<PtSettlement>(`${PT}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<PtSettlement>(
      `${PT}/${id}/attachments/${attachmentId}`,
      undefined,
      'DELETE',
    ),
};
