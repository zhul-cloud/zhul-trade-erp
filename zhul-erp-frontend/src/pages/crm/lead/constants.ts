import dayjs from 'dayjs';
import type { PillTone } from '@/components/Pill';

export const LIST_PATH = '/crm/leads';

export const RECOGNIZING = 1;
export const PENDING = 2;
export const CREATED = 3;
export const NOTIFIED = 4;
export const IGNORED = 5;
/** 只用于列表筛选：待处理里归在「建议忽略」的 */
export const VIEW_SUGGEST_IGNORE = 6;

export const STATUS: Record<number, { label: string; tone: PillTone }> = {
  [RECOGNIZING]: { label: '识别中', tone: 'gray' },
  [PENDING]: { label: '待处理', tone: 'orange' },
  [CREATED]: { label: '已建单', tone: 'green' },
  [NOTIFIED]: { label: '已提醒', tone: 'green' },
  [IGNORED]: { label: '已忽略', tone: 'gray' },
};

/** 状态下拉的顺序：要处理的在前 */
export const VIEWS = [
  { value: PENDING, label: '待处理' },
  { value: RECOGNIZING, label: '识别中' },
  { value: VIEW_SUGGEST_IGNORE, label: '建议忽略' },
  { value: CREATED, label: '已建单' },
  { value: NOTIFIED, label: '已提醒' },
  { value: IGNORED, label: '已忽略' },
];

export const TYPE_REPLY = 2;
export const TYPES: Record<number, string> = {
  1: '询盘',
  2: '客户回复',
  3: '平台通知',
  4: '广告',
  5: '其他',
};
export const TYPE_INQUIRY = 1;
/** 询盘类邮件按客户再分（BUS-130）：没对上客户的是新商机，对上已有客户（含公海）的是新询盘 */
export const KIND_PENDING = 0;
export const KIND_OPPORTUNITY = 1;
export const KIND_INQUIRY = 2;
const KINDS: Record<number, string> = {
  [KIND_PENDING]: '询盘 · 待确认',
  [KIND_OPPORTUNITY]: '新商机',
  [KIND_INQUIRY]: '新询盘',
};
/** 询盘类显示新商机、新询盘；其他类型照常 */
export const typeLabel = (t: number, kind?: number | null) =>
  t === TYPE_INQUIRY && kind != null ? KINDS[kind] : (TYPES[t] ?? '未识别');
/** 类型筛选：询盘拆成新商机、新询盘两项（取值 101、102，提交时换成类型 + 询盘分类） */
export const TYPE_FILTERS = [
  { value: 100 + KIND_OPPORTUNITY, label: '新商机' },
  { value: 100 + KIND_INQUIRY, label: '新询盘' },
  ...Object.entries(TYPES)
    .filter(([v]) => Number(v) !== TYPE_INQUIRY)
    .map(([value, label]) => ({ value: Number(value), label })),
];
export const typeFilterQuery = (v?: number) =>
  v == null ? {} : v > 100 ? { inquiryKind: v - 100 } : { leadType: v };

/** 邮件内容（BUS-132）：AI 先判断客户发来的是什么 */
export const CONTENT_RFQ = 1;

export const MATCH_NONE = 0;
export const MATCH_EXISTING = 1;
export const MATCH_POOL = 2;
export const MATCH_SUSPECT = 3;
export const MATCH_NEW = 4;
export const MATCHES: Record<number, string> = {
  [MATCH_EXISTING]: '已有客户',
  [MATCH_POOL]: '公海客户',
  [MATCH_SUSPECT]: '疑似重复',
  [MATCH_NEW]: '新客户',
};

export const ACTION_ALL = 1;
export const ACTION_OPPORTUNITY = 2;
export const ACTION_INQUIRY = 3;
export const ACTION_NOTIFY = 4;
export const ACTION_IGNORE = 5;
export const ACTIONS: Record<number, string> = {
  [ACTION_ALL]: '建客户、商机和询盘',
  [ACTION_OPPORTUNITY]: '建客户和商机',
  [ACTION_INQUIRY]: '建询盘',
  [ACTION_NOTIFY]: '只提醒负责人',
  [ACTION_IGNORE]: '忽略',
};

export const IGNORE_REASONS: Record<number, string> = {
  1: '广告',
  2: '平台通知',
  3: '重复',
  4: '无效询盘',
  5: '其他',
};

/** 收取范围 */
export const SCOPE_ALL = 1;
export const SCOPE_RULES = 2;
export const SCOPES = [
  { value: SCOPE_ALL, label: '全部邮件', note: '公共邮箱：客户会直接写来' },
  {
    value: SCOPE_RULES,
    label: '只收规则里的发件人',
    note: '个人邮箱：只收平台通知和固定询盘来源，其他邮件不读取内容',
  },
];

/** 收件规则：按地址或域名 */
export const MATCH_BY_ADDRESS = 1;
export const MATCH_BY_DOMAIN = 2;
/** 收件规则的动作 */
export const RULE_FIXED_SOURCE = 1;
export const RULE_BLOCK = 2;
export const RULE_PLATFORM = 3;
export const RULE_ACTIONS: Record<number, { label: string; note: string }> = {
  [RULE_FIXED_SOURCE]: {
    label: '固定询盘来源',
    note: '一律按新询盘收，AI 只提取需求和联系方式',
  },
  [RULE_BLOCK]: { label: '不收', note: '不进线索，不读取内容' },
  [RULE_PLATFORM]: {
    label: '平台通知',
    note: '平台发来的询盘通知；平台的其他邮件不收',
  },
};

/** 译文状态 */
export const TRANSLATE_NONE = 0;
export const TRANSLATING = 1;
export const TRANSLATED = 2;
export const TRANSLATE_FAILED = 3;

/** 多久以前：一天内按分钟、小时，再早按天 */
export const ago = (t?: string) => {
  if (!t) return '';
  const minutes = dayjs().diff(dayjs(t), 'minute');
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} 小时前`;
  return `${Math.floor(minutes / 60 / 24)} 天前`;
};

/** 当天只写时间，当年写月日，跨年写全 */
export const shortTime = (t?: string) => {
  if (!t) return '';
  const d = dayjs(t);
  const now = dayjs();
  if (d.isSame(now, 'day')) return d.format('HH:mm');
  return d.format(d.isSame(now, 'year') ? 'MM-DD HH:mm' : 'YYYY-MM-DD HH:mm');
};

/** 只写日期：当年写月日，跨年写全 */
export const shortDay = (t?: string) =>
  t
    ? dayjs(t).format(dayjs(t).isSame(dayjs(), 'year') ? 'MM-DD' : 'YYYY-MM-DD')
    : '';

/** 线索的称呼：客户名，没有时取公司、联系人、发件人，都没有时写邮件标题 */
export const leadName = (l: {
  customerName?: string;
  companyName: string;
  contactName: string;
  senderName: string;
  senderAddress: string;
  subject: string;
  status: number;
  recognizeFailed: boolean;
  matchType: number;
  suggestIgnore: boolean;
}): { name: string; from: 'customer' | 'sender' | 'subject' } => {
  const customer =
    (l.matchType === MATCH_EXISTING ||
    l.matchType === MATCH_POOL ||
    l.status >= CREATED
      ? l.customerName
      : '') ||
    l.companyName ||
    l.contactName;
  if (customer) return { name: customer, from: 'customer' };
  if (l.status === RECOGNIZING)
    return { name: l.senderName || l.senderAddress, from: 'sender' };
  return { name: l.subject || l.senderAddress, from: 'subject' };
};
