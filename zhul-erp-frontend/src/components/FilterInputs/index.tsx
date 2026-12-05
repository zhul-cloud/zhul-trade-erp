import type { InputProps } from 'antd';
import { Input, Select } from 'antd';
import { Search } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { type BrandOption, brandApi } from '@/pages/product/service';
import { formatNumber } from '@/utils/format';

/**
 * 搜索条件区的常用输入（UI-139 C12，规范「列表页统一规范 · 搜索条件区」）。都放在 FilterField 里用：
 * - KeywordInput：关键词，放大镜前缀，提示只写最常用的两三项，完整搜索范围写在 FilterField 的 help（框内右侧的帮助图标）；
 * - StatusSelect：状态下拉，第一项固定「全部」（不带数量），其余「名称 · 数量」，选了就查；
 * - BrandSelect：品牌档案里选，可按别名搜，不再手打品牌名；
 * - ProvinceSelect：34 个省级行政区，可带「默认（不分省份）」。
 * 后三个带 filterPrefix 标记，FilterField 会把名称放进框内作前缀，和其他下拉一样。
 */

/** 关键词框：自带放大镜和清空；FilterField 识别 filterKeyword 标记，不再放名称，help 放进框内右侧 */
export const KeywordInput: React.FC<InputProps> = (props) => (
  <Input
    allowClear
    aria-label="关键词"
    prefix={<Search size={16} aria-hidden />}
    {...props}
  />
);
Object.assign(KeywordInput, { filterKeyword: true });

/** 「全部」在下拉里的取值：不和任何状态值冲突 */
const ALL = '__all__';

export interface StatusOption<T> {
  value: T;
  label: string;
  /** 数量：大于 0 时写成「待打包 · 2」，为 0 或没有时只写名称 */
  count?: number;
  /** 分组名：状态多、分两段时（商机阶段「进行中 / 已结束」）写，同名的排在一组，组名不能选 */
  group?: string;
}

/** 状态选项的显示文字：「待打包 · 2」，0 或没有数量时只写名称（规范「状态一律放在搜索条件区的下拉里」） */
export const statusLabel = (label: string, count?: number) =>
  count ? `${label} · ${formatNumber(count)}` : label;

/** 按 group 收成下拉的分组，组的先后按第一次出现的位置；没写 group 的照原位置放在组外 */
const groupOptions = <T,>(options: StatusOption<T>[]) => {
  const toOption = (o: StatusOption<T>) => ({
    value: o.value,
    label: statusLabel(o.label, o.count),
  });
  const out: (
    | ReturnType<typeof toOption>
    | { label: string; title: string; options: ReturnType<typeof toOption>[] }
  )[] = [];
  const groups = new Map<string, ReturnType<typeof toOption>[]>();
  for (const o of options) {
    if (!o.group) {
      out.push(toOption(o));
      continue;
    }
    let list = groups.get(o.group);
    if (!list) {
      list = [];
      groups.set(o.group, list);
      out.push({ label: o.group, title: o.group, options: list });
    }
    list.push(toOption(o));
  }
  return out;
};

/**
 * 列表接口随分页结果返回的各状态条数（后端 PageResult.statusCounts：状态值 → 条数，没有的状态不返回）。
 * 按除状态外的同一组条件计，选了某个状态时其他状态的数量不变；给 StatusSelect 的 count 用（UI-139 第 7 批）
 */
export type StatusCounts = Record<string | number, number>;

/**
 * 状态下拉：第一项是「全部」（value 为 undefined），不用点清空按钮才能看全部；默认视图是某个状态（如待入库）时也一样。
 * 选项按业务先后排（草稿 → 已发送 → 部分成交 → 已成交 …），不按枚举值排；状态多、分两段时写 group 分组（商机阶段「进行中 / 已结束」）。
 * 数量取列表接口返回的 statusCounts（按除状态外的同一组条件计），写在各选项的 count。
 * 状态切换即查：放在写了 instant 的 FilterCard 里自动查（用户决定 5）；放在 Form.Item 里时 value、onChange 由表单给。
 */
export const StatusSelect = <T extends string | number>({
  value,
  onChange,
  options,
  allLabel = '全部',
  prefix,
  style,
  'aria-label': ariaLabel = '状态',
}: {
  value?: T;
  onChange?: (value: T | undefined) => void;
  options: StatusOption<T>[];
  /** 「全部」的写法，一般不用改 */
  allLabel?: string;
  /** FilterField 放进来的名称前缀 */
  prefix?: React.ReactNode;
  style?: React.CSSProperties;
  'aria-label'?: string;
}) => (
  <Select<T | typeof ALL>
    value={value ?? ALL}
    onChange={(v) => onChange?.(v === ALL ? undefined : (v as T))}
    prefix={prefix}
    style={{ width: '100%', ...style }}
    aria-label={ariaLabel}
    options={[{ value: ALL, label: allLabel }, ...groupOptions(options)]}
  />
);
Object.assign(StatusSelect, { filterPrefix: true });

