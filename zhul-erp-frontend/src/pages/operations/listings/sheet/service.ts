import { request } from '@umijs/max';
import type { MediaRef } from '@/pages/operations/media/service';
import type { Attachment } from '@/pages/warehouse/service';
import { saveZip } from '@/utils/saveZip';
import type { SheetMode } from '../service';

const quiet = { skipErrorHandler: true } as const;
const SHEETS = '/api/v1/listing-sheets';
const EXECUTE = '/api/v1/listing-execute';

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: object) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

/** 执行人的操作：复制、点选、勾选、上传、核对 */
export type FieldAction = 'copy' | 'pick' | 'check' | 'upload' | 'verify';
export type FieldState = 'ok' | 'empty' | 'missing' | 'error' | 'confirm';

export interface SheetField {
  key: string;
  step: string;
  label: string;
  action: FieldAction;
  /** 为空表示不能在这里改 */
  control?: 'text' | 'textarea' | 'single' | 'multiple' | null;
  values: string[];
  /** 选了 other 时平台补充框要填的实际值 */
  extra?: string | null;
  required: boolean;
  maxLength?: number | null;
  options?: string[] | null;
  source?: string | null;
  state: FieldState;
  message?: string | null;
  confirmed: boolean;
  /** 需要确认时的内容标识，确认时原样带回 */
  signature?: string | null;
  manual: boolean;
  ai: boolean;
  /** 没有自己的资料时怎么填的：参考类似产品、填平台的 Other */
  fill?: 'similar' | 'other' | null;
  /** 价格、包装的汇总项，页面单独成卡 */
  internal: boolean;
  hint?: string | null;
}

export interface SheetPack {
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
}

export interface SheetPrice {
  amount?: string | null;
  currencyCode: string;
  source?: 'manual' | 'sale' | 'cost' | 'reference' | null;
  original?: string | null;
  originalCurrency?: string | null;
  originalRate?: string | null;
  usdRate?: string | null;
  usdRateTime?: string | null;
  costCny?: string | null;
  marginRate?: string | null;
  floorRate?: string | null;
  docType?: string | null;
  docNo?: string | null;
  date?: string | null;
  reason?: string | null;
  tiers: {
    minQty: number;
    discount?: string | null;
    price: string;
    marginRate?: string | null;
    belowFloor: boolean;
  }[];
}

export interface SheetMedia {
  key: string;
  ref: MediaRef;
  video: boolean;
  reference: boolean;
  fileName?: string;
  /** 下载包里的文件名；没选中的为空 */
  name?: string;
  /** 图集在下载包里的文件名；没选进图集的为空 */
  galleryName?: string;
  album?: string;
  galleryProblem?: string;
  width?: number;
  height?: number;
  problem?: string;
  url?: string;
}

export interface Sheet {
  taskId: number;
  mode: SheetMode;
  status?: 1 | 2 | 3 | null;
  statusName?: string | null;
  storeName?: string | null;
  categoryId?: number | null;
  categoryPath?: string | null;
  categories: { id: number; name: string }[];
  steps: { key: string; title: string }[];
  fields: SheetField[];
  price?: SheetPrice | null;
  pack?: SheetPack | null;
  estimate: boolean;
  media: SheetMedia[];
  companyImageCount: number;
  /** 可以改选的公司介绍 */
  intros?: { id: string; name: string }[];
  introId?: string | null;
  missingCount: number;
  confirmCount: number;
  templateMissing: string[];
  ai?: { status: number; errorMessage?: string | null } | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  backReason?: string | null;
  problem?: { field: string; message: string; by: string; at: string } | null;
  returnReason?: string | null;
  claimedBy?: number | null;
  claimedByName?: string | null;
  claimedAt?: string | null;
  progressDone: number;
  progressTotal: number;
  attachments: Attachment[];
  publishedPack?: SheetPack | null;
  measuredPack?: SheetPack | null;
}

export interface SubmitBody {
  listingUrl?: string;
  platformItemId?: string;
  note?: string;
  platformStatus?: string;
  attachmentIds?: number[];
}

export interface BatchResult {
  taskId: number;
  ok: boolean;
  message: string;
}

