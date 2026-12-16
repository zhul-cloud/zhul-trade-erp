import type { RequestOptions } from '@@/plugin-request/request';
import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import { readableRequestMessage } from '@/utils/bizMessage';

const BASE = '/api/v1/product';

// ---------- 通用 ----------

export interface PageResult<T> {
  total: number;
  records: T[];
  /** 各状态的条数（带状态下拉的列表才有，按除状态外的同一组条件计，UI-139 第 7 批） */
  statusCounts?: StatusCounts;
}

export interface PageParams {
  page?: number;
  pageSize?: number;
}

interface Envelope<T> {
  code: number;
  message: string;
  data: T;
}

async function call<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const res = await request<Envelope<T>>(url, options);
  return res.data;
}

/** 业务错误里的字符串错误码与补充信息（后端放在响应 data 里）。 */
export interface BizErrorInfo {
  errorCode?: string;
  detail?: Record<string, unknown>;
  message: string;
}

export function readBizError(error: unknown): BizErrorInfo {
  const e = error as {
    message?: string;
    info?: { data?: { errorCode?: string; detail?: Record<string, unknown> } };
  };
  return {
    errorCode: e?.info?.data?.errorCode,
    detail: e?.info?.data?.detail,
    // 断网、超时、网关报错时 axios 给的是英文，换成中文说法（UI-139 harden）
    message: readableRequestMessage(e?.message ?? '操作失败，请稍后重试'),
  };
}

/** 页面自己处理错误时使用：不弹全局错误提示 */
const quiet = { skipErrorHandler: true } as const;

// ---------- 品牌 / 品类 / 系列 ----------

export interface Brand {
  id: number;
  brandName: string;
  country: string;
  logoUrl: string;
  brandColor: string;
  /** 英文简介（独立站等对外场景） */
  description: string;
  /** 中文简介（系统内显示） */
  descriptionZh: string;
  /** 0-普通、1-常做、2-核心 */
  brandLevel: number;
  isGenuine: number;
  status: number;
  productCount: number;
  /** 别名：询盘原文、供应商手填的其他写法 */
  aliases: string[];
  /** 所属行业编码（字典 industry），可多个 */
  industryCodes?: string[];
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
}

export interface BrandOption {
  id: number;
  brandName: string;
  logoUrl: string;
  description: string;
  descriptionZh?: string;
  /** 0-普通、1-常做、2-核心；后端已按等级、名称排序 */
  brandLevel?: number;
  isGenuine: number;
  aliases?: string[];
}

export interface SaveBrand {
  brandName: string;
  country?: string;
  logoUrl?: string;
  brandColor?: string;
  description?: string;
  descriptionZh?: string;
  brandLevel?: number;
  isGenuine?: number;
  /** 为空不修改，空数组清空 */
  aliases?: string[];
  /** 所属行业编码，至少一个；不传时修改不变 */
  industryCodes?: string[];
  /** 与已有品牌相似、确认不是同一品牌时的区别说明 */
  distinctReason?: string;
}

/** 查重结果里的一个已有品牌或品类 */
export interface NameCheckItem {
  id: number;
  name: string;
  /** 依据，如「拼写接近」「名称包含」 */
  reason: string;
  productCount: number;
  /** 0-停用、1-启用 */
  status: number;
}

/** 新建、改名前的查重：same 有值时不能保存，similar 不为空时要确认并填区别说明 */
export interface NameCheck {
  same?: NameCheckItem;
  similar: NameCheckItem[];
}

export interface BrandNameParams {
  name: string;
  excludeId?: number;
}

export interface CategoryNameParams {
  nameZh?: string;
  name?: string;
  parentId?: number;
  excludeId?: number;
}

export interface Category {
  id: number;
  categoryCode: string;
  categoryName: string;
  /** 中文名：细分品类必填 */
  categoryNameZh: string;
  /** 上级品类，一级品类为空 */
  parentId?: number | null;
  /** 所属行业编码：一级品类有值，细分品类为空、跟随上级 */
  industryCode?: string;
  /** 细分品类（树形接口返回） */
  children?: Category[];
  /** 英文简介（独立站等对外场景） */
  description: string;
  /** 中文简介（系统内显示） */
  descriptionZh: string;
  sortOrder: number;
  status: number;
  productCount: number;
  /** 自己填的默认海关编码，空为未填 */
  hsCode?: string;
  /** 实际使用的默认海关编码：细分品类没填时沿用上级 */
  effectiveHsCode?: string;
  hsInherited?: boolean;
  /** 实际编码前 6 位的目的国关税参考概况 */
  tariffFilled?: number;
  tariffTotal?: number;
  tariffMissing?: string[];
  tariffRange?: string;
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
}

/** 目的国进口关税参考（按海关编码前 6 位，9 个主要出口国） */
export interface TariffRate {
  countryCode: string;
  countryName: string;
  /** 进口关税文字，空为未填 */
  rate: string;
  note: string;
  source?: string;
  checkedAt?: string | null;
  updateBy?: string | null;
}

export interface Tariff {
  hs6: string;
  rates: TariffRate[];
  /** 自己填了这个编码的品类 */
  categories: string[];
}

/** AI 补全关税参考：status 1 排队、2 处理中、3 完成、4 失败 */
export interface TariffAi {
  taskId: number;
  status: number;
  errorMessage?: string;
  rates: TariffRate[];
}

export interface CategoryOption {
  id: number;
  categoryCode: string;
  categoryName: string;
  categoryNameZh?: string;
  parentId?: number | null;
  description: string;
  descriptionZh?: string;
}

export interface SaveCategory {
  categoryCode: string;
  categoryName: string;
  categoryNameZh?: string;
  /** 为空建一级品类，否则建该一级品类下的细分品类 */
  parentId?: number | null;
  description?: string;
  descriptionZh?: string;
  sortOrder?: number;
  /** 所属行业编码，只对一级品类有效 */
  industryCode?: string;
  /** 默认海关编码，空字符串表示清空 */
  hsCode?: string;
  /** 与同一上级下的品类相似、确认不是同一品类时的区别说明 */
  distinctReason?: string;
}

