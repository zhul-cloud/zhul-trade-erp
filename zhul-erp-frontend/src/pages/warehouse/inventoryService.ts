import { request } from '@umijs/max';
import { attrTone } from '@/theme/palette';
import type { Attachment, Audit, DocLog, PageResult } from './service';

/** 库存（openspec inventory-foundation）：库存查询、流水、台账、仓库档案、其他出库的接口 */

// ---------------------------------------------------------------- 常量

export const WH_OWN = 1;
export const WH_FORWARDER = 2;
export const GOOD = 1;
export const DEFECTIVE = 2;

/** 操作类型：入库 / 出库 / 调入 / 调出 / 转入 / 转出 / 预占 / 释放 */
export const OP_OPTIONS = [
  { value: 1, label: '入库' },
  { value: 2, label: '出库' },
  { value: 3, label: '调入' },
  { value: 4, label: '调出' },
  { value: 5, label: '转入' },
  { value: 6, label: '转出' },
  { value: 7, label: '预占' },
  { value: 8, label: '释放' },
];

export const BIZ_OPTIONS = [
  { value: 'PURCHASE_IN', label: '采购入库' },
  { value: 'PURCHASE_IN_REVERSE', label: '冲销采购入库' },
  { value: 'DISCOUNT_ACCEPT', label: '折价接收' },
  { value: 'DISCOUNT_ACCEPT_UNDO', label: '撤销折价接收' },
  { value: 'HANDOVER', label: '交货代' },
  { value: 'HANDOVER_UNDO', label: '撤销交货代' },
  { value: 'SALES_OUT', label: '销售出库' },
  { value: 'SALES_OUT_UNDO', label: '撤销销售出库' },
  { value: 'RETURN_IN', label: '退货入库' },
  { value: 'RETURN_IN_UNDO', label: '撤回退货入库' },
  { value: 'PURCHASE_RETURN_OUT', label: '采购退货出库' },
  { value: 'OTHER_OUT', label: '其他出库' },
  { value: 'OTHER_OUT_VOID', label: '作废其他出库' },
  { value: 'SYSTEM_IN', label: '系统外入库' },
  { value: 'MERGE', label: '商品合并' },
  { value: 'OPENING', label: '期初' },
];

/** 其他出库类型：报废、转样品只能从公司仓库；货代丢失、货代损坏只能从货代仓 */
export const OO_TYPES = [
  { value: 1, label: '报废', hint: '无法销售，直接报废', own: true },
  { value: 2, label: '转样品', hint: '给业务员或客户做样品', own: true },
  { value: 3, label: '货代丢失', hint: '货代仓盘点少了', own: false },
  { value: 4, label: '货代损坏', hint: '货代仓里的货损坏', own: false },
];
/** 出库类型的属性色：按 OO_TYPES 顺序取，同列不重复（D75，UI-139 C11：原来是灰标签，和灰色状态分不清） */
export const ooTypeTone = (type?: number) => {
  const i = OO_TYPES.findIndex((t) => t.value === type);
  return i < 0 ? ('gray' as const) : attrTone(i);
};
export const ooPath = (id: number) => `/warehouse/other-outbounds/${id}`;
export const OO_DONE = 1;
export const OO_VOID = 2;

/** 单据类型 → 详情页地址（流水的来源单号） */
export const docHref = (docType?: string, docId?: number) => {
  if (!docId) return undefined;
  const base: Record<string, string> = {
    GR: '/warehouse/receipts',
    OB: '/warehouse/outbounds',
    RR: '/warehouse/returns',
    PR: '/purchase/returns',
    OO: '/warehouse/other-outbounds',
    SH: '/logistics/shipments',
    SO: '/sales/orders',
    PO: '/purchase/orders',
    PY: '/finance/payments',
    CA: '/finance/cost-adjustments',
  };
  return docType && base[docType] ? `${base[docType]}/${docId}` : undefined;
};

/** 批次来源 → 来源单据详情页（采购入库单、退货入库单） */
export const batchHref = (sourceType?: number, sourceId?: number) =>
  !sourceId
    ? undefined
    : sourceType === 1
      ? `/warehouse/receipts/${sourceId}`
      : sourceType === 2
        ? `/warehouse/returns/${sourceId}`
        : undefined;

// ---------------------------------------------------------------- 类型

export interface StockRow {
  productId: number;
  model: string;
  brand?: string;
  category?: string;
  warehouseId: number;
  warehouseName: string;
  warehouseType: number;
  good: number;
  defective: number;
  orderReserved: number;
  returnReserved: number;
  available: number;
  /** 在途：只有公司仓库有 */
  inTransit?: number;
  amountCny: number;
  lastMoveTime?: string;
}

