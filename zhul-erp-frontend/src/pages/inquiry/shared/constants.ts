import type { UploadRules } from '@/components/ChunkUploadList';
import type { PillTone } from '@/components/Pill';
import { attrTone } from '@/theme/palette';

/** 询价协作的码值，与后端 InquiryConstants 一致 */

/** 标签色调：同公共 Pill（含 D75 属性色），不另维护一份 */
export type Tone = PillTone;

export const STATUS = {
  PENDING_PARSE: 1,
  PARSING: 2,
  PENDING_CONFIRM: 3,
  PARSE_FAILED: 4,
  SOURCING: 5,
  READY: 6,
  QUOTED: 7,
  WON: 8,
  LOST: 9,
  CANCELLED: 10,
} as const;

/** 能「再下一单」的询盘：确认过型号（询价中到已取消），与后端 reorderable 一致（openspec feedback-1211） */
export const reorderable = (status: number) =>
  status >= STATUS.SOURCING && status <= STATUS.CANCELLED;

export const STATUS_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '待解析', tone: 'gray' },
  2: { label: '解析中', tone: 'cyan' },
  3: { label: '待确认', tone: 'orange' },
  4: { label: '解析失败', tone: 'red' },
  5: { label: '询价中', tone: 'accent' },
  6: { label: '可报价', tone: 'green' },
  7: { label: '已报价', tone: 'violet' },
  8: { label: '已成交', tone: 'green' },
  9: { label: '未成交', tone: 'mute' },
  10: { label: '已取消', tone: 'mute' },
};

export const CUSTOMER_NEW = 1;
export const CUSTOMER_RETURNING = 2;

/** 询盘等级默认 3-B；名称取字典 inquiry_level */
export const LEVEL_DEFAULT = 3;

/** 生命周期码值中有固定含义的两个，名称与其余选项取字典 inquiry_lifecycle */
export const LIFECYCLE_DISCONTINUED = 2;
export const LIFECYCLE_UNKNOWN = 3;

export const DIFFICULTY_OPTIONS = [
  { value: 0, label: '未评估' },
  { value: 1, label: '简单' },
  { value: 2, label: '中等' },
  { value: 3, label: '困难' },
];

export const CONFIDENCE = {
  CONFIRMED: 1,
  CORRECTED: 2,
  PENDING_VERIFY: 3,
  UNRECOGNIZED: 4,
} as const;

export const PRICE_SOURCE_HISTORY = 1;
export const ITEM_PENDING = 1;
export const ITEM_PRICED = 2;
export const ITEM_NO_STOCK = 3;

export const TASK_STATUS_META: Record<number, { label: string; tone: Tone }> = {
  1: { label: '待分配', tone: 'orange' },
  2: { label: '询价中', tone: 'accent' },
  3: { label: '已回价', tone: 'green' },
  4: { label: '已取消', tone: 'mute' },
  6: { label: '待业务处理', tone: 'orange' },
};

/** 询价渠道码值：新报价默认淘宝；选供应商时从供应商主数据里选 */
export const CHANNEL_TAOBAO = 1;
export const CHANNEL_SUPPLIER = 4;

export const CHANNEL_OPTIONS = [
  { value: 1, label: '淘宝' },
  { value: 2, label: '1688' },
  { value: 3, label: '闲鱼' },
  { value: 4, label: '供应商' },
  { value: 5, label: '其他' },
];
export const channelLabel = (v?: number) =>
  CHANNEL_OPTIONS.find((o) => o.value === v)?.label ?? '—';

/**
 * 货况是报价行的属性：按码值顺序取属性色，同列不重复（D75）：全新原装蓝、99新紫、翻新洋红、二手靛、
 * 拆机件紫红、国产替代褐；待确认（7）与未填灰。原来用绿 / 橙 / 信息蓝区分好坏，二手与拆机件同橙、99新与翻新同灰
 */
export const conditionTone = (v?: number): PillTone =>
  !v || v === 7 ? 'gray' : attrTone(v - 1);

export const RETURN_REASONS = [
  { value: 1, label: '型号存疑' },
  { value: 2, label: '停产无货' },
  { value: 3, label: '超出能力' },
  { value: 9, label: '其他' },
];

export const ATTACHMENT_ACCEPT =
  '.jpg,.jpeg,.png,.xls,.xlsx,.csv,.pdf,image/jpeg,image/png,application/pdf';
/** 询盘附件：分片直传，单个不超过 500MB，每单合计不超过 2GB，不限个数（spec inquiry/inquiry-intake「询盘大附件」） */
export const ATTACHMENT_MAX_BYTES = 500 * 1024 * 1024;
export const ATTACHMENT_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;
export const ATTACHMENT_UPLOAD: UploadRules = {
  scene: 'inquiry-attachment',
  exts: ['jpg', 'png', 'xls', 'xlsx', 'csv', 'pdf'],
  typeHint: '只支持图片（JPG、JPEG、PNG）、PDF、Excel',
  maxBytes: ATTACHMENT_MAX_BYTES,
  totalBytes: ATTACHMENT_TOTAL_BYTES,
};
/** 铭牌图片仍走普通上传，单张不超过 10MB */
export const NAMEPLATE_MAX_BYTES = 10 * 1024 * 1024;

export const PATHS = {
  inquiries: '/inquiry/customer-inquiries',
  board: '/inquiry/sourcing-board',
  rules: '/inquiry/sourcing-board/rules',
  myTasks: '/inquiry/my-tasks',
  history: '/inquiry/price-history',
};

/** 货源直达：按关键词拼淘宝、1688、闲鱼的搜索地址 */
export const searchLinks = (keyword: string) => {
  const q = encodeURIComponent(keyword);
  return [
    { platform: '淘宝', url: `https://s.taobao.com/search?q=${q}` },
    {
      platform: '1688',
      url: `https://s.1688.com/selloffer/offer_search.htm?keywords=${q}`,
    },
    { platform: '闲鱼', url: `https://www.goofish.com/search?q=${q}` },
  ];
};

/** 等待 / 剩余时长的中文表述 */
export const formatMinutes = (minutes?: number | null) => {
  if (minutes == null) return '—';
  const m = Math.abs(minutes);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时${m % 60 ? ` ${m % 60} 分` : ''}`;
  return `${Math.floor(h / 24)} 天${h % 24 ? ` ${h % 24} 小时` : ''}`;
};

/** 无货的显示文字：无货 · 原因 · 说明；没有原因（改版前或 Excel 导入）显示「未填原因」 */
export const noStockText = (reasonName?: string | null, note?: string | null) =>
  ['无货', reasonName?.trim() || '未填原因', note?.trim()]
    .filter(Boolean)
    .join(' · ');