export interface Series {
  id: number;
  brandId: number;
  brandName: string;
  seriesName: string;
  description: string;
  status: number;
  productCount: number;
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
}

export interface SeriesOption {
  id: number;
  brandId: number;
  seriesName: string;
}

/** 国家/地区清单项：品牌原产地下拉的数据源，品牌保存的是 nameEn */
export interface Country {
  code: string;
  nameEn: string;
  nameZh: string;
}

export const countryApi = {
  list: () => call<Country[]>(`${BASE}/countries`),
};

export const brandApi = {
  page: (
    params: PageParams & {
      keyword?: string;
      status?: number;
      brandLevel?: number;
      /** 原产地（国家清单英文名） */
      country?: string;
      /** 行业编码（平台账号筛选用） */
      industryCode?: string;
    },
  ) => call<PageResult<Brand>>(`${BASE}/brands`, { params }),
  /** 各等级品牌数：all / 2 / 1 / 0，口径同列表除等级外的条件 */
  levelCounts: (params: {
    keyword?: string;
    status?: number;
    country?: string;
    industryCode?: string;
  }) => call<Record<string, number>>(`${BASE}/brands/level-counts`, { params }),
  options: () => call<BrandOption[]>(`${BASE}/brands/options`),
  /** 查重：失败时不提示，保存时后端会再查一次 */
  similar: (params: BrandNameParams) =>
    call<NameCheck>(`${BASE}/brands/similar`, { params, ...quiet }),
  addAlias: (id: number, alias: string) =>
    call<void>(`${BASE}/brands/${id}/aliases`, {
      method: 'POST',
      data: { alias },
      ...quiet,
    }),
  create: (data: SaveBrand) =>
    call<Brand>(`${BASE}/brands`, { method: 'POST', data }),
  update: (id: number, data: SaveBrand) =>
    call<Brand>(`${BASE}/brands/${id}`, { method: 'PUT', data }),
  setStatus: (id: number, status: number) =>
    call<void>(`${BASE}/brands/${id}/status`, {
      method: 'PATCH',
      data: { status },
    }),
  remove: (id: number) =>
    call<void>(`${BASE}/brands/${id}`, { method: 'DELETE' }),
};

export const categoryApi = {
  page: (params: PageParams & { keyword?: string; status?: number }) =>
    call<PageResult<Category>>(`${BASE}/categories`, { params }),
  /** level：1 或不传只返回一级品类，2 只返回细分品类，0 返回全部 */
  options: (level?: number) =>
    call<CategoryOption[]>(`${BASE}/categories/options`, { params: { level } }),
  /** 两级品类树（含停用的）；industryCode：平台账号按行业筛选，租户账号固定为本租户行业 */
  tree: (industryCode?: string) =>
    call<Category[]>(`${BASE}/categories/tree`, { params: { industryCode } }),
  /** 查重：失败时不提示，保存时后端会再查一次 */
  similar: (params: CategoryNameParams) =>
    call<NameCheck>(`${BASE}/categories/similar`, { params, ...quiet }),
  create: (data: SaveCategory) =>
    call<Category>(`${BASE}/categories`, { method: 'POST', data }),
  update: (id: number, data: SaveCategory) =>
    call<Category>(`${BASE}/categories/${id}`, { method: 'PUT', data }),
  setStatus: (id: number, status: number) =>
    call<void>(`${BASE}/categories/${id}/status`, {
      method: 'PATCH',
      data: { status },
    }),
  remove: (id: number) =>
    call<void>(`${BASE}/categories/${id}`, { method: 'DELETE' }),
  /** 目的国进口关税参考 */
  tariff: (hs6: string) => call<Tariff>(`${BASE}/categories/tariffs/${hs6}`),
  saveTariff: (
    hs6: string,
    rates: Pick<TariffRate, 'countryCode' | 'rate' | 'note' | 'source'>[],
  ) =>
    call<Tariff>(`${BASE}/categories/tariffs/${hs6}`, {
      method: 'PUT',
      data: { rates },
    }),
  /** AI 补全未填的国家：返回任务，轮询结果；结果只是建议，保存后才生效 */
  tariffAi: (hs6: string) =>
    call<TariffAi>(`${BASE}/categories/tariffs/${hs6}/ai`, { method: 'POST' }),
  tariffAiStatus: (taskId: number) =>
    call<TariffAi>(`${BASE}/categories/tariffs/ai/${taskId}`),
};

/** 待确认品牌：供应商主营产品里手填、品牌清单中没有的名称（仅平台账号） */
/** 待确认品牌：供应商主营产品里手填的名称，以及询盘、订单、采购单里认不出的品牌写法 */
export interface PendingBrand {
  pendingKey: string;
  name: string;
  supplierCount: number;
  inquiryCount: number;
  orderCount: number;
  purchaseCount: number;
  firstSeen: string;
  /** similar：相近品牌；notBrand：不是品牌名 */
  suggestKind?: 'similar' | 'notBrand';
  suggestText?: string;
  suggestBrandId?: number;
  suggestBrandName?: string;
}

export const pendingBrandApi = {
  list: () => call<PendingBrand[]>('/api/v1/masterdata/pending-brands'),
  /** 设为同一品牌的别名（可批量），返回处理的写法数 */
  linkAsAlias: (pendingKeys: string[], brandId: number) =>
    call<number>('/api/v1/masterdata/pending-brands/alias-batch', {
      method: 'POST',
      data: { pendingKeys, brandId },
    }),
  /** 标为不是品牌（可批量），返回处理的写法数 */
  ignore: (pendingKeys: string[]) =>
    call<number>('/api/v1/masterdata/pending-brands/ignore', {
      method: 'POST',
      data: { pendingKeys },
    }),
  createBrand: (pendingKey: string, brand: SaveBrand) =>
    call<number>('/api/v1/masterdata/pending-brands/brand', {
      method: 'POST',
      data: { pendingKey, brand },
    }),
};

