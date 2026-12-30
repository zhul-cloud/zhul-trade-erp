import { request } from '@umijs/max';
import { downloadFile, openFile } from '@/utils/fileLink';
import { scopedUrl } from '@/utils/listScope';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 类型

/** 付款条件的一期：trigger 1-下单后、2-发货前、3-入库后 */
export interface PaymentTerm {
  percent: number;
  trigger: number;
  days?: number;
}

/** 采购对象：老供应商（supplierId），或线上店铺（channel + shopName） */
export interface CounterpartyValue {
  supplierId?: number;
  supplierName?: string;
  channel?: number;
  shopName?: string;
}

export interface PoRef {
  id: number;
  poNo?: string;
  status: number;
  /** 老供应商名称，或「淘宝 · 店铺名」 */
  supplierName?: string;
  shop?: boolean;
  purchaserName?: string;
  quantity: number;
}

export type RequirementStatus =
  | 'pending'
  | 'draft'
  | 'partial'
  | 'ordered'
  | 'closed'
  | 'orderCancelled';

/** 重新采购：采购退货单与原采购订单 */
export interface ReorderRef {
  returnId: number;
  returnNo: string;
  poId?: number;
  poNo?: string;
  supplierName?: string;
  quantity: number;
}

export interface Requirement {
  id: number;
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  soId: number;
  soNo?: string;
  salesDate?: string;
  customerName?: string;
  customerCountry?: string;
  model: string;
  brand?: string;
  category?: string;
  /** 描述（中文，来自销售订单型号行） */
  description?: string;
  quantity: number;
  /** 删除的数量（不需采购）与原因，openspec purchase-requirement-delete */
  removedQty?: number;
  removeReason?: string | null;
  draftQty: number;
  orderedQty: number;
  availableQty: number;
  targetPrice?: number | null;
  purchaserId?: number | null;
  purchaserName?: string;
  suggestedSupplierId?: number | null;
  suggestedSupplierName?: string;
  suggestedChannel?: number;
  suggestedChannelName?: string;
  suggestedShopName?: string;
  stockType?: number;
  status: RequirementStatus;
  statusName: string;
  /** 超过时限多少小时（没超时为空，刚超时不到 1 小时为 0） */
  overdueHours?: number | null;
  purchaseOrders: PoRef[];
  /** 库存退回后重新采购、回到这条需求的数量（openspec stock-return-repurchase） */
  reorders?: ReorderRef[];
  createTime: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
}

export interface RequirementOrder {
  soId: number;
  soNo?: string;
  salesDate?: string;
  customerName?: string;
  customerCountry?: string;
  customerType?: number;
  stockType?: number;
  /** 1-PI 转成、2-手动创建 */
  source?: number;
  ownerName?: string;
  /** 销售订单当前的备注，没有时为空串 */
  salesRemark?: string;
  orderedCount: number;
  partialCount: number;
  draftCount: number;
  pendingCount: number;
  /** 超时未下单的型号数 */
  overdueCount: number;
  updateTime: string;
  lines: Requirement[];
}

export interface RequirementQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  purchaserId?: number;
  /** 只看我负责的 */
  mine?: boolean;
  /** 向谁买：supplier-老供应商、shop-线上店铺、none-还没定 */
  sourceType?: 'supplier' | 'shop' | 'none';
  supplierId?: number;
  /** open-还没全部下单、need-需要生成采购订单、all-全部 */
  view?: 'open' | 'need' | 'all';
  stockType?: number;
  /** 只看超时未下单 */
  overdue?: boolean;
}

export interface RequirementStats {
  open: number;
  inDraft: number;
  need: number;
  unplanned: number;
  unassigned: number;
  /** 超时未下单 */
  overdue: number;
  drafts: number;
}

export interface GenerateGroup {
  key: string;
  title: string;
  /** 1-现货、2-期货 */
  stockType?: number;
  supplierId?: number | null;
  supplierName?: string;
  channel?: number;
  shopName?: string;
  matchedByName?: boolean;
  lines: {
    requirementId: number;
    model: string;
    brand?: string;
    soNo?: string;
    /** 本次可生成的数量（含已在草稿里的） */
    availableQty: number;
    /** 其中已在草稿采购订单里的数量，生成时挪过来 */
    draftQty?: number;
    purchaserName?: string;
  }[];
}

