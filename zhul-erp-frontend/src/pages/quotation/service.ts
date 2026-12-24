import { request } from '@umijs/max';
import type { ActualModelResult } from '@/components/DocFields/ActualModel';
import type { DocNotes } from '@/components/DocFiles';
import type { ModelRow } from '@/pages/inquiry/customer-inquiry/ModelCells';
import type { Attachment } from '@/pages/warehouse/service';
import { scopedUrl } from '@/utils/listScope';
import type { Tier } from './strategy';
import { type TextOptions, textQuery } from './textOptions';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 类型

export interface QuoteInquiry {
  inquiryId: number;
  inquiryCode: string;
  customerId: number;
  customerName: string;
  customerType: number;
  inquiryDate: string;
  quoteDeadline: string;
  urgent: boolean;
  level: number;
  /** 5-询价中、6-可报价、7-已报价 */
  status: number;
  itemCount: number;
  pricedCount: number;
  draftQuotationNo?: string;
  /** 已有草稿时点击直接打开这张草稿 */
  draftQuotationId?: number;
}

export interface QuoteInquiryPage {
  total: number;
  records: QuoteInquiry[];
  readyCount: number;
  sourcingCount: number;
}

export interface PickCustomer {
  customerId: number;
  customerName: string;
  country?: string;
  inquiryCount: number;
}

export interface PickItem {
  itemId: number;
  lineNo: number;
  model: string;
  brand: string;
  category?: string;
  quantity: number;
  costPrice?: number | null;
  noStock: boolean;
  pickable: boolean;
  /** 还在询价：可以选，带入后按无货报，默认不勾 */
  pendingAsNoStock?: boolean;
  disabledReason?: string;
  quoted: boolean;
  draftQuotationNo?: string;
}

export interface PickInquiry extends QuoteInquiry {
  items: PickItem[];
}

/** 取用新成本价后这一行会变成什么样 */
export interface NewCost {
  costQuoteId: number;
  costPrice: number;
  itemCondition: number;
  conditionName?: string;
  leadTime: number;
  leadTimeName?: string;
  suggestedMargin?: number | null;
  suggestBasis?: string;
  floorMargin?: number | null;
  hints?: string[];
}

export interface QuotationItem {
  id: number;
  lineNo: number;
  customerInquiryId: number;
  inquiryCode?: string;
  inquiryItemId: number;
  model: string;
  /** 客户询价时写的型号（与型号不同时才有） */
  customerModel?: string;
  /** 已发送的当前版本：真实型号已更新为这个型号 */
  modelUpdatedTo?: string;
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  /** 询盘型号上的订货号（物料号、料号），辅助识别，只在系统内显示 */
  orderCode?: string;
  /** 对应的商品档案；没有时为空 */
  productId?: number;
  /** 关联的是候选商品（还没审核建档） */
  productCandidate?: boolean;
  /** 采购填的内部无货原因（只在系统内显示）；无货但没填原因时为空串，不是无货时为空 */
  sourcingNoStockReasonName?: string;
  sourcingNoStockNote?: string;
  brand: string;
  category?: string;
  description?: string;
  /** 英文描述（文字报价与导出用；为空时退回中文） */
  descriptionEn?: string;
  itemCondition: number;
  conditionName?: string;
  leadTime: number;
  leadTimeName?: string;
  warranty: string;
  /** 行备注（客户可见，导出报价单、PI 时显示在这一行；openspec feedback-1202-insights） */
  customerNote?: string;
  /** 采购回价备注（只在系统内显示，编辑时作参考；只在还能修改的版本上返回） */
  purchaseNote?: string;
  quantity: number;
  noStock: boolean;
  /** 无货行：无货且没有填售价，不报价、不计入合计 */
  noStockLine?: boolean;
  /** 替代型号（无货行） */
  replacementModel?: string;
  /** 无货原因：1-暂时缺货、2-已停产、3-停产有替代型号、4-其他 */
  noStockReason?: number;
  /** 原因为「其他」时给客户看的英文说明 */
  noStockNote?: string;
  /** 带入时还在询价，按无货报 */
  pendingAsNoStock?: boolean;
  /** 发给客户的单据上的品牌（英文名；品牌资料里没有时与原文相同） */
  brandEn?: string;
  /** 成本取自的回价 */
  costQuoteId?: number | null;
  /** 型号有新的采购成本价可以取用；没有时为空 */
  newCost?: NewCost | null;
  costPrice?: number | null;
  costPriceForeign?: number | null;
  /** 1-按毛利率、2-按加价、3-直接填外币售价 */
  pricingMode: number;
  marginRate?: number | null;
  markupAmount?: number | null;
  suggestedMargin?: number | null;
  suggestBasis?: string;
  floorMargin?: number | null;
  belowFloor: boolean;
  hints: string[];
  /** 供应提示（成本 N 天前、货源需确认 / 未验证、无稳定渠道）；只在草稿和修改中的版本上有 */
  supplyHints?: string[];
  unitPrice: number;
  unitPriceCny: number;
  amount: number;
  amountCny: number;
  netProfit?: number | null;
  netProfitCny?: number | null;
  /** 已进入有效销售订单 */
  won?: boolean;
}

