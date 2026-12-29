import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';
import { fileUrl } from '@/utils/fileLink';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 类型

export interface PageResult<T> {
  total: number;
  records: T[];
  /** 各状态的条数（带状态下拉的列表才有，按除状态外的同一组条件计，UI-139 第 7 批） */
  statusCounts?: StatusCounts;
}

export interface Audit {
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

/** 业务附件：预览与下载走 GET /api/v1/attachments/{id}（需登录） */
export interface Attachment {
  id: number;
  /** 1-图片、2-视频 */
  kind: number;
  fileName: string;
  fileSize: number;
  contentType: string;
  /** 视频处理状态：0-无需处理、1-转码中、2-已完成、3-失败（失败时仍可查看原视频） */
  processingStatus?: number;
  /** 标注的型号（供方发货、验收入库、不良品、打包发货的附件） */
  models?: { brand?: string; model: string }[];
  uploadedByName?: string;
  /** 当前用户自己上传的 */
  mine?: boolean;
  createTime?: string;
}

/** 提交给后端的附件型号标注 */
export interface AttachmentModels {
  attachmentId: number;
  models: { brand?: string; model: string }[];
}

export type OwnerType =
  | 'SHIPMENT'
  | 'RECEIPT'
  | 'SHOOT'
  | 'RECEIPT_DEFECT'
  | 'PACKING'
  | 'LOGISTICS'
  | 'LOGISTICS_DOC'
  | 'OUTBOUND'
  | 'PAYMENT'
  | 'COURIER_PROOF'
  | 'RETURN_PROOF'
  | 'EXPENSE'
  | 'REIMBURSE'
  | 'PO_INVOICE'
  | 'REFUND'
  | 'OTHER_INCOME'
  | 'CREDIT'
  | 'SOURCING_QUOTE'
  | 'SOURCING_PHOTO'
  | 'SALES_ORDER'
  | 'AFTER_SALES'
  | 'AFTER_SALES_LOG'
  | 'SALES_RETURN'
  | 'RETURN_RECEIPT'
  | 'PURCHASE_RETURN'
  | 'REFUND_REQUEST'
  | 'PAYMENT_RECEIPT'
  | 'PAYABLE'
  | 'FX_SETTLEMENT'
  | 'FX_DIFFERENCE'
  | 'PART_TIME'
  | 'PAY_SHEET'
  | 'OTHER_OUTBOUND'
  | 'COST_ADJUST'
  | 'FUND_TRANSFER'
  | 'FUND_RECONCILE'
  // 报价单、PI、询盘单（补充资料）的单据附件（openspec quote-pi-inquiry-docs）
  | 'QUOTATION'
  | 'PI'
  | 'CUSTOMER_INQUIRY'
  // 照单发品的截图、发品设置的公司图片（openspec listing-sheet）
  | 'LISTING'
  | 'LISTING_STORE';

export interface ShipmentItem {
  id: number;
  poItemId: number;
  model: string;
  brand?: string;
  category?: string;
  quantity: number;
  /** 详情才有：采购订单这一行的订购数量、这批已入库数量 */
  orderQty?: number;
  receivedQty?: number;
}

/** 单据详情的关联单据（type：PO、SO、SD、GR、OB、SH、ST、SHOOT 等） */
export interface DocRef {
  type: string;
  id: number;
  no: string;
  status?: number;
  statusName?: string;
}

/** 单据操作日志，最新在前 */
export interface DocLog {
  id: number;
  action: string;
  content?: string;
  operatorName?: string;
  createTime: string;
}

export interface Shipment extends Audit {
  id: number;
  sdNo: string;
  poId: number;
  poNo?: string;
  supplierName?: string;
  shop?: boolean;
  carrier?: string;
  trackingNo?: string;
  shipDate?: string;
  expectedArrivalDate?: string;
  /** 在途且已过预计到货日期 */
  arrivalOverdue?: boolean;
  itemCount: number;
  totalQuantity: number;
  items: ShipmentItem[];
  attachmentCount: number;
  /** 1-采购员登记、2-仓库补登 */
  source: number;
  sourceName: string;
  /** 1-在途、2-已入库、3-已作废 */
  status: number;
  statusName: string;
  voidReason?: string;
  note?: string;
  purchaserId?: number;
  purchaserName?: string;
  receiptId?: number;
  grNo?: string;
  /** 直发货代：供应商直接发到这家货代，不进仓库 */
  directForwarderId?: number | null;
  directForwarderName?: string;
  /** 已放进的出运单 */
  logisticsId?: number | null;
}

export interface ShipmentDetail {
  shipment: Shipment;
  attachments: Attachment[];
  editable: boolean;
  related?: DocRef[];
  logs?: DocLog[];
}

export interface ShipmentForm {
  poId: number;
  poNo?: string;
  supplierName?: string;
  shipmentId?: number;
  carrier?: string;
  trackingNo?: string;
  shipDate?: string;
  expectedArrivalDate?: string;
  note?: string;
  directForwarderId?: number | null;
  attachments: Attachment[];
  lines: {
    poItemId: number;
    model: string;
    brand?: string;
    category?: string;
    /** 型号所属销售订单的客户 */
    customerId?: number | null;
    orderedQty: number;
    shippedQty: number;
    maxQuantity: number;
    quantity: number;
  }[];
}

export interface SaveShipmentBody {
  poId?: number;
  carrier?: string;
  trackingNo?: string;
  shipDate: string;
  /** 为空时后端按快递时效估算 */
  expectedArrivalDate?: string | null;
  note?: string;
  /** 直发货代时的货代 */
  directForwarderId?: number | null;
  items: { poItemId: number; quantity: number }[];
  attachmentIds: number[];
  /** 每个附件标注的型号；不提交的沿用已有标注 */
  attachmentModels?: AttachmentModels[];
}

export interface ShipmentQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  status?: number;
  /** 供应商：按发货单所属采购订单的供应商筛 */
  supplierId?: number;
  /** 超期未到货：在途且预计到货日早于今天 */
  overdue?: boolean;
  /** 只要总数，不取行 */
  countOnly?: boolean;
}