export interface PoListItem {
  /** 历史迁移的采购单（只读） */
  migrated?: boolean;
  /** 预计发货日期 */
  expectedShipDate?: string | null;
  /** 发货进度（已下单才有）：UNSHIPPED、PARTIAL、SHIPPED、RECEIVED */
  shipProgress?: string;
  shipProgressName?: string;
  shippedQty?: number;
  totalQty?: number;
  /** 还有未发且已过预计发货日期的天数 */
  overdueDays?: number;
  /** 在途最早的预计到货日期 */
  earliestArrival?: string;
  id: number;
  poNo?: string;
  status: number;
  statusName: string;
  orderDate?: string;
  createTime: string;
  staleDays?: number | null;
  supplierId: number;
  /** 老供应商名称，或「淘宝 · 店铺名」 */
  supplierName?: string;
  shop?: boolean;
  channel?: number;
  shopName?: string;
  /** 1-现货、2-期货 */
  stockType?: number;
  itemCount: number;
  /** 第一个型号与去重的品牌、品类 */
  firstModel?: string;
  brands?: string[];
  categories?: string[];
  totalQuantity: number;
  missingPriceCount: number;
  currencyCode: string;
  totalAmount: number;
  totalAmountCny: number;
  bargainAmount?: number | null;
  bargainRate?: number | null;
  paymentTermsText?: string;
  attachmentCount: number;
  orders: { id: number; soNo?: string }[];
  orderCancelledCount: number;
  purchaserId: number;
  purchaserName?: string;
  cancelReason?: string;
  createBy?: string;
  updateTime: string;
  updateBy?: string;
  /** 付款：1-未付、2-部分付款、3-已付清、4-已关闭；草稿为空 */
  payStatus?: number;
  /** 开票：0-不开票、1-待开票、2-已开票 */
  invoiceStatus?: number;
  invoiceAmount?: number;
  taxPoint?: number;
  invoiceOverdueDays?: number | null;
  payableAmount?: number;
  paidAmount?: number;
  creditAmount?: number;
}

export interface PoQuery {
  page: number;
  pageSize: number;
  keyword?: string;
  status?: number;
  /** 发货进度：UNSHIPPED、PARTIAL、SHIPPED、RECEIVED、OVERDUE（逾期未发）、OPEN（未完成：已下单、货还没全部入库） */
  shipProgress?: string;
  /** 付款状态：UNPAID、PARTIAL、PAID、CREDIT（有欠款） */
  payStatus?: string;
  /** 开票状态：NONE、PENDING、DONE、OVERDUE */
  invoiceStatus?: string;
  supplierId?: number;
  purchaserId?: number;
  /** 1-现货、2-期货 */
  stockType?: number;
  orderFrom?: string;
  orderTo?: string;
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
}

export interface PoStats {
  monthOrderedCny: number;
  monthOrderedCount: number;
  monthBargain: number;
  monthBargainRate?: number | null;
  drafts: number;
  staleDrafts: number;
  /** 已下单且还有未发数量 */
  pendingShip: number;
  /** 其中已过预计发货日期 */
  overdueShip: number;
  orderCancelled: number;
  /** 各状态的采购订单数（状态值 → 张数） */
  statusCounts?: Record<number, number>;
}

