import { request } from '@umijs/max';

/** 业务凭证（openspec inventory-vouchers、finance-vouchers-cash，spec finance/business-voucher） */

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export const CATEGORIES = [
  // 类别是属性：属性色，同列不重复（D75；原 accent、violet 都是信息蓝，撞色）
  { value: 1, label: '采购入库', tone: 'blue' },
  { value: 2, label: '销售成本结转', tone: 'purple' },
  { value: 3, label: '其他出库', tone: 'magenta' },
  { value: 4, label: '成本调整', tone: 'indigo' },
  { value: 5, label: '收款', tone: 'plum' },
  { value: 6, label: '付款', tone: 'brown' },
  { value: 7, label: '结汇', tone: 'olive' },
  { value: 8, label: '客户退款', tone: 'teal' },
] as const;

/** 收付款类（5–8）：等会计确认 T+ 导入格式后再开放导出 */
export const isCashCategory = (category: number) => category >= 5;

/** 收付款类（5–8）的来源单据详情页 */
export const CASH_DOC_PATH: Record<string, (id: number) => string> = {
  SK: (id) => `/finance/receipts/${id}`,
  PY: (id) => `/finance/payments/${id}`,
  JH: (id) => `/finance/fx-settlements/${id}`,
  TK: (id) => `/finance/refunds/${id}`,
};

export const voucherPath = (month: string) => `/finance/vouchers/${month}`;

export interface VoucherMonth {
  month: string;
  /** false：上线前结账、还没有凭证（预览行也为 false） */
  generated: boolean;
  /** 未结账月份的预览行：张数、借方合计、问题数实时计算，没有核对与导出 */
  preview?: boolean;
  /** 预览行：结账前要处理的问题数 */
  issueCount?: number;
  /** 预览行：实时计算失败的原因 */
  previewError?: string;
  voucherCount?: number;
  debitTotal?: number;
  currencyCode: string;
  /** 核对差额，0 为相符 */
  reconDiff?: number;
  /** false：上线前结账、还没有收付款凭证 */
  cashGenerated?: boolean;
  /** 收付款核对差额绝对值合计，0 为相符 */
  cashReconDiff?: number;
  /** 已导出过的凭证张数：0 未导出，小于能导出的张数为部分导出 */
  exportedVoucherCount?: number;
  /** 能导出的凭证张数（收付款凭证暂不导出） */
  exportableVoucherCount?: number;
  exportCount?: number;
  exportedByName?: string;
  exportedAt?: string;
}

export interface VoucherEntry {
  itemKey: string;
  itemName: string;
  accountCode: string;
  accountName: string;
  partnerType?: number;
  partnerId?: number;
  partnerName?: string;
  /** 公司账户一侧为账户币种，其余为人民币 */
  currencyCode?: string;
  origAmount?: number;
  exchangeRate?: number;
  debit?: number;
  credit?: number;
}

export interface Voucher {
  id: number;
  voucherDate: string;
  category: number;
  categoryName: string;
  sourceDocType: string;
  sourceDocId: number;
  sourceDocNo: string;
  bizType: string;
  summary: string;
  /** 摘要拆开：动作、单号、往来单位 */
  action: string;
  partnerText: string;
  debitTotal: number;
  exportedAt?: string;
  entries: VoucherEntry[];
}

export interface CashReconRow {
  category: number;
  categoryName: string;
  voucherAmount: number;
  noVoucherAmount: number;
  docAmount: number;
  diff: number;
}

export interface NoVoucherDoc {
  category: number;
  categoryName: string;
  docType: string;
  docId: number;
  docNo: string;
  date: string;
  reason: string;
  voided: boolean;
  /** 结账前要处理：缺少公司账户、没作废（历史迁移不算） */
  issue?: boolean;
  currencyCode: string;
  origAmount: number;
  amountCny: number;
}

export interface MissingAccount {
  bankAccountId: number;
  label: string;
  voucherCount: number;
}