export interface Discrepancy extends Audit {
  id: number;
  receiptId: number;
  grNo?: string;
  receivedDate?: string;
  poId: number;
  poNo?: string;
  supplierName?: string;
  currencyCode?: string;
  model: string;
  brand?: string;
  category?: string;
  /** 1-少发、2-不良、3-多发 */
  type: number;
  typeName: string;
  quantity: number;
  /** 1-待处理、2-已处理 */
  status: number;
  statusName: string;
  resolution: number;
  resolutionName?: string;
  discountAmount?: number | null;
  /** 历史数据：退货快递与运费，新处理的到采购退货单登记 */
  returnCarrier?: string;
  returnTrackingNo?: string;
  returnFreight?: number | null;
  freeOfCharge: boolean;
  note?: string;
  purchaserId?: number;
  purchaserName?: string;
  handledByName?: string;
  handledAt?: string;
  holdId?: number;
  /** 退货类处理生成的采购退货单 */
  purchaseReturnId?: number;
  purchaseReturnNo?: string;
}

export interface HandleDiscrepancyBody {
  resolution: number;
  note?: string;
  discountAmount?: number | null;
  freeOfCharge?: boolean;
  locationNote?: string;
}

export interface Receipt extends Audit {
  id: number;
  grNo: string;
  receivedDate?: string;
  shipmentId: number;
  sdNo?: string;
  poId: number;
  poNo?: string;
  supplierName?: string;
  itemCount: number;
  receivedQty: number;
  qualifiedQty: number;
  defectiveQty: number;
  discrepancyCount: number;
  receivedByName?: string;
  /** 1-有效、2-已冲销 */
  status: number;
  statusName: string;
  reverseReason?: string;
  note?: string;
  /** 列表才有：明细（品牌、品类、型号 · 数量） */
  items?: ReceiptItem[];
}

export interface ReceiptItem {
  id: number;
  model: string;
  brand?: string;
  category?: string;
  shippedQty: number;
  receivedQty: number;
  qualifiedQty: number;
  defectiveQty: number;
  note?: string;
}

export interface ReceiptDetail {
  receipt: Receipt;
  items: {
    id: number;
    model: string;
    brand?: string;
    category?: string;
    shippedQty: number;
    receivedQty: number;
    qualifiedQty: number;
    defectiveQty: number;
    note?: string;
  }[];
  discrepancies: Discrepancy[];
  attachments: Attachment[];
  /** 验收照片与视频最多几个（型号数 × 6，至少 20） */
  attachmentLimit: number;
  defectAttachments?: Attachment[];
  shipmentAttachments: Attachment[];
  reversible: boolean;
  related?: DocRef[];
  logs?: DocLog[];
}