export interface PoItem {
  /** 关联的商品（候选或已建档） */
  productId?: number | null;
  /** 关联的是候选商品（还没审核建档） */
  productCandidate?: boolean;
  id: number;
  requirementId: number;
  soId: number;
  soNo?: string;
  /** 来源销售订单行的现货 / 期货（1-现货、2-期货） */
  stockType?: number;
  customerName?: string;
  customerCountry?: string;
  model: string;
  brand?: string;
  category?: string;
  /** 描述（中文，来自采购需求） */
  description?: string;
  /** 已下单：真实型号已更新为这个型号，本行没有修改 */
  modelUpdatedTo?: string;
  /** 型号备注（openspec item-remark）；remarkAlert：下单后备注有更新、待采购核对 */
  itemRemark?: string;
  remarkAlert?: boolean;
  quantity: number;
  maxQuantity: number;
  unitPrice?: number | null;
  netPriceCny?: number | null;
  targetPrice?: number | null;
  amount: number;
  bargainAmount?: number | null;
  bargainRate?: number | null;
  orderCancelled: boolean;
  /** 来源订单部分取消后减少的数量（累计；采购数量不自动改） */
  soReducedQuantity?: number;
  /** 已取消的没发货数量（累计） */
  cancelledQuantity?: number;
  /** 已发数量（少发、退回的不算） */
  shippedQty: number;
  /** 合格入库数量（含折价接收） */
  receivedQty: number;
  unshippedQty: number;
  /** 其中少发、还没在到货差异里处理的数量，不能在「取消未发货的型号」里取消 */
  pendingShortQty?: number;
}

export interface PoShipmentRef {
  id: number;
  sdNo: string;
  shipDate?: string;
  expectedArrivalDate?: string;
  carrier?: string;
  trackingNo?: string;
  totalQuantity: number;
  source: number;
  sourceName: string;
  status: number;
  statusName: string;
}

export interface PoReceiptRef {
  id: number;
  grNo: string;
  receivedDate?: string;
  sdNo?: string;
  qualifiedQty: number;
  defectiveQty: number;
  status: number;
  statusName: string;
}

/** 取消预览里的一笔实付；action：1-作废垫付、2-以垫付人名义登记已收到退款、3-应付单标记待退款 */
export interface CancelSettlement {
  paymentId: number;
  paymentNo: string;
  /** 1-公司对公、2-员工垫付、3-私对私 */
  method: number;
  advanceUser?: string;
  /** 0-不适用、1-待报销、2-已进报销单 */
  reimburseStatus: number;
  currencyCode: string;
  amount: number;
  action: 1 | 2 | 3;
}

export interface PurchaseOrder {
  /** 下单后型号备注有更新、待采购核对的行数 */
  remarkAlerts?: number;
  /** 历史迁移的采购单（只读） */
  migrated?: boolean;
  /** 预计发货日期 */
  expectedShipDate?: string | null;
  /** 发货进度（已下单才有）：UNSHIPPED、PARTIAL、SHIPPED、RECEIVED */
  shipProgress?: string;
  shipProgressName?: string;
  shippedQty?: number;
  totalQty?: number;
  /** 还有未发且已过预计发货日期的天数 */
  overdueDays?: number;
  /** 在途最早的预计到货日期 */
  earliestArrival?: string;
  id: number;
  poNo?: string;
  status: number;
  statusName: string;
  supplierId: number;
  /** 老供应商名称，或「淘宝 · 店铺名」 */
  supplierName?: string;
  /** 采购对象为线上店铺：不显示合同，可以转为供应商 */
  shop?: boolean;
  channel?: number;
  shopName?: string;
  purchaserId: number;
  purchaserName?: string;
  orderDate?: string;
  orderedAt?: string;
  createTime: string;
  currencyCode: string;
  exchangeRate: number;
  /** 开票：税点（百分点）、填写的开票金额（为空按货款）、实际计算用的开票金额、开票成本 */
  invoiceRequired: boolean;
  /** 付款方式：1-对公、2-对私（openspec payable-payment-method） */
  payMethod?: number;
  taxPoint: number;
  invoiceAmount?: number | null;
  invoiceAmountEffective?: number | null;
  invoiceCost: number;
  expectedInvoiceDate?: string | null;
  invoicedDate?: string | null;
  /** 0-不开票、1-待开票、2-已开票 */
  invoiceStatus: number;
  invoiceOverdueDays?: number | null;
  invoiceFiles?: { id: number; fileName: string; kind: number }[];
  itemAmount: number;
  feeAmount: number;
  totalAmount: number;
  totalAmountCny: number;
  targetAmount: number;
  bargainAmount: number;
  bargainRate?: number | null;
  paymentTerms: PaymentTerm[];
  paymentTermsText?: string;
  contractNo?: string;
  contractAmount?: number | null;
  contractDiff?: number | null;
  /** 表头备注（BUS-120） */
  remark?: string;
  cancelReason?: string;
  cancelledByName?: string;
  cancelledAt?: string;
  /** 取消时是否退款：0-无付款或未选、1-会退款、2-不退款 */
  cancelRefund?: number;
  editable: boolean;
  items: PoItem[];
  /** feeType：1-费用、2-优惠（金额为正数，合计里减去） */
  fees: {
    id: number;
    feeName: string;
    /** 费用类型编码与中文名（字典 purchase_fee_type，BUS-114） */
    feeCode?: string;
    feeLabel?: string;
    feeType?: number;
    amount: number;
  }[];
  /** 来源销售订单的备注（只含有备注的） */
  salesRemarks: {
    soId: number;
    soNo: string;
    customerName?: string;
    remark: string;
  }[];
  attachments: {
    id: number;
    fileName: string;
    fileSize: number;
    contentType: string;
    uploadedByName?: string;
    createTime: string;
  }[];
  logs: {
    action: string;
    content: string;
    operatorName?: string;
    createTime: string;
  }[];
  shipments: PoShipmentRef[];
  receipts: PoReceiptRef[];
  /** 有在途或已入库的发货单：不能取消 */
  hasShipments: boolean;
}

