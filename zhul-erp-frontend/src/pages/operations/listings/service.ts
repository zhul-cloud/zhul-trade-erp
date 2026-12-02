import { request } from '@umijs/max';
import type {
  FileLink,
  MediaItem,
  MediaRef,
  MediaReference,
} from '@/pages/operations/media/service';
import type {
  ContentAiJob,
  MarketingPlatform,
  ProductContent,
} from '@/pages/product/service';

const API = '/api/v1/listing-tasks';
const quiet = { skipErrorHandler: true } as const;

/** 菜单与按钮权限 */
export const LISTING_PATH = '/operations/listings';
export const PERM_EDIT = 'operations:listing:edit';

export type ListingTab =
  | 'pending'
  | 'need'
  | 'unconfirmed'
  | 'updated'
  | 'replace'
  | 'published'
  | 'cancelled'
  | 'all';

export interface ListingTask {
  id: number;
  productId: number;
  brand?: string;
  model?: string;
  productName?: string;
  category?: string;
  platform: MarketingPlatform;
  platformLabel: string;
  /** 独立站任务的站点，其他平台为 0 */
  siteId?: number;
  /** 1-待发布、2-已发布、3-已取消、4-发布中、5-已上线待确认（后两个只用于自动发布的独立站）、6-资料待补（视频入口生成，资料或内容还没齐） */
  status: 1 | 2 | 3 | 4 | 5 | 6;
  statusName: string;
  cancelReason?: string;
  /** 素材待补、内容有更新、待替换素材 */
  needMedia: boolean;
  contentUpdated: boolean;
  needReplace: boolean;
  imageCount: number;
  videoCount: number;
  refBrand?: string;
  refModel?: string;
  refBy?: string;
  refTime?: string;
  listingUrl?: string;
  platformItemId?: string;
  note?: string;
  publishedBy?: string;
  publishedAt?: string;
  /** 最近一张独立站发布单 */
  releaseId?: number;
  confirmedBy?: string;
  confirmedAt?: string;
  syncedBy?: string;
  syncedAt?: string;
  replacedBy?: string;
  replacedAt?: string;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

/** 按商品：一个商品一行，汇总各平台任务 */
export interface ListingProduct {
  productId: number;
  brand?: string;
  model?: string;
  productName?: string;
  category?: string;
  status: Exclude<ListingTab, 'all'>;
  statusName: string;
  /** 有待发布的平台没有可用素材 */
  needMedia: boolean;
  /** 发品方式：true 实拍发品（有通过的视频）、false 型号发品 */
  video: boolean;
  /** 各平台任务，按平台固定顺序 */
  tasks: ListingTask[];
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface ListingQuery {
  tab?: ListingTab;
  brandId?: number;
  categoryId?: number;
  keyword?: string;
  /** 发品方式：video 实拍发品、model 型号发品 */
  mode?: ListingMode;
  page?: number;
  pageSize?: number;
}

export interface ListingDetail {
  task: ListingTask;
  content: ProductContent;
  /** 本型号用于发品的图片和视频 */
  ownMedia: MediaItem[];
  /** 选了参考素材时，参考型号的可发客户图片和视频 */
  referenceMedia: MediaItem[];
  /** 独立站任务的站点信息（其他平台为空） */
  site?: ListingSite | null;
  /** 资料待补的任务还缺的项：资料待核、营销内容未写入（其他状态为空） */
  missing: string[];
  /** 这个商品最近一次 AI 生成 */
  ai?: ContentAiJob | null;
}

export type ListingMode = 'video' | 'model';

/** 资料待补（视频入口生成，补齐后自动转待发布） */
export const TASK_NEED_CONTENT = 6;

export interface ListingSite {
  siteId: number;
  name: string;
  autoPublish: boolean;
  needPurge: boolean;
  purgeNote?: string;
  /** 语言代码 → 上线链接 */
  liveUrls: Record<string, string>;
}

export interface PublishBody {
  listingUrl: string;
  platformItemId?: string;
  note?: string;
}

const get = <T>(url: string) =>
  request<{ data: T }>(url, { method: 'GET', ...quiet }).then((r) => r.data);
const send = <T>(method: string, url: string, data?: object) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export const listingApi = {
  page: (q: ListingQuery) =>
    send<{ records: ListingProduct[]; total: number }>(
      'POST',
      `${API}/page`,
      q,
    ),
  /** 一个商品的各平台任务 */
  product: (productId: number) =>
    get<ListingProduct>(`${API}/products/${productId}`),
  counts: (q: ListingQuery) =>
    send<Record<ListingTab, number>>('POST', `${API}/counts`, q),
  detail: (id: number) => get<ListingDetail>(`${API}/${id}`),
  /** 任务素材的预览或下载链接 */
  urls: (id: number, refs: MediaRef[], download: boolean) =>
    send<FileLink[]>('POST', `${API}/${id}/urls`, { refs, download }),
  references: (id: number) => get<MediaReference>(`${API}/${id}/references`),
  /** 参考型号的可发客户图片和视频（选用前预览） */
  referenceMedia: (id: number, brand: string, model: string) =>
    request<{ data: MediaItem[] }>(`${API}/${id}/references/media`, {
      method: 'GET',
      params: { brand, model },
      ...quiet,
    }).then((r) => r.data),
  /** 参考型号素材的预览或下载链接 */
  referenceUrls: (
    id: number,
    brand: string,
    model: string,
    refs: MediaRef[],
    download: boolean,
  ) =>
    request<{ data: FileLink[] }>(`${API}/${id}/references/urls`, {
      method: 'POST',
      params: { brand, model },
      data: { refs, download },
      ...quiet,
    }).then((r) => r.data),
  /** 参考型号的可发客户图片和视频打成一个 zip 下载 */
  downloadReferenceZip: (id: number, brand: string, model: string) =>
    saveZip(
      `${API}/${id}/references/zip`,
      { brand, model },
      `参考素材-${brand}-${model}.zip`,
    ),
  /** 这个任务显示的素材打成一个 zip：已选的参考素材，或本型号的发品素材 */
  downloadMediaZip: (id: number, source: 'reference' | 'own') =>
    saveZip(`${API}/${id}/media/zip`, { source }, '素材.zip'),
  /** 选择参考素材；不传型号表示取消 */
  setReference: (id: number, ref?: { brand: string; model: string }) =>
    send<ListingDetail>('PUT', `${API}/${id}/reference`, ref ?? {}),
  publish: (id: number, body: PublishBody) =>
    send<ListingDetail>('POST', `${API}/${id}/publish`, body),
  updateRecord: (id: number, body: PublishBody) =>
    send<ListingDetail>('PUT', `${API}/${id}/record`, body),
  markSynced: (id: number) => send<ListingDetail>('POST', `${API}/${id}/sync`),
  markReplaced: (id: number) =>
    send<ListingDetail>('POST', `${API}/${id}/replace`),
};

export { readBizError } from '@/pages/inquiry/shared/service';

/** 下载打包好的 zip；接口报错时（返回 JSON）抛出业务提示 */
async function saveZip(
  url: string,
  params: Record<string, string>,
  fallbackName: string,
) {
  const res = await request<Blob>(url, {
    method: 'GET',
    params,
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  });
  const data = res.data as Blob;
  if (data.type.includes('json')) {
    const body = JSON.parse(await data.text()) as { message?: string };
    throw new Error(body.message || '下载失败，请稍后重试');
  }
  const disposition =
    (res.headers as Record<string, string | undefined>)?.[
      'content-disposition'
    ] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;
  const href = window.URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(href);
}
