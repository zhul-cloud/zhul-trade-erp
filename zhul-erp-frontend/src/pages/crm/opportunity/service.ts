import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import { readableRequestMessage } from '@/utils/bizMessage';
import { downloadFile, fileUrl } from '@/utils/fileLink';
import { scopedUrl } from '@/utils/listScope';

export interface OpportunityStage {
  code: string;
  name: string;
  /** 1-进行中、2-赢单、3-输单、4-无效 */
  category: number;
  countsAsValid: boolean;
  sortOrder: number;
}

export interface OpportunityItem {
  id: number;
  opportunityCode: string;
  /** 从旧系统迁移、还没有人跟进过 */
  migrated?: boolean;
  customerId: number;
  /** 客户展示名：有客户名称用名称，否则用联系人名称 */
  customerName: string;
  customerNameMissing: boolean;
  country: string;
  customerContact?: string;
  sourceChannel: number;
  /** 阿里等级（仅阿里巴巴国际站），空串为未填 */
  aliLevel?: string;
  firstContactDate: string;
  ownerId: number;
  ownerName?: string;
  stageCode: string;
  stageName: string;
  stageCategory: number;
  demandSummary: string;
  /** 结束原因；24 为超期未确认（系统自动结束） */
  closeReason?: number;
  closeReasonLabel?: string;
  /** 系统超期自动结束、还没补真实原因 */
  pendingReason?: boolean;
  /** 进行中：到这天还没赢单或输单，系统自动结束 */
  autoCloseOn?: string;
  closedAt?: string;
  createTime: string;
  createBy: string;
  updateTime: string;
  updateBy: string;
}

export interface OpportunityAttachment {
  id: number;
  fileName: string;
  fileSize: number;
  contentType: string;
  createBy: string;
  createTime: string;
}

export interface StageLog {
  id: number;
  /** 1-登记、2-阶段变更、3-标记结束、4-重新打开 */
  action: number;
  fromStage: string;
  fromStageName: string;
  toStage: string;
  toStageName: string;
  reason: number;
  reasonLabel: string;
  note: string;
  operator: string;
  createTime: string;
}

export interface LinkedInquiry {
  id: number;
  inquiryCode: string;
  status: number;
  inquiryDate: string;
  totalOrderCount: number;
}

export interface OpportunityDetail extends OpportunityItem {
  customerCode: string;
  contactName: string;
  email: string;
  whatsapp: string;
  phone: string;
  website: string;
  reopenStageCode: string;
  closeNote: string;
  /** 输单转培育时默认多少天后提醒重新激活（租户参数） */
  nurtureDefaultDays?: number;
  attachments: OpportunityAttachment[];
  stageLogs: StageLog[];
  inquiries: LinkedInquiry[];
}

export interface OpportunityQuery {
  keyword?: string;
  sourceChannel?: number;
  /** 具体阶段编码，或 ACTIVE（进行中）、CLOSED（已结束）、PENDING_REASON（超期自动结束待补原因） */
  stage?: string;
  ownerId?: number;
  from?: string;
  to?: string;
}

export interface OpportunitySummary {
  todayNew: number;
  todayInvalid: number;
  weekNew: number;
  lastWeekNew: number;
  firstStageStale: number;
  monthNew: number;
  monthValid: number;
  /** 超期自动结束、待补原因的商机数 */
  pendingReason: number;
}

export interface StatRow {
  key: string;
  label: string;
  total: number;
  invalid: number;
  valid: number;
  won: number;
  lost: number;
}

export interface OpportunityStats {
  groupBy: 'channel' | 'owner' | 'date';
  rows: StatRow[];
  summary: StatRow;
}

/** 渠道投入产出的一行（渠道或月份），金额均为人民币 */
export interface RoiCell {
  /** 渠道编码；unassigned 为未分渠道，0 为未设置渠道的商机 */
  key: string;
  label: string;
  month?: number;
  cost: number;
  opportunities: number;
  valid: number;
  won: number;
  orders: number;
  revenue: number;
  profit: number;
  /** 毛利 − 投入 */
  net: number;
  /** 毛利 ÷ 投入；没有投入时为空 */
  roi?: number | null;
  costPerOpportunity?: number | null;
  months?: RoiCell[];
}

export interface ChannelRoi {
  year: number;
  summary: RoiCell;
  rows: RoiCell[];
}

