import { request } from '@umijs/max';
import type { Attachment } from '@/pages/warehouse/service';

const AS = '/api/v1/sales/after-sales';
const TH = '/api/v1/sales/returns';
const RT = '/api/v1/warehouse/returns';
const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: 'POST' | 'PUT', url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export const DICT_LEVEL = 'after_sales_level';
export const DICT_REASON = 'after_sales_reason';
export const DICT_SOLUTION = 'after_sales_solution';

export const AS_STATUS = { OPEN: 1, WAITING: 2, CLOSED: 3, CANCELLED: 4 };
/**
 * 列表「未结案」视图（处理中 + 待客户确认）：只在前端的状态下拉里用，查询时换成 statuses。
 * 默认看它：逾期、快到期的单可能在待客户确认（UI-139 第 4 批）
 */
export const AS_UNCLOSED = 0;
export const AS_UNCLOSED_STATUSES = [AS_STATUS.OPEN, AS_STATUS.WAITING];
/** 销售退货单：1-待确认、2-待入库、3-已入库、4-已作废 */
export const TH_STATUS = { CONFIRMING: 1, PENDING: 2, RECEIVED: 3, VOID: 4 };
export const TH_STATUS_TONE: Record<number, Tone> = {
  1: 'orange',
  2: 'accent',
  3: 'green',
  4: 'mute',
};
/** 退款申请：0-待验收、1-待审批、2-待财务处理、3-已执行、4-已驳回、5-已撤回 */
export const RQ_STATUS_TONE: Record<number, Tone> = {
  0: 'violet',
  1: 'accent',
  2: 'orange',
  3: 'green',
  4: 'red',
  5: 'mute',
};
/** 采购退货单：1-待寄出、2-已寄出、3-已完成、4-已作废 */
export const PR_STATUS_TONE: Record<number, Tone> = {
  1: 'orange',
  2: 'accent',
  3: 'green',
  4: 'mute',
};
/** 处理方式：1-仅退货、2-退货退款 */
export const HANDLING = { RETURN: 1, REFUND: 2 };
/** 退货入库单：1-待入库、2-待处理、3-已处理、4-已作废 */
export const RT_STATUS = { PENDING: 1, RECEIVED: 2, DONE: 3, VOID: 4 };
/**
 * 退货入库单还在等仓库做的事：销售退货列表的入库列和详情页头用同一句话。
 * 退货单「已入库」只说明货收到了，入库单「待处理」是在等去向，两处并排时要写清，不能一个说已入库、一个说待处理（UI-139 第 7 批 N6）
 */
export const receiptStage = (status?: number) =>
  status === RT_STATUS.PENDING
    ? '等仓库收货'
    : status === RT_STATUS.RECEIVED
      ? '等仓库处理去向'
      : undefined;
export const DISP = { SUPPLIER: 1, HOLD: 2, SCRAP: 3 };

export type Tone =
  | 'gray'
  | 'cyan'
  | 'accent'
  | 'violet'
  | 'orange'
  | 'green'
  | 'red'
  | 'mute';

export const LEVEL_TONE: Record<string, Tone> = {
  PENDING: 'gray',
  S1: 'red',
  S2: 'orange',
  S3: 'accent',
  S4: 'gray',
  S5: 'cyan',
};
export const AS_STATUS_TONE: Record<number, Tone> = {
  1: 'accent',
  2: 'violet',
  3: 'green',
  4: 'mute',
};
export const RT_STATUS_TONE: Record<number, Tone> = {
  1: 'orange',
  2: 'violet',
  3: 'green',
  4: 'mute',
};

/**
 * 等级短名：S1–S5 直接显示代码；还没定（PENDING 或没有代码）写「等级待定」，
 * 不写「待确认」，免得和状态「待客户确认」并排分不清（UI-139）。页头、处理时限卡、列表、销售订单售后卡共用
 */
export const levelShort = (code?: string | null) =>
  code && code !== 'PENDING' ? code : '等级待定';

/**
 * 等级标签的文字：带「等级」前缀（「等级 S1」「等级待定」），和旁边的状态标签（「待客户确认」等）一眼分得开（UI-139）。
 * 用在和状态标签并排的地方：售后详情页头、销售订单的售后卡。列表已有「等级」表头，单元格和正文句子（处理时限）仍用 levelShort
 */
export const levelTag = (code?: string | null) =>
  code && code !== 'PENDING' ? `等级 ${code}` : '等级待定';

export interface AfterSalesItem {
  id: number;
  soItemId?: number | null;
  model: string;
  brand?: string;
  quantity: number;
  shippedQty?: number | null;
  /** 还能退的数量 = 已出运 − 未作废销售退货单上的数量 */
  returnableQty?: number | null;
  unitPrice?: number | null;
  category?: string | null;
}

