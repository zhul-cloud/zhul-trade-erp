import { request } from '@umijs/max';
import type { StatusCounts } from '@/components/FilterInputs';

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );

export interface CostSource {
  /** PO 采购订单、COURIER 快递单、SHIPMENT 出运单、EXPENSE 费用单、RECEIPT 收款单、SO 补发订单、ESTIMATE 按订单运费估算（没有单据） */
  type: string;
  id?: number;
  no?: string;
  amount?: number;
  note?: string;
}

export interface CostLine {
  soItemId: number;
  model: string;
  brand?: string;
  quantity: number;
  purchase: number;
  purchaseSettled: boolean;
  invoice: number;
  poFee: number;
  claim: number;
  returnFreight: number;
  /** 售后退货冲减（正数为冲减成本） */
  salesReturnCredit?: number;
  domestic: number;
  international: number;
  /** 还没出运、按订单运费估算的国际运费（已含在 cost 里；international 只是实际分摊） */
  estimatedInternational?: number;
  internationalSettled: boolean;
  expense: number;
  receiptFee: number;
  cost: number;
  revenue: number;
  refund: number;
  profit: number;
  profitRate?: number | null;
  unreceivedQty: number;
  unorderedQty: number;
  /** 已出运数量（读出运结转的销售成本）；其中来自系统外入库、按采购订单单价计的数量 */
  shippedQty?: number;
  systemQty?: number;
  /** 有待确认的成本调整：已出运部分还是调整前的成本 */
  costAdjustPending?: boolean;
  missingCostPrice: boolean;
  sources: Record<string, CostSource[]>;
}

/** 订单实际成本与毛利（spec finance/order-cost），金额为人民币 */
export interface OrderCost {
  soId: number;
  salesAmountCny: number;
  revenue: number;
  cost: number;
  receiptFee: number;
  /** 有效退款单的人民币合计，从收入中扣减 */
  refund: number;
  refunds: {
    id: number;
    refundNo: string;
    refundDate: string;
    reasonName?: string;
    currencyCode: string;
    amount: number;
    amountCny: number;
    /** 其中抵了部分取消的人民币：已从收入里扣掉，不计入 refund */
    offsetCny?: number;
  }[];
  /** 毛利 = 收入 − 退款 − 实际成本 */
  /** 售后补发订单为空 */
  profit: number | null;
  profitRate?: number | null;
  settled: boolean;
  pending: string[];
  missingCostCount: number;
  lines: CostLine[];
  /** 售后补发订单自己：成本计入的原订单（收入与毛利为空） */
  replacementOfId?: number;
  replacementOfNo?: string;
  /** 原订单：计入的售后补发成本（已含在 cost 里）与明细 */
  replacementCost?: number;
  replacements?: {
    soId: number;
    soNo: string;
    afterSalesId?: number;
    afterSalesNo?: string;
    purchase: number;
    freight: number;
    expense: number;
    cost: number;
    settled: boolean;
  }[];
  /** 历史迁移订单：收入、成本、毛利与结算状态取旧系统《成本核算》的快照 */
  historySnapshot?: boolean;
  snapshot?: {
    purchaseAmount?: number;
    freight?: number;
    surcharge?: number;
    serviceFee?: number;
    /** 核算月份 YYYY-MM */
    accountingMonth?: string;
    /** 来源核算单旧编号 */
    sourceCodes?: string;
  };
}

export interface ProfitTotals {
  orderCount: number;
  customerCount: number;
  /** 暂估的订单数 */
  estimatedCount: number;
  salesAmountCny: number;
  revenue: number;
  cost: number;
  profit: number;
  profitRate?: number | null;
  /** 结汇后利润 = 毛利 + 汇兑差异 */
  fxDiff: number;
  profitAfterFx: number;
  newOrderCount: number;
  oldOrderCount: number;
  newRevenue: number;
  oldRevenue: number;
  newCost: number;
  oldCost: number;
  newProfit: number;
  oldProfit: number;
  onlineRevenue: number;
  offlineRevenue: number;
  unreceivedRevenue: number;
}

export interface ProfitOrderRow {
  soId: number;
  soNo: string;
  customerName?: string;
  customerType?: number;
  customerCountry?: string;
  customerContact?: string;
  salesDate: string;
  ownerName?: string;
  revenue: number;
  cost: number;
  profit: number;
  profitRate?: number | null;
  fxDiff: number;
  profitAfterFx: number;
  /** 最终（true）或暂估 */
  finished: boolean;
  pending: string[];
}

export interface ProfitGroup {
  key: string;
  label: string;
  country?: string;
  /** 按客户分组时：主要联系人、新 / 老客户（1-新、2-老） */
  customerContact?: string;
  customerType?: number;
  totals: ProfitTotals;
  orders: ProfitOrderRow[];
}

export interface ProfitQuery {
  dateFrom?: string;
  dateTo?: string;
  ownerId?: number;
  customerType?: number;
  /** 利润状态：true 最终、false 暂估；不传为全部 */
  finished?: boolean;
  groupBy?: 'MONTH' | 'OWNER' | 'CUSTOMER';
  /** 事业部；不传时能看合计的看合计，否则后端默认本事业部 */
  businessUnitId?: number;
}

/** 一单的利润与计算过程（spec finance/order-profit），金额为人民币 */
export interface OrderProfit {
  soId: number;
  soNo: string;
  customerName?: string;
  ownerName?: string;
  salesDate: string;
  currencyCode: string;
  totalAmount: number;
  /** 已取消、售后补发订单不计算利润，下面的字段都为空 */
  cancelled: boolean;
  replacementOfId?: number;
  replacementOfNo?: string;
  revenue: number;
  refund: number;
  cost: number;
  profit: number;
  profitRate?: number | null;
  fxDiff: number;
  profitAfterFx: number;
  profitAfterFxRate?: number | null;
  finished: boolean;
  pending: string[];
  receivedAmount: number;
  paid: boolean;
  settleTotal: number;
  settledTotal: number;
  legacyRate: boolean;
  revenueRows: {
    label: string;
    receiptId?: number;
    receiptNo?: string;
    date?: string;
    methodName?: string;
    currencyCode?: string;
    amount?: number;
    rate?: number;
    amountCny: number;
  }[];
  refunds: OrderCost['refunds'];
  costRows: { label: string; amountCny: number; sources: CostSource[] }[];
  fxRows: {
    receiptId: number;
    receiptNo: string;
    currencyCode: string;
    amount: number;
    /** 为空是还没结汇的部分 */
    settlementId?: number;
    settleNo?: string;
    settleDate?: string;
    settleRate?: number;
    bookRate?: number;
    actualCny?: number;
    bookCny?: number;
    diffCny?: number;
    differenceId?: number;
    differenceNo?: string;
    differenceStatus?: number;
    /** 旧口径：收入已按实际结汇计 */
    legacy: boolean;
  }[];
  costDetail: OrderCost;
}

export const orderProfitPath = (soId: number) =>
  `/finance/profit-stats/orders/${soId}`;

export const profitApi = {
  order: (id: number) =>
    get<OrderProfit>(`/api/v1/finance/order-profits/${id}`),
  orderByNo: (soNo: string) =>
    get<OrderProfit>('/api/v1/finance/order-profits', { soNo }),
  stats: (q: ProfitQuery) =>
    get<{
      summary: ProfitTotals;
      groups: ProfitGroup[];
      statusCounts?: StatusCounts;
    }>('/api/v1/finance/profit-stats', q),
};
