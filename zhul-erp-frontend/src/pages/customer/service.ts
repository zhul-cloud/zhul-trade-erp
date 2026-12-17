import { request } from '@umijs/max';
import { readableRequestMessage } from '@/utils/bizMessage';
import { scopedUrl } from '@/utils/listScope';

export interface CustomerListItem {
  id: number;
  customerCode: string;
  name: string;
  /** 展示名：有客户名称用名称，否则用联系人名称（经商机登记的客户可能暂缺名称） */
  displayName: string;
  nameMissing: boolean;
  nameCn: string;
  shortName: string;
  country: string;
  customerRole: number;
  /** 潜力评级 1–5，0 为未评 */
  potentialRating: number;
  /** 最终经营等级（0-未成交、1-S、2-A、3-B、4-C） */
  bizGrade: number;
  bizGradeCalc: number;
  /** 人工调整：1 上调、-1 下调、0 未调整 */
  bizGradeAdjust: number;
  bizGradeAdjustReason?: string;
  bizGradeAdjustByName?: string;
  bizGradeScore?: number;
  /** 已完成的档案模块（位） */
  profileMask: number;
  sourceChannel: number;
  /** 阿里等级（来源为阿里巴巴国际站时），空串为未填 */
  aliLevel?: string;
  ownerId: number;
  ownerName?: string;
  contactName: string;
  /** 主联系人中文名（系统内显示，空时由 AI 翻译回填） */
  contactNameCn?: string;
  contactPhone: string;
  contactEmail: string;
  status: number;
  createTime: string;
  createBy: string;
  updateTime: string;
  updateBy: string;
  /** 公海（spec master-data/customer-pool）：在公海时负责业务员为空 */
  inPool?: boolean;
  poolAt?: string;
  poolByName?: string;
  poolReason?: string;
  lastOwnerId?: number;
  lastOwnerName?: string;
}

export interface CustomerPoolQuery {
  keyword?: string;
  country?: string;
  lastOwnerId?: number;
  /** bizGrade、potentialRating；不传时按放入时间倒序 */
  sortField?: 'bizGrade' | 'potentialRating';
  sortOrder?: 'asc' | 'desc';
}

export interface CustomerParty {
  id?: number;
  partyType: number;
  companyName: string;
  country: string;
  state?: string;
  city?: string;
  postcode?: string;
  address: string;
  contactName?: string;
  phone?: string;
  email?: string;
  taxId?: string;
  destinationPort?: string;
  defaultParty?: boolean;
  remark?: string;
}

export interface CustomerDetail extends CustomerListItem {
  ownerDeptName?: string;
  industry: number;
  website: string;
  externalRef: string;
  state: string;
  city: string;
  postcode: string;
  address: string;
  taxId: string;
  timezone: string;
  contactTitle: string;
  whatsapp: string;
  otherIm: string;
  currency: string;
  incoterm: string;
  incotermPlace: string;
  paymentMethod: number;
  depositRatio?: number | null;
  paymentDays?: number | null;
  /** 信用额度（原币），币种见 creditCurrency */
  creditLimit?: number | null;
  creditCurrency: string;
  shippingMethod: number;
  destinationPort: string;
  remark: string;
  parties: CustomerParty[];
  /** 中文名称来源：5-AI 翻译（显示来源与时间），其余为人工或空 */
  nameCnSource?: number;
  nameCnSourceTime?: string;
}

/** 提交给新增 / 更新接口的字段（选填文本清空时传空串） */
export interface CustomerPayload {
  customerCode?: string;
  ownerId?: number;
  /** 所属事业部：负责人在公共部门时必选（只在新增时使用） */
  businessUnitId?: number;
  name: string;
  nameCn?: string;
  /** 「AI 翻译」按钮这次给出的译名：中文名称与它相同时来源记「AI 翻译」 */
  nameCnTranslation?: string;
  shortName?: string;
  customerRole?: number;
  industry?: number;
  website?: string;
  sourceChannel?: number;
  aliLevel?: string;
  externalRef?: string;
  remark?: string;
  country: string;
  state?: string;
  city?: string;
  postcode?: string;
  address?: string;
  taxId?: string;
  timezone?: string;
  contactName?: string;
  contactNameCn?: string;
  contactTitle?: string;
  contactEmail?: string;
  contactPhone?: string;
  whatsapp?: string;
  otherIm?: string;
  currency?: string;
  incoterm?: string;
  incotermPlace?: string;
  paymentMethod?: number;
  depositRatio?: number | null;
  paymentDays?: number | null;
  /** 以字符串提交，避免金额经过浮点数 */
  creditLimit?: string | null;
  creditCurrency?: string;
  shippingMethod?: number;
  destinationPort?: string;
  status?: number;
  parties?: CustomerParty[];
}

