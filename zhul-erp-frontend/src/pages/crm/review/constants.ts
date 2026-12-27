import dayjs from 'dayjs';

export const REVIEW_PATH = '/crm/daily-review';

/** 码值与后端 ReviewConstants 一致 */
export const MODE_JOIN = 1;
export const MODE_SEPARATE = 2;
export const STATUS_DONE = 2;

export const AI_RUNNING = 1;
export const AI_FAILED = 3;

export const STEP_COMMITMENT = 1;
export const STEP_DEAL = 3;
export const STEP_NEWCOMER = 4;
export const STEP_CHAT = 5;

export const CHAT_REVIEW = 'CHAT_REVIEW';
export const CHAT_MISSING = 'CHAT_MISSING';
/** 说明用红色的原因：已经过期、到了该给结论的时候；其余用橙色 */
export const URGENT = ['PI_OVERDUE', 'OPP_FULL'];

export const TYPE_QUOTE = 1;
export const TYPE_PAYMENT = 2;
export const TYPE_FOLLOW = 3;
export const TYPE_CHAT = 4;
export const TYPE_OTHER = 5;
export const PLAN_TYPES = [
  { value: TYPE_QUOTE, label: '报价' },
  { value: TYPE_PAYMENT, label: '催付款' },
  { value: TYPE_FOLLOW, label: '跟进客户' },
  { value: TYPE_CHAT, label: '补聊天' },
  { value: TYPE_OTHER, label: '其他' },
];
/** 没做时说明缺什么 */
export const UNDONE_TEXT: Record<number, string> = {
  [TYPE_QUOTE]: '没有发出报价单',
  [TYPE_PAYMENT]: '没有到账，也没有跟进记录',
  [TYPE_FOLLOW]: '没有跟进记录',
  [TYPE_CHAT]: '聊天没有补上',
  [TYPE_OTHER]: '没有做',
};

export const SOURCE_SYSTEM = 2;
export const EVIDENCE_CHAT = 1;
export const EVIDENCE_DOC = 2;
export const EVIDENCE_PHONE = 3;

/** 今天不联系的原因 */
export const SKIP_APPOINTED = 1;
export const SKIP_OTHER = 4;
export const SKIP_REASONS = [
  { value: SKIP_APPOINTED, label: '客户约了别的时间' },
  { value: 2, label: '客户已回绝' },
  { value: 3, label: '今天来不及' },
  { value: SKIP_OTHER, label: '其他' },
];

export const PLAN_MAX = 3;
export const TEXT_MAX = 200;
/** 每一步先显示几条 */
export const FOLD = 3;

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** 12-25 周五 */
export const dayText = (date: string) =>
  `${dayjs(date).format('MM-DD')} ${WEEK[dayjs(date).day()]}`;
/** 12-25 17:30 */
export const timeText = (at: string) => dayjs(at).format('MM-DD HH:mm');

const DOC_PATH: Record<string, string> = {
  ORDER: '/sales/orders',
  PI: '/sales/pi',
  QUOTATION: '/quotation/quotations',
  INQUIRY: '/inquiry/customer-inquiries',
};
/** 单据详情地址；到账没有详情页 */
export const docPath = (type: string, id: number) =>
  DOC_PATH[type] ? `${DOC_PATH[type]}/${id}` : undefined;
