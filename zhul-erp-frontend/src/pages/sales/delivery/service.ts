import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';

/** 交付跟进（openspec sales-shipping-workbench）的接口 */

export const ARRIVAL = { NEW: 1, TOLD: 2, NONE: 3 } as const;
export const SHIP = { PENDING: 1, SENT: 2, STALE: 3 } as const;
/** 一次导出的状态 */
export const EXPORT = { RUNNING: 1, DONE: 2, FAILED: 3 } as const;
export const SLOT = { NONE: 0, BOX: 1, GROUP: 2 } as const;

export interface Audit {
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface ArrivalRow extends Audit {
  soId: number;
  soNo: string;
  salesDate?: string;
  stockType?: number;
  customerId?: number;
  customerName?: string;
  customerCountry?: string;
  customerContact?: string;
  customerType?: number;
  piNo?: string;
  totalQty: number;
  arrivedQty: number;
  newQty: number;
  fullCount: number;
  partialCount: number;
  pendingCount: number;
  lastExportAt?: string;
  lastExportBy?: string;
  lastArrivedQty?: number;
  status: number;
}

export interface ShipRow extends Audit {
  outboundId: number;
  obNo: string;
  mateObNos: string[];
  outboundStatus: number;
  packedAt?: string;
  soId: number;
  soNo?: string;
  customerName?: string;
  customerCountry?: string;
  customerContact?: string;
  customerType?: number;
  boxCount: number;
  grossWeight?: number;
  photoBoxCount: number;
  groupPhoto: boolean;
  unassignedPhotoCount: number;
  lastExportAt?: string;
  lastExportBy?: string;
  repackedAfterExport: boolean;
  status?: number;
}

/** 清单里从素材库来的照片（到货清单的型号照片、发货清单的商品图） */
export interface DocPhoto {
  /** m+素材 ID、p+商品图片 ID */
  ref: string;
  url: string;
  fileName?: string;
  /** 选图弹窗里：自动带的 */
  auto?: boolean;
}

/** 箱照、合照 */
export interface Photo {
  attachmentId: number;
  url: string;
  fileName?: string;
  slot?: number;
  boxNo?: number;
}

export interface ArrivalLine {
  soItemId: number;
  lineNo?: number;
  model: string;
  customerModel?: string;
  brand?: string;
  category?: string;
  quantity: number;
  arrived: number;
  pending: number;
  stockQty?: number;
  photos: DocPhoto[];
  photoSource?: string;
  /** AUTO 自动带、MANUAL 业务员选的 */
  photoMode?: 'AUTO' | 'MANUAL';
  /** 选过但已不可用的张数，导出时跳过 */
  photoUnavailable?: number;
  baseDate?: string;
  basis?: string;
  late?: boolean;
  bufferDays: number;
  manualDate?: string;
  customerDate?: string;
}

export interface ExportRecord {
  id: number;
  docKind: number;
  summary: string;
  arrivedQty?: number;
  operatorName?: string;
  createTime: string;
  hasPdf: boolean;
  pdfAttachmentId?: number;
  xlsxAttachmentId?: number;
  /** 见 EXPORT */
  status: number;
  /** 失败原因；已完成但没有 PDF 时为 PDF 没生成的原因 */
  error?: string;
}

export interface ArrivalDetail {
  soId: number;
  soNo: string;
  piNo?: string;
  customerName?: string;
  totalQty: number;
  arrivedQty: number;
  newQty: number;
  lastExportAt?: string;
  lastArrivedQty?: number;
  lines: ArrivalLine[];
  exports: ExportRecord[];
}

export interface Box {
  boxNo: number;
  length?: number;
  width?: number;
  height?: number;
  grossWeight?: number;
  netWeight?: number;
  contents: {
    model: string;
    customerModel?: string;
    brand?: string;
    quantity: number;
  }[];
  photos: Photo[];
}

export interface ShipItem {
  soItemId: number;
  soNo?: string;
  model: string;
  customerModel?: string;
  brand?: string;
  ordered: number;
  thisQty: number;
  shippedToDate: number;
  remaining: number;
  /** 附的商品图，导出在 Item Summary 后 */
  photos: DocPhoto[];
  photoUnavailable?: number;
}

/** 选图弹窗的数据：当前的照片，和素材库里可发客户的图片（按类别） */
export interface PhotoCandidates {
  selected: DocPhoto[];
  mode: 'AUTO' | 'MANUAL';
  unavailable: number;
  groups: { name: string; photos: DocPhoto[] }[];
}

/** refs 为 null 表示恢复自动（发货清单即不附商品图） */
const photoBody = (refs: string[] | null) =>
  refs === null ? { auto: true } : { refs };

export interface ShippingDetail {
  anchorId: number;
  outboundIds: number[];
  obNos: string[];
  soNos: string[];
  piNos?: string;
  customerName?: string;
  outboundStatus: number;
  packedAt?: string;
  carrier?: string;
  waybillNo?: string;
  shippedDate?: string;
  boxCount: number;
  grossWeight: number;
  netWeight: number;
  volume: number;
  boxes: Box[];
  groupPhotos: Photo[];
  unassigned: Photo[];
  items: ShipItem[];
  exports: ExportRecord[];
}

export interface Page<T> {
  total: number;
  records: T[];
  statusCounts?: StatusCounts;
}

export interface DeliveryQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: number;
}