export const sheetApi = {
  view: (taskId: number) => get<Sheet>(`${SHEETS}/${taskId}`),
  /** values 传 null 恢复自动填写，传空数组表示留空 */
  saveField: (
    taskId: number,
    key: string,
    values: string[] | null,
    extra?: string,
  ) => send<Sheet>('PUT', `${SHEETS}/${taskId}/field`, { key, values, extra }),
  saveImages: (taskId: number, keys: string[]) =>
    send<Sheet>('PUT', `${SHEETS}/${taskId}/images`, { keys }),
  /** null 恢复自动选择，空数组表示不要图集 */
  saveGallery: (
    taskId: number,
    items: { media: string; album: string }[] | null,
  ) => send<Sheet>('PUT', `${SHEETS}/${taskId}/gallery`, { items }),
  saveCategory: (taskId: number, categoryId: number) =>
    send<Sheet>('PUT', `${SHEETS}/${taskId}/category`, { categoryId }),
  review: (taskId: number, confirms: Record<string, string>) =>
    send<Sheet>('POST', `${SHEETS}/${taskId}/review`, { confirms }),
  withdraw: (taskId: number) =>
    send<Sheet>('POST', `${SHEETS}/${taskId}/withdraw`),
  batchReview: (ids: number[]) =>
    send<BatchResult[]>('POST', `${SHEETS}/batch-review`, { ids }),
  ai: (ids: number[]) =>
    send<{ submitted: number; skipped: BatchResult[] }>(
      'POST',
      `${SHEETS}/ai`,
      { ids },
    ),
  verify: (taskId: number, body: SubmitBody) =>
    send<void>('POST', `${SHEETS}/${taskId}/verify`, body),
  giveBack: (taskId: number, reason: string) =>
    send<void>('POST', `${SHEETS}/${taskId}/return`, { reason }),
  packageUpdated: (taskId: number) =>
    send<void>('POST', `${SHEETS}/${taskId}/package-updated`),
  zip: (taskId: number, name: string) =>
    saveZip(`${SHEETS}/${taskId}/images.zip`, {}, name),
};

// ---------------------------------------------------------------- 照单发品

export type ExecuteTab = 'mine' | 'open' | 'submitted';

export interface ExecuteRow {
  id: number;
  brand?: string;
  model: string;
  productName?: string;
  category?: string;
  platform: string;
  platformLabel: string;
  status: number;
  stepDone: number;
  stepTotal: number;
  returnReason?: string | null;
  reviewedAt?: string;
  claimedAt?: string;
  claimDeadline?: string;
  submittedAt?: string;
  updateTime?: string;
}

export interface ExecuteField {
  key: string;
  label: string;
  action: FieldAction;
  required: boolean;
  values: string[];
  extra?: string | null;
  hint?: string | null;
  /** 填完这一项后，在平台上接着做的步骤 */
  guide?: { title: string; steps: string[] } | null;
}

export interface ExecuteTask {
  id: number;
  brand?: string;
  model: string;
  productName?: string;
  category?: string;
  platform: string;
  platformLabel: string;
  storeName?: string;
  status: number;
  mine: boolean;
  claimedAt?: string;
  claimDeadline?: string;
  steps: { key: string; title: string; fields: ExecuteField[] }[];
  done: string[];
  images: {
    name: string;
    video: boolean;
    /** 产品图集的类型；主图和视频为空 */
    album?: string | null;
    url?: string;
  }[];
  returnReason?: string | null;
  listingUrl?: string;
  platformItemId?: string;
  note?: string;
  platformStatus?: string;
  storeExisting: boolean;
  submittedAt?: string;
}

export const executeApi = {
  page: (q: {
    tab: ExecuteTab;
    platform?: string;
    keyword?: string;
    page?: number;
    page_size?: number;
  }) => get<{ records: ExecuteRow[]; total: number }>(EXECUTE, q),
  detail: (id: number) => get<ExecuteTask>(`${EXECUTE}/${id}`),
  claim: (id: number) => send<ExecuteTask>('POST', `${EXECUTE}/${id}/claim`),
  abandon: (id: number) => send<void>('POST', `${EXECUTE}/${id}/abandon`),
  progress: (id: number, step: string, done: boolean) =>
    send<string[]>('POST', `${EXECUTE}/${id}/progress`, { step, done }),
  submit: (id: number, body: SubmitBody) =>
    send<void>('POST', `${EXECUTE}/${id}/submit`, body),
  existing: (id: number, body: SubmitBody) =>
    send<void>('POST', `${EXECUTE}/${id}/existing`, body),
  problem: (
    id: number,
    body: { field: string; message: string; attachmentIds?: number[] },
  ) => send<void>('POST', `${EXECUTE}/${id}/problem`, body),
  zip: (id: number, name: string) =>
    saveZip(`${EXECUTE}/${id}/images.zip`, {}, name),
};

export { readBizError } from '@/pages/inquiry/shared/service';
