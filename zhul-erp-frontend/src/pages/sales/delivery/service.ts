import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';

/** 交付跟进（openspec sales-shipping-workbench）的接口 */

export const ARRIVAL = { NEW: 1, TOLD: 2, NONE: 3 } as const;
export const SHIP = { PENDING: 1, SENT: 2, STALE: 3 } as const;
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
  photos: Photo[];
  photoSource?: string;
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
  pdfError?: string;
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
}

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
