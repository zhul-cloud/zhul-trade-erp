import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';

/** 线索（spec crm/lead-intake）；取值见 constants.ts */
export interface LeadItem {
  id: number;
  status: number;
  suggestIgnore: boolean;
  /** 来源渠道（字典 crm_source_channel），0 未识别 */
  channel: number;
  leadType: number;
  recognizeFailed: boolean;
  senderUnverified: boolean;
  contactName: string;
  companyName: string;
  /** 国家英文名，空串为待补 */
  country: string;
  subject: string;
  senderName: string;
  senderAddress: string;
  demandSummary: string;
  matchType: number;
  candidateCount: number;
  suggestAction: number;
  finalAction: number;
  customerId?: number;
  customerName?: string;
  /** 0 未分配 */
  ownerId: number;
  ownerName?: string;
  ignoreReason: number;
  ignoreNote: string;
  opportunityId?: number;
  opportunityCode?: string;
  customerInquiryId?: number;
  inquiryCode?: string;
  inquiryStatus?: number;
  handledByName?: string;
  handledAt?: string;
  receivedAt: string;
  createTime: string;
  createBy: string;
  updateTime: string;
  updateBy: string;
}

export interface Fact {
  value: string;
  evidence: string;
}

export type FactKey =
  | 'contactName'
  | 'company'
  | 'country'
  | 'email'
  | 'phone'
  | 'whatsapp'
  | 'website'
  | 'address'
  | 'ipLocation'
  | 'salutation'
  | 'demand';

/** 候选客户：联系方式已脱敏 */
export interface Candidate {
  customerId: number;
  name: string;
  contactName?: string;
  country?: string;
  email?: string;
  phone?: string;
  inPool: boolean;
  /** 没有负责人，或负责人已停用时为空 */
  ownerId?: number;
  ownerName?: string;
  lastInquiryDate?: string;
  basis: string[];
}

export interface LeadMatch {
  type: number;
  /** 实际比对过的项，如「邮箱」「姓名」 */
  checked: string[];
  candidates: Candidate[];
}

export interface LeadDetail extends LeadItem {
  bodyText: string;
  recipients: string[];
  attachments: { fileName: string; fileSize: number; viewable: boolean }[];
  facts: Partial<Record<FactKey, Fact | null>>;
  match: LeadMatch;
  canAssign: boolean;
  mine: boolean;
  countryPending: boolean;
}

export interface LeadQuery {
  keyword?: string;
  view?: number;
  channel?: number;
  leadType?: number;
  ownerId?: number;
  mine?: boolean;
  unassigned?: boolean;
  suspect?: boolean;
  unrecognized?: boolean;
  receivedFrom?: string;
  receivedTo?: string;
}

export interface LeadConfirm {
  action: number;
  customerId?: number;
  ownerId?: number;
  channel?: number;
  contactName?: string;
  customerName?: string;
  country?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  address?: string;
  demand?: string;
  businessUnitId?: number;
}

export interface PendingCount {
  total: number;
  unassigned: number;
  suspect: number;
  unrecognized: number;
}

export interface Mailbox {
  id: number;
  address: string;
  host: string;
  passwordSet: boolean;
  /** 收取范围：1-全部邮件、2-只收平台通知 */
  receiveScope: number;
  /** 0-停用、1-启用 */
  status: number;
  lastSuccessAt?: string;
  abnormal: boolean;
  lastError: string;
  todayCount: number;
}

export interface MailboxForm {
  id?: number;
  address: string;
  host: string;
  password?: string;
  receiveScope: number;
}

export interface PlatformSender {
  channel: number;
  /** 通知地址须属于这个域名 */
  domain: string;
  addresses: string[];
}

/** 收件规则：平台通知地址，和近 7 天没收的平台邮件 */
export interface ReceiveRules {
  platforms: PlatformSender[];
  skipped: {
    channel: number;
    address: string;
    count: number;
    lastAt: string;
  }[];
}

export interface AccuracyRow {
  /** -1 为合计 */
  channel: number;
  total: number;
  actionRate: number | null;
  customerRate: number | null;
  ownerRate: number | null;
  allRate: number | null;
}

const quiet = { skipErrorHandler: true } as const;
const BASE = '/api/v1/crm/leads';
const MAILBOX = '/api/v1/crm/lead-mailboxes';
const call = <T>(
  method: string,
  url: string,
  data?: object,
  params?: object,
): Promise<T> =>
  request<{ data: T }>(url, { method, data, params, ...quiet }).then(
    (r) => r.data,
  );

export const leadApi = {
  page: (
    q: LeadQuery & {
      page: number;
      pageSize: number;
      sortField?: string;
      asc?: boolean;
    },
  ) =>
    call<{ total: number; records: LeadItem[]; statusCounts?: StatusCounts }>(
      'POST',
      `${BASE}/page`,
      q,
    ),
  pendingCount: (mine = false) =>
    call<PendingCount>('GET', `${BASE}/pending-count`, undefined, { mine }),
  detail: (id: number) => call<LeadDetail>('GET', `${BASE}/${id}`),
  attachmentUrl: (id: number, index: number, download = false) =>
    call<{ url: string }>(
      'GET',
      `${BASE}/${id}/attachments/${index}/link`,
      undefined,
      { download },
    ).then((r) => r.url),
  match: (id: number, data: object) =>
    call<LeadMatch>('POST', `${BASE}/${id}/match`, data),
  confirm: (id: number, data: LeadConfirm) =>
    call<LeadItem>('POST', `${BASE}/${id}/confirm`, data),
  assign: (id: number, ownerId: number) =>
    call<void>('POST', `${BASE}/${id}/assign`, { ownerId }),
  /** reason 不传时按类型自动取，只用于「建议忽略」 */
  ignore: (ids: number[], reason?: number, note?: string) =>
    call<{ count: number }>('POST', `${BASE}/ignore`, { ids, reason, note }),
  undoIgnore: (ids: number[]) =>
    call<void>('POST', `${BASE}/ignore/undo`, { ids }),
  restore: (id: number) => call<void>('POST', `${BASE}/${id}/restore`),
  recognize: (id: number) => call<void>('POST', `${BASE}/${id}/recognize`),
  accuracy: (from: string, to: string) =>
    call<AccuracyRow[]>('GET', `${BASE}/accuracy`, undefined, { from, to }),
};

export const mailboxApi = {
  list: () => call<Mailbox[]>('GET', MAILBOX),
  test: (data: MailboxForm) => call<void>('POST', `${MAILBOX}/test`, data),
  create: (data: MailboxForm) => call<void>('POST', MAILBOX, data),
  update: (id: number, data: MailboxForm) =>
    call<void>('PUT', `${MAILBOX}/${id}`, data),
  enable: (id: number) => call<void>('POST', `${MAILBOX}/${id}/enable`),
  disable: (id: number) => call<void>('POST', `${MAILBOX}/${id}/disable`),
  rules: () => call<ReceiveRules>('GET', `${MAILBOX}/rules`),
  savePlatformSenders: (platforms: Omit<PlatformSender, 'domain'>[]) =>
    call<void>('PUT', `${MAILBOX}/platform-senders`, { platforms }),
  addPlatformSender: (address: string) =>
    call<void>('POST', `${MAILBOX}/platform-senders`, { address }),
};
