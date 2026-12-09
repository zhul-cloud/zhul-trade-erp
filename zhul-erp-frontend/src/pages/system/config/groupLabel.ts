/**
 * 配置分组：一律存小写英文代码，页面统一显示为 2 个字的中文名，不带「设置」后缀。
 * 内置配置的分组 = 配置键的第一段（如 purchase.transit.default-days 属于 purchase，sys.site.name 属于 sys）。
 * 新增分组时在这里补中文名；对照表里没有的代码原样显示。
 */
const GROUP_LABELS: Record<string, string> = {
  customer: '客户',
  inquiry: '询价',
  quotation: '报价',
  document: '单据',
  sales: '销售',
  purchase: '采购',
  supply: '供应',
  product: '商品',
  finance: '财务',
  inventory: '库存',
  video: '视频',
  sys: '系统',
  basic: '基础',
  security: '安全',
  mail: '邮件',
  custom: '其他',
};

export const groupLabel = (group: string): string =>
  GROUP_LABELS[group] ?? group;

/** 新增自定义配置可选的分组代码；系统分组只放平台内置配置，不在这里出现 */
export const GROUP_OPTIONS = ['basic', 'security', 'mail', 'custom'];

/**
 * 设置页上显示在哪一节（UI-139 第 8 批，原型 R56）：只有 1–2 项的单据、商品、供应并进「基础」。
 * 只改显示，配置键和库里的 config_group 不变（内置配置的分组仍是键的第一段）。
 */
const MERGED_INTO: Record<string, string> = {
  document: 'basic',
  product: 'basic',
  supply: 'basic',
};

export const displayGroup = (group: string): string =>
  MERGED_INTO[group] ?? group;

/**
 * 设置页各节的先后：按业务流程 客户 → 询价 → 报价 → 销售 → 采购 → 财务 → 基础 → 视频，
 * 其他已有分组（库存、安全、邮件、其他）和对照表里没有的排在后面，「系统」放最后。
 */
const GROUP_ORDER = [
  'customer',
  'inquiry',
  'quotation',
  'sales',
  'purchase',
  'finance',
  'basic',
  'video',
  'inventory',
  'security',
  'mail',
  'custom',
];

/** 节的排序值：越小越靠前；对照表里没有的排在已知分组之后、「系统」之前 */
export const groupRank = (group: string): number => {
  if (group === 'sys') return GROUP_ORDER.length + 1;
  const i = GROUP_ORDER.indexOf(group);
  return i < 0 ? GROUP_ORDER.length : i;
};