/** 品牌选项全站只取一次（品牌档案不常变），各页共用 */
let brandCache: Promise<BrandOption[]> | undefined;
const loadBrands = () => {
  brandCache ??= brandApi.options().catch((e) => {
    brandCache = undefined;
    throw e;
  });
  return brandCache;
};

/** 测试用：清掉缓存的品牌选项 */
export const resetBrandCache = () => {
  brandCache = undefined;
};

/**
 * 品牌选择器：从品牌档案里选，按名称和别名搜。by="id" 时值是品牌 id；by="name" 时值是品牌名
 * （接口按品牌名文字筛选的页面用，如砍价统计）。清空表示全部。
 */
export const BrandSelect: React.FC<{
  value?: number | string;
  onChange: (value: number | string | undefined) => void;
  by?: 'id' | 'name';
  placeholder?: string;
  prefix?: React.ReactNode;
  style?: React.CSSProperties;
  'aria-label'?: string;
}> = ({
  value,
  onChange,
  by = 'id',
  placeholder = '全部',
  prefix,
  style,
  'aria-label': ariaLabel = '品牌',
}) => {
  const [brands, setBrands] = useState<BrandOption[]>([]);
  useEffect(() => {
    let live = true;
    loadBrands()
      .then((b) => live && setBrands(b))
      .catch(() => live && setBrands([]));
    return () => {
      live = false;
    };
  }, []);
  return (
    <Select
      allowClear
      value={value}
      onChange={(v) => onChange(v ?? undefined)}
      prefix={prefix}
      placeholder={placeholder}
      aria-label={ariaLabel}
      style={{ width: '100%', ...style }}
      showSearch={{
        filterOption: (input, option) =>
          !!option &&
          [option.label, ...(option.aliases ?? [])].some((t) =>
            String(t).toLowerCase().includes(input.trim().toLowerCase()),
          ),
      }}
      options={brands.map((b) => ({
        value: by === 'id' ? b.id : b.brandName,
        label: b.brandName,
        aliases: b.aliases ?? [],
      }))}
    />
  );
};
Object.assign(BrandSelect, { filterPrefix: true });

/** 34 个省级行政区，简称（后端存简称：「广东省」存成「广东」） */
export const PROVINCES = [
  '北京',
  '天津',
  '上海',
  '重庆',
  '河北',
  '山西',
  '辽宁',
  '吉林',
  '黑龙江',
  '江苏',
  '浙江',
  '安徽',
  '福建',
  '江西',
  '山东',
  '河南',
  '湖北',
  '湖南',
  '广东',
  '海南',
  '四川',
  '贵州',
  '云南',
  '陕西',
  '甘肃',
  '青海',
  '台湾',
  '内蒙古',
  '广西',
  '西藏',
  '宁夏',
  '新疆',
  '香港',
  '澳门',
] as const;

/** ProvinceSelect 里「默认（不分省份）」的取值 */
export const DEFAULT_PROVINCE = '__default__';

/**
 * 省份选择器：可搜索；withDefault 时第一项是「默认（不分省份）」，值为 DEFAULT_PROVINCE。
 * 已有数据里不在清单上的写法（历史自由文本）照原样显示。
 */
export const ProvinceSelect: React.FC<{
  value?: string;
  onChange: (value: string | undefined) => void;
  withDefault?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  prefix?: React.ReactNode;
  status?: 'error' | 'warning';
  style?: React.CSSProperties;
  'aria-label'?: string;
}> = ({
  value,
  onChange,
  withDefault,
  placeholder = '全部',
  allowClear = true,
  prefix,
  status,
  style,
  'aria-label': ariaLabel = '省份',
}) => (
  <Select
    allowClear={allowClear}
    value={value || undefined}
    onChange={(v) => onChange(v ?? undefined)}
    prefix={prefix}
    status={status}
    placeholder={placeholder}
    aria-label={ariaLabel}
    style={{ width: '100%', ...style }}
    showSearch={{ optionFilterProp: 'label' }}
    options={[
      ...(withDefault
        ? [{ value: DEFAULT_PROVINCE, label: '默认（不分省份）' }]
        : []),
      ...PROVINCES.map((p) => ({ value: p, label: p })),
    ]}
  />
);
Object.assign(ProvinceSelect, { filterPrefix: true });
