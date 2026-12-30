import { request } from '@umijs/max';
import type { SheetPack } from '@/pages/operations/listings/sheet/service';
import type { Attachment } from '@/pages/warehouse/service';

const quiet = { skipErrorHandler: true } as const;
const API = '/api/v1/listing-settings';

const send = <T>(method: string, url: string, data?: object) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export type SettingTab = 'category' | 'template' | 'package';

export interface PlatformCategory {
  id: number;
  path: string;
  /** 有路径和属性表；没有的为「待补」 */
  ready: boolean;
  attributeCount: number;
}

export interface CategoryMapping {
  erpCategoryId: number;
  erpCategoryName: string;
  /** 所属一级品类；自己就是一级时为空 */
  parentId?: number | null;
  categoryId?: number | null;
}

/** 二级品类没有单独设置时用所属一级的 */
export const withParent = <T>(
  values: Record<string, T>,
  m: { erpCategoryId: number; parentId?: number | null },
): T | undefined =>
  values[m.erpCategoryId] ?? (m.parentId ? values[m.parentId] : undefined);

export interface StoreGroup {
  id: string;
  name: string;
  /** 子组；最多两级 */
  children: StoreGroup[];
}

export interface CompanyIntro {
  id: string;
  name: string;
  categoryIds: number[];
  text: string;
  /** 默认：没有对应品类时用这份 */
  fallback: boolean;
}

export interface StoreTemplate {
  storeName?: string | null;
  unit?: string | null;
  saleMode?: string | null;
  freightTemplate?: string | null;
  shipFrom?: string | null;
  leads: { maxQty: number; days: number }[];
  payments: string[];
  samples?: string | null;
  intros: CompanyIntro[];
  companyImages: number[];
  groupTree: StoreGroup[];
  /** ERP 品类 → 分组或子组 */
  groupIds: Record<string, string>;
  tiers: { minQty: number; discount: number }[];
  itemCondition: number;
  brandIds: number[];
}

export interface PlatformSetting {
  platform: string;
  label: string;
  maxTiers: number;
  categories: PlatformCategory[];
  mappings: CategoryMapping[];
  template: StoreTemplate;
  companyImages: Attachment[];
  missing: string[];
}

export interface PackageDefault {
  erpCategoryId: number;
  erpCategoryName: string;
  parentId?: number | null;
  weightKg?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
}

export interface ListingSetting {
  canEdit: boolean;
  gaps: {
    text: string;
    tab: SettingTab;
    platform?: string | null;
    erpCategoryId?: number | null;
  }[];
  platforms: PlatformSetting[];
  packages: PackageDefault[];
  /** 已授权品牌的名称 */
  brands: { id: number; name: string }[];
  conditions: { id: number; name: string }[];
}

export type AttributeControl = 'single' | 'multiple' | 'text';
export type AttributeSource =
  | 'spec'
  | 'model'
  | 'brand'
  | 'origin'
  | 'condition';

export interface PlatformAttribute {
  id?: number;
  label: string;
  control: AttributeControl;
  required: boolean;
  options: { value: string; disabled: boolean }[];
  maxLength?: number | null;
  hint?: string | null;
  matchSpecs?: string | null;
  sourceType: AttributeSource;
}

export const settingApi = {
  view: () => send<ListingSetting>('GET', API),
  attributes: (categoryId: number) =>
    send<PlatformAttribute[]>(
      'GET',
      `${API}/categories/${categoryId}/attributes`,
    ),
  saveAttribute: (categoryId: number, body: PlatformAttribute) =>
    send<PlatformAttribute[]>(
      'POST',
      `${API}/categories/${categoryId}/attributes`,
      body,
    ),
  removeAttribute: (categoryId: number, id: number) =>
    send<PlatformAttribute[]>(
      'DELETE',
      `${API}/categories/${categoryId}/attributes/${id}`,
    ),
  addCategory: (platform: string, path: string) =>
    send<number>('POST', `${API}/categories`, { platform, path }),
  /** categoryId 不传为取消对应，这个品类改回复制助手 */
  map: (platform: string, erpCategoryId: number, categoryId?: number) =>
    send<ListingSetting>('PUT', `${API}/mappings`, {
      platform,
      erpCategoryId,
      categoryId,
    }),
  saveTemplate: (platform: string, body: StoreTemplate) =>
    send<ListingSetting>('PUT', `${API}/templates/${platform}`, body),
  savePackage: (erpCategoryId: number, body: SheetPack) =>
    send<ListingSetting>('PUT', `${API}/packages/${erpCategoryId}`, body),
};