export interface QuotationFee {
  /** 对客名称（印在报价单上）；系统内显示 feeLabel */
  feeName: string;
  feeCode?: string;
  feeLabel?: string;
  amount: number;
  amountCny?: number;
}

export interface SendLog {
  /** 发送的版本号 */
  versionNo?: number;
  channel: number;
  channelName: string;
  sentByName?: string;
  sentAt: string;
}

export interface Quotation {
  id: number;
  quotationNo: string;
  customerId: number;
  customerName: string;
  customerCountry?: string;
  customerType?: number;
  ownerId: number;
  ownerName?: string;
  currencyCode: string;
  exchangeRate: number;
  rateTime?: string;
  incoterm: string;
  incotermPlace: string;
  validUntil?: string;
  /** 印在报价单上的备注（随版本） */
  remark: string;
  /** 内部备注：只在系统内显示，整张报价单一份（openspec quote-pi-inquiry-docs） */
  internalRemark?: string;
  files?: Attachment[];
  /** 能否改内部备注、增删附件：已作废的只读 */
  docEditable?: boolean;
  status: number;
  statusName: string;
  lostReason?: string;
  lostReasonName?: string;
  lostNote?: string;
  copiedFromId?: number;
  copiedFromNo?: string;
  itemAmount: number;
  feeAmount: number;
  totalAmount: number;
  totalAmountCny: number;
  netProfit?: number | null;
  netProfitCny?: number | null;
  marginRate?: number | null;
  sentAt?: string;
  closedAt?: string;
  createTime: string;
  editable: boolean;
  /** 正在查看的版本号 */
  versionNo: number;
  /** 当前版本号（已发送报价单为当前有效版本） */
  currentVersionNo: number;
  /** 修改中的新版本号 */
  editingVersionNo?: number | null;
  /** 各版本（1-编辑中、2-已发送） */
  versions: QuotationVersionBrief[];
  /** 引用当前版本、未作废的 PI：有时不能出新版本 */
  activePiId?: number;
  activePiNo?: string;
  items: QuotationItem[];
  fees: QuotationFee[];
  sendLogs: SendLog[];
  inquiryCodes: string[];
  /** 来源单号：询盘单 */
  inquiries: { id: number; no: string }[];
  returningCustomer?: boolean;
  returningCustomerMargins?: number[];
  systemRate?: number;
  pendingItemCount?: number;
}

export interface QuotationVersionBrief {
  versionNo: number;
  status: number;
  totalAmount: number;
  sentAt?: string;
  createTime: string;
}

export interface QuotationListItem {
  id: number;
  quotationNo: string;
  customerId: number;
  customerName: string;
  /** 客户国家 */
  customerCountry?: string;
  customerContact?: string;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 全部型号数量之和 */
  totalQuantity?: number;
  itemCount: number;
  /** 第一个型号（按行号） */
  firstModel?: string;
  /** 品牌、品类：按明细去重，型号多的在前 */
  brands?: string[];
  categories?: string[];
  currencyCode: string;
  totalAmount: number;
  marginRate?: number | null;
  status: number;
  statusName: string;
  lostReasonName?: string;
  inquiryCodes: string[];
  /** 来源单号：询盘单 */
  inquiries: { id: number; no: string }[];
  ownerId: number;
  ownerName?: string;
  createTime: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  sentAt?: string;
  currentVersionNo?: number;
  /** 修改中的新版本号 */
  editingVersionNo?: number | null;
}

export interface QuotationStats {
  draftCount: number;
  sentCount: number;
  oldestSentDays: number;
  monthWonCount: number;
  monthWonAmountCny: number;
  monthWonNetProfitCny: number;
  monthAvgMargin?: number | null;
  monthBelowFloorCount: number;
  /** 各状态的张数（状态值 → 张数） */
  statusCounts?: Record<number, number>;
}

export interface QuotationQuery {
  keyword?: string;
  status?: number;
  currencyCode?: string;
  ownerId?: number;
  createdFrom?: string;
  createdTo?: string;
  /** itemCount-型号数、totalQuantity-总数量、totalAmount-合计（按折合人民币） */
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
  page: number;
  pageSize: number;
}

