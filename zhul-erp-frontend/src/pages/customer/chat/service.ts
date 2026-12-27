import { request } from '@umijs/max';
import dayjs from 'dayjs';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 码值（与后端 ChatConstants 一致）

export const CHANNEL_WHATSAPP = 1;
export const CHANNELS = [
  { value: 1, label: 'WhatsApp' },
  { value: 2, label: '阿里巴巴国际站' },
  { value: 3, label: '中国制造网' },
  { value: 4, label: '其他' },
];
export const channelName = (v: number) =>
  CHANNELS.find((c) => c.value === v)?.label ?? '其他';

export const METHOD_IMAGE = 1;
export const METHOD_FILE = 2;

export const CHAT_STATUS = {
  RECOGNIZING: 1,
  REVIEW: 2,
  SAVED: 3,
  FAILED: 4,
  ABANDONED: 5,
  REVOKED: 6,
} as const;

export const FROM_UNKNOWN = 0;
export const FROM_CUSTOMER = 1;
export const FROM_US = 2;

export const TYPE_TEXT = 1;
export const TYPE_NAMES: Record<number, string> = {
  2: '图片',
  3: '文件',
  4: '语音',
  5: '其他',
};

export const IMAGES_MAX = 20;
export const IMAGE_MB = 10;
export const FILE_MB = 50;

export const PERM_CHAT = 'crm:followup:record';

// ---------------------------------------------------------------- 类型

export interface ChatLine {
  seq: number;
  /** 第几张截图，从 1 开始；导出文件没有 */
  image?: number;
  direction: number;
  date?: string;
  time?: string;
  type: number;
  content?: string;
  quote?: string;
  unclear?: boolean;
  truncated?: boolean;
  /** 日期待选的分组 */
  group?: number;
  maybeDuplicate?: boolean;
}

export interface DateGroup {
  id: number;
  /** TOP 截图开头看不到日期、CROSS 时间倒退可能跨天、GAP 和上一张接不上 */
  reason: 'TOP' | 'CROSS' | 'GAP';
  count: number;
  prevTime?: string;
  time?: string;
  hint?: string;
}

export interface ChatReview {
  contactName?: string;
  contactPhone?: string;
  mineName?: string;
  contactMatched: boolean;
  messages: ChatLine[];
  groups: DateGroup[];
  skippedCount: number;
}

export interface ChatUpload {
  id: number;
  customerId: number;
  customerName?: string;
  channel: number;
  method: number;
  status: number;
  shotDate?: string;
  fileName?: string;
  fileIds: number[];
  failCode?: 'AI_UNAVAILABLE' | 'NOT_CHAT' | 'FAILED';
  failReason?: string;
  failImages?: number[];
  messageCount?: number;
  editedCount?: number;
  deletedCount?: number;
  dateFrom?: string;
  dateTo?: string;
  uploaderName?: string;
  mine?: boolean;
  createTime: string;
  savedAt?: string;
  revokedAt?: string;
  review?: ChatReview;
}

export interface ChatFile {
  fileId: number;
  fileName: string;
  channel: number;
  count: number;
  dateFrom?: string;
  dateTo?: string;
  needMine: boolean;
  mineName?: string;
  names: { name: string; count: number }[];
  mineCount: number;
  unknownCount: number;
  orderExample?: string;
}

export interface ChatEdit {
  seq: number;
  direction: number;
  date?: string;
  time?: string;
  content?: string;
}

export interface ChatSaveResult {
  uploadId: number;
  customerId: number;
  channel: number;
  allDuplicate: boolean;
  savedCount: number;
  skippedCount: number;
  dateFrom?: string;
  dateTo?: string;
  transcript?: string;
  /** 打开了「今天重点」：保存后看点评和回复，不直接记跟进 */
  coach?: boolean;
}

/** 点评的状态 */
export const COACH = { RUNNING: 1, DONE: 2, FAILED: 3 } as const;

export interface CoachPoint {
  name: string;
  text: string;
  /** 可以照用的英文改法 */
  better?: string;
  quotes: { mine: boolean; at: string; text: string }[];
}

/** 聊完的结果页（spec crm/sales-day） */
export interface ChatCoach {
  uploadId: number;
  customerId: number;
  customerName: string;
  channel: number;
  savedCount: number;
  lastMineDate?: string;
  status: number;
  /** 点评只给负责人时为 false，good、fix 不返回 */
  visible: boolean;
  good?: CoachPoint;
  fix?: CoachPoint;
  reply?: string;
  replyCn?: string;
  /** 跟进整理的任务，0 为没有提交成功 */
  extractTaskId: number;
  confirmed: boolean;
  objection?: string;
  verdict?: 'RIGHT' | 'WRONG';
  transcript?: string;
}

export interface ChatMessage {
  id: number;
  uploadId: number;
  direction: number;
  date: string;
  time?: string;
  type: number;
  content?: string;
  quote?: string;
  truncated?: boolean;
  edited?: boolean;
  original?: Pick<ChatEdit, 'direction' | 'date' | 'time' | 'content'>;
  attachmentId?: number;
}

export interface ChatRecords {
  total: number;
  channelCounts: Record<string, number>;
  messages: ChatMessage[];
  uploads: ChatUpload[];
  /** 已撤销的，以及自己还没核对完的 */
  others: ChatUpload[];
}

export interface ChatGap {
  customerId: number;
  customerName: string;
  ownerId?: number;
  ownerName?: string;
  count: number;
  lastAt: string;
  lastText?: string;
}