export interface QtyLine {
  receivedQty: number;
  qualifiedQty: number;
  defectiveQty: number;
  note?: string;
}

export interface ReceivableOrder {
  poId: number;
  poNo?: string;
  supplierName?: string;
  purchaserName?: string;
  orderDate?: string;
  lines: {
    poItemId: number;
    model: string;
    brand?: string;
    category?: string;
    orderedQty: number;
    unshippedQty: number;
  }[];
}

export interface ShootTask extends Audit {
  id: number;
  model: string;
  brand?: string;
  category?: string;
  receiptId: number;
  grNo?: string;
  soId?: number;
  soNo?: string;
  /** 1-待拍摄、2-已完成、3-已跳过 */
  status: number;
  statusName: string;
  /** 已上传的营销图张数 / 完成需要的张数（6） */
  photoCount: number;
  needPhotos: number;
  /** 拆分前复用了其他任务素材的历史任务 */
  reusedFromTaskId?: number;
  skipReason?: string;
  shooterName?: string;
  completedAt?: string;
}

export interface ShootMedia {
  id: number;
  attachmentId: number;
  /** 都是 3（营销图） */
  mediaType: number;
  kind: number;
  fileName: string;
  fileSize: number;
  contentType: string;
  createTime?: string;
}

export interface ShootDetail {
  task: ShootTask;
  media: ShootMedia[];
  /** 营销实拍进入的视频任务（openspec shoot-to-video）；没有对应商品或还没有视频任务时为空 */
  video?: {
    id: number;
    status: number;
    statusName: string;
    /** 这个任务的营销实拍在视频任务里的张数 */
    count: number;
    /** 已通过后又加入了图片 */
    newMaterial?: boolean;
  } | null;
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

const SHIP = '/api/v1/purchase/shipments';
const DIFF = '/api/v1/purchase/discrepancies';
const GR = '/api/v1/warehouse/receipts';
const SHOOT = '/api/v1/warehouse/shoots';
const FILE = '/api/v1/attachments';

export const attachmentApi = {
  /** ownerId 选填：实拍任务传入时素材直接按型号归档 */
  upload: (ownerType: OwnerType, file: File, ownerId?: number) => {
    const data = new FormData();
    data.append('file', file);
    return request<{ data: Attachment }>(FILE, {
      method: 'POST',
      params: { ownerType, ownerId },
      data,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },
  /** 附件的临时访问链接（10 分钟有效），可直接给图片、视频、PDF 用 */
  blobUrl: (id: number) => fileUrl(`${FILE}/${id}`),
};

export interface ArrivalEstimate {
  date?: string;
  days: number;
  /** 估算依据，如「顺丰 · 上海 → 福州 2 天」 */
  basis: string;
}

export interface TransitTime extends Audit {
  id: number;
  carrier: string;
  /** 空表示该快递公司的默认天数 */
  originProvince: string;
  days: number;
  remark?: string;
}

const TRANSIT = '/api/v1/system/transit-times';

export const transitApi = {
  list: (q: { carrier?: string; province?: string }) =>
    get<TransitTime[]>(TRANSIT, q),
  create: (body: Omit<TransitTime, 'id'>) =>
    send<TransitTime>('POST', TRANSIT, body),
  update: (id: number, body: Omit<TransitTime, 'id'>) =>
    send<TransitTime>('PUT', `${TRANSIT}/${id}`, body),
  remove: (id: number) => send<void>('DELETE', `${TRANSIT}/${id}`),
  defaultDays: () => get<number>(`${TRANSIT}/default-days`),
  setDefaultDays: (days: number) =>
    send<number>('PUT', `${TRANSIT}/default-days`, { days }),
};

export const shipmentApi = {
  estimate: (poId: number, carrier: string, shipDate: string) =>
    get<ArrivalEstimate>(`${SHIP}/estimate`, { poId, carrier, shipDate }),
  page: (q: ShipmentQuery) =>
    send<PageResult<Shipment>>('POST', `${SHIP}/page`, q),
  detail: (id: number) => get<ShipmentDetail>(`${SHIP}/${id}`),
  form: (params: { poId?: number; shipmentId?: number }) =>
    get<ShipmentForm>(`${SHIP}/form`, params),
  create: (body: SaveShipmentBody) => send<ShipmentDetail>('POST', SHIP, body),
  update: (id: number, body: SaveShipmentBody) =>
    send<ShipmentDetail>('PUT', `${SHIP}/${id}`, body),
  void: (id: number, reason: string) =>
    send<ShipmentDetail>('POST', `${SHIP}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<ShipmentDetail>('POST', `${SHIP}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<ShipmentDetail>('POST', `${SHIP}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<ShipmentDetail>('DELETE', `${SHIP}/${id}/attachments/${attachmentId}`),
};

export const discrepancyApi = {
  page: (q: {
    page: number;
    pageSize: number;
    keyword?: string;
    type?: number;
    status?: number;
  }) => send<PageResult<Discrepancy>>('POST', `${DIFF}/page`, q),
  counts: () => get<{ pending: number }>(`${DIFF}/counts`),
  evidence: (id: number) =>
    get<{ note?: string; attachments: Attachment[] }>(`${DIFF}/${id}/evidence`),
  handle: (id: number, body: HandleDiscrepancyBody) =>
    send<Discrepancy>('POST', `${DIFF}/${id}/handle`, body),
  reopen: (id: number) => send<Discrepancy>('POST', `${DIFF}/${id}/reopen`),
};

export const receiptApi = {
  pending: (q: ShipmentQuery) =>
    send<PageResult<Shipment>>('POST', `${GR}/pending`, q),
  counts: () => get<{ pending: number }>(`${GR}/counts`),
  shipment: (id: number) => get<ShipmentDetail>(`${GR}/shipments/${id}`),
  page: (q: {
    page: number;
    pageSize: number;
    keyword?: string;
    /** 供应商：按入库单所属采购订单的供应商筛 */
    supplierId?: number;
  }) => send<PageResult<Receipt>>('POST', `${GR}/page`, q),
  detail: (id: number) => get<ReceiptDetail>(`${GR}/${id}`),
  accept: (body: {
    shipmentId: number;
    receivedDate: string;
    note?: string;
    items: (QtyLine & { shipmentItemId: number })[];
    attachmentIds: number[];
    defectAttachmentIds?: number[];
    attachmentModels?: AttachmentModels[];
  }) => send<ReceiptDetail>('POST', GR, body),
  orders: (keyword?: string) =>
    get<ReceivableOrder[]>(`${GR}/orders`, { keyword }),
  direct: (body: {
    poId: number;
    receivedDate: string;
    note?: string;
    items: (QtyLine & { poItemId: number })[];
    attachmentIds: number[];
    defectAttachmentIds?: number[];
    attachmentModels?: AttachmentModels[];
  }) => send<ReceiptDetail>('POST', `${GR}/direct`, body),
  reverse: (id: number, reason: string) =>
    send<ReceiptDetail>('POST', `${GR}/${id}/reverse`, { reason }),
  remark: (id: number, remark: string) =>
    send<ReceiptDetail>('POST', `${GR}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[], defect = false) =>
    send<ReceiptDetail>('POST', `${GR}/${id}/attachments?defect=${defect}`, {
      ids,
    }),
  removeAttachment: (id: number, attachmentId: number, defect = false) =>
    send<ReceiptDetail>(
      'DELETE',
      `${GR}/${id}/attachments/${attachmentId}?defect=${defect}`,
    ),
};

export const shootApi = {
  page: (q: {
    page: number;
    pageSize: number;
    keyword?: string;
    status?: number;
  }) => send<PageResult<ShootTask>>('POST', `${SHOOT}/page`, q),
  detail: (id: number) => get<ShootDetail>(`${SHOOT}/${id}`),
  addMedia: (id: number, attachmentId: number) =>
    send<ShootDetail>('POST', `${SHOOT}/${id}/media`, { attachmentId }),
  removeMedia: (id: number, attachmentId: number) =>
    send<ShootDetail>('DELETE', `${SHOOT}/${id}/media/${attachmentId}`),
  skip: (id: number, reason: string) =>
    send<ShootDetail>('POST', `${SHOOT}/${id}/skip`, { reason }),
  /** 这个型号已有、可以引用为营销图的图片 */
  reusable: (id: number) => get<ShootReusable[]>(`${SHOOT}/${id}/reusable`),
  reuse: (id: number, itemIds: number[]) =>
    send<ShootDetail>('POST', `${SHOOT}/${id}/reuse`, { itemIds }),
};

/** 实拍任务可以引用的一张已有图片（素材库里同型号的验货照片、商品档案图片等） */
export type ShootReusable = {
  itemId: number;
  category: number;
  categoryName: string;
  fileName: string;
  url: string;
  /** 已在这个任务的营销图里 */
  added: boolean;
  createTime: string;
};