const API = '/api/v1/sales/delivery';
const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string) =>
  request<{ data: T }>(url, { method: 'GET', ...quiet }).then((r) => r.data);
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export const deliveryApi = {
  arrivals: (q: DeliveryQuery) =>
    send<Page<ArrivalRow>>('POST', `${API}/arrivals/page`, q),
  shipments: (q: DeliveryQuery) =>
    send<Page<ShipRow>>('POST', `${API}/shipments/page`, q),
  arrival: (soId: number) => get<ArrivalDetail>(`${API}/arrivals/${soId}`),
  shipping: (outboundId: number) =>
    get<ShippingDetail>(`${API}/shipments/${outboundId}`),
  exportArrival: (
    soId: number,
    lines: { soItemId: number; bufferDays: number; manualDate?: string }[],
  ) => send<ExportRecord>('POST', `${API}/arrivals/${soId}/export`, { lines }),
  exportShipping: (outboundId: number) =>
    send<ExportRecord>('POST', `${API}/shipments/${outboundId}/export`, {}),
  exportRecord: (id: number) => get<ExportRecord>(`${API}/exports/${id}`),
  exportSeen: (id: number) => send<void>('POST', `${API}/exports/${id}/seen`),
  assignPhotos: (
    outboundId: number,
    attachmentIds: number[],
    slot: number,
    boxNo?: number,
  ) =>
    send<ShippingDetail>('POST', `${API}/shipments/${outboundId}/photos`, {
      attachmentIds,
      slot,
      boxNo,
    }),
  arrivalPhotoCandidates: (soId: number, soItemId: number) =>
    get<PhotoCandidates>(
      `${API}/arrivals/${soId}/items/${soItemId}/photo-candidates`,
    ),
  saveArrivalPhotos: (soId: number, soItemId: number, refs: string[] | null) =>
    send<ArrivalDetail>(
      'PUT',
      `${API}/arrivals/${soId}/items/${soItemId}/photos`,
      photoBody(refs),
    ),
  shippingPhotoCandidates: (outboundId: number, soItemId: number) =>
    get<PhotoCandidates>(
      `${API}/shipments/${outboundId}/items/${soItemId}/photo-candidates`,
    ),
  saveShippingPhotos: (
    outboundId: number,
    soItemId: number,
    refs: string[] | null,
  ) =>
    send<ShippingDetail>(
      'PUT',
      `${API}/shipments/${outboundId}/items/${soItemId}/photos`,
      photoBody(refs),
    ),
  removePhoto: (outboundId: number, attachmentId: number) =>
    send<ShippingDetail>(
      'DELETE',
      `${API}/shipments/${outboundId}/photos/${attachmentId}`,
    ),
};

/** 「已到 x / y 件」后面一行：新到放最前，其后是到齐、部分、未到的型号数 */
export const arrivalBreakdown = (r: ArrivalRow) => {
  if (r.pendingCount === 0 && r.partialCount === 0) return '已全部到货';
  return [
    r.fullCount ? `到齐 ${r.fullCount}` : '',
    r.partialCount ? `部分 ${r.partialCount}` : '',
    r.pendingCount ? `未到 ${r.pendingCount}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
};

/** 箱子尺寸、重量的一行说明 */
export const boxLine = (b: Box) =>
  [
    b.length ? `${b.length} × ${b.width} × ${b.height} cm` : '',
    b.grossWeight != null ? `毛重 ${Number(b.grossWeight).toFixed(2)} kg` : '',
    b.netWeight != null ? `净重 ${Number(b.netWeight).toFixed(2)} kg` : '',
  ]
    .filter(Boolean)
    .join(' · ');
