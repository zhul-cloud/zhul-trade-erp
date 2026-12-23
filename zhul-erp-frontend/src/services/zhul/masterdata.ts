import { request } from '@umijs/max';

export interface CustomerItem {
  id: number;
  /** 客户编码，快速创建时由系统自动生成 */
  customerCode?: string;
  name: string;
  /** 展示名：有客户名称用名称，否则用联系人名称（经商机登记的客户可能暂缺名称） */
  displayName?: string;
  nameMissing?: boolean;
  nameCn?: string;
  country?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  status?: number;
  createTime?: string;
  /** 在公海（只有 includePool 的搜索会返回）：选中后先认领，见 components/ClaimCustomer */
  inPool?: boolean;
  poolAt?: string;
  poolReason?: string;
  lastOwnerName?: string;
  /** 当前账号能不能认领 */
  claimable?: boolean;
}

export interface SupplierItem {
  id: number;
  /** 供应商编码，询盘内联创建时由系统自动生成 */
  supplierCode?: string;
  name: string;
  shortName?: string;
  country?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  status?: number;
  createTime?: string;
}

/** 快速创建客户：英文名称与国家（系统国家清单英文名）必填，其余取默认值 */
export interface SaveCustomerPayload {
  name: string;
  country: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  /** 所属事业部：本人主部门不属于事业部且公司有多个事业部时必填 */
  businessUnitId?: number;
}

export interface SaveSupplierPayload {
  name: string;
  country?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  /** 主营品牌名称（可为别名或清单外的新名称），均按该品牌全部品类保存 */
  productScopes?: { brandName: string; categoryIds: number[] }[];
  force?: boolean;
}

export interface CreateResult<T> {
  duplicate: boolean;
  existingSupplier?: T;
  createdSupplier?: T;
}

/** includePool：有关键词时把公海客户排在自己的客户后面返回，建单的选择框用 */
export async function searchCustomers(
  keyword?: string,
  includePool?: boolean,
): Promise<CustomerItem[]> {
  const res = await request('/api/v1/masterdata/customers', {
    method: 'GET',
    params: { keyword, ...(includePool ? { includePool } : {}) },
  });
  return res.data ?? [];
}

/** 认领公海客户：已被别人认领时报错「已被 xxx 认领」 */
export async function claimCustomer(id: number): Promise<void> {
  await request(`/api/v1/masterdata/customers/${id}/claim`, {
    method: 'POST',
    skipErrorHandler: true,
  });
}

/** 只返回引用信息（编码、名称、国家、状态），供询盘等模块回显，不按数据权限过滤 */
export async function getCustomer(id: number): Promise<CustomerItem> {
  const res = await request(`/api/v1/masterdata/customers/${id}`, { method: 'GET' });
  return res.data;
}

/**
 * 快速创建客户。名称 + 国家与已有客户重复时接口返回 CUSTOMER_DUPLICATE，由调用方处理
 * （不弹全局错误提示）；错误对象的 info.data.detail 里有 existingId、selectable、ownerName，在公海时另有 inPool 等认领信息。
 */
export async function createCustomer(data: SaveCustomerPayload): Promise<CustomerItem> {
  const res = await request('/api/v1/masterdata/customers', {
    method: 'POST',
    data,
    skipErrorHandler: true,
  });
  return res.data;
}

export async function searchSuppliers(keyword?: string): Promise<SupplierItem[]> {
  const res = await request('/api/v1/masterdata/suppliers', {
    method: 'GET',
    params: { keyword },
  });
  return res.data ?? [];
}

export async function getSupplier(id: number): Promise<SupplierItem> {
  const res = await request(`/api/v1/masterdata/suppliers/${id}`, { method: 'GET' });
  return res.data;
}

export async function createSupplier(
  data: SaveSupplierPayload,
): Promise<CreateResult<SupplierItem>> {
  const res = await request('/api/v1/masterdata/suppliers', { method: 'POST', data });
  return res.data;
}

export async function createSupplierFromChannel(
  channelName: string,
  force = false,
): Promise<CreateResult<SupplierItem>> {
  const res = await request('/api/v1/masterdata/suppliers/from-channel', {
    method: 'POST',
    data: { channelName, force },
  });
  return res.data;
}