export const seriesApi = {
  page: (
    params: PageParams & {
      keyword?: string;
      status?: number;
      brandId?: number;
    },
  ) => call<PageResult<Series>>(`${BASE}/series`, { params }),
  options: (brandId?: number) =>
    call<SeriesOption[]>(`${BASE}/series/options`, { params: { brandId } }),
  create: (data: {
    brandId: number;
    seriesName: string;
    description?: string;
  }) => call<Series>(`${BASE}/series`, { method: 'POST', data }),
  update: (id: number, data: { seriesName: string; description?: string }) =>
    call<Series>(`${BASE}/series/${id}`, { method: 'PUT', data }),
  setStatus: (id: number, status: number) =>
    call<void>(`${BASE}/series/${id}/status`, {
      method: 'PATCH',
      data: { status },
    }),
  remove: (id: number) =>
    call<void>(`${BASE}/series/${id}`, { method: 'DELETE' }),
};

// ---------- 商品 ----------

export interface CompletenessModule {
  key: string;
  done: boolean;
}

export interface Completeness {
  done: number;
  total: number;
  modules: CompletenessModule[];
  missing: string[];
}

/** 平台品牌 Others：还没认出品牌的商品统一归到这里 */
export const OTHERS_BRAND = 'Others';

export interface Product {
  id: number;
  brandId: number;
  brandName?: string;
  brandIsGenuine?: number;
  categoryId: number;
  categoryCode?: string;
  categoryName?: string;
  /** 品类中文名 */
  categoryNameZh?: string;
  seriesId?: number;
  seriesName?: string;
  mpnRaw: string;
  mpnNormalized: string;
  mpnDisplay: string;
  /** 订货号（物料号、料号），辅助识别 */
  orderCodes?: string[];
  productName: string;
  shortDescription: string;
  specSummary: string;
  lifecycleStatus: number;
  lifecycleSource: string;
  status: number;
  deleted?: boolean;
  usageCount?: number;
  /** 建档状态（1-候选、2-已建档、3-已并入、4-已驳回） */
  archiveStatus?: number;
  /** 已并入时的合并记录 */
  merge?: ProductMergeInfo;
  warnings?: string[];
  completeness?: Completeness;
  /** 列表：主图地址，没有主图为空（openspec product-list-media-code） */
  mainImageUrl?: string | null;
  /** 所属租户（0-平台） */
  ownerTenantId?: number;
  /** 当前账号能否修改（平台账号、或商品属于本租户；不含按钮权限） */
  editable?: boolean;
  /** 需求热度：关联的询盘型号数、有效订单数（租户只统计本公司） */
  inquiryCount?: number;
  dealCount?: number;
  /** AI 细分品类状态：0-无、1-待确认建议、2-已忽略 */
  aiCategoryState?: number;
  /** AI 建议的细分品类（待确认建议时有值） */
  aiCategoryId?: number;
  aiCategoryName?: string;
  /** 建议的细分品类不在当前一级品类下（当前为「其他」时不算） */
  aiCategoryCross?: boolean;
  /** 建议时间；已忽略时为忽略时间 */
  aiCategoryAt?: string;
  createTime: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
}

export interface SaveProduct {
  brandId?: number;
  categoryId?: number;
  seriesId?: number | null;
  mpnRaw: string;
  mpnDisplay?: string;
  productName?: string;
  shortDescription?: string;
  specSummary?: string;
  lifecycleStatus?: number;
  lifecycleSource?: string;
  /** 订货号：不传为不改，空数组为清空 */
  orderCodes?: string[];
}

export interface ProductQuery extends PageParams {
  /** 只看本租户维护的商品（租户账号有效） */
  mine?: boolean;
  keyword?: string;
  brandId?: number;
  categoryId?: number;
  seriesId?: number;
  lifecycleStatus?: number;
  status?: number;
  includeDeleted?: boolean;
  missing?: string;
  /** missing 为 refine（品类未细分）时的建议状态 */
  refineState?: RefineState;
  /** 按热度倒序：inquiryCount / dealCount */
  /**
   * 排序：inquiryCount、dealCount（倒序）；completenessAsc、completenessDesc（按完整度，全部商品范围）
   */
  sort?: string;
  /** 只看有图片（已设主图）、有视频的 */
  hasImage?: boolean;
  hasVideo?: boolean;
}

export interface ProductOption {
  id: number;
  mpnDisplay: string;
  brandName: string;
  categoryName: string;
  productName: string;
  /** 候选商品：还没审核建档，可以先用在单据上 */
  candidate?: boolean;
}

export interface ProductMatch {
  exact?: ProductOption;
  candidates: ProductOption[];
}

export interface CompletenessSummary {
  total: number;
  missingMedia: number;
  missingLogistics: number;
  missingCustoms: number;
  missingPrice: number;
  /** 品类未细分（品类是一级品类，含「其他」）及其三档 */
  missingRefine: number;
  refineTodo: number;
  refinePending: number;
  refineIgnored: number;
}

/** 品类未细分的三档：待 AI 细分、待确认建议、已忽略 */
export type RefineState = 'todo' | 'pending' | 'ignored';

/** AI 细分任务：提交时返回 total、skipped；查询进度返回状态与结果 */
export interface RefineTask {
  /** 全部跳过时不产生任务，为空 */
  taskId?: number;
  /** 1-排队中、2-处理中、3-已完成、4-失败 */
  status?: number;
  errorMessage?: string;
  total?: number;
  skipped?: number;
  suggested?: number;
  unknown?: number;
  discarded?: number;
}

/** 采纳 / 忽略 / 撤销忽略的结果；skipped 带原因 */
export interface RefineResult {
  done: number;
  skipped: { id: number; mpn: string; reason: string }[];
}

const REFINE = `${BASE}/category-refine`;

/** 商品品类细分（spec product/category-refine） */
/** AI 细分、候选 AI 解析的任务查不到（不存在或不是自己提交的）时的错误码，页面据此停止跟踪 */
export const AI_TASK_NOT_FOUND = 'AI_TASK_NOT_FOUND';