export interface UploadedFile {
  fileKey: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

/** 附件：带 id 为保留已有附件；不带 id 时 fileKey 为上传接口返回值 */
export interface AttachmentPayload {
  id?: number;
  fileName?: string;
  fileKey?: string;
}

export interface RegisterPayload {
  contactName: string;
  country: string;
  sourceChannel: number;
  aliLevel?: string;
  firstContactDate: string;
  customerName?: string;
  email?: string;
  whatsapp?: string;
  phone?: string;
  website?: string;
  /** 详细地址（英文），写入新建客户 */
  address?: string;
  demandSummary?: string;
  /** 所属事业部：登记人在公共部门时必选 */
  businessUnitId?: number;
  attachments: AttachmentPayload[];
}

export interface UpdatePayload {
  sourceChannel: number;
  aliLevel?: string;
  firstContactDate: string;
  demandSummary?: string;
  attachments?: AttachmentPayload[];
}

export interface BizErrorInfo {
  errorCode?: string;
  detail?: Record<string, unknown>;
  message: string;
}

/** 读取接口错误：业务错误码在 info.data；参数校验失败（HTTP 400）的原因在 response.data.message */
export function readBizError(error: unknown): BizErrorInfo {
  const e = error as {
    message?: string;
    info?: { data?: { errorCode?: string; detail?: Record<string, unknown> } };
    response?: { data?: { message?: string } };
  };
  return {
    errorCode: e?.info?.data?.errorCode,
    detail: e?.info?.data?.detail,
    // 断网、超时、网关报错时 axios 给的是英文，换成中文说法（UI-139 harden）
    message: readableRequestMessage(
      e?.response?.data?.message ?? e?.message ?? '操作失败，请稍后重试',
    ),
  };
}

const quiet = { skipErrorHandler: true } as const;
const BASE = '/api/v1/crm/opportunities';
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const post = <T>(url: string, data?: object) =>
  request<{ data: T }>(url, { method: 'POST', data, ...quiet }).then(
    (r) => r.data,
  );

// 阶段配置几乎不变，整个页面生命周期里只请求一次
let stageCache: Promise<OpportunityStage[]> | null = null;

export const opportunityApi = {
  stages: () => {
    if (!stageCache) {
      stageCache = get<OpportunityStage[]>(`${BASE}/stages`).catch((e) => {
        stageCache = null;
        throw e;
      });
    }
    return stageCache;
  },
  page: (
    params: OpportunityQuery & { page: number; pageSize: number },
    mine?: boolean,
  ) =>
    get<{
      records: OpportunityItem[];
      total: number;
      /** 各阶段的条数（阶段编码 → 条数），按除阶段外的同一组条件计（UI-139 第 7 批） */
      statusCounts?: StatusCounts;
    }>(scopedUrl(`${BASE}/page`, mine), params),
  summary: (mine?: boolean) =>
    get<OpportunitySummary>(scopedUrl(`${BASE}/summary`, mine)),
  stats: (from: string, to: string, groupBy: string) =>
    get<OpportunityStats>(`${BASE}/stats`, { from, to, groupBy }),
  /** 渠道投入产出（按年） */
  roi: (year: number) => get<ChannelRoi>(`${BASE}/roi`, { year }),
  detail: (id: number) => get<OpportunityDetail>(`${BASE}/${id}`),
  register: (data: RegisterPayload) => post<{ id: number }>(BASE, data),
  update: (id: number, data: UpdatePayload) =>
    request(`${BASE}/${id}`, { method: 'PUT', data, ...quiet }),
  changeStage: (id: number, toStage: string, note?: string) =>
    post<void>(`${BASE}/${id}/stage`, { toStage, note }),
  close: (
    id: number,
    result: string,
    reason?: number,
    note?: string,
    nurture?: boolean,
  ) => post<void>(`${BASE}/${id}/close`, { result, reason, note, nurture }),
  /** 补填超期自动结束的原因 */
  fillReason: (
    id: number,
    result: string,
    reason: number,
    note?: string,
    nurture?: boolean,
  ) =>
    post<void>(`${BASE}/${id}/fill-reason`, { result, reason, note, nurture }),
  reopen: (id: number) => post<void>(`${BASE}/${id}/reopen`),
  remove: (id: number) =>
    request(`${BASE}/${id}`, { method: 'DELETE', ...quiet }),
  upload: (file: File) => {
    const data = new FormData();
    data.append('file', file);
    return request<{ data: UploadedFile }>(`${BASE}/attachments`, {
      method: 'POST',
      data,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },
  /** 附件的临时访问链接（10 分钟有效），可直接用于预览 */
  attachmentBlobUrl: (id: number, attachmentId: number) =>
    fileUrl(`${BASE}/${id}/attachments/${attachmentId}`),
  /** 下载附件：链接带下载响应头，按原文件名保存 */
  downloadAttachment: (id: number, attachmentId: number) =>
    downloadFile(`${BASE}/${id}/attachments/${attachmentId}`),
};