export interface SaveQuotationItem {
  id: number;
  /** 取用新成本价时传新的回价 ID */
  costQuoteId?: number;
  description?: string;
  /** 英文描述（文字报价与导出用；为空时退回中文） */
  descriptionEn?: string;
  leadTime?: number;
  warranty?: string;
  /** 行备注（客户可见），最多 200 字 */
  customerNote?: string;
  quantity: number;
  pricingMode: number;
  marginRate?: number | null;
  markupAmount?: number | null;
  unitPrice?: number | null;
  replacementModel?: string;
  noStockReason?: number;
  noStockNote?: string;
}

/** 无货原因：决定发给客户的文字与导出里写什么 */
export const NO_STOCK_REASON = {
  OUT: 1,
  DISCONTINUED: 2,
  REPLACEMENT: 3,
  OTHER: 4,
} as const;

export const NO_STOCK_REASON_OPTIONS = [
  { value: 1, label: '暂时缺货', customer: 'No stock' },
  { value: 2, label: '已停产', customer: 'Discontinued' },
  { value: 3, label: '停产有替代型号', customer: 'No stock + replacement' },
  { value: 4, label: '其他', customer: '自己填英文说明' },
];

export interface PriceHistory {
  itemId: number;
  /** ORDER-成交、QUOTATION-报价 */
  kind: 'ORDER' | 'QUOTATION';
  docNo: string;
  docId: number;
  date: string;
  currencyCode: string;
  unitPrice: number;
}

export interface SaveQuotation {
  currencyCode: string;
  incoterm?: string;
  incotermPlace?: string;
  validUntil?: string;
  remark?: string;
  items: SaveQuotationItem[];
  fees: {
    feeCode?: string;
    feeLabel?: string;
    feeName: string;
    amount: number;
    feeType?: number;
  }[];
}

export interface PreviewResult {
  pages?: string[];
  updatedAt?: string;
  superseded?: boolean;
  unavailable?: boolean;
  message?: string;
}

export interface PricingStrategy {
  conditions: {
    itemCondition: number;
    conditionName: string;
    marginRate?: number | null;
    floorRate?: number | null;
    configured: boolean;
  }[];
  tiers: { maxCost: number; marginRate: number }[];
  hints: {
    discontinuedUrgent: boolean;
    premiumBrand: boolean;
    returningCustomer: boolean;
    toConfirm: boolean;
  };
  premiumBrands: string[];
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

const QT = '/api/v1/quotations';

/** 下载接口返回的文件：从响应头取文件名后触发浏览器下载；出错时接口返回 JSON 提示 */
const download = async (url: string, params: object, fallback: string) => {
  const res = (await request<Blob>(url, {
    method: 'GET',
    params,
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  })) as unknown as { data: Blob; headers: Record<string, string | undefined> };
  if (res.data.type.includes('json')) {
    const body = JSON.parse(await res.data.text()) as { message?: string };
    throw new Error(body.message || '下载失败，请稍后重试');
  }
  const disposition = res.headers?.['content-disposition'] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallback;
  const href = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);
};

export type BatchCreateResult = {
  created: {
    quotationId: number;
    quotationNo: string;
    inquiryId: number;
    inquiryCode: string;
    itemCount: number;
    totalAmount: number;
    currencyCode: string;
    pendingCount?: number;
  }[];
  skipped: { inquiryId: number; inquiryCode: string; reason: string }[];
};