export const refineApi = {
  /** 有 ids 处理勾选的；没有时按 filter 取「待 AI 细分」本公司能维护的前 200 个（没跑过的优先）。页面自己处理错误 */
  submit: (body: { ids?: number[]; filter?: ProductQuery }) =>
    call<RefineTask>(REFINE, { method: 'POST', data: body, ...quiet }),
  status: (taskId: number) => call<RefineTask>(`${REFINE}/${taskId}`, quiet),
  accept: (ids: number[]) =>
    call<RefineResult>(`${REFINE}/accept`, { method: 'POST', data: { ids } }),
  ignore: (ids: number[]) =>
    call<RefineResult>(`${REFINE}/ignore`, { method: 'POST', data: { ids } }),
  unignore: (ids: number[]) =>
    call<RefineResult>(`${REFINE}/unignore`, {
      method: 'POST',
      data: { ids },
    }),
};

export const productApi = {
  page: (params: ProductQuery) =>
    call<PageResult<Product>>(`${BASE}/products`, { params }),
  get: (id: number) => call<Product>(`${BASE}/products/${id}`),
  summary: () =>
    call<CompletenessSummary>(`${BASE}/products/completeness-summary`),
  search: (keyword: string, brandId?: number, limit?: number) =>
    call<ProductOption[]>(`${BASE}/products/search`, {
      params: { keyword, brandId, limit },
    }),
  match: (brand: string, mpn: string) =>
    call<ProductMatch>(`${BASE}/products/match`, { params: { brand, mpn } }),
  /** 向导第 2 步创建：重复时页面自己处理，不弹全局提示 */
  createQuiet: (data: SaveProduct) =>
    call<Product>(`${BASE}/products`, { method: 'POST', data, ...quiet }),
  update: (id: number, data: SaveProduct) =>
    call<Product>(`${BASE}/products/${id}`, { method: 'PUT', data }),
  setStatus: (id: number, status: number) =>
    call<void>(`${BASE}/products/${id}/status`, {
      method: 'PATCH',
      data: { status },
    }),
  remove: (id: number) =>
    call<void>(`${BASE}/products/${id}`, { method: 'DELETE' }),
  restore: (id: number) =>
    call<Product>(`${BASE}/products/${id}/restore`, { method: 'POST' }),
  /** 合并前检查：把 id 并入 into（只读） */
  mergeCheck: (id: number, into: number) =>
    call<MergeCheck>(`${BASE}/products/${id}/merge-check`, {
      params: { into },
    }),
  /** 并入另一个已建档商品，不能撤销 */
  merge: (id: number, targetId: number, reason: string) =>
    call<Product>(`${BASE}/products/${id}/merge`, {
      method: 'POST',
      data: { targetId, reason },
    }),
};

// ---------- 已建档商品合并（openspec product-merge-archived） ----------

export interface MergeBrief {
  id: number;
  model: string;
  brandName?: string;
  categoryName?: string;
  archiveStatus: number;
}

export interface MergeCheck {
  from: MergeBrief;
  to: MergeBrief;
  /** 单据引用：本公司按类型，其他公司只给条数 */
  docs: {
    label: string;
    fromOwn: number;
    fromOther: number;
    toOwn: number;
    toOther: number;
  }[];
  fromStock: number;
  toStock: number;
  master: {
    label: string;
    fromCount: number;
    toCount: number;
    moving: number;
    action: string;
  }[];
  specDiffs: MergeSpecDiff[];
  /** 不能合并的原因，空数组表示可以合并 */
  blocks: string[];
}

export interface MergeSpecDiff {
  label: string;
  fromValue?: string;
  toValue?: string;
}

/** 已并入商品的合并记录 */
export interface ProductMergeInfo {
  intoId: number;
  intoModel?: string;
  operatorName?: string;
  mergedAt?: string;
  reason?: string;
  docs?: Record<string, number>;
  master?: Record<string, number>;
  specDiffs?: MergeSpecDiff[];
}

// ---------- 规格 / 型号关系 ----------

export interface SpecItem {
  id?: number;
  specKey: string;
  specLabel: string;
  specValue: string;
  specUnit?: string;
  /** 条件/范围、证据状态、证据来源说明（v2 资料包导入；保存时原样带回） */
  conditionText?: string;
  evidence?: string;
  sourceNote?: string;
  source?: string;
  verified?: number;
  sortOrder?: number;
}

export interface Relationship {
  id: number;
  productId: number;
  relatedMpn: string;
  relatedProductId?: number;
  relatedProductDisplay?: string;
  relatedBrandName?: string;
  relationshipType: number;
  confidence: number;
  note: string;
  verifiedBy: string;
  verifiedAt?: string;
}

export interface SaveRelationship {
  relatedMpn?: string;
  relatedProductId?: number;
  relationshipType: number;
  confidence?: number;
  note?: string;
  verifiedBy?: string;
  createReverse?: boolean;
}

/** 营销内容语言：英文、俄文（商品资料只存中文） */
export type ContentLang = 'en' | 'ru';

/** 规格、应用场景、兼容说明都是商品资料，只维护中文 */
export const specApi = {
  list: (id: number) =>
    call<SpecItem[]>(`${BASE}/products/${id}/specifications`),
  replace: (id: number, items: SpecItem[]) =>
    call<SpecItem[]>(`${BASE}/products/${id}/specifications`, {
      method: 'PUT',
      data: { items },
    }),
};

export const relationshipApi = {
  list: (id: number) =>
    call<Relationship[]>(`${BASE}/products/${id}/relationships`),
  create: (id: number, data: SaveRelationship) =>
    call<Relationship>(`${BASE}/products/${id}/relationships`, {
      method: 'POST',
      data,
    }),
  update: (id: number, relId: number, data: SaveRelationship) =>
    call<Relationship>(`${BASE}/products/${id}/relationships/${relId}`, {
      method: 'PUT',
      data,
    }),
  remove: (id: number, relId: number) =>
    call<void>(`${BASE}/products/${id}/relationships/${relId}`, {
      method: 'DELETE',
    }),
};

