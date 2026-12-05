/** 码值与后端 CustomerConstants、V1.2.9 迁移注释一致；0 为「未设置 / 未分级」 */
type Option = { value: number; label: string };

export const ROLE_OPTIONS: Option[] = [
  { value: 1, label: '终端用户' },
  { value: 2, label: '系统集成商' },
  { value: 3, label: '经销商' },
  { value: 4, label: '贸易商' },
  { value: 5, label: 'OEM 设备厂' },
  { value: 6, label: '维修服务商' },
  { value: 7, label: '其他' },
];

export const INDUSTRY_OPTIONS: Option[] = [
  '汽车制造',
  '电子半导体',
  '食品饮料',
  '包装印刷',
  '纺织',
  '冶金钢铁',
  '石油化工',
  '水处理',
  '电力能源',
  '矿山',
  '港口物流',
  '楼宇暖通',
  '其他',
].map((label, i) => ({ value: i + 1, label }));

export const PAYMENT_OPTIONS: Option[] = [
  'T/T 全额预付',
  'T/T 定金 + 发货前付尾款',
  'T/T 定金 + 见提单副本付尾款',
  'L/C 即期',
  'L/C 远期',
  'D/P',
  'D/A',
  'O/A 赊销',
  '其他',
].map((label, i) => ({ value: i + 1, label }));
/** 需要定金比例 / 账期的付款方式 */
export const PAYMENT_WITH_DEPOSIT = [2, 3];
export const PAYMENT_WITH_DAYS = [5, 7, 8];

export const SHIPPING_OPTIONS: Option[] = [
  '海运整柜',
  '海运拼箱',
  '空运',
  '国际快递',
  '铁路',
  '陆运',
].map((label, i) => ({ value: i + 1, label }));

export const INCOTERMS = [
  'EXW',
  'FCA',
  'FOB',
  'CFR',
  'CIF',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
];

/**
 * C 组（CFR、CIF、CPT、CIP）、D 组（DAP、DPU、DDP）术语的地点就是目的港 / 目的地，客户档案不再另填目的港；
 * E、F 组（EXW、FCA、FOB）的地点是起运地，目的港才单独填（2026-12-05 用户决定 10，UI-139 第 6 批）。
 * 报价单、PI、装箱单读的是术语地点；目的港只在客户档案、单证主体上显示和导出，不进单据。
 */
export const placeIsDestination = (incoterm?: string | null) =>
  !!incoterm && /^[CD]/.test(incoterm);

/** 客户的默认目的港：C、D 组为术语地点，其余为单独填的目的港 */
export const defaultDestination = (v: {
  incoterm?: string | null;
  incotermPlace?: string | null;
  destinationPort?: string | null;
}) =>
  (placeIsDestination(v.incoterm)
    ? v.incotermPlace
    : v.destinationPort
  )?.trim() || undefined;

export const CURRENCY_OPTIONS = [
  { value: 'USD', label: 'USD 美元' },
  { value: 'EUR', label: 'EUR 欧元' },
  { value: 'GBP', label: 'GBP 英镑' },
  { value: 'JPY', label: 'JPY 日元' },
  { value: 'RUB', label: 'RUB 俄罗斯卢布' },
  { value: 'CNY', label: 'CNY 人民币' },
];

export const PARTY_TYPES: { value: number; label: string; en: string }[] = [
  { value: 1, label: '收货人', en: 'Consignee' },
  { value: 2, label: '通知方', en: 'Notify Party' },
  { value: 3, label: '发票抬头', en: 'Bill To' },
];
export const MAX_PARTIES = 20;

export const labelOf = (options: Option[], value?: number | null) =>
  options.find((o) => o.value === value)?.label;

/** 电话 / WhatsApp：+ 数字 空格 - 括号，最多 30 位 */
export const PHONE_PATTERN = /^[+0-9 ()-]{0,30}$/;
export const CUSTOMER_CODE_PATTERN = /^[A-Za-z0-9]{1,20}$/;
/** 单据字段不允许中日韩文字（允许欧洲语言变音字母） */
export const CJK_PATTERN =
  /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/;
export const ENGLISH_ONLY_MESSAGE = '单据字段请使用英文';

export const DISABLE_CONFIRM_TEXT =
  '禁用后该客户将无法在新的询盘、报价、订单中被选择，已有单据不受影响。';
