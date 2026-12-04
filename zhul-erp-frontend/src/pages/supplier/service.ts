import { request } from '@umijs/max';
import type { PaymentTerm } from '@/pages/purchase/service';
import { readableRequestMessage } from '@/utils/bizMessage';
import { downloadFile, fileUrl } from '@/utils/fileLink';

/** 一个主营品牌：正式品牌或待确认品牌；categories 为空表示该品牌全部品类 */
export interface SupplierProductScope {
  brandId: number | null;
  brandName: string;
  pending: boolean;
  categories: { id: number; name: string }[];
}

/** 收款账户。详情里账号、手机号脱敏，编辑取数里为明文；身份证号任何时候都只给脱敏值 */
export interface SupplierAccount {
  id: number;
  /** 1-对公、2-对私 */
  accountType: number;
  accountName: string;
  bankName: string;
  accountNo: string;
  payeePhone: string;
  payeeIdNoMasked: string;
  defaultAccount: boolean;
}

/** 已保存的附件（不含存储路径，经下载接口获取文件） */
export interface SupplierAttachment {
  id: number;
  /** 1-营业执照、2-开户许可证、3-资质证书、4-合同、5-其他；6、7 为收款码（不在附件里） */
  category: number;
  /** 收款码的付款渠道：2-支付宝、3-微信 */
  payChannel?: number;
  fileName: string;
  fileSize: number;
  contentType: string;
  createBy: string;
  createTime: string;
}