// ---------- 技术资料 / 应用场景 / FAQ ----------

export interface DocumentItem {
  id: number;
  documentType: number;
  title: string;
  fileUrl: string;
  language: string;
  version: string;
  source: string;
  verified: number;
  verifiedAt?: string;
}

export interface SaveDocument {
  documentType: number;
  title: string;
  fileUrl: string;
  language?: string;
  version?: string;
  source?: string;
  verified?: number;
}

export interface ApplicationItem {
  id: number;
  title: string;
  description: string;
  icon: string;
  verified: number;
}

export interface SaveApplication {
  title: string;
  description?: string;
  icon?: string;
  verified?: number;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  /** 1-品类模板、2-人工撰写或已审核、3-待审核 */
  source: number;
  reviewedBy: string;
  reviewedAt?: string;
}

export const documentApi = {
  list: (id: number) =>
    call<DocumentItem[]>(`${BASE}/products/${id}/documents`),
  create: (id: number, data: SaveDocument) =>
    call<DocumentItem>(`${BASE}/products/${id}/documents`, {
      method: 'POST',
      data,
    }),
  update: (id: number, itemId: number, data: SaveDocument) =>
    call<DocumentItem>(`${BASE}/products/${id}/documents/${itemId}`, {
      method: 'PUT',
      data,
    }),
  remove: (id: number, itemId: number) =>
    call<void>(`${BASE}/products/${id}/documents/${itemId}`, {
      method: 'DELETE',
    }),
};

export const applicationApi = {
  list: (id: number) =>
    call<ApplicationItem[]>(`${BASE}/products/${id}/applications`),
  create: (id: number, data: SaveApplication) =>
    call<ApplicationItem>(`${BASE}/products/${id}/applications`, {
      method: 'POST',
      data,
    }),
  update: (id: number, itemId: number, data: SaveApplication) =>
    call<ApplicationItem>(`${BASE}/products/${id}/applications/${itemId}`, {
      method: 'PUT',
      data,
    }),
  remove: (id: number, itemId: number) =>
    call<void>(`${BASE}/products/${id}/applications/${itemId}`, {
      method: 'DELETE',
    }),
};

export const faqApi = {
  list: (id: number) => call<FaqItem[]>(`${BASE}/products/${id}/faqs`),
  create: (id: number, data: { question: string; answer: string }) =>
    call<FaqItem>(`${BASE}/products/${id}/faqs`, { method: 'POST', data }),
  update: (
    id: number,
    itemId: number,
    data: { question: string; answer: string },
  ) =>
    call<FaqItem>(`${BASE}/products/${id}/faqs/${itemId}`, {
      method: 'PUT',
      data,
    }),
  remove: (id: number, itemId: number) =>
    call<void>(`${BASE}/products/${id}/faqs/${itemId}`, { method: 'DELETE' }),
  approve: (id: number, itemId: number) =>
    call<FaqItem>(`${BASE}/products/${id}/faqs/${itemId}/approve`, {
      method: 'PATCH',
    }),
};

// ---------- 图片与视频 ----------

export interface MediaItem {
  id: number;
  mediaType: number;
  fileUrl: string;
  storageType: number;
  coverUrl: string;
  title: string;
  fileSize: number;
  isMain: number;
  source: string;
  sortOrder: number;
}

export const mediaApi = {
  list: (id: number) => call<MediaItem[]>(`${BASE}/products/${id}/media`),
  register: (
    id: number,
    data: {
      mediaType: number;
      fileUrl: string;
      coverUrl?: string;
      title?: string;
      setMain?: boolean;
    },
  ) =>
    call<MediaItem>(`${BASE}/products/${id}/media`, { method: 'POST', data }),
  /** 上传一个文件；进度与取消由调用方通过 XHR 控制，见 uploadMedia */
  update: (
    id: number,
    itemId: number,
    data: { title?: string; coverUrl?: string; sortOrder?: number },
  ) =>
    call<MediaItem>(`${BASE}/products/${id}/media/${itemId}`, {
      method: 'PUT',
      data,
    }),
  remove: (id: number, itemId: number) =>
    call<void>(`${BASE}/products/${id}/media/${itemId}`, { method: 'DELETE' }),
  setMain: (id: number, itemId: number) =>
    call<MediaItem>(`${BASE}/products/${id}/media/${itemId}/main`, {
      method: 'PATCH',
    }),
};