/** 采购订单其他费用类型 */
export const FEE_TYPE = { CHARGE: 1, DISCOUNT: 2 } as const;

/** 应付已付情况：含欠款抵扣转入，扣掉供应商已退的 */
export interface PoPaid {
  paidAmount: number;
  /** 当前应付金额：采购合计减去折价接收、采购退货冲减；还没有应付单时为空 */
  payableAmount?: number | null;
  companyPaid: boolean;
  advancePaid: boolean;
}

export interface SavePoBody {
  currencyCode: string;
  invoiceRequired: boolean;
  payMethod?: number;
  taxPoint?: number;
  invoiceAmount?: number | null;
  expectedInvoiceDate?: string | null;
  paymentTerms: PaymentTerm[];
  contractNo?: string;
  contractAmount?: number | null;
  items: {
    id: number;
    quantity: number;
    /** 打开页面时的已取消数量，后端据此发现页面已过时 */
    cancelledQuantity?: number;
    unitPrice?: number | null;
  }[];
  fees: {
    feeCode: string;
    /** 只有「其他费用」「其他优惠」传名称 */
    feeName?: string;
    feeType: number;
    amount: number;
  }[];
  expectedShipDate?: string | null;
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(
  method: string,
  url: string,
  data?: unknown,
  params?: object,
) =>
  request<{ data: T }>(url, { method, data, params, ...quiet }).then(
    (r) => r.data,
  );

const REQ = '/api/v1/purchase/requirements';
const PO = '/api/v1/purchase/orders';

export const requirementApi = {
  page: (q: RequirementQuery) =>
    send<{ total: number; records: Requirement[] }>('POST', `${REQ}/page`, q),
  orders: (q: RequirementQuery) =>
    send<{ total: number; records: RequirementOrder[] }>(
      'POST',
      `${REQ}/orders/page`,
      q,
    ),
  stats: (mine: boolean) => get<RequirementStats>(`${REQ}/stats`, { mine }),
  split: (
    id: number,
    body: { quantity: number; purchaserId?: number } & CounterpartyValue,
  ) => send<void>('POST', `${REQ}/${id}/split`, body),
  remove: (
    id: number,
    body: { reason: 'stock' | 'outside' | 'other'; note?: string },
  ) => send<void>('POST', `${REQ}/${id}/remove`, body),
  source: (ids: number[], cp: CounterpartyValue) =>
    send<void>('POST', `${REQ}/source`, { ids, ...cp }),
  assign: (ids: number[], purchaserId?: number | null) =>
    send<void>('POST', `${REQ}/assign`, { ids, purchaserId }),
  preview: (ids: number[]) =>
    get<{ groups: GenerateGroup[] }>(`${REQ}/generate-preview`, {
      ids: ids.join(','),
    }),
  generate: (groups: (CounterpartyValue & { requirementIds: number[] })[]) =>
    send<number[]>('POST', `${REQ}/generate`, { groups }),
};

export const poApi = {
  page: (q: PoQuery, mine?: boolean) =>
    send<{ total: number; records: PoListItem[] }>(
      'POST',
      scopedUrl(`${PO}/page`, mine),
      q,
    ),
  stats: (mine?: boolean) => get<PoStats>(scopedUrl(`${PO}/stats`, mine)),
  detail: (id: number) => get<PurchaseOrder>(`${PO}/${id}`),
  save: (id: number, body: SavePoBody) =>
    send<PurchaseOrder>('PUT', `${PO}/${id}`, body),
  removeItems: (id: number, ids: number[]) =>
    send<PurchaseOrder | null>('DELETE', `${PO}/${id}/items`, undefined, {
      ids: ids.join(','),
    }),
  move: (id: number, itemIds: number[], cp: CounterpartyValue) =>
    send<number>('POST', `${PO}/${id}/move`, { itemIds, ...cp }),
  /** 我已核对：清除下单后更新的型号备注的标红 */
  remarkChecked: (id: number) =>
    send<PurchaseOrder>('POST', `${PO}/${id}/remark-checked`),
  /** 表头备注，改动记进操作记录（BUS-120） */
  remark: (id: number, remark: string) =>
    send<PurchaseOrder>('PUT', `${PO}/${id}/remark`, { remark }),
  convertShop: (id: number) =>
    send<PurchaseOrder>('POST', `${PO}/${id}/convert-shop`),
  confirm: (id: number, orderDate: string, expectedShipDate: string) =>
    send<PurchaseOrder>('POST', `${PO}/${id}/confirm`, {
      orderDate,
      expectedShipDate,
    }),
  /** 分批下单：勾选的型号（可以只下一部分数量）生成新的采购订单，返回新单；全选时整单下单 */
  confirmBatch: (
    id: number,
    body: {
      lines: { itemId: number; quantity: number }[];
      withFees: boolean;
      orderDate: string;
      expectedShipDate: string;
    },
  ) => send<PurchaseOrder>('POST', `${PO}/${id}/confirm-batch`, body),
  cancel: (id: number, reason: string, refund?: boolean) =>
    send<PurchaseOrder>('POST', `${PO}/${id}/cancel`, { reason, refund }),
  /** 取消未发货的型号：已有发货、整单不能取消时用（openspec feedback-1229） */
  cancelUnshipped: (
    id: number,
    body: { items: { itemId: number; quantity: number }[]; reason: string },
  ) => send<PurchaseOrder>('POST', `${PO}/${id}/cancel-unshipped`, body),
  /** 应付已付多少、谁付的（算取消后的供应商欠款） */
  paid: (id: number) => send<PoPaid>('GET', `${PO}/${id}/paid`),
  /** 取消预览：各笔实付及选「会退款」后的处理（openspec po-cancel-refund） */
  cancelPreview: (id: number) =>
    send<CancelSettlement[]>('GET', `${PO}/${id}/cancel-preview`),
  registerInvoice: (
    id: number,
    body: {
      invoicedDate: string;
      invoiceAmount: number;
      taxPoint: number;
      attachmentIds: number[];
    },
  ) => send<PurchaseOrder>('POST', `${PO}/${id}/invoice`, body),
  revokeInvoice: (id: number, reason: string) =>
    send<PurchaseOrder>('POST', `${PO}/${id}/invoice/revoke`, { reason }),
  remove: (id: number) => send<void>('DELETE', `${PO}/${id}`),
  upload: (id: number, file: File) => {
    const data = new FormData();
    data.append('file', file);
    return request<{ data: PurchaseOrder }>(`${PO}/${id}/attachments`, {
      method: 'POST',
      data,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },
  removeAttachment: (id: number, attachmentId: number) =>
    send<PurchaseOrder>('DELETE', `${PO}/${id}/attachments/${attachmentId}`),
  /** 预览或下载合同：取临时链接后在新窗口打开，或按原文件名保存 */
  openAttachment: (
    id: number,
    attachmentId: number,
    _fileName: string,
    inline: boolean,
  ) =>
    inline
      ? openFile(`${PO}/${id}/attachments/${attachmentId}`)
      : downloadFile(`${PO}/${id}/attachments/${attachmentId}`),
};