export interface VoucherMonthDetail {
  month: string;
  currencyCode: string;
  generated: boolean;
  /** 未结账月份的预览：按当前单据实时计算，不存库、不能导出 */
  preview?: boolean;
  previewAt?: string;
  /** 预览：结账前要处理的问题数 */
  issueCount?: number;
  /** 预览：该月待确认的汇兑差异单张数，有时不能结账 */
  pendingFxDifferences?: number;
  generatedByName?: string;
  generatedAt?: string;
  cashGenerated?: boolean;
  cashGeneratedAt?: string;
  exportedVoucherCount?: number;
  exportableVoucherCount?: number;
  exportCount?: number;
  exportedByName?: string;
  exportedAt?: string;
  /** 期初 + 凭证里库存商品净额 + 不生成凭证的变动 = 期末 */
  recon: {
    openingAmount: number;
    stockNetAmount: number;
    noVoucherAmount: number;
    closingAmount: number;
    diff: number;
    noVoucherItems: { bizType: string; name: string; amount: number }[];
  };
  /** 收付款核对：每类 单据合计 = 凭证 + 不生成凭证；上线前结账且没补生成时为空 */
  cashRecon?: {
    rows: CashReconRow[];
    noVoucherDocs: NoVoucherDoc[];
    diff: number;
  };
  categoryCounts: Record<string, number>;
  debitTotal: number;
  missingItems: string[];
  /** 缺科目的业务项用到的凭证张数（键为业务项名称） */
  missingItemVoucherCounts?: Record<string, number>;
  missingAccounts?: MissingAccount[];
  periodCogsAmount: number;
  returnInAmount: number;
  vouchers: Voucher[];
}

export interface VoucherAccount {
  itemKey: string;
  group: string;
  itemName: string;
  accountCode: string;
  accountName: string;
}

export interface VoucherCustomer {
  customerId: number;
  customerName: string;
  customerCode: string;
  partnerCode: string;
}

export interface VoucherBankAccount {
  bankAccountId: number;
  label: string;
  bankName: string;
  accountName: string;
  /** 1 对公、2 对私 */
  accountType: number;
  /** 1 银行卡、2 支付宝、3 微信、4 平台 */
  payChannel: number;
  currencyCode: string;
  accountNoMasked: string;
  accountCode: string;
  accountTitle: string;
}

export interface VoucherSupplier {
  supplierId: number;
  supplierName: string;
  supplierCode: string;
  partnerCode: string;
}

/** 带业务错误码的错误，readBizError 能读出 errorCode 与 detail */
class BizError extends Error {
  info: { data: { errorCode?: string; detail?: Record<string, unknown> } };
  constructor(
    message: string,
    errorCode?: string,
    detail?: Record<string, unknown>,
  ) {
    super(message);
    this.info = { data: { errorCode, detail } };
  }
}

const V = '/api/v1/finance/vouchers';

/** 导出 T+ 凭证表；接口返回 JSON 时是业务错误（VOUCHER_EXPORT_CONFIRM、VOUCHER_ACCOUNT_MISSING） */
const exportMonth = async (month: string, confirmed: boolean) => {
  const res = (await request<Blob>(`${V}/months/${month}/export`, {
    method: 'POST',
    params: { confirmed },
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  })) as unknown as {
    data: Blob;
    headers: Record<string, string | undefined>;
  };
  if (res.data.type.includes('json')) {
    const r = JSON.parse(await res.data.text()) as {
      message?: string;
      data?: { errorCode?: string; detail?: Record<string, unknown> };
    };
    throw new BizError(
      r.message || '导出失败，请稍后重试',
      r.data?.errorCode,
      r.data?.detail,
    );
  }
  const disposition = res.headers?.['content-disposition'] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const href = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = match ? decodeURIComponent(match[1]) : `业务凭证-${month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);
};

export const voucherApi = {
  months: () => get<VoucherMonth[]>(`${V}/months`),
  detail: (month: string) => get<VoucherMonthDetail>(`${V}/months/${month}`),
  generate: (month: string) =>
    send<VoucherMonthDetail>('POST', `${V}/months/${month}/generate`),
  generateCash: (month: string) =>
    send<VoucherMonthDetail>('POST', `${V}/months/${month}/generate-cash`),
  export: exportMonth,
  accounts: () => get<VoucherAccount[]>(`${V}/accounts`),
  saveAccounts: (
    items: Pick<VoucherAccount, 'itemKey' | 'accountCode' | 'accountName'>[],
  ) => send<VoucherAccount[]>('PUT', `${V}/accounts`, { items }),
  bankAccounts: () => get<VoucherBankAccount[]>(`${V}/bank-accounts`),
  saveBankAccounts: (
    items: Pick<
      VoucherBankAccount,
      'bankAccountId' | 'accountCode' | 'accountTitle'
    >[],
  ) => send<VoucherBankAccount[]>('PUT', `${V}/bank-accounts`, { items }),
  customers: (keyword?: string) =>
    get<VoucherCustomer[]>(`${V}/customers`, { keyword }),
  saveCustomer: (customerId: number, partnerCode: string) =>
    send<VoucherCustomer>('PUT', `${V}/customers/${customerId}`, {
      partnerCode,
    }),
  suppliers: (keyword?: string) =>
    get<VoucherSupplier[]>(`${V}/suppliers`, { keyword }),
  saveSupplier: (supplierId: number, partnerCode: string) =>
    send<VoucherSupplier>('PUT', `${V}/suppliers/${supplierId}`, {
      partnerCode,
    }),
};
