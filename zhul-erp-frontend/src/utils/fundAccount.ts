import type { BankOption } from '@/pages/sales/service';

/** 资金账户分类（openspec fund-accounts D1） */
export const FUND_CATEGORY = { PLATFORM: 1, PERSONAL: 2, COMPANY: 3 } as const;
export const FUND_CATEGORY_NAMES: Record<number, string> = {
  1: '平台',
  2: '个人',
  3: '公司',
};

/** 默认付款场景：一个场景在每个事业部只有一个默认账户（BUS-123） */
export const PAY_SCENARIO = {
  CORP: 'CORP',
  PRIV_BANK: 'PRIV_BANK',
  PRIV_ALIPAY: 'PRIV_ALIPAY',
  PRIV_WECHAT: 'PRIV_WECHAT',
  REIMBURSE: 'REIMBURSE',
  PART_TIME: 'PART_TIME',
  FX_IN: 'FX_IN',
} as const;
export const PAY_SCENARIO_NAMES: Record<string, string> = {
  CORP: '公司对公',
  PRIV_BANK: '私对私 · 银行卡',
  PRIV_ALIPAY: '私对私 · 支付宝',
  PRIV_WECHAT: '私对私 · 微信',
  REIMBURSE: '报销',
  PART_TIME: '兼职结算',
  FX_IN: '结汇入账',
};

type Account = Pick<
  BankOption,
  | 'currencyCode'
  | 'currencies'
  | 'businessUnitIds'
  | 'businessUnitId'
  | 'category'
  | 'accountType'
  | 'payChannel'
  | 'enabled'
  | 'canReceive'
  | 'canPay'
>;

/** 账户持有的币种 */
export const currenciesOf = (a: Account) =>
  a.currencies?.length
    ? a.currencies.map((c) => c.currencyCode)
    : [a.currencyCode];

export const holds = (a: Account, currency?: string) =>
  !!currency && currenciesOf(a).includes(currency);

const unitIdsOf = (a: Account) =>
  a.businessUnitIds ?? (a.businessUnitId != null ? [a.businessUnitId] : []);

/** 适用这个事业部：没设适用事业部的账户全部适用 */
export const coversUnit = (a: Account, unitId?: number) => {
  if (unitId == null) return true;
  const ids = unitIdsOf(a);
  return ids.length === 0 || ids.includes(unitId);
};

export const isPlatform = (a: Account) =>
  a.category === FUND_CATEGORY.PLATFORM ||
  (a.category == null && a.payChannel === 4);
export const isPersonal = (a: Account) =>
  a.category === FUND_CATEGORY.PERSONAL ||
  (a.category == null && a.accountType === 2);
export const isCompany = (a: Account) => !isPlatform(a) && !isPersonal(a);

/** 能收款 / 能付款（旧数据没有这两个字段时按能用） */
export const canReceive = (a: Account) =>
  a.enabled !== false && a.canReceive !== false;
export const canPay = (a: Account) => a.enabled !== false && a.canPay !== false;

/** 收款方式 + 币种 + 事业部的默认账户 */
export const receiveDefault = <T extends BankOption>(
  list: T[],
  method: string | undefined,
  currency: string | undefined,
  unitId?: number,
) =>
  method
    ? list.find(
        (a) =>
          canReceive(a) &&
          a.receiveMethods?.includes(method) &&
          holds(a, currency) &&
          coversUnit(a, unitId),
      )
    : undefined;

/**
 * 付款场景 + 事业部的默认账户：指定了这个事业部的优先，「全部事业部」的兜底（BUS-123）；
 * 不知道事业部时（没启用事业部、公共费用、跨事业部的付款）先取全部事业部的，没有再取任一个
 */
export const payDefault = <T extends BankOption>(
  list: T[],
  scenario: string,
  unitId?: number,
) => {
  const hit = list.filter(
    (a) => canPay(a) && a.payScenarios?.includes(scenario),
  );
  return (
    (unitId != null
      ? hit.find((a) => unitIdsOf(a).includes(unitId))
      : undefined) ??
    hit.find((a) => unitIdsOf(a).length === 0) ??
    (unitId == null ? hit[0] : undefined)
  );
};

/**
 * 付供应商、费用的我方付款账户（spec finance/supplier-payment）：能付款、有付款币种或人民币；
 * 公司对公只列公司账户；私对私银行卡只列个人银行卡，支付宝、微信列同渠道的个人账户与个人银行卡；平台账户不能付供应商。
 * method：1-公司对公、3-私对私；channel：1-银行卡、2-支付宝、3-微信；
 * unitId：付款单据所属事业部，有时只列适用这个事业部的账户、带出它的默认账户（BUS-123）
 */
export const supplierPayAccounts = <T extends BankOption>(
  list: T[],
  method: number,
  channel: number,
  currency?: string,
  unitId?: number,
) => {
  const ok = list.filter(
    (a) =>
      canPay(a) &&
      coversUnit(a, unitId) &&
      (!currency || holds(a, currency) || holds(a, 'CNY')) &&
      (method === 3 ? isPersonal(a) : isCompany(a)) &&
      (method !== 3 ||
        (a.payChannel ?? 1) === channel ||
        (channel !== 1 && (a.payChannel ?? 1) === 1)),
  );
  const scenario =
    method !== 3
      ? PAY_SCENARIO.CORP
      : channel === 2
        ? PAY_SCENARIO.PRIV_ALIPAY
        : channel === 3
          ? PAY_SCENARIO.PRIV_WECHAT
          : PAY_SCENARIO.PRIV_BANK;
  return { list: ok, preferred: payDefault(ok, scenario, unitId) ?? ok[0] };
};
