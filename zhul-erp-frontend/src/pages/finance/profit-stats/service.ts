import { request } from '@umijs/max';

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );

export interface CostSource {
  /** PO 采购订单、COURIER 快递单、SHIPMENT 出运单、EXPENSE 费用单、ESTIMATE 按订单运费估算（没有单据） */
  type: string;
  id: number;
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
  unsettledCount: number;
  salesAmountCny: number;
  revenue: number;
  cost: number;
  profit: number;
  profitRate?: number | null;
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
  settled: boolean;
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
  settledOnly?: boolean;
  groupBy?: 'MONTH' | 'OWNER' | 'CUSTOMER';
  /** 事业部；不传时能看合计的看合计，否则后端默认本事业部 */
  businessUnitId?: number;
}

export const profitApi = {
  stats: (q: ProfitQuery) =>
    get<{ summary: ProfitTotals; groups: ProfitGroup[] }>(
      '/api/v1/finance/profit-stats',
      q,
    ),
};