// ---------------------------------------------------------------- 接口

const BASE = '/api/v1/chat-uploads';
type Resp<T> = { data: T };
/** 失败由页面就地说明，不用全局提示 */
const quiet = { skipErrorHandler: true };

const get = <T>(url: string, params?: object) =>
  request<Resp<T>>(url, { params, ...quiet }).then((r) => r.data);
const post = <T>(url: string, data?: object, params?: object) =>
  request<Resp<T>>(url, { method: 'POST', data, params, ...quiet }).then(
    (r) => r.data,
  );
const form = (file: File) => {
  const data = new FormData();
  data.append('file', file);
  return data;
};

export const chatApi = {
  uploadImage: (file: File) =>
    request<Resp<{ id: number }>>('/api/v1/attachments', {
      method: 'POST',
      params: { ownerType: 'CHAT_UPLOAD' },
      data: form(file),
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data.id),
  create: (data: {
    customerId: number;
    channel: number;
    imageIds: number[];
    shotDate: string;
    idempotencyKey: string;
  }) => post<ChatUpload>(BASE, data),
  readFile: (file: File) =>
    request<Resp<ChatFile>>(`${BASE}/files`, {
      method: 'POST',
      data: form(file),
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data),
  importFile: (data: {
    customerId: number;
    fileId: number;
    /** 空字符串表示都是客户说的 */
    mineName?: string;
    /** 1-日在前、2-月在前 */
    dateOrder?: number;
    idempotencyKey: string;
  }) => post<ChatUpload>(`${BASE}/imports`, data),
  detail: (id: number) => get<ChatUpload>(`${BASE}/${id}`),
  retry: (id: number, dropImages?: number[]) =>
    post<ChatUpload>(`${BASE}/${id}/retry`, undefined, {
      dropImages: dropImages?.length ? dropImages.join(',') : undefined,
    }),
  changeCustomer: (id: number, customerId: number) =>
    post<ChatUpload>(`${BASE}/${id}/customer`, undefined, { customerId }),
  abandon: (id: number) => post<void>(`${BASE}/${id}/abandon`),
  save: (
    id: number,
    data: { edits: ChatEdit[]; deleted: number[]; contactConfirmed: boolean },
  ) => post<ChatSaveResult>(`${BASE}/${id}/save`, data),
  revoke: (id: number) => post<void>(`${BASE}/${id}/revoke`),
  coach: (id: number) => get<ChatCoach>(`${BASE}/${id}/coach`),
  retryCoach: (id: number) => post<ChatCoach>(`${BASE}/${id}/coach/retry`),
  objectCoach: (id: number, note: string) =>
    request<Resp<unknown>>(`${BASE}/${id}/coach/objection`, {
      method: 'PUT',
      data: { note },
      ...quiet,
    }),
  records: (
    customerId: number,
    params: { channel?: number; offset?: number; uploadId?: number },
  ) => get<ChatRecords>(`${BASE}/customers/${customerId}`, params),
  myGaps: () => get<ChatGap[]>(`${BASE}/gaps/mine`),
  teamGaps: (deptId?: number) =>
    get<ChatGap[]>(`${BASE}/gaps/team`, { deptId }),
};

// ---------------------------------------------------------------- 日期

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 「12-13 周日」，不是今年的带年份 */
export const dayText = (d: string) => {
  const x = dayjs(d);
  return `${x.format(x.isSame(dayjs(), 'year') ? 'MM-DD' : 'YYYY-MM-DD')} ${WEEK[x.day()]}`;
};

const shortDay = (d: string) => {
  const x = dayjs(d);
  return x.format(x.isSame(dayjs(), 'year') ? 'MM-DD' : 'YYYY-MM-DD');
};

/** 「12-11 至 12-13」，同一天只写一次 */
export const rangeText = (from?: string, to?: string) => {
  if (!from) return '';
  return !to || from === to
    ? shortDay(from)
    : `${shortDay(from)} 至 ${shortDay(to)}`;
};

/** 上传时间「12-21 10:20」 */
export const stamp = (t?: string) => (t ? dayjs(t).format('MM-DD HH:mm') : '');

/** 保存聊天后带去「记一次跟进」的方式：WhatsApp 照旧，平台聊天记为「其他」 */
export const followupChannel = (channel: number) =>
  channel === CHANNEL_WHATSAPP ? 1 : 4;

/** 客户详情里这次上传的聊天 */
export const chatPath = (customerId: number, uploadId?: number) =>
  `/customer/list/${customerId}${uploadId ? `?chat=${uploadId}` : ''}`;

/**
 * 一组日期待选消息的两个常用日期：跨天从前一组次日起；接不上从前一组当天起；
 * 开头用截图顶部悬浮的日期（不一定准，所以给前一天和当天）。不晚于截图日期，也不晚于后面已知的日期。
 */
export const dateOptions = (
  g: Pick<DateGroup, 'reason' | 'hint'>,
  prev: string | undefined,
  next: string | undefined,
  shotDate: string | undefined,
): string[] => {
  const last = shotDate ?? dayjs().format('YYYY-MM-DD');
  const from = prev
    ? dayjs(prev).add(g.reason === 'CROSS' ? 1 : 0, 'day')
    : dayjs(g.hint ?? last).subtract(
        g.reason === 'CROSS' && g.hint ? 0 : 1,
        'day',
      );
  return [from, from.add(1, 'day')]
    .map((d) => d.format('YYYY-MM-DD'))
    .filter((d) => d <= last && (!next || d <= next));
};

export const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