export const quotationApi = {
  priceHistory: (id: number, version?: number) =>
    get<PriceHistory[]>(`${QT}/${id}/price-history`, { version }),
  strategyTiers: () => get<Tier[]>(`${QT}/strategy-tiers`),
  saveStrategyTiers: (tiers: Tier[]) =>
    send<Tier[]>('PUT', `${QT}/strategy-tiers`, { tiers }),
  page: (q: QuotationQuery, mine?: boolean) =>
    send<{ total: number; records: QuotationListItem[] }>(
      'POST',
      scopedUrl(`${QT}/page`, mine),
      q,
    ),
  stats: (mine?: boolean) =>
    get<QuotationStats>(scopedUrl(`${QT}/stats`, mine)),
  byInquiry: (inquiryId: number) =>
    get<QuotationListItem[]>(`${QT}/by-inquiry/${inquiryId}`),
  /** version 不传时为修改中的版本，没有时为当前版本 */
  detail: (id: number, version?: number) =>
    get<Quotation>(`${QT}/${id}`, version ? { version } : {}),
  revise: (id: number) => send<Quotation>('POST', `${QT}/${id}/revise`),
  /** 草稿或修改中的版本里填写真实型号：写回询盘，其他还没发出的单据一起改 */
  saveActualModel: (id: number, itemId: number, actualModel: string) =>
    send<ActualModelResult>('PUT', `${QT}/${id}/items/${itemId}/actual-model`, {
      actualModel,
    }),
  abandon: (id: number) => send<Quotation>('POST', `${QT}/${id}/abandon`),
  create: (body: { inquiryIds?: number[]; itemIds?: number[] }) =>
    send<Quotation>('POST', QT, body),
  /** 每个询盘各生成一张报价单（同一客户，最多 20 个） */
  batchCreate: (inquiryIds: number[]) =>
    send<BatchCreateResult>('POST', `${QT}/batch`, { inquiryIds }),
  save: (id: number, body: SaveQuotation) =>
    send<Quotation>('PUT', `${QT}/${id}`, body),
  addItems: (id: number, itemIds: number[]) =>
    send<Quotation>('POST', `${QT}/${id}/items`, { itemIds }),
  recalcRate: (id: number) =>
    send<Quotation>('POST', `${QT}/${id}/recalc-rate`),
  remove: (id: number) => send<void>('DELETE', `${QT}/${id}`),
  markSent: (id: number, channel: number, supplyConfirmed?: boolean) =>
    send<Quotation>('POST', `${QT}/${id}/send`, { channel, supplyConfirmed }),
  copy: (id: number) => send<Quotation>('POST', `${QT}/${id}/copy`),
  markLost: (id: number, reason: string, note?: string) =>
    send<Quotation>('POST', `${QT}/${id}/lost`, { reason, note }),
  voidQuotation: (id: number) => send<Quotation>('POST', `${QT}/${id}/void`),
  /** 内部备注与附件：只返回卡片内容，不冲掉正在编辑的草稿 */
  saveInternalRemark: (id: number, remark: string) =>
    send<DocNotes>('PUT', `${QT}/${id}/internal-remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<DocNotes>('POST', `${QT}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<DocNotes>('DELETE', `${QT}/${id}/attachments/${attachmentId}`),
  /** 报价货况、报价货期只影响本次生成的文字 */
  text: (id: number, options: TextOptions, version?: number) =>
    get<{ text: string; templateVersionNo: number }>(
      `${QT}/${id}/text`,
      textQuery(options, version),
    ),
  /** 列表「查看」弹窗：分页列出当前版本的全部型号 */
  models: (id: number, page: number, pageSize: number) =>
    get<{ total: number; records: ModelRow[] }>(`${QT}/${id}/models`, {
      page,
      pageSize,
    }),
  exportFile: (
    id: number,
    format: 'xlsx' | 'pdf' | 'jpg',
    fallback: string,
    version?: number,
  ) =>
    download(
      `${QT}/${id}/export`,
      version ? { format, version } : { format },
      fallback,
    ),
  preview: (
    quotationId: number,
    content: SaveQuotation,
    signal?: AbortSignal,
  ) =>
    request<{ data: PreviewResult }>(`${QT}/preview`, {
      method: 'POST',
      data: { quotationId, content },
      signal,
      ...quiet,
    }).then((r) => r.data),
  converterStatus: () => get<{ available: boolean }>(`${QT}/converter-status`),
  // 新建时的候选
  quoteInquiries: (q: {
    keyword?: string;
    readyOnly?: boolean;
    dueToday?: boolean;
    page: number;
    pageSize: number;
  }) => send<QuoteInquiryPage>('POST', `${QT}/candidates/inquiries`, q),
  /** 某客户可报价、没有草稿的全部询盘 */
  readyInquiries: (customerId: number) =>
    get<QuoteInquiry[]>(`${QT}/candidates/ready-inquiries`, { customerId }),
  pickCustomers: (keyword?: string) =>
    get<PickCustomer[]>(`${QT}/candidates/customers`, { keyword }),
  pickInquiries: (q: {
    customerId: number;
    keyword?: string;
    readyOnly?: boolean;
    unquotedOnly?: boolean;
    page: number;
    pageSize: number;
  }) =>
    send<{ total: number; records: PickInquiry[] }>(
      'POST',
      `${QT}/candidates/items`,
      q,
    ),
};

export const pricingApi = {
  get: () => get<PricingStrategy>('/api/v1/quotation/pricing-strategy'),
  save: (
    body: Omit<PricingStrategy, 'conditions'> & {
      conditions: {
        itemCondition: number;
        marginRate?: number | null;
        floorRate?: number | null;
      }[];
    },
  ) => send<PricingStrategy>('PUT', '/api/v1/quotation/pricing-strategy', body),
};
