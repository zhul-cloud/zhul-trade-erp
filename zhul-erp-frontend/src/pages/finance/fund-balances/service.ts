import { request } from '@umijs/max';
import type { Attachment, DocLog } from '@/pages/warehouse/service';

/** 资金余额、账户流水、对账、转账单、起算日与期初（openspec fund-accounts） */
const API = '/api/v1/finance/funds';
const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export interface FundBalanceLine {
  currencyCode: string;
  openingBalance: number;
  balance: number;
  /** 按系统汇率折人民币（HALF_UP 两位） */
  balanceCny: number;
  rate?: number;
  lastReconcileDate?: string;
  lastReconcileBalance?: number;
  /** 上次对账后补录了早于对账日的流水条数 */
  txnSinceReconcile?: number;
}

export interface FundBalanceAccount {
  accountId: number;
  category: number;
  label: string;
  purposeNote?: string;
  businessUnitIds: number[];
  enabled: boolean;
  totalCny: number;
  lines: FundBalanceLine[];
}

export interface FundBalances {
  startDate?: string;
  asOf: string;
  totalCny: number;
  accounts: FundBalanceAccount[];
}

export interface FundTxn {
  id: number;
  txnDate: string;
  txnType: number;
  txnTypeName: string;
  amount: number;
  balance: number;
  /** 方向：1-收入、2-支出、3-调整（与顶部算式一致；冲销流水跟原单同方向、金额为负） */
  direction?: number;
  /** SK 收款、PY 付款、TK 退款、JH 结汇、ZZ 转账、DZ 对账 */
  sourceType: string;
  sourceId: number;
  sourceNo?: string;
  counterparty?: string;
  businessUnitId?: number;
  note?: string;
  reversal?: boolean;
  createTime?: string;
  createBy?: string;
}

export interface FundLedger {
  accountId: number;
  label: string;
  category: number;
  currencyCode: string;
  dateFrom?: string;
  dateTo?: string;
  opening: number;
  income: number;
  expense: number;
  adjust: number;
  closing: number;
  total: number;
  records: FundTxn[];
}

export interface FundReconcile {
  id: number;
  accountId: number;
  accountName: string;
  currencyCode: string;
  reconcileDate: string;
  actualBalance: number;
  systemBalance: number;
  diffAmount: number;
  diffKind?: string;
  note?: string;
  files?: Attachment[];
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  latest: boolean;
  createTime?: string;
  createBy?: string;
}

export interface FundTransfer {
  id: number;
  transferNo: string;
  transferDate: string;
  outAccountId: number;
  outAccountName: string;
  inAccountId: number;
  inAccountName: string;
  currencyCode: string;
  amount: number;
  remark?: string;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  voidedAt?: string;
  files?: Attachment[];
  logs?: DocLog[];
  editable?: boolean;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface FundTransferQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  accountId?: number;
  currencyCode?: string;
  dateFrom?: string;
  dateTo?: string;
  includeVoid?: boolean;
}

export interface FundSettings {
  startDate?: string;
  /** 有对账记录或流水后起算日不能再改 */
  startDateLocked: boolean;
  openings: {
    accountId: number;
    label: string;
    category: number;
    enabled: boolean;
    currencyCode: string;
    openingBalance: number;
  }[];
}

const T = `${API}/transfers`;

export const fundApi = {
  balances: (date?: string) => get<FundBalances>(`${API}/balances`, { date }),
  ledger: (q: {
    accountId: number;
    currencyCode: string;
    dateFrom?: string;
    dateTo?: string;
    sourceType?: string;
    /** 按事业部筛选流水，汇总仍按整个账户 */
    businessUnitId?: number;
    page?: number;
    pageSize?: number;
  }) => get<FundLedger>(`${API}/ledger`, q),
  reconciles: (accountId: number, currencyCode: string) =>
    get<FundReconcile[]>(`${API}/reconciles`, { accountId, currencyCode }),
  reconcile: (body: {
    accountId: number;
    currencyCode: string;
    reconcileDate: string;
    actualBalance: number;
    note?: string;
    attachmentIds?: number[];
  }) => send<FundReconcile>('POST', `${API}/reconciles`, body),
  voidReconcile: (id: number, reason: string) =>
    send<FundReconcile>('POST', `${API}/reconciles/${id}/void`, { reason }),
  settings: () => get<FundSettings>(`${API}/settings`),
  saveSettings: (body: {
    startDate?: string;
    openings: {
      accountId: number;
      currencyCode: string;
      openingBalance: number;
    }[];
  }) => send<FundSettings>('PUT', `${API}/settings`, body),
  transfers: (q: FundTransferQuery) =>
    get<{ total: number; records: FundTransfer[] }>(T, q),
  transfer: (id: number) => get<FundTransfer>(`${T}/${id}`),
  createTransfer: (body: {
    transferDate: string;
    outAccountId: number;
    inAccountId: number;
    currencyCode: string;
    amount: number;
    remark?: string;
    attachmentIds?: number[];
  }) => send<FundTransfer>('POST', T, body),
  voidTransfer: (id: number, reason: string) =>
    send<FundTransfer>('POST', `${T}/${id}/void`, { reason }),
  transferRemark: (id: number, remark: string) =>
    send<FundTransfer>('POST', `${T}/${id}/remark`, { remark }),
  transferAttach: (id: number, ids: number[]) =>
    send<FundTransfer>('POST', `${T}/${id}/attachments`, { ids }),
  transferRemoveAttachment: (id: number, attachmentId: number) =>
    send<FundTransfer>('DELETE', `${T}/${id}/attachments/${attachmentId}`),
};
