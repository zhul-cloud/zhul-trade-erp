import { hasKeyword } from '@/components/HighlightText';
import { isSystemWriter } from '@/components/UserName';
import { APPEARANCE_IMAGE_KEYS } from '@/utils/appearance';
import { formatGradeValue } from './gradeConfig';
import { displayGroup, groupLabel, groupRank } from './groupLabel';
import type { ConfigItem } from './service';

/**
 * 系统配置分组设置页的取数与显示规则（UI-139 第 8 批，原型 R56），页面只管排版。
 */

/** 一节：分组的中文名（也是目录项），组内按接口给的顺序（迁移写入的先后） */
export interface ConfigSection {
  title: string;
  items: ConfigItem[];
}

/** 按显示分组成节（单据、商品、供应并进「基础」），节按业务流程排 */
export const groupConfigs = (list: ConfigItem[]): ConfigSection[] => {
  const byGroup = new Map<string, ConfigItem[]>();
  for (const c of list) {
    const g = displayGroup(c.configGroup);
    const items = byGroup.get(g);
    if (items) items.push(c);
    else byGroup.set(g, [c]);
  }
  return Array.from(byGroup.entries())
    .sort((a, b) => groupRank(a[0]) - groupRank(b[0]))
    .map(([g, items]) => ({ title: groupLabel(g), items }));
};

/**
 * 页内搜索：名称、说明里有关键词的（不区分大小写）；配置键平时收在帮助图标里，键里有也算命中，
 * 这时在说明下面写出配置键并高亮，不让人看不出为什么命中。
 */
export const keyOnlyHit = (c: ConfigItem, keyword: string): boolean =>
  hasKeyword(c.configKey, keyword) &&
  !hasKeyword(c.configName, keyword) &&
  !hasKeyword(c.remark, keyword);

export const filterConfigs = (
  list: ConfigItem[],
  keyword: string,
): ConfigItem[] =>
  keyword.trim()
    ? list.filter(
        (c) =>
          hasKeyword(c.configName, keyword) ||
          hasKeyword(c.remark, keyword) ||
          hasKeyword(c.configKey, keyword),
      )
    : list;

/**
 * 有人改过：更新人不是系统写入的。迁移初始化写入的更新人都是 sys（迁移脚本和表的默认值），
 * 迁移里后来的 UPDATE 只改 update_time、不改 update_by；没有登录上下文的任务写 system / anonymousUser。
 * 公司第一次修改平台的内置配置时另存一份本公司的副本，创建人、更新人都是修改的人。
 */
export const userModified = (c: ConfigItem): boolean =>
  !isSystemWriter(c.updateBy);

/** 说明里写了要重启才生效的（「无需重启」「不用重启」不算） */
export const needsRestart = (remark?: string): boolean =>
  !!remark && remark.includes('重启') && !/(无需|不用|不需要)重启/.test(remark);

/** 外观里的图片（Logo、登录页背景）：显示缩略图，入口叫「更换」 */
export const isImageConfig = (c: ConfigItem): boolean =>
  c.configType === 'URL' && APPEARANCE_IMAGE_KEYS.includes(c.configKey);

/** 整数的单位：取自名称末尾的括号（「询价任务超时（小时）」）或「小时数」「天数」「次数」结尾（「供应证据有效天数」） */
export const valueUnit = (c: ConfigItem): string | undefined => {
  if (c.configType !== 'INTEGER' && !isLimitKey(c.configKey)) return undefined;
  return (
    c.configName.match(/（(小时|天|分钟|元|%)）$/)?.[1] ??
    c.configName.match(/(小时|天|次)数$/)?.[1]
  );
};

/** 确认上限类设置（openspec fx-difference-confirm）：大于 0、最多两位小数，后端同样校验 */
const LIMIT_KEYS = [
  'finance.fx.deviation-limit',
  'inventory.cost-adjust.amount-limit',
  'inventory.cost-adjust.percent-limit',
];

export const isLimitKey = (key: string): boolean => LIMIT_KEYS.includes(key);

/** 上限不合法时返回提示，合法为 undefined */
export const checkLimit = (value: string): string | undefined =>
  /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0
    ? undefined
    : '请填大于 0 的数，最多两位小数';

/** 改值的方式：是非类直接拨开关；JSON、图片地址开弹窗；其余点「修改」在小浮层里改 */
export type EditKind = 'switch' | 'dialog' | 'popover';

export const editKind = (c: ConfigItem): EditKind =>
  c.configType === 'BOOLEAN'
    ? 'switch'
    : c.configType === 'JSON' || c.configType === 'URL'
      ? 'dialog'
      : 'popover';

/**
 * 右侧显示的值（开关、图片另画）：加密项只写「已设置」；空值为 undefined，页面写次要色「未设置」；
 * 经营等级按段写成读得懂的一行；整数带上名称里的单位。
 */
export const displayValue = (c: ConfigItem): string | undefined => {
  const v = c.configValue;
  if (v == null || v === '') return undefined;
  if (c.isEncrypted === 1) return '已设置';
  const grade = formatGradeValue(c.configKey, v);
  if (grade) return grade;
  const unit = valueUnit(c);
  if (!unit) return v;
  return unit === '%' ? `${v}%` : `${v} ${unit}`;
};