export interface AfterSalesLog {
  id: number;
  logType: string;
  logTypeName: string;
  content: string;
  /** 已告知客户（算首次响应 / 更新客户） */
  customerNotified?: boolean;
  operatorName?: string;
  createTime: string;
  attachments?: Attachment[];
}

export interface AfterSales {
  id: number;
  asNo: string;
  customerId: number;
  customerName?: string;
  customerContact?: string;
  customerCountry?: string;
  soId?: number | null;
  soNo?: string;
  currencyCode?: string;
  levelCode: string;
  levelName?: string;
  symptom: string;
  customerRequest?: string;
  receivedAt?: string;
  reasonCode: string;
  reasonName?: string;
  solutions: string[];
  solutionNames: string[];
  ownerId: number;
  ownerName?: string;
  nextAction?: string;
  nextUpdateAt?: string | null;
  /** 已过截止时间 */
  overdue: boolean;
  /** 处理时限（spec sales/after-sales「处理时限」） */
  respondedAt?: string | null;
  lastContactAt?: string | null;
  /** 按等级算出的截止时间（不含手填） */
  levelDueAt?: string | null;
  dueAt?: string | null;
  /** 0-无、1-首次响应、2-更新客户、3-手填时间 */
  dueType?: number;
  dueTypeName?: string | null;
  dueState?: DueState | null;
  /** 1-处理中、2-待客户确认、3-已结案、4-已撤销 */
  status: number;
  statusName: string;
  result?: string;
  /** 结案时选填的案例沉淀 */
  caseNote?: string;
  closedAt?: string;
  cancelReason?: string;
  itemSummary?: string;
  editable: boolean;
  /** 结案前要先办完的单据（处理中、待客户确认时后端才给）；不为空时不能结案 */
  closeBlockers?: CloseBlocker[];
  items?: AfterSalesItem[];
  attachments?: Attachment[];
  logs?: AfterSalesLog[];
  returns?: {
    id: number;
    returnNo: string;
    handling?: number;
    handlingName?: string;
    status: number;
    statusName: string;
    summary: string;
    receiptId?: number;
    receiptNo?: string;
    receiptStatus?: number;
    receiptStatusName?: string;
  }[];
  purchaseReturns?: DocBrief[];
  requests?: {
    id: number;
    requestNo: string;
    status: number;
    statusName: string;
    currencyCode: string;
    amount: number;
  }[];
  refunds?: {
    id: number;
    refundNo: string;
    refundDate: string;
    currencyCode: string;
    amount: number;
    amountCny: number;
    methodName?: string;
  }[];
  expenses?: {
    id: number;
    expenseNo: string;
    name: string;
    amountCny: number;
  }[];
  replacements?: ReplacementBrief[];
  refundCny?: number;
  expenseCny?: number;
  returnCreditCny?: number;
  returnFreightCny?: number;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface ReplacementBrief {
  soId: number;
  soNo: string;
  summary: string;
  currencyCode: string;
  declaredAmount: number;
  /** 1-有效、2-已取消 */
  status: number;
  progressCode: string;
  progressName: string;
  shipped: boolean;
  createBy?: string;
  createTime?: string;
}

export interface ReplacementLine {
  soItemId?: number;
  model?: string;
  brand?: string;
  quantity: number;
  declaredPrice?: number;
  purchaserId?: number;
}

export type DueState = 'OVERDUE' | 'SOON' | 'NORMAL';

/** 挡住结案的单据（AfterSalesService.closeBlockers）；text 与结案被拒时的提示同一句 */
export interface CloseBlocker {
  type:
    | 'SALES_RETURN'
    | 'RETURN_RECEIPT'
    | 'PURCHASE_RETURN'
    | 'REFUND_REQUEST'
    | 'REPLACEMENT';
  id: number;
  no: string;
  /** 卡在哪：单据状态或要做的事 */
  state?: string;
  text: string;
}

export interface AfterSalesQuery {
  page: number;
  pageSize: number;
  status?: number;
  /** 多个状态任一（「未结案」= 处理中、待客户确认）；和 status 同时给时两个条件都要满足 */
  statuses?: number[];
  keyword?: string;
  customerId?: number;
  levelCode?: string;
  reasonCode?: string;
  ownerId?: number;
  /** 只看逾期 */
  overdue?: boolean;
  /** 已逾期或 1 小时内到期（工作台带过来） */
  dueSoon?: boolean;
}

export interface SaveAfterSales {
  customerId: number;
  soId?: number;
  items: {
    soItemId?: number;
    model?: string;
    brand?: string;
    quantity: number;
  }[];
  levelCode?: string;
  symptom: string;
  customerRequest?: string;
  receivedAt?: string;
  ownerId?: number;
  nextAction?: string;
  nextUpdateAt?: string;
  attachmentIds?: number[];
}

export interface PlanBody {
  levelCode?: string;
  levelNote?: string;
  reasonCode?: string;
  solutions?: string[];
  ownerId?: number;
  nextAction?: string;
  nextUpdateAt?: string | null;
}

export const afterSalesApi = {
  page: (q: AfterSalesQuery) =>
    send<{ total: number; records: AfterSales[] }>('POST', `${AS}/page`, q),
  /**
   * 快捷筛选的数量（UI-139 第 7 批）：按列表同样的条件只取总数，和点开后的条数一致；
   * 页码、条数由这里定，调用方传筛选条件和 overdue / dueSoon
   */
  dueCount: (q: Omit<AfterSalesQuery, 'page' | 'pageSize'>) =>
    send<{ total: number }>('POST', `${AS}/page`, {
      ...q,
      page: 1,
      pageSize: 1,
    }).then((r) => r.total),
  counts: () =>
    get<{
      open: number;
      waiting: number;
      overdue: number;
      dueSoon: number;
      closedThisMonth: number;
    }>(`${AS}/counts`),
  ofOrder: (soId: number) => get<AfterSales[]>(`${AS}/order/${soId}`),
  owners: () => get<{ id: number; name: string }[]>(`${AS}/owners`),
  detail: (id: number) => get<AfterSales>(`${AS}/${id}`),
  returns: (id: number) => get<SalesReturn[]>(`${AS}/${id}/returns`),
  create: (body: SaveAfterSales) => send<AfterSales>('POST', AS, body),
  note: (
    id: number,
    content: string,
    attachmentIds: number[],
    customerNotified: boolean,
  ) =>
    send<AfterSales>('POST', `${AS}/${id}/notes`, {
      content,
      attachmentIds,
      customerNotified,
    }),
  plan: (id: number, body: PlanBody) =>
    send<AfterSales>('POST', `${AS}/${id}/plan`, body),
  status: (id: number, status: number) =>
    send<AfterSales>('POST', `${AS}/${id}/status`, { status }),
  close: (id: number, reasonCode: string, result: string, caseNote?: string) =>
    send<AfterSales>('POST', `${AS}/${id}/close`, {
      reasonCode,
      result,
      caseNote,
    }),
  cancel: (id: number, reason: string) =>
    send<AfterSales>('POST', `${AS}/${id}/cancel`, { reason }),
  replace: (id: number, items: ReplacementLine[], remark?: string) =>
    send<AfterSales>('POST', `${AS}/${id}/replacement`, { items, remark }),
};

// ---------------------------------------------------------------- 单据公共

export interface DocBrief {
  id: number;
  no: string;
  status: number;
  statusName: string;
}

export interface DocLog {
  id: number;
  action: string;
  content?: string;
  operatorName?: string;
  createTime: string;
}

interface DocAudit {
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

interface CustomerFields {
  customerName?: string;
  /** 客户国家 / 地区、新老客户（1-新、2-老）、主联系人：列表客户列三行显示 */
  customerCountry?: string;
  customerType?: number;
  customerContact?: string;
}

// ---------------------------------------------------------------- 销售退货单 TH（spec sales/sales-return）

export interface SalesReturnItem {
  id: number;
  soItemId: number;
  model: string;
  brand?: string;
  category?: string;
  quantity: number;
  unitPrice?: number;
  receivedQty?: number | null;
  qualifiedQty?: number | null;
}

export interface SalesReturn extends DocAudit, CustomerFields {
  id: number;
  returnNo: string;
  afterSalesId: number;
  asNo?: string;
  /** 退货原因：售后单的原因（字典名）与问题现象 */
  reasonName?: string;
  symptom?: string;
  soId: number;
  soNo?: string;
  currencyCode?: string;
  customerId?: number;
  handling: number;
  handlingName: string;
  refundFirst?: boolean;
  ownerId?: number;
  ownerName?: string;
  carrier?: string;
  trackingNo?: string;
  remark?: string;
  status: number;
  statusName: string;
  confirmedAt?: string;
  confirmedByName?: string;
  voidReason?: string;
  itemSummary?: string;
  totalQty?: number;
  receivedQty?: number | null;
  qualifiedQty?: number | null;
  receivedDate?: string;
  brands?: string[];
  categories?: string[];
  items: SalesReturnItem[];
  receipt?: DocBrief | null;
  refunds?: {
    id: number;
    requestNo: string;
    currencyCode: string;
    amount: number;
    status: number;
    statusName: string;
  }[];
  attachments?: Attachment[];
  logs?: DocLog[];
}

export interface SaveSalesReturn {
  afterSalesId?: number;
  handling?: number;
  refundFirst?: boolean;
  items: { soItemId: number; quantity: number }[];
  carrier?: string;
  trackingNo?: string;
  remark?: string;
}

export interface ConfirmRefund {
  lines?: { returnItemId: number; amount: number }[];
  reason?: string;
  method?: number;
  payeeInfo?: string;
  remark?: string;
}

export interface ReturnQuery {
  page: number;
  pageSize: number;
  status?: number;
  handling?: number;
  customerId?: number;
  keyword?: string;
}

export const salesReturnApi = {
  page: (q: ReturnQuery) =>
    send<{ total: number; records: SalesReturn[] }>('POST', `${TH}/page`, q),
  counts: () => get<{ confirming: number; pending: number }>(`${TH}/counts`),
  detail: (id: number) => get<SalesReturn>(`${TH}/${id}`),
  create: (body: SaveSalesReturn) => send<SalesReturn>('POST', TH, body),
  update: (id: number, body: SaveSalesReturn) =>
    send<SalesReturn>('PUT', `${TH}/${id}`, body),
  confirm: (id: number, refund?: ConfirmRefund) =>
    send<SalesReturn>('POST', `${TH}/${id}/confirm`, { refund }),
  voidReturn: (id: number, reason: string) =>
    send<SalesReturn>('POST', `${TH}/${id}/void`, { reason }),
  remark: (id: number, remark: string) =>
    send<SalesReturn>('POST', `${TH}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<SalesReturn>('POST', `${TH}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: SalesReturn }>(`${TH}/${id}/attachments/${attachmentId}`, {
      method: 'DELETE',
      ...quiet,
    }).then((r) => r.data),
};

// ---------------------------------------------------------------- 退货入库单 RR（spec warehouse/sales-return）

export interface ReturnReceiptItem {
  id: number;
  returnItemId: number;
  soItemId: number;
  model: string;
  brand?: string;
  category?: string;
  quantity: number;
  receivedQty?: number | null;
  qualifiedQty?: number | null;
  disposedQty: number;
  note?: string;
  unitCost?: number | null;
  supplierId?: number | null;
  supplierName?: string;
  poId?: number | null;
  poNo?: string;
}

export interface ReturnDisposition {
  id: number;
  itemId: number;
  model?: string;
  disposition: number;
  dispositionName: string;
  quantity: number;
  supplierId?: number;
  supplierName?: string;
  freightCny: number;
  costCny: number;
  holdId?: number;
  purchaseReturnId?: number;
  purchaseReturnNo?: string;
  remark?: string;
  operatorName?: string;
  createTime?: string;
}

export interface ReturnReceipt extends DocAudit, CustomerFields {
  id: number;
  receiptNo: string;
  salesReturnId: number;
  returnNo?: string;
  afterSalesId: number;
  asNo?: string;
  soId: number;
  soNo?: string;
  carrier?: string;
  trackingNo?: string;
  ownerId?: number;
  ownerName?: string;
  status: number;
  statusName: string;
  receivedDate?: string;
  receivedByName?: string;
  receiveNote?: string;
  remark?: string;
  voidReason?: string;
  itemSummary?: string;
  totalQty?: number;
  receivedQty?: number | null;
  qualifiedQty?: number | null;
  brands?: string[];
  categories?: string[];
  items: ReturnReceiptItem[];
  dispositions: ReturnDisposition[];
  purchaseReturns?: DocBrief[];
  attachments?: Attachment[];
  logs?: DocLog[];
  costCny?: number;
  freightCny?: number;
}

export interface DisposeLine {
  itemId: number;
  disposition: number;
  quantity: number;
  supplierId?: number;
  poId?: number;
  remark?: string;
}

export const returnApi = {
  page: (q: ReturnQuery) =>
    send<{ total: number; records: ReturnReceipt[] }>('POST', `${RT}/page`, q),
  counts: () => get<{ pending: number; received: number }>(`${RT}/counts`),
  detail: (id: number) => get<ReturnReceipt>(`${RT}/${id}`),
  receive: (
    id: number,
    body: {
      receivedDate: string;
      note?: string;
      items: {
        itemId: number;
        receivedQty: number;
        qualifiedQty: number;
        note?: string;
      }[];
      attachmentIds?: number[];
    },
  ) => send<ReturnReceipt>('POST', `${RT}/${id}/receive`, body),
  unreceive: (id: number, reason: string) =>
    send<ReturnReceipt>('POST', `${RT}/${id}/unreceive`, { reason }),
  dispose: (id: number, lines: DisposeLine[]) =>
    send<ReturnReceipt>('POST', `${RT}/${id}/dispose`, { lines }),
  remark: (id: number, remark: string) =>
    send<ReturnReceipt>('POST', `${RT}/${id}/remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<ReturnReceipt>('POST', `${RT}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    request<{ data: ReturnReceipt }>(
      `${RT}/${id}/attachments/${attachmentId}`,
      {
        method: 'DELETE',
        ...quiet,
      },
    ).then((r) => r.data),
};