export interface StockSummary {
  amountCny: number;
  productCount: number;
  warehouseCount: number;
  available: number;
  defective: number;
  returnPending: number;
}

export interface StockBatch {
  batchId: number;
  batchNo: string;
  sourceType: number;
  sourceTypeName?: string;
  sourceId?: number;
  inDate?: string;
  grade?: string;
  stockStatus: number;
  stockStatusName: string;
  onHand: number;
  reserved: number;
  free: number;
  unitPriceCny: number;
  amountCny: number;
  poId?: number;
  poNo?: string;
  supplierId?: number;
  supplierName?: string;
  /** 来源销售订单（按订单采购入库的批次才有），库存退回时可以选「重新采购」 */
  soItemId?: number;
  soNo?: string;
  /** 按来源订单预占的数量：重新采购时可以一并退回 */
  orderReserved?: number;
  reservations: {
    targetType: number;
    targetId: number;
    docNo: string;
    quantity: number;
  }[];
}

export interface StockQuery {
  keyword?: string;
  warehouseId?: number;
  /** own：公司仓库；forwarders：全部货代仓 */
  warehouseScope?: 'own' | 'forwarders';
  onlyAvailable?: boolean;
  onlyDefective?: boolean;
  page: number;
  pageSize: number;
}

export interface InvMove {
  id: number;
  moveTime: string;
  warehouseId: number;
  warehouseName: string;
  productId: number;
  model: string;
  brand?: string;
  category?: string;
  batchId: number;
  batchNo: string;
  stockStatus: number;
  stockStatusName: string;
  opType: number;
  opName: string;
  quantity: number;
  unitPriceCny: number;
  amountCny: number;
  bizType: string;
  bizName: string;
  bizLabel?: string;
  docType?: string;
  docId?: number;
  docNo?: string;
  targetType?: number;
  targetId?: number;
  targetNo?: string;
  reversal: boolean;
  operatorName?: string;
}

export interface MoveQuery {
  dateFrom?: string;
  dateTo?: string;
  warehouseId?: number;
  productId?: number;
  opType?: number;
  bizType?: string;
  keyword?: string;
  includeReservation?: boolean;
  page: number;
  pageSize: number;
}

export interface LedgerRow {
  productId: number;
  model: string;
  brand?: string;
  category?: string;
  /** 一级品类（0 为未分类）；已结账月份取结账时的品类 */
  categoryL1Id?: number;
  categoryL1Name?: string;
  openingQty: number;
  openingAmount: number;
  inQty: number;
  inAmount: number;
  outQty: number;
  outAmount: number;
  /** 本月成本调整金额（只计金额） */
  adjustAmount: number;
  closingQty: number;
  closingAmount: number;
}

export interface LedgerQuery {
  month: string;
  warehouseId?: number;
  keyword?: string;
  /** 一级品类，0 为未分类 */
  categoryId?: number;
  page: number;
  pageSize: number;
}

/** 类目账一行（合计行 categoryId 为空）：期初 + 入库 − 出库 + 在库成本调整 = 期末 */
export interface CategoryLedgerRow {
  categoryId?: number;
  categoryName: string;
  productCount: number;
  openingAmount: number;
  inAmount: number;
  outAmount: number;
  adjustAmount: number;
  closingAmount: number;
  /** 本月销售成本；按仓库查看时没有 */
  cogsAmount?: number;
}

/** 库存类目账：按一级品类汇总，合计即总账 */
export interface CategoryLedger {
  month: string;
  warehouseId?: number;
  rows: CategoryLedgerRow[];
  total: CategoryLedgerRow;
}

export interface InvWarehouse extends Audit {
  id: number;
  code: string;
  name: string;
  type: number;
  typeName: string;
  forwarderId?: number;
  onHand: number;
  status: number;
  statusName: string;
}

export interface OtherOutboundItem {
  id: number;
  productId: number;
  model: string;
  brand?: string;
  category?: string;
  batchId: number;
  batchNo: string;
  stockStatus: number;
  stockStatusName: string;
  quantity: number;
  unitPriceCny: number;
  amountCny: number;
}

export interface OtherOutbound extends Audit {
  id: number;
  outboundNo: string;
  outboundType: number;
  outboundTypeName: string;
  warehouseId: number;
  warehouseName: string;
  outboundDate: string;
  reason: string;
  status: number;
  statusName: string;
  amountCny: number;
  sourceDocType?: string;
  sourceDocId?: number;
  sourceDocNo?: string;
  voidable: boolean;
  voidReason?: string;
  remark?: string;
  firstModel?: string;
  firstBrand?: string;
  firstCategory?: string;
  modelCount: number;
  totalQuantity: number;
  items?: OtherOutboundItem[];
  attachments?: Attachment[];
  moves?: InvMove[];
  logs?: DocLog[];
}

