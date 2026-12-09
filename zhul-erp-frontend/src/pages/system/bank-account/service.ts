import { request } from '@umijs/max';

export { readBizError } from '@/pages/crm/opportunity/service';

/** 付款渠道：1-银行卡、2-支付宝、3-微信（后两种只能是对私账户）、4-平台（只能是对公账户，BUS-115） */
export const PAY_CHANNEL = {
  BANK: 1,
  ALIPAY: 2,
  WECHAT: 3,
  PLATFORM: 4,
} as const;
export const PAY_CHANNEL_NAMES: Record<number, string> = {
  1: '银行卡',
  2: '支付宝',
  3: '微信',
  4: '平台',
};

export interface BankAccount {
  id: number;
  /** 分类：1-平台、2-个人、3-公司 */
  category: number;
  /** 平台账户的名称（如「阿里巴巴」），其他账户的简称 */
  alias?: string;
  /** 显示名 */
  label: string;
  canReceive: boolean;
  canPay: boolean;
  purposeNote?: string;
  currencies: { currencyCode: string; openingBalance?: number }[];
  /** 适用事业部，空为全部 */
  businessUnitIds: number[];
  /** 默认收款方式（付款方式编码） */
  receiveMethods: string[];
  /** 默认付款场景 */
  payScenarios: string[];
  accountType: number;
  /** 付款渠道：1-银行卡、2-支付宝、3-微信、4-平台 */
  payChannel?: number;
  /** 收款平台：平台账户的线上付款方式编码（如 ALIBABA_TA） */
  platformMethod?: string;
  currencyCode: string;
  bankName: string;
  accountName: string;
  accountNoMasked: string;
  swiftCode?: string;
  country?: string;
  bankAddress?: string;
  bankCode?: string;
  branchCode?: string;
  remark?: string;
  enabled: boolean;
  updateTime?: string;
  updateBy?: string;
}

export interface SaveBankAccount {
  category: number;
  alias?: string;
  canReceive: boolean;
  canPay: boolean;
  purposeNote?: string;
  currencyCodes: string[];
  businessUnitIds?: number[];
  receiveMethods?: string[];
  payScenarios?: string[];
  payChannel?: number;
  platformMethod?: string;
  bankName?: string;
  accountName?: string;
  accountNo?: string;
  swiftCode?: string;
  country?: string;
  bankAddress?: string;
  bankCode?: string;
  branchCode?: string;
  remark?: string;
}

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

const API = '/api/v1/system/bank-accounts';

export const bankAccountApi = {
  list: () => get<BankAccount[]>(API),
  /** 编辑时取完整账号 */
  get: (id: number) => get<BankAccount & { accountNo: string }>(`${API}/${id}`),
  create: (body: SaveBankAccount) => send<BankAccount>('POST', API, body),
  update: (id: number, body: SaveBankAccount) =>
    send<BankAccount>('PUT', `${API}/${id}`, body),
  setEnabled: (id: number, enabled: boolean) =>
    send<void>('PUT', `${API}/${id}/enabled`, undefined, { enabled }),
  /** 只能删除没被单据、流水、期初用过的账户；用过的后端报错，提示停用（BUS-122） */
  remove: (id: number) => send<void>('DELETE', `${API}/${id}`),
};
