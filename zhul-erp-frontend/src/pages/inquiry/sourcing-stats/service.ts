import { request } from '@umijs/max';

/** 按月份（询盘单口径） */
export interface MonthRow {
  key: string;
  label: string;
  total: number;
  completed: number;
  unquotable: number;
  inProgress: number;
  completedRate?: number | null;
  unquotableRate?: number | null;
}

/** 按人员（型号口径） */
export interface PurchaserRow {
  purchaserId: number;
  purchaserName: string;
  items: number;
  priced: number;
  noStock: number;
  pending: number;
  pricedRate?: number | null;
  /** 转出：交给别人继续找的型号，不计入有价、无货、待回价 */
  transferred: number;
  /** SALES-业务员、PURCHASER-采购、PART_TIME-兼职 */
  role: 'SALES' | 'PURCHASER' | 'PART_TIME';
}

/** 询价工作量（型号口径，月份按询盘日期） */
export interface WorkloadRow {
  key: string;
  label: string;
  selfItems: number;
  purchaseItems: number;
  selfRate?: number | null;
}

export interface SourcingStats {
  months: MonthRow[];
  total: MonthRow;
  purchasers: PurchaserRow[];
  workload: WorkloadRow[];
  workloadTotal?: WorkloadRow;
}

export const sourcingStatsApi = {
  stats: (params: { dateFrom: string; dateTo: string }) =>
    request<{ data: SourcingStats }>('/api/v1/inquiry/sourcing-stats', {
      method: 'GET',
      params,
      skipErrorHandler: true,
    }).then((r) => r.data),
};

/** 无货分析（spec inquiry/sourcing-stats「无货分析」） */
export interface NoStockTotals {
  models: number;
  noStock: number;
  rate?: number | null;
  brandCount: number;
  topBrand?: string;
  topBrandNoStock: number;
}

export interface NoStockGroup {
  key: string;
  categoryId?: number | null;
  name: string;
  models: number;
  noStock: number;
  rate?: number | null;
  reasons: { name: string; count: number }[];
}

/** 无货按客户：成交额为本期销售订单本位币金额，占比 = 该客户 ÷ 期内全部客户成交额 */
export interface NoStockCustomer {
  customerId: number;
  name: string;
  ownerId?: number | null;
  ownerName?: string | null;
  models: number;
  noStock: number;
  rate?: number | null;
  salesAmount?: number | null;
  salesShare?: number | null;
}

export interface NoStockSales {
  ownerId: number;
  name?: string | null;
  models: number;
  noStock: number;
  rate?: number | null;
  customers: number;
}

export interface NoStockStats {
  period: 'WEEK' | 'MONTH';
  dateFrom: string;
  dateTo: string;
  totals: NoStockTotals;
  previous?: NoStockTotals;
  brands: NoStockGroup[];
  categories: NoStockGroup[];
  /** 有无货的客户（最多 50 个）；兼职采购为空 */
  customers: NoStockCustomer[];
  /** 业务员（询盘负责人） */
  sales: NoStockSales[];
  /** 能看销售订单且数据范围是全部才有成交额与占比 */
  amountVisible: boolean;
  /** 兼职采购看不到客户，不显示客户排行 */
  customersVisible?: boolean;
  trend: {
    label: string;
    dateFrom: string;
    dateTo: string;
    models: number;
    noStock: number;
    rate?: number | null;
  }[];
}

export const noStockApi = {
  stats: (params: { period: 'WEEK' | 'MONTH'; date: string }) =>
    request<{ data: NoStockStats }>('/api/v1/inquiry/sourcing-stats/no-stock', {
      method: 'GET',
      params,
      skipErrorHandler: true,
    }).then((r) => r.data),
};

export type StatsPeriod = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR';

/** 品牌品类统计的一行（品牌、一级品类或合计） */
export interface BrandCategoryRow {
  key: string;
  name: string;
  categoryId?: number | null;
  items: number;
  priced: number;
  noStock: number;
  pending: number;
  pricedRate?: number | null;
  avgHours?: number | null;
}

export interface BrandCategoryStats {
  period: StatsPeriod;
  dateFrom: string;
  dateTo: string;
  totals: BrandCategoryRow;
  previous: BrandCategoryRow;
  brands: BrandCategoryRow[];
  categories: BrandCategoryRow[];
}

export const brandCategoryApi = {
  stats: (params: { period: StatsPeriod; date: string }) =>
    request<{ data: BrandCategoryStats }>(
      '/api/v1/inquiry/sourcing-stats/brand-category',
      { method: 'GET', params, skipErrorHandler: true },
    ).then((r) => r.data),
};