export interface UploadOptions {
  file: File;
  mediaType: number;
  title?: string;
  setMain?: boolean;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * 上传一个文件。用 axios 的上传进度和 AbortSignal 支持进度条与取消；
 * 失败时抛出与其它接口一致的业务错误。
 */
export async function uploadMedia(
  productId: number,
  opts: UploadOptions,
): Promise<MediaItem> {
  const form = new FormData();
  form.append('file', opts.file);
  form.append('mediaType', String(opts.mediaType));
  if (opts.title) form.append('title', opts.title);
  if (opts.setMain) form.append('setMain', 'true');
  return call<MediaItem>(`${BASE}/products/${productId}/media/upload`, {
    method: 'POST',
    data: form,
    requestType: 'form',
    signal: opts.signal,
    onUploadProgress: (e: { loaded: number; total?: number }) => {
      if (e.total) opts.onProgress?.(Math.round((e.loaded * 100) / e.total));
    },
    ...quiet,
  });
}

// ---------- 物流 / 海关 / 参考价 ----------

export interface Logistics {
  id?: number;
  netWeightKg?: number | null;
  grossWeightKg?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  packageType?: string;
  packageLengthMm?: number | null;
  packageWidthMm?: number | null;
  packageHeightMm?: number | null;
  packageQuantity?: number | null;
  isDangerous?: number;
  shippingNote?: string;
}

export interface Customs {
  id?: number;
  hsCode?: string;
  customsNameCn?: string;
  customsNameEn?: string;
  originCountry?: string;
  declarationElements?: string;
  supervisionConditions?: string;
  exportRebateRate?: number | null;
  /** 所属品类的默认海关编码与所在品类 */
  categoryHsCode?: string;
  categoryHsFrom?: string;
  /** 目的国进口关税参考：按商品 HS 编码，没填时按品类默认编码 */
  tariff?: Tariff | null;
  tariffBy?: 'product' | 'category' | null;
}

export interface ReferencePrice {
  id?: number;
  priceOriginal?: number | null;
  currencyCode?: string;
  exchangeRate?: number | null;
  priceCny?: number | null;
  priceSource?: string;
  priceDate?: string | null;
}

export const logisticsApi = {
  get: (id: number) => call<Logistics>(`${BASE}/products/${id}/logistics`),
  save: (id: number, data: Logistics) =>
    call<Logistics>(`${BASE}/products/${id}/logistics`, {
      method: 'PUT',
      data,
    }),
};

export const customsApi = {
  get: (id: number) => call<Customs>(`${BASE}/products/${id}/customs`),
  save: (id: number, data: Customs) =>
    call<Customs>(`${BASE}/products/${id}/customs`, { method: 'PUT', data }),
};

export const priceApi = {
  get: (id: number) =>
    call<ReferencePrice>(`${BASE}/products/${id}/reference-price`),
  save: (id: number, data: ReferencePrice) =>
    call<ReferencePrice>(`${BASE}/products/${id}/reference-price`, {
      method: 'PUT',
      data,
    }),
  clear: (id: number) =>
    call<void>(`${BASE}/products/${id}/reference-price`, { method: 'DELETE' }),
  /** 资料包导入的公开挂牌价（只读） */
  listings: (id: number) =>
    call<ListingPrice[]>(`${BASE}/products/${id}/listing-prices`),
};

/** 平台参考价：资料包「平台参考价」导入的公开挂牌价，不是成交价、采购成本或报价 */
export interface ListingPrice {
  id: number;
  category: string;
  platform: string;
  itemCondition: string;
  priceUsd: number;
  sourcePrice: string;
  linkTitle: string;
  linkUrl: string;
  priceDate?: string;
}

// ---------- 内容任务：资料（中文，共享）→ 营销（按平台，本公司） ----------

/** 任务包类型：资料包、营销包 */
export type PackageType = 'facts' | 'marketing';
/** 上传入口：资料任务、营销任务，或资料与营销一起上传（自动审核） */
export type UploadEntry = PackageType | 'combined';

/** 营销平台：阿里国际站、中国制造网、独立站、社媒（以后端 MarketingPlatform 为准） */
export type MarketingPlatform = 'alibaba' | 'mic' | 'site' | 'social';

export interface MarketingPlatformOption {
  code: MarketingPlatform;
  label: string;
  langs: string[];
  /** 本公司是否启用 */
  enabled: boolean;
}

/** 某平台的不发布标记（本公司） */
export interface MarketingSkip {
  markedBy?: string;
  markedAt?: string;
}

export interface ContentTask {
  productId: number;
  taskId?: number;
  brandName?: string;
  categoryName?: string;
  mpn: string;
  productName?: string;
  /** 1-资料待补、2-资料待核、3-营销待生成、4-已完成 */
  status: number;
  /** 独立站英文、俄文 */
  enAt?: string;
  enBy?: string;
  ruAt?: string;
  ruBy?: string;
  alibabaAt?: string;
  alibabaBy?: string;
  micAt?: string;
  micBy?: string;
  socialAt?: string;
  socialBy?: string;
  /** 本公司标了不发布的平台 */
  skips?: Partial<Record<MarketingPlatform, MarketingSkip>>;
  /** 本公司最近下载营销包 */
  downloadedAt?: string;
  /** 资料（所有公司共享）：最近导入、核对、下载资料包 */
  factImportedAt?: string;
  factImportedBy?: string;
  factVerifiedAt?: string;
  factVerifiedBy?: string;
  factDownloadedAt?: string;
  /** 本公司最近一次 AI 生成 */
  ai?: ContentAiJob;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

/** AI 生成状态：排队中、生成中、待确认、已导入、失败、已取消 */
export const AI_STATUS = {
  QUEUED: 1,
  RUNNING: 2,
  PENDING: 3,
  IMPORTED: 4,
  FAILED: 5,
  CANCELLED: 6,
} as const;

export interface ContentAiJob {
  id: number;
  status: number;
  /** 排队中时前面还有几个 */
  queueAhead?: number;
  failReason?: string;
  createTime?: string;
  startedAt?: string;
  completedAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  factsImported: boolean;
  marketingImported: boolean;
}

export interface ContentAiResult {
  id: number;
  productId: number;
  status: number;
  factsFileName: string;
  factsMarkdown?: string;
  marketingFileName: string;
  marketingMarkdown?: string;
  summary?: string;
  selfScore?: number;
  factsImported: boolean;
  marketingImported: boolean;
  canFacts: boolean;
  canMarketing: boolean;
}

export interface ContentAiStartResult {
  created: number;
  skipped: { productId: number; reason: string }[];
}

export interface ContentTaskQuery {
  page?: number;
  pageSize?: number;
  /** 页签，不传为全部。资料任务：1、2、verified；营销任务：unverified、3、4 */
  tab?: string;
  brandId?: number;
  categoryId?: number;
  keyword?: string;
  /** 本公司最近一次 AI 生成：pending 待确认、running 排队或生成中、failed 失败 */
  ai?: 'pending' | 'running' | 'failed';
}

/** 批量确认 AI 结果、批量资料已核的结果 */
export interface ContentBatchResult {
  done: number;
  partial: number;
  failed: number;
  approvedFaqs: number;
  items: {
    id: number;
    productId?: number;
    label: string;
    outcome: 'done' | 'partial' | 'failed';
    message: string;
  }[];
}

export interface ContentFile {
  fileName: string;
  content: string;
  /** 跳过的章节 */
  skip?: string[];
  /** 修改过的章节：章节 → 新正文 */
  edits?: Record<string, string>;
}

export interface ContentBlock {
  section: string;
  label: string;
  /** shared-共享商品库、company-本公司 */
  target: 'shared' | 'company';
  raw: string;
  text?: string;
  count: number;
  columns: string[];
  rows: string[][];
  errors: string[];
  hints: string[];
  skipped: boolean;
  edited: boolean;
}

export interface ContentPreview {
  fileName: string;
  /** 第几个上传的文件：v2 营销文件拆成多项时，同一文件的项相同 */
  fileIndex: number;
  brand?: string;
  model?: string;
  /** zh（资料包）、en、ru（营销包） */
  lang?: string;
  type?: PackageType;
  /** 营销包平台 */
  platform?: MarketingPlatform;
  /** 2 为商品内容规范 v2，空为旧格式 */
  schema?: number;
  /** v2 营销文件拆出的部分：keywords（关键词库）或平台编码；资料包与旧格式为空 */
  part?: string;
  productId?: number;
  productLabel?: string;
  errors: string[];
  notes: string[];
  confirmable: boolean;
  blocks: ContentBlock[];
}

export interface ContentConfirmResult {
  succeeded: number;
  failed: number;
  /** 随资料包审核通过的技术问答条数；一起上传时另有自动核对资料的商品数 */
  approvedFaqs?: number;
  verifiedProducts?: number;
  items: {
    fileName: string;
    productId?: number;
    productLabel?: string;
    lang?: string;
    platform?: MarketingPlatform;
    part?: string;
    success: boolean;
    message: string;
  }[];
}

export interface ProductContent {
  /** 1-资料待补、2-资料待核、3-营销待生成、4-已完成 */
  status: number;
  factImportedAt?: string;
  factImportedBy?: string;
  factVerifiedAt?: string;
  factVerifiedBy?: string;
  /** 本公司启用的平台，按固定顺序 */
  platforms: MarketingPlatform[];
  /** 本公司各平台写入时间：独立站英文、俄文，阿里国际站、中国制造网、社媒 */
  enAt?: string;
  ruAt?: string;
  alibabaAt?: string;
  micAt?: string;
  socialAt?: string;
  skips?: Partial<Record<MarketingPlatform, MarketingSkip>>;
  /** 阿里国际站、中国制造网、社媒的内容（只含启用且写过的平台） */
  platformContents?: Partial<Record<MarketingPlatform, PlatformContent>>;
  /** 资料待确认项（所有公司共享）：1-关键未知字段、2-冲突与待确认 */
  factNotes?: FactNote[];
  /** 关键词总库：按档位、库内顺序，标出被哪些启用平台选用 */
  keywordLibrary?: {
    keyword: string;
    tier: 1 | 2 | 3;
    category?: string;
    intent?: string;
    basis?: string;
    platforms: MarketingPlatform[];
  }[];
  /** 独立站：英文、俄文 */
  langs: Record<
    ContentLang,
    {
      seoTitle?: string;
      metaDescription?: string;
      longDescription?: string;
      geoAnswer?: string;
      h1?: string;
      urlSlug?: string;
      altTexts?: { image: string; alt: string }[];
      faqs: { question: string; answer: string }[];
      fileName?: string;
      confirmedBy?: string;
      confirmedAt?: string;
      /** 一句话规格（共享商品库）与最近更新 */
      specSummary?: string;
      specSummaryAt?: string;
      specSummaryBy?: string;
    }
  >;
}

/** 一句话规格每句最长字符数（与后端 SpecSummaryService.MAX_LENGTH 一致） */
export const SPEC_SUMMARY_MAX = 300;
/** AI 补写一次最多商品数 */
export const SPEC_SUMMARY_AI_MAX = 20;

/** AI 补写一句话规格的任务状态与结果：status 1-排队中、2-处理中、3-已完成、4-失败 */
export interface SpecSummaryAi {
  taskId: number;
  status: number;
  errorMessage?: string;
  /** 完成超过 24 小时，不能再确认 */
  expired?: boolean;
  items: {
    productId: number;
    brand: string;
    model: string;
    currentEn?: string;
    currentRu?: string;
    /** 为空表示 AI 没写出可用的句子 */
    en: string;
    ru: string;
    basis: string;
  }[];
}

export interface SpecSummaryConfirmResult {
  written: number;
  rows: { productId: number; ok: boolean; message?: string }[];
}

export interface FactNote {
  kind: 1 | 2;
  item: string;
  statusText?: string;
  impact?: string;
}

export interface PlatformContent {
  title?: string;
  titleAlternates?: { title: string; angle?: string }[];
  /** 该平台选用的关键词，按选用顺序 */
  keywords: { keyword: string; tier: 1 | 2 | 3 }[];
  attributes?: { name: string; value: string }[];
  sellingPoints: string[];
  detail?: string;
  faqs?: { question: string; answer: string }[];
  cta?: string;
  /** 社媒帖子（v2）；为空时看旧的三列 */
  posts?: { channel: string; label: string; text: string }[];
  videos?: { label: string; markdown: string }[];
  linkedinPost?: string;
  facebookPost?: string;
  youtubeDescription?: string;
  fileName?: string;
  confirmedBy?: string;
  confirmedAt?: string;
}

/** 上传记录：确认写入的文件；其他公司的资料包记录不显示确认人 */
export interface ContentImportRecord {
  id: number;
  fileName: string;
  packageType?: PackageType;
  platform?: MarketingPlatform | '';
  lang?: string;
  summary?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  /** 来源：1-手动上传、2-AI 生成 */
  source?: number;
  /** 是否本公司上传 */
  mine: boolean;
  /** 原文，只在详情里有 */
  rawText?: string;
}

const CONTENT = `${BASE}/content-tasks`;

/**
 * 内容任务按入口分组：facts 为「运营管理 → 资料任务」，marketing 为「运营管理 → 营销任务」；
 * 各入口只接收自己的包类型，权限分别挂在两个菜单上
 */
export const contentApi = {
  page: (entry: PackageType, q: ContentTaskQuery) =>
    call<{ total: number; records: ContentTask[] }>(
      `${CONTENT}/${entry}/page`,
      {
        method: 'POST',
        data: q,
      },
    ),
  counts: (entry: PackageType, q: ContentTaskQuery) =>
    call<Record<string, number>>(`${CONTENT}/${entry}/counts`, {
      method: 'POST',
      data: q,
    }),
  /** productId：行内上传限定的商品，文件对应的不是它时不能确认 */
  preview: (entry: UploadEntry, files: ContentFile[], productId?: number) =>
    call<ContentPreview[]>(`${CONTENT}/${entry}/preview`, {
      method: 'POST',
      data: { files, productId },
    }),
  confirm: (entry: UploadEntry, files: ContentFile[], productId?: number) =>
    call<ContentConfirmResult>(`${CONTENT}/${entry}/confirm`, {
      method: 'POST',
      data: { files, productId },
    }),
  /** AI 生成：发起（一次最多 20 个）、取消、放弃、查看结果、确认写入（按权限分别写资料包、营销包） */
  aiStart: (productIds: number[]) =>
    call<ContentAiStartResult>(`${CONTENT}/ai/start`, {
      method: 'POST',
      data: { productIds },
    }),
  aiCancel: (id: number) =>
    call<void>(`${CONTENT}/ai/${id}/cancel`, { method: 'POST' }),
  aiAbandon: (id: number) =>
    call<void>(`${CONTENT}/ai/${id}/abandon`, { method: 'POST' }),
  aiResult: (id: number) => call<ContentAiResult>(`${CONTENT}/ai/${id}`),
  aiConfirm: (id: number, files: ContentFile[]) =>
    call<ContentConfirmResult>(`${CONTENT}/ai/${id}/confirm`, {
      method: 'POST',
      data: { files },
    }),
  /** 商品的上传记录（本公司全部 + 其他公司的资料包），不含原文；type 只看该包类型 */
  imports: (productId: number, type?: PackageType) =>
    call<ContentImportRecord[]>(`${CONTENT}/products/${productId}/imports`, {
      params: { type },
    }),
  /** 上传记录详情，含原文 */
  importDetail: (id: number) =>
    call<ContentImportRecord>(`${CONTENT}/imports/${id}`),
  productContent: (productId: number) =>
    call<ProductContent>(`${CONTENT}/products/${productId}`),
  /** 资料已核：所有公司共享，记录核对人 */
  verifyFacts: (productId: number) =>
    call<void>(`${CONTENT}/products/${productId}/verify-facts`, {
      method: 'POST',
    }),
  /** 批量资料已核：逐个核对，已核对过的跳过并说明原因 */
  verifyFactsBatch: (productIds: number[]) =>
    call<ContentBatchResult>(`${CONTENT}/facts/verify-batch`, {
      method: 'POST',
      data: { ids: productIds },
    }),
  /** 批量确认 AI 结果：不逐章节修改，有问题的章节跳过 */
  aiConfirmBatch: (jobIds: number[]) =>
    call<ContentBatchResult>(`${CONTENT}/ai/confirm-batch`, {
      method: 'POST',
      data: { ids: jobIds },
    }),
  /** 营销平台与本公司是否启用 */
  platforms: () => call<MarketingPlatformOption[]>(`${CONTENT}/platforms`),
  savePlatforms: (platforms: MarketingPlatform[]) =>
    call<MarketingPlatformOption[]>(`${CONTENT}/platforms`, {
      method: 'PUT',
      data: { platforms },
    }),
  /**
   * 独立站一句话规格：手工保存（text 为空表示删除）、AI 补写、查结果、确认写入。
   * 错误由组件自己显示（保存失败显示在输入框下），不弹全局提示，免得同一错误提示两遍。
   */
  saveSpecSummary: (productId: number, lang: ContentLang, text: string) =>
    call<void>(`${CONTENT}/products/${productId}/spec-summary`, {
      method: 'PUT',
      data: { lang, text },
      ...quiet,
    }),
  specSummaryAi: (productIds: number[]) =>
    call<SpecSummaryAi>(`${CONTENT}/spec-summary/ai`, {
      method: 'POST',
      data: { productIds },
      ...quiet,
    }),
  specSummaryAiResult: (taskId: number) =>
    call<SpecSummaryAi>(`${CONTENT}/spec-summary/ai/${taskId}`, quiet),
  specSummaryAiConfirm: (
    taskId: number,
    items: { productId: number; en: string; ru: string }[],
  ) =>
    call<SpecSummaryConfirmResult>(
      `${CONTENT}/spec-summary/ai/${taskId}/confirm`,
      { method: 'POST', data: { items }, ...quiet },
    ),
  /** 本公司某商品在某平台不发布 / 撤销 */
  skip: (productId: number, platform: MarketingPlatform) =>
    call<void>(`${CONTENT}/products/${productId}/skips/${platform}`, {
      method: 'PUT',
    }),
  unskip: (productId: number, platform: MarketingPlatform) =>
    call<void>(`${CONTENT}/products/${productId}/skips/${platform}`, {
      method: 'DELETE',
    }),
  /**
   * 下载任务包：单个是 Markdown，多个是 zip；从响应头取文件名触发浏览器下载。
   * 营销包不带平台时包含本公司启用的全部平台；site-ru 为独立站俄文
   */
  download: async (
    productIds: number[],
    type: PackageType,
    platform?: MarketingPlatform | 'site-ru',
  ) => {
    const res = await request<Blob>(`${CONTENT}/${type}/package`, {
      method: 'GET',
      params: { productIds: productIds.join(','), platform },
      responseType: 'blob',
      getResponse: true,
      skipErrorHandler: true,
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
    const name = match ? decodeURIComponent(match[1]) : 'content-task.md';
    const url = window.URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  },
};
