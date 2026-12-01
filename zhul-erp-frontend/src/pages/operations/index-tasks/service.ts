import { request } from '@umijs/max';
import type { PillTone } from '@/components/Pill';
import type { SiteJob } from '@/pages/operations/websites/service';

const API = '/api/v1/website-index';
const quiet = { skipErrorHandler: true } as const;

/** 菜单与按钮权限，与后端 IndexConstants 一致 */
export const INDEX_PATH = '/operations/index-tasks';
export const PERM_EDIT = 'operations:index:edit';
export const MAX_REMARK = 300;

export type Engine = 'google' | 'bing' | 'yandex';
export const ENGINES: { value: Engine; label: string }[] = [
  { value: 'google', label: 'Google' },
  { value: 'bing', label: 'Bing' },
  { value: 'yandex', label: 'Yandex' },
];
export const engineLabel = (e: string) =>
  ENGINES.find((x) => x.value === e)?.label ?? e;

export const PAGE_TYPES = [
  { value: 'product', label: '商品页' },
  { value: 'brand', label: '品牌页' },
  { value: 'category', label: '品类页' },
  { value: 'other', label: '其他' },
];
export const pageTypeLabel = (t: string) =>
  PAGE_TYPES.find((x) => x.value === t)?.label ?? t;

export const ST = {
  pending: 1,
  submitted: 2,
  pushed: 3,
  failed: 4,
  indexed: 5,
} as const;

/** 1-待提交、2-已提交、3-已推送、4-推送失败、5-已收录 */
export const STATUS_META: Record<number, { label: string; tone: PillTone }> = {
  1: { label: '待提交', tone: 'gray' },
  2: { label: '已提交', tone: 'info' },
  3: { label: '已推送', tone: 'info' },
  4: { label: '推送失败', tone: 'red' },
  5: { label: '已收录', tone: 'green' },
};

export type IndexTab =
  | 'google_pending'
  | 'confirm'
  | 'failed'
  | 'overdue'
  | 'indexed'
  | 'all';

export const TABS: { key: IndexTab; label: string; empty: string }[] = [
  {
    key: 'google_pending',
    label: 'Google 待提交',
    empty: '没有要去 Search Console 提交的链接',
  },
  { key: 'confirm', label: '待确认收录', empty: '没有等待确认收录的链接' },
  { key: 'failed', label: '推送失败', empty: '没有推送失败的链接' },
  {
    key: 'overdue',
    label: '超期未收录',
    empty: '没有超过 14 天还没收录的链接',
  },
  { key: 'indexed', label: '已收录', empty: '还没有已收录的链接' },
  { key: 'all', label: '全部', empty: '还没有收录记录，站点发布后自动生成' },
];

export interface IndexRecord {
  id: number;
  siteId: number;
  siteName?: string;
  url: string;
  lang: string;
  pageType: string;
  engine: Engine;
  status: number;
  overdueDays?: number | null;
  productId?: number | null;
  brandName?: string;
  model?: string;
  onlineTime?: string;
  submitTime?: string;
  submitBy?: string;
  pushTime?: string;
  pushError?: string;
  indexedTime?: string;
  indexedBy?: string;
  lastCheckTime?: string;
  lastCheckNote?: string;
  remark?: string;
  inspectUrl?: string;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface IndexQuery {
  siteId?: number;
  engine?: Engine;
  lang?: string;
  pageType?: string;
  keyword?: string;
  productId?: number;
}

export interface BatchResult {
  done: number;
  skipped: number;
  error?: string | null;
}

export interface EngineSetting {
  engine: Engine;
  enabled: boolean;
  langs: string[];
  gscProperty?: string;
}

export interface IndexSetting {
  siteId: number;
  siteLangs: string[];
  engines: EngineSetting[];
  gscConfigured: boolean;
  gscAccount?: string;
  indexNowConfigured: boolean;
  lastError?: string;
  lastErrorTime?: string;
  lastRunTime?: string;
  lastRunNote?: string;
  stats?: {
    engine: Engine;
    indexed: number;
    notIndexed: number;
    overdue: number;
  }[];
}

export interface ImportPreview {
  token: string;
  total: number;
  update: number;
  create: number;
  unchanged: number;
  skip: number;
  updateByStatus: Record<string, number>;
  createByStatus: Record<string, number>;
  skipped: { line: number; url: string; reason: string }[];
}

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: object, params?: object) =>
  request<{ data: T }>(url, { method, data, params, ...quiet }).then(
    (r) => r.data,
  );

export const indexApi = {
  page: (q: IndexQuery & { tab: IndexTab; page: number; pageSize: number }) =>
    send<{ records: IndexRecord[]; total: number }>('POST', `${API}/page`, q),
  counts: (q: IndexQuery) =>
    send<Partial<Record<IndexTab | 'today', number>>>(
      'POST',
      `${API}/counts`,
      q,
    ),
  sites: () => get<{ id: number; name: string }[]>(`${API}/sites`),
  ofProduct: (productId: number) =>
    get<IndexRecord[]>(`${API}/products/${productId}`),
  submit: (ids: number[]) =>
    send<BatchResult>('POST', `${API}/submit`, { ids }),
  indexed: (ids: number[]) =>
    send<BatchResult>('POST', `${API}/indexed`, { ids }),
  repush: (ids: number[]) =>
    send<BatchResult>('POST', `${API}/repush`, { ids }),
  undo: (id: number) => send<void>('POST', `${API}/${id}/undo`),
  remark: (id: number, remark: string) =>
    send<void>('PUT', `${API}/${id}/remark`, { remark }),
  setting: (siteId: number) =>
    get<IndexSetting>(`${API}/sites/${siteId}/setting`),
  saveSetting: (
    siteId: number,
    data: { engines: EngineSetting[]; gscKey?: string; removeGscKey?: boolean },
  ) => send<IndexSetting>('PUT', `${API}/sites/${siteId}/setting`, data),
  importPreview: (siteId: number, engine: Engine, content: string) =>
    send<ImportPreview>('POST', `${API}/sites/${siteId}/import/preview`, {
      engine,
      content,
    }),
  importConfirm: (token: string) =>
    send<ImportPreview>('POST', `${API}/import/confirm`, undefined, { token }),
  backfill: (siteId: number) =>
    send<SiteJob>('POST', `${API}/sites/${siteId}/backfill`),
};

/** 页面上显示的链接：去掉站点地址，只留路径 */
export const pathOf = (url: string) => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

export { readBizError } from '@/pages/inquiry/shared/service';