/** 上传接口返回：保存供应商时带上 fileKey 才生效 */
export interface UploadedAttachment {
  fileKey: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

export interface SupplierItem {
  id: number;
  supplierCode: string;
  name: string;
  shortName: string;
  supplierType: number;
  /** 所属采购员（openspec supplier-purchaser）；用户已停用时 purchaserDisabled 为 true */
  purchaserId?: number | null;
  purchaserName?: string | null;
  purchaserDisabled?: boolean;
  industry: number;
  creditCode: string;
  legalRepresentative: string;
  /** 注册资本，单位万元人民币 */
  registeredCapital?: number | null;
  /** yyyy-MM-dd */
  establishedDate?: string | null;
  country: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  wechat: string;
  /** 省/市/区，用 / 分隔 */
  region: string;
  address: string;
  /** 列表里为空，详情与编辑取数才有 */
  accounts: SupplierAccount[];
  /** 列表里为空，详情与编辑取数才有 */
  attachments: SupplierAttachment[];
  productScopes: SupplierProductScope[];
  /** 默认付款条件，新建采购订单时带出；未设置为空 */
  paymentTerms?: PaymentTerm[];
  paymentTermsText?: string;
  /** 服务商（货代）的体积系数：体积重 = 长 × 宽 × 高 ÷ 系数 */
  volumeDivisor?: number;
  remark: string;
  status: number;
  createTime: string;
  createBy: string;
  updateTime: string;
  updateBy: string;
  /** 支付宝、微信收款码（私对私付款时给付款人扫码） */
  payQrCodes?: SupplierAttachment[];
}

export interface SupplierQuery {
  supplierCode?: string;
  name?: string;
  /** 联系人姓名、电话、微信、邮箱 */
  contact?: string;
  creditCode?: string;
  supplierType?: number;
  status?: number;
  brandId?: number;
  categoryId?: number;
}

export interface SupplierFormValues {
  name: string;
  shortName?: string;
  supplierType: number;
  /** 所属采购员；不选为未指定 */
  purchaserId?: number | null;
  industry?: number;
  status: number;
  creditCode?: string;
  legalRepresentative?: string;
  /** 以字符串提交，避免金额经过浮点数 */
  registeredCapital?: string | null;
  establishedDate?: string | null;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  wechat?: string;
  region?: string;
  address?: string;
  remark?: string;
  volumeDivisor?: number;
  paymentTerms: PaymentTerm[];
  /** 带 id 为更新已有账户；payeeIdNo 不传表示沿用原值、空串表示清空 */
  accounts: {
    id?: number;
    accountType: number;
    accountName: string;
    bankName: string;
    accountNo: string;
    payeePhone?: string;
    payeeIdNo?: string;
    defaultAccount: boolean;
  }[];
  /** 带 id 为保留已有附件；不带 id 时 fileKey 为上传接口返回值 */
  attachments: {
    id?: number;
    category: number;
    fileName?: string;
    fileKey?: string;
  }[];
  productScopes: {
    brandId?: number;
    brandName?: string;
    categoryIds: number[];
  }[];
}

/**
 * 详情页的往来单据汇总（UI-139 第 4 批，原型 R46 方案 B）。某类单据没有查看权限时为 null（后端显式输出，不显示该页签）；
 * 张数与各列表同一套条件和数据权限（采购订单、发货、采购退货按自己的数据范围）。
 */
export interface SupplierDealings {
  /** 采购订单，全部状态 */
  purchaseOrders?: number | null;
  /** 在途订单：已下单、货还没全部合格入库（未发货、部分发货、已发货） */
  openOrders?: number | null;
  /** 有欠款的采购订单（采购订单列表付款筛选「有欠款」） */
  creditOrders?: number | null;
  /** 发货单，含已作废（同发货跟踪列表） */
  shipments?: number | null;
  /** 在途的发货单 */
  inTransitShipments?: number | null;
  /** 采购入库单 */
  receipts?: number | null;
  /** 付款单，不含已作废（同付款列表默认） */
  payments?: number | null;
  /** 已作废的付款单 */
  voidPayments?: number | null;
  /** 采购退货单，全部状态 */
  purchaseReturns?: number | null;
  /** 未付合计，按币种，只列大于 0 的；没有应付管理、也没有采购订单菜单时为空 */
  unpaid?: { currencyCode: string; amount: number }[] | null;
}

export interface BizErrorInfo {
  errorCode?: string;
  message: string;
}

/** 读取接口错误：业务错误码在 info.data.errorCode；参数校验失败（HTTP 400）的原因在 response.data.message */
export function readBizError(error: unknown): BizErrorInfo {
  const e = error as {
    message?: string;
    info?: { data?: { errorCode?: string } };
    response?: { data?: { message?: string } };
  };
  return {
    errorCode: e?.info?.data?.errorCode,
    // 断网、超时、网关报错时 axios 给的是英文，换成中文说法（UI-139 harden）
    message: readableRequestMessage(
      e?.response?.data?.message ?? e?.message ?? '操作失败，请稍后重试',
    ),
  };
}

/** 页面自己处理错误时使用：不弹全局错误提示 */
const quiet = { skipErrorHandler: true } as const;
const BASE = '/api/v1/masterdata/suppliers';

export const supplierApi = {
  page: (params: SupplierQuery & { page: number; pageSize: number }) =>
    request<{ data: { records: SupplierItem[]; total: number } }>(
      `${BASE}/page`,
      { method: 'GET', params, ...quiet },
    ).then((r) => r.data),

  /** 不存在或已删除时返回 null */
  get: (id: number) =>
    request<{ data: SupplierItem | null }>(`${BASE}/${id}`, {
      method: 'GET',
      ...quiet,
    }).then((r) => r.data),

  /** 往来单据汇总：页头的未付、在途订单与各页签的张数 */
  dealings: (id: number) =>
    request<{ data: SupplierDealings }>(`${BASE}/${id}/dealings-summary`, {
      method: 'GET',
      ...quiet,
    }).then((r) => r.data),

  /** 编辑页取数，银行账号为明文 */
  getForm: (id: number) =>
    request<{ data: SupplierItem }>(`${BASE}/${id}/form`, {
      method: 'GET',
      ...quiet,
    }).then((r) => r.data),

  /** 管理页新增：编码由系统生成，同名允许存在，所以带 force 跳过"同名提示复用" */
  create: (data: SupplierFormValues) =>
    request(BASE, { method: 'POST', data: { ...data, force: true }, ...quiet }),

  update: (id: number, data: SupplierFormValues) =>
    request(`${BASE}/${id}`, { method: 'PUT', data, ...quiet }),

  updateStatus: (id: number, status: number) =>
    request(`${BASE}/${id}/status`, { method: 'PUT', data: { status } }),

  remove: (id: number) => request(`${BASE}/${id}`, { method: 'DELETE' }),

  batchRemove: (ids: number[]) =>
    request<{ data: { deleted: number; skipped: number } }>(
      `${BASE}/batch-delete`,
      { method: 'POST', data: { ids } },
    ).then((r) => r.data),

  /** 上传附件到私有存储，返回的 fileKey 随供应商保存才生效 */
  uploadAttachment: (file: File) => {
    const data = new FormData();
    data.append('file', file);
    return request<{ data: UploadedAttachment }>(`${BASE}/attachments`, {
      method: 'POST',
      data,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },

  /** 上传或更换收款码（payChannel 2-支付宝、3-微信），返回现有收款码 */
  savePayQr: (
    supplierId: number,
    payChannel: number,
    file: UploadedAttachment,
  ) =>
    request<{ data: SupplierAttachment[] }>(
      `${BASE}/${supplierId}/pay-qr/${payChannel}`,
      {
        method: 'PUT',
        data: { fileKey: file.fileKey, fileName: file.fileName },
        ...quiet,
      },
    ).then((r) => r.data),
  removePayQr: (supplierId: number, payChannel: number) =>
    request<{ data: SupplierAttachment[] }>(
      `${BASE}/${supplierId}/pay-qr/${payChannel}`,
      { method: 'DELETE', ...quiet },
    ).then((r) => r.data),

  /** 附件的临时访问链接（10 分钟有效），可直接用于预览 */
  attachmentBlobUrl: (supplierId: number, attachmentId: number) =>
    fileUrl(`${BASE}/${supplierId}/attachments/${attachmentId}`),
  /** 下载附件：链接带下载响应头，按原文件名保存 */
  downloadAttachment: (supplierId: number, attachmentId: number) =>
    downloadFile(`${BASE}/${supplierId}/attachments/${attachmentId}`),

  /** 导出当前筛选结果为 xlsx 并触发下载 */
  async export(
    params: SupplierQuery,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const res = await request(`${BASE}/export`, {
      method: 'GET',
      params,
      responseType: 'blob',
      getResponse: true,
      ...quiet,
    });
    const blob: Blob = res.data;
    if (blob.type.includes('json')) {
      try {
        const parsed = JSON.parse(await blob.text());
        return { ok: false, message: parsed.message || '导出失败，请稍后重试' };
      } catch {
        return { ok: false, message: '导出失败，请稍后重试' };
      }
    }
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `供应商基础信息_${new Date()
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '')}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    return { ok: true };
  },
};

// ---------- 省市区 ----------

export interface RegionNode {
  code: string;
  name: string;
  children?: RegionNode[];
}

// 区划是静态数据，整个页面生命周期里只请求一次
let regionCache: Promise<RegionNode[]> | null = null;
export const loadRegions = (): Promise<RegionNode[]> => {
  if (!regionCache) {
    regionCache = request<{ data: RegionNode[] }>(
      '/api/v1/masterdata/regions',
      { method: 'GET' },
    )
      .then((r) => r.data)
      .catch((e) => {
        regionCache = null;
        throw e;
      });
  }
  return regionCache;
};
