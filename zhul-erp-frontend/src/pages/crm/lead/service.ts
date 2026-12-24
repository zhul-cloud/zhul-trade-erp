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
  /** 询盘类：0-待确认客户、1-新商机、2-新询盘；其他类型为 null */
  inquiryKind?: number | null;
  /** 邮件内容：0-未判断、1-具体询价、2-只留联系方式、3-一般咨询 */
  contentKind?: number;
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
  /** 系统自动处理的，已撤销的不算 */
  auto?: boolean;
  /** 自动处理后在这个时间前可以撤销 */
  undoUntil?: string;
  /** 自动处理没有完成的原因，留在待处理 */
  autoFailReason?: string;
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

/** 中文译文：0-没翻译、1-翻译中、2-已翻译、3-失败 */
export interface Translation {
  status: number;
  subject?: string;
  body?: string;
  error?: string;
}

/** 原邮件：html 为空时按文字显示，reason 说明原因（解析失败、超过 2 MB） */
export interface MailHtml {
  html?: string;
  externalImages: number;
  reason?: string;
}

export interface LeadDetail extends LeadItem {
  bodyText: string;
  /** AI 中文总结，升级前的线索为空 */
  summary?: string;
  translation: Translation;
  /** 发件人命中的收件规则 */
  senderRule?: ReceiveRule;
  /** 能从线索加收件规则（分配人或有收信设置权限） */
  canEditRule: boolean;
  /** 能按域名加规则时为发件人的域名；公共邮箱、平台域名只能按地址 */
  ruleDomain?: string;
  recipients: string[];
  attachments: {
    fileName: string;
    fileSize: number;
    viewable: boolean;
    /** 贴在邮件正文里的图片 */
    inline?: boolean;
  }[];
  facts: Partial<Record<FactKey, Fact | null>>;
  match: LeadMatch;
  /** 自动处理后已有后续业务、不能撤销的原因 */
  undoBlocked?: string;
  canAssign: boolean;
  mine: boolean;
  countryPending: boolean;
}

export interface LeadQuery {
  keyword?: string;
  view?: number;
  channel?: number;
  leadType?: number;
  inquiryKind?: number;
  ownerId?: number;
  mine?: boolean;
  unassigned?: boolean;
  suspect?: boolean;
  unrecognized?: boolean;
  /** 只看系统自动处理的 */
  auto?: boolean;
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
  /** 系统自动处理的条数，不是待处理 */
  auto: number;
}

export interface Mailbox {
  id: number;
  address: string;
  host: string;
  passwordSet: boolean;
  /** 收取范围：1-全部邮件、2-只收规则里的发件人 */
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

/** 收件规则（spec crm/lead-intake「收件规则」）；取值见 constants.ts 的 RULE_* */
export interface ReceiveRule {
  id: number;
  /** 1-地址、2-域名 */
  matchType: number;
  matchValue: string;
  /** 1-固定询盘来源、2-不收、3-平台通知 */
  action: number;
  /** 平台通知所属的平台（渠道字典值） */
  platformChannel: number;
  customerId?: number;
  customerName?: string;
  /** 预设客户已删除，按没设处理 */
  customerInvalid: boolean;
  ownerId?: number;
  ownerName?: string;
  /** 预设负责人已停用，按没设处理 */
  ownerInvalid: boolean;
  /** 预设渠道，0 不预设 */
  channel: number;
  remark: string;
  /** 0-停用、1-启用 */
  status: number;
  /** 近 7 天：不收为挡掉的封数，其他为收到的封数 */
  recentCount: number;
  sourceLeadId?: number;
  updateTime: string;
}

export interface RuleForm {
  matchType: number;
  matchValue: string;
  action: number;
  platformChannel?: number;
  customerId?: number;
  ownerId?: number;
  channel?: number;
  remark?: string;
  sourceLeadId?: number;
}

export interface ReceiveRules {
  /** 本公司的邮件不收 */
  blockCompany: boolean;
  companyDomains: string[];
  rules: ReceiveRule[];
  /** 平台通知须属于平台的域名 */
  platforms: { channel: number; name: string; domain: string }[];
  /** 近 7 天没收的平台邮件 */
  skipped: {
    channel: number;
    address: string;
    count: number;
    lastAt: string;
  }[];
}

/** 自动处理的一类（spec crm/lead-auto-process） */
export interface AutoClass {
  /** 1-忽略广告和平台通知、2-只提醒负责人、3-已有客户建询盘、4-新客户建客户商机询盘 */
  code: number;
  label: string;
  enabled: boolean;
  /** 开启门槛为「无限制」 */
  unlimited: boolean;
  /** 近 14 天手动处理的条数与准确率（%） */
  total: number;
  rate?: number | null;
  needTotal: number;
  needRate: number;
  reached: boolean;
  enabledByName?: string;
  enabledAt?: string;
  /** 开启以来自动处理、撤销的条数 */
  autoTotal: number;
  autoUndone: number;
  autoUndoneRate?: number | null;
  /** 撤销太多自动关闭的时间与当时的条数 */
  stoppedAt?: string;
  stopTotal?: number;
  stopUndone?: number;
  stopRate?: number;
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
  /** 撤销自动处理；stopped 为因撤销太多自动关闭的类别 */
  undoAuto: (id: number) =>
    call<{ stopped: string }>('POST', `${BASE}/${id}/auto-undo`),
  recognize: (id: number) => call<void>('POST', `${BASE}/${id}/recognize`),
  translate: (id: number) =>
    call<Translation>('POST', `${BASE}/${id}/translate`),
  mailHtml: (id: number) => call<MailHtml>('GET', `${BASE}/${id}/mail-html`),
  accuracy: (from: string, to: string) =>
    call<AccuracyRow[]>('GET', `${BASE}/accuracy`, undefined, { from, to }),
};

const AUTO = '/api/v1/crm/lead-auto';
export const autoApi = {
  list: () => call<AutoClass[]>('GET', AUTO),
  setEnabled: (code: number, on: boolean) =>
    call<void>('PUT', `${AUTO}/${code}/enabled`, { on }),
  setUnlimited: (code: number, on: boolean) =>
    call<void>('PUT', `${AUTO}/${code}/unlimited`, { on }),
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
  createRule: (data: RuleForm) =>
    call<{ id: number }>('POST', `${MAILBOX}/rules`, data),
  updateRule: (id: number, data: RuleForm) =>
    call<void>('PUT', `${MAILBOX}/rules/${id}`, data),
  enableRule: (id: number) =>
    call<void>('POST', `${MAILBOX}/rules/${id}/enable`),
  disableRule: (id: number) =>
    call<void>('POST', `${MAILBOX}/rules/${id}/disable`),
  setBlockCompany: (block: boolean) =>
    call<void>('PUT', `${MAILBOX}/rules/company`, { block }),
  addPlatformSender: (address: string) =>
    call<void>('POST', `${MAILBOX}/platform-senders`, { address }),
};