export interface OtherOutboundQuery {
  keyword?: string;
  outboundType?: number;
  warehouseId?: number;
  status?: number;
  page: number;
  pageSize: number;
}

export interface PickLine {
  batchId: number;
  stockStatus: number;
  quantity: number;
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

/** 下载接口返回的 Excel；出错时接口返回 JSON 提示，抛出其中的提示 */
export const downloadXlsx = async (
  url: string,
  body: unknown,
  fallbackName: string,
) => {
  const res = (await request<Blob>(url, {
    method: 'POST',
    data: body,
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  })) as unknown as {
    data: Blob;
    headers: Record<string, string | undefined>;
  };
  if (res.data.type.includes('json')) {
    const msg = JSON.parse(await res.data.text()) as { message?: string };
    throw new Error(msg.message || '导出失败，请稍后重试');
  }
  const disposition = res.headers?.['content-disposition'] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const href = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = match ? decodeURIComponent(match[1]) : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);
};

const WH = '/api/v1/warehouse';
const OO = '/api/v1/warehouse/other-outbounds';

export const stockApi = {
  page: (q: StockQuery) =>
    send<PageResult<StockRow>>('POST', `${WH}/stocks/page`, q),
  summary: (q: Omit<StockQuery, 'page' | 'pageSize'>) =>
    send<StockSummary>('POST', `${WH}/stocks/summary`, q),
  batches: (warehouseId: number, productId: number) =>
    get<StockBatch[]>(`${WH}/stocks/batches`, { warehouseId, productId }),
  moves: (q: MoveQuery) =>
    send<PageResult<InvMove>>('POST', `${WH}/moves/page`, q),
  ledger: (q: LedgerQuery) =>
    send<PageResult<LedgerRow>>('POST', `${WH}/ledger/page`, q),
  /** 台账月份的结账状态（status 1-已结账） */
  ledgerPeriod: (month: string) =>
    get<{
      month: string;
      status: number;
      statusName: string;
      closedByName?: string;
      closedAt?: string;
    }>(`${WH}/ledger/period`, { month }),
  /** 类目账：按一级品类汇总（已结账读快照） */
  categoryLedger: (q: { month: string; warehouseId?: number }) =>
    send<CategoryLedger>('POST', `${WH}/ledger/category`, q),
  /** 台账导出 Excel（view 为 category 时导出类目账）：出错时接口返回 JSON 提示 */
  exportLedger: (
    q: Omit<LedgerQuery, 'page' | 'pageSize'> & { view?: 'category' },
  ) =>
    downloadXlsx(
      `${WH}/ledger/export`,
      q,
      `${q.view === 'category' ? '库存类目账' : '库存台账'}-${q.month}.xlsx`,
    ),
  /** 库存退回：生成采购退货单（来源「库存退回」） */
  returnToSupplier: (body: {
    supplierId: number;
    poId?: number;
    remark: string;
    /** 重新采购：退回数量从原采购订单扣回，回到销售订单的采购需求 */
    reorder?: boolean;
    lines: PickLine[];
  }) =>
    send<{ id: number; returnNo: string }>(
      'POST',
      '/api/v1/purchase/returns/from-stock',
      body,
    ),
};

export const warehouseApi = {
  list: () => get<InvWarehouse[]>(`${WH}/warehouses`),
  rename: (id: number, name: string) =>
    send<void>('PUT', `${WH}/warehouses/${id}`, { name }),
  mode: () => get<{ mode: string }>(`${WH}/warehouses/mode`),
  setMode: (mode: string) =>
    send<{ mode: string }>('PUT', `${WH}/warehouses/mode`, { mode }),
};

export const otherOutboundApi = {
  page: (q: OtherOutboundQuery) =>
    send<PageResult<OtherOutbound>>('POST', `${OO}/page`, q),
  detail: (id: number) => get<OtherOutbound>(`${OO}/${id}`),
  create: (body: {
    outboundType: number;
    warehouseId: number;
    outboundDate: string;
    reason: string;
    lines: PickLine[];
  }) => send<OtherOutbound>('POST', OO, body),
  void: (id: number, reason: string) =>
    send<OtherOutbound>('POST', `${OO}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<OtherOutbound>('PUT', `${OO}/${id}/remark`, { remark }),
  attach: (id: number, attachmentIds: number[]) =>
    send<OtherOutbound>('POST', `${OO}/${id}/attachments`, {
      ids: attachmentIds,
    }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<OtherOutbound>('DELETE', `${OO}/${id}/attachments/${attachmentId}`),
};