export interface CustomerQuery {
  customerCode?: string;
  name?: string;
  /** 主要联系人姓名，模糊匹配 */
  contactName?: string;
  country?: string;
  customerRole?: number;
  /** 经营等级（0-未成交、1-S、2-A、3-B、4-C） */
  bizGrade?: number;
  potentialRating?: number;
  /** 建档状态：done-已建档、pending-待完善 */
  profileStatus?: 'done' | 'pending';
  /** 缺的模块（1–5），逗号分隔，多选时要全部都缺 */
  missingModules?: string;
  sourceChannel?: number;
  ownerId?: number;
  status?: number;
  /** 排序：updateTime、bizGrade、potentialRating、profile（档案完整度）；不传按经营等级综合排序 */
  sortField?: 'updateTime' | 'bizGrade' | 'potentialRating' | 'profile';
  sortOrder?: 'asc' | 'desc';
}

export interface OwnerOption {
  id: number;
  name: string;
  deptName?: string;
}
export interface AssignableOwners {
  scope: 'ALL' | 'CUSTOM' | 'SELF' | 'NONE';
  owners: OwnerOption[];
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
const BASE = '/api/v1/masterdata/customers';

export const customerApi = {
  page: (
    params: CustomerQuery & { page: number; pageSize: number },
    mine?: boolean,
  ) =>
    request<{ data: { records: CustomerListItem[]; total: number } }>(
      scopedUrl(`${BASE}/page`, mine),
      {
        method: 'GET',
        params,
        ...quiet,
      },
    ).then((r) => r.data),

  detail: (id: number) =>
    request<{ data: CustomerDetail }>(`${BASE}/${id}/detail`, {
      method: 'GET',
      ...quiet,
    }).then((r) => r.data),

  create: (data: CustomerPayload) =>
    request<{ data: CustomerListItem }>(BASE, {
      method: 'POST',
      data,
      ...quiet,
    }).then((r) => r.data),

  update: (id: number, data: CustomerPayload) =>
    request(`${BASE}/${id}`, { method: 'PUT', data, ...quiet }),

  updateStatus: (id: number, status: number) =>
    request(`${BASE}/${id}/status`, { method: 'PUT', data: { status } }),

  remove: (id: number) =>
    request(`${BASE}/${id}`, { method: 'DELETE', ...quiet }),

  batchRemove: (ids: number[]) =>
    request<{ data: { deleted: number; referenced: number; missing: number } }>(
      `${BASE}/batch-delete`,
      {
        method: 'POST',
        data: { ids },
      },
    ).then((r) => r.data),

  transfer: (
    ids: number[],
    ownerId: number,
    reason?: string,
    moveBusinessUnit?: boolean,
  ) =>
    request(`${BASE}/transfer`, {
      method: 'POST',
      data: { ids, ownerId, reason, moveBusinessUnit },
    }),

  /** 放入公海：负责人本人或有转移权限的人，原因必填 */
  putIntoPool: (ids: number[], reason: string) =>
    request(`${BASE}/pool`, {
      method: 'POST',
      data: { ids, reason },
      ...quiet,
    }),

  /** 公海客户：所有能进客户管理的人都能看，默认按放入时间倒序，可按经营等级、潜力评级排序 */
  pool: (params: CustomerPoolQuery & { page: number; pageSize: number }) =>
    request<{ data: { records: CustomerListItem[]; total: number } }>(
      `${BASE}/pool`,
      { method: 'GET', params, ...quiet },
    ).then((r) => r.data),

  /** 认领公海客户：同时认领只有第一个成功 */
  claim: (id: number) =>
    request(`${BASE}/${id}/claim`, { method: 'POST', ...quiet }),

  /** 列表上方的「全部 / 已建档 / 待完善」数量（按数据范围，不带其他筛选） */
  /** 按列表当前的筛选条件统计（建档状态本身不影响数量） */
  profileCounts: (params: CustomerQuery, mine?: boolean) =>
    request<{ data: { all: number; done: number; pending: number } }>(
      scopedUrl(`${BASE}/profile-counts`, mine),
      { method: 'GET', params, ...quiet },
    ).then((r) => r.data),

  /** history：列表筛选用，另外带上名下已有单据的人 */
  assignableOwners: (history = false) =>
    request<{ data: AssignableOwners }>(`${BASE}/assignable-owners`, {
      method: 'GET',
      params: { history },
    }).then((r) => r.data),

  /** 导出当前筛选结果为 xlsx 并触发下载 */
  async export(
    params: CustomerQuery,
    mine?: boolean,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const res = await request(scopedUrl(`${BASE}/export`, mine), {
      method: 'GET',
      params,
      responseType: 'blob',
      getResponse: true,
      ...quiet,
    });
    const blob: Blob = res.data;
    if (blob.type.includes('json')) {
      try {
        const parsed = JSON.parse(await blob.text());
        return { ok: false, message: parsed.message || '导出失败，请稍后重试' };
      } catch {
        return { ok: false, message: '导出失败，请稍后重试' };
      }
    }
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `客户档案_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    return { ok: true };
  },
};

// 国家 → IANA 时区（静态数据，整个页面生命周期只请求一次）
let tzCache: Promise<Record<string, string[]>> | null = null;
export const loadCountryTimezones = (): Promise<Record<string, string[]>> => {
  if (!tzCache) {
    tzCache = request<{ data: Record<string, string[]> }>(
      '/api/v1/masterdata/country-timezones',
      {
        method: 'GET',
      },
    )
      .then((r) => r.data)
      .catch((e) => {
        tzCache = null;
        throw e;
      });
  }
  return tzCache;
};
