import { request } from '@umijs/max';
import type { ItemRemarkResult } from '@/components/DocFields/ItemRemark';
import type { DocNotes } from '@/components/DocFiles';
import type { Attachment } from '@/pages/warehouse/service';
import { scopedUrl } from '@/utils/listScope';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 类型

export interface Party {
  partyId?: number | null;
  name: string;
  country?: string;
  state?: string;
  city?: string;
  postcode?: string;
  address?: string;
  taxId?: string;
  contact?: string;
  phone?: string;
  email?: string;
}

export interface BankSnapshot {
  id: number;
  currencyCode: string;
  bankName: string;
  accountName: string;
  accountNo: string;
  swiftCode?: string;
  country?: string;
  bankAddress?: string;
  bankCode?: string;
  branchCode?: string;
}

/** 修改订单时型号能改什么：0-不能改、1-只能改单价、2-价格数量删除都可以（openspec sales-order-edit-before-payment） */
export type EditScope = 0 | 1 | 2;

export interface PiItem {
  id: number;
  /** 已转订单的 PI 正在修改的新版本：对应订单行的数量、单价与能改什么；订单里没有的（新增）为空 */
  orderQuantity?: number | null;
  orderUnitPrice?: number | null;
  orderEditScope?: EditScope | null;
  lineNo: number;
  quotationId: number;
  quotationNo?: string;
  quotationItemId: number;
  customerInquiryId: number;
  inquiryCode?: string;
  inquiryItemId: number;
  model: string;
  /** 客户询价时写的型号（与型号不同时才有） */
  customerModel?: string;
  /** 已发送的 PI 当前版本：真实型号已更新为这个型号 */
  modelUpdatedTo?: string;
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  itemRemarkBy?: string;
  itemRemarkAt?: string | null;
  /** 来源询盘型号上的订货号，只在系统内显示 */
  orderCode?: string;
  /** 对应的商品档案；没有时为空 */
  productId?: number;
  /** 关联的是候选商品（还没审核建档） */
  productCandidate?: boolean;
  brand: string;
  category?: string;
  description?: string;
  /** 英文描述（PI 导出用；为空时退回中文） */
  descriptionEn?: string;
  itemCondition: number;
  conditionName?: string;
  leadTime: number;
  leadTimeName?: string;
  warranty: string;
  quantity: number;
  quotedPrice?: number;
  unitPrice: number;
  unitPriceCny: number;
  amount: number;
  amountCny: number;
  costPrice?: number | null;
  floorMargin?: number | null;
  marginRate?: number | null;
  belowFloor: boolean;
  netProfit?: number | null;
  netProfitCny?: number | null;
  hsCode?: string;
  originCountry?: string;
  remark?: string;
}

export interface PiFee {
  /** 对客名称（导出用）；系统内显示 feeLabel，见 components/FeeRows */
  feeName: string;
  /** 费用类型编码（字典 sales_fee_type）；代收款行为空 */
  feeCode?: string;
  /** 中文名 */
  feeLabel?: string;
  amount: number;
  amountCny?: number;
  remark?: string;
  /** 1-普通费用、2-代收款（客户请我们多做、收到后转回给客户，不计入销售额） */
  feeType?: number;
}

/** 费用类型 */
export const FEE_NORMAL = 1;
export const FEE_COLLECTION = 2;

/** 余额面板（spec sales/proforma-invoice「PI 抵扣客户余额」、sales/payment-receipt） */
export interface CreditPanel {
  /** 本币种、本事业部的可用余额（已扣除别处占用）与本单当前占用 */
  available: number;
  occupiedHere: number;
  /** 其他事业部同币种的余额（不能用于本单） */
  otherUnits: number;
  creditReceived: number;
  collection: number;
  collectionFee: number;
  collectionNet: number;
  collectionTransferred: boolean;
  collectionValue: number;
  overpaid: number;
  overpaidPending: number;
}

export interface PiVersion {
  versionNo: number;
  /** 1-编辑中、2-已发送、3-已放弃 */
  status: number;
  buyer?: Party | null;
  consignee?: Party | null;
  deliveryTime: string;
  paymentTerm: string;
  incoterm: string;
  incotermPlace: string;
  portOfShipment: string;
  remark: string;
  /** 有效期至 */
  validUntil?: string;
  bankAccount?: BankSnapshot | null;
  /** 0-无、1-按百分比、2-按金额 */
  discountType: number;
  discountValue: number;
  discountAmount: number;
  itemAmount: number;
  feeAmount: number;
  totalAmount: number;
  totalAmountCny: number;
  /** 抵扣客户余额与应付金额（合计 − 抵扣）、其中代收款 */
  creditAmount?: number;
  amountDue?: number;
  collectionAmount?: number;
  netProfit?: number | null;
  netProfitCny?: number | null;
  marginRate?: number | null;
  sentAt?: string;
  items: PiItem[];
  fees: PiFee[];
}

export interface SlipFile {
  fileKey: string;
  fileName: string;
}

export interface Receipt {
  id: number;
  /** 收款单号（仅到账） */
  receiptNo?: string;
  /** 1-水单、2-到账 */
  kind: number;
  amount: number;
  amountCny: number;
  feeDiff: number;
  paymentMethod?: string;
  paymentMethodName?: string;
  /** 1-线下、2-线上 */
  channel?: number;
  platformOrderNo?: string;
  platformFee?: number;
  /** 实收（原币）、实收人民币与记账汇率（即下单汇率，结汇不改变），仅到账 */
  netAmount?: number;
  netAmountCny?: number;
  exchangeRate?: number;
  rateSource?: number;
  /** 收款账户币种（空表示与单据同币种）与实际到的金额：人民币收款的实收人民币、水单的客户实付人民币（openspec rmb-wallet-receipt） */
  receivedCurrency?: string;
  receivedAmount?: number | null;
  /** 水单手续费与币种（单据币种或 CNY），没填为空（openspec feedback-1211） */
  slipFee?: number | null;
  slipFeeCurrency?: string;
  /** 结汇：0-不适用（人民币）、1-未结汇、2-部分结汇、3-已结汇 */
  settleStatus?: number;
  settledAmount?: number;
  payer?: string;
  claimedByName?: string;
  claimedAt?: string;
  /** 当前用户能否作废 */
  voidable?: boolean;
  /** PI 转成的订单上补抵的客户余额：在订单页作废 */
  orderCredit?: boolean;
  receiptDate?: string;
  bankAccountId?: number;
  bankAccountName?: string;
  slipId?: number;
  files: SlipFile[];
  note?: string;
  /** 1-有效、2-已作废 */
  status: number;
  voidReason?: string;
  operatorName?: string;
  matched: boolean;
  createTime: string;
}

/** 收款单里的一笔到账（未认领到账、可认领列表、收款记录） */
export interface ReceiptRow {
  id: number;
  /** 收款单号（SK + 年月日 + 3 位流水；水单为空） */
  receiptNo?: string;
  /** 对应的水单 */
  slipId?: number;
  /** 未认领到账的附件名（最多 5 个） */
  fileNames?: string[];
  piId?: number | null;
  piNo?: string;
  /** 手动创建的订单的收款 */
  soId?: number;
  soNo?: string;
  customerName?: string;
  customerContact?: string;
  customerCountry?: string;
  currencyCode: string;
  amount: number;
  platformFee: number;
  feeDiff: number;
  netAmount: number;
  exchangeRate: number;
  rateSource: number;
  /** 收款账户币种（空表示与单据同币种）与实际到的金额：人民币收款的实收人民币、水单的客户实付人民币（openspec rmb-wallet-receipt） */
  receivedCurrency?: string;
  receivedAmount?: number | null;
  /** 结汇：0-不适用（人民币）、1-未结汇、2-部分结汇、3-已结汇 */
  settleStatus?: number;
  settledAmount?: number;
  settleNos?: string[];
  netAmountCny: number;
  paymentMethod: string;
  paymentMethodName: string;
  channel: number;
  platformOrderNo?: string;
  payer?: string;
  receiptDate?: string;
  /** 所属事业部 */
  businessUnitId?: number;
  /** 收款账户与订单的事业部不一致 */
  buMismatch?: boolean;
  bankAccountName?: string;
  note?: string;
  status: number;
  voidReason?: string;
  operatorName?: string;
  claimedByName?: string;
  claimedAt?: string;
  createTime: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface Pi {
  id: number;
  piNo: string;
  /** 所属事业部 */
  businessUnitId?: number;
  customerId: number;
  customerName: string;
  customerCountry?: string;
  ownerId: number;
  ownerName?: string;
  currencyCode: string;
  exchangeRate: number;
  rateTime?: string;
  /** 1-草稿、2-已发送、3-已转订单、4-已作废、5-已关闭 */
  status: number;
  statusName: string;
  /** 1-未付款、2-待到账、3-部分到账、4-已到账 */
  receiptStatus: number;
  receiptStatusName: string;
  /** 有效期至（当前有效版本）；已发送、未付款且过了有效期为已过期 */
  validUntil?: string;
  expired?: boolean;
  expiredDays?: number | null;
  /** 已关闭时的原因、说明、关闭人与时间 */
  closeReason?: string;
  closeReasonName?: string;
  closeNote?: string;
  closedAt?: string;
  closedByName?: string;
  /** 关闭接口返回的提示 */
  notices?: string[];
  receivedAmount: number;
  /** 已抵部分取消的售后退款（原币） */
  refundOffsetAmount?: number;
  feeDiffAmount: number;
  remainingAmount: number;
  /** 有效到账的平台手续费合计与实收人民币合计 */
  platformFeeAmount?: number;
  netAmountCny?: number;
  currentVersionNo: number;
  editingVersionNo?: number | null;
  editable: boolean;
  /** 内部备注：只在系统内显示，整张 PI 一份（openspec quote-pi-inquiry-docs） */
  internalRemark?: string;
  files?: Attachment[];
  /** 能否改内部备注、增删附件：已作废的、没有 PI 菜单的只读 */
  docEditable?: boolean;
  version: PiVersion;
  versions: {
    versionNo: number;
    status: number;
    totalAmount: number;
    sentAt?: string;
    createTime: string;
  }[];
  sendLogs: {
    versionNo: number;
    channel: number;
    channelName: string;
    sentByName?: string;
    sentAt: string;
  }[];
  receipts: Receipt[];
  credit?: CreditPanel;
  order?: {
    id: number;
    soNo: string;
    status: number;
    createTime: string;
    /** 不能出新版本修改订单的原因；为空表示可以修改 */
    editBlock?: string | null;
  };
  quotations: { id: number; quotationNo: string; status: number }[];
  hasBankAccount: boolean;
  createTime: string;
}

export interface PiListItem {
  id: number;
  piNo: string;
  customerId: number;
  customerName: string;
  /** 客户国家 */
  customerCountry?: string;
  customerContact?: string;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 全部型号数量之和 */
  totalQuantity?: number;
  itemCount: number;
  /** 第一个型号（按行号） */
  firstModel?: string;
  /** 品牌、品类：按明细去重，型号多的在前 */
  brands?: string[];
  categories?: string[];
  currencyCode: string;
  totalAmount: number;
  receiptStatus: number;
  receiptStatusName: string;
  status: number;
  statusName: string;
  currentVersionNo: number;
  revising: boolean;
  quotationNos: string[];
  /** 来源单号：报价单 */
  quotations: { id: number; no: string }[];
  orderId?: number;
  soNo?: string;
  ownerId: number;
  ownerName?: string;
  createTime: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  sentAt?: string;
  validUntil?: string;
  expired?: boolean;
  expiredDays?: number | null;
  closeReasonName?: string | null;
}

export interface OverduePis {
  count: number;
  totals: { currencyCode: string; amount: number }[];
  top: PiListItem[];
}

export interface PiStats {
  draftCount: number;
  /** 待收款的 PI（同工作台「PI 待收款」） */
  unpaidCount?: number;
  slipOnlyCount: number;
  monthReceivedUsd: number;
  monthReceivedCny: number;
  monthOrderCount: number;
  monthOrderUnpaid: number;
}

export interface PiQuery {
  keyword?: string;
  status?: number;
  receiptStatus?: number;
  /** 只看已过期未收款 */
  expiredUnpaid?: boolean;
  /** 只看待收款：已发送或已转订单、还没付清 */
  unpaid?: boolean;
  ownerId?: number;
  createdFrom?: string;
  createdTo?: string;
  /** itemCount-型号数、totalQuantity-总数量、totalAmount-合计（按折合人民币） */
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
  page: number;
  pageSize: number;
}

export interface ReceiptDeskRow {
  /** 手动创建的订单没有 PI，收款记在订单上（orderId） */
  piId?: number;
  piNo?: string;
  piStatus?: number;
  customerId: number;
  customerName: string;
  customerContact?: string;
  customerCountry?: string;
  ownerId: number;
  ownerName?: string;
  currencyCode: string;
  totalAmount: number;
  receivedAmount: number;
  /** 已抵部分取消的售后退款（原币） */
  refundOffsetAmount?: number;
  feeDiffAmount: number;
  remainingAmount: number;
  receiptStatus: number;
  receiptStatusName: string;
  orderId?: number;
  soNo?: string;
  pendingSlips: Receipt[];
  earliestSlipDate?: string;
}

export interface ReceiptDeskQuery {
  keyword?: string;
  receiptStatus?: number;
  all?: boolean;
  page: number;
  pageSize: number;
}

export interface CandidateLine {
  quotationItemId: number;
  lineNo: number;
  model: string;
  brand: string;
  category?: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  won: boolean;
  inPiNo?: string;
}

export interface CandidateQuotation {
  quotationId: number;
  quotationNo: string;
  status: number;
  statusName: string;
  currencyCode: string;
  totalAmount: number;
  sentAt?: string;
  items: CandidateLine[];
  fees: PiFee[];
}

export interface CandidateCustomer {
  customerId: number;
  customerName: string;
  country?: string;
  quotationCount: number;
  /** 按型号搜到的客户：含这个型号的报价单张数（按名称搜到时为空） */
  modelQuotationCount?: number;
}

export interface SavePi {
  buyer: Party | null;
  consignee: Party | null;
  saveBuyerToCustomer?: boolean;
  saveConsigneeToCustomer?: boolean;
  deliveryTime: string;
  paymentTerm: string;
  incoterm: string;
  incotermPlace: string;
  portOfShipment: string;
  remark: string;
  validUntil?: string;
  bankAccountId?: number | null;
  discountType: number;
  discountValue: number | null;
  items: {
    id: number;
    description?: string;
    descriptionEn?: string;
    leadTime?: number;
    warranty?: string;
    quantity: number;
    unitPrice: number | null;
    hsCode?: string;
    originCountry?: string;
    remark?: string;
  }[];
  fees: {
    feeCode?: string;
    feeLabel?: string;
    feeName: string;
    amount: number;
    remark?: string;
    feeType?: number;
  }[];
  /** 抵扣客户余额（原币） */
  creditAmount?: number;
}

export interface PreviewResult {
  pages?: string[];
  updatedAt?: string;
  superseded?: boolean;
  unavailable?: boolean;
  message?: string;
}

export interface OrderListItem {
  id: number;
  soNo: string;
  /** 历史迁移的订单（只读） */
  migrated?: boolean;
  /** 1-PI 转成、2-手动创建、3-售后补发、4-费用订单 */
  source: number;
  salesDate?: string;
  /** 1-现货、2-期货 */
  stockType: number;
  /** 订单状态：进度码（含 COMPLETED），已取消为 CANCELLED */
  progressCode: string;
  progressName: string;
  purchaserNames: string[];
  unassignedCount: number;
  customerId: number;
  customerName: string;
  /** 客户国家 */
  customerCountry?: string;
  customerContact?: string;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 全部型号数量之和 */
  totalQuantity?: number;
  itemCount: number;
  /** 第一个型号；品牌、品类去重 */
  firstModel?: string;
  brands?: string[];
  categories?: string[];
  currencyCode: string;
  totalAmount: number;
  receiptStatus?: number;
  receiptStatusName?: string;
  receivedAmount?: number;
  /** 1-有效、2-已取消 */
  status: number;
  statusName: string;
  piId?: number;
  piNo?: string;
  piVersionNo?: number;
  /** 售后补发订单：来源售后单 */
  afterSalesId?: number;
  afterSalesNo?: string;
  /** 售后补发、费用订单：原订单 */
  originalSoId?: number;
  originalSoNo?: string;
  /** 原订单：有效的费用订单数 */
  feeOrderCount?: number;
  ownerId: number;
  ownerName?: string;
  cancelReason?: string;
  /** 先采购后收款 */
  payLater?: boolean;
  /** 暂不采购；holdDays 为从创建起放了几天 */
  purchaseHold?: boolean;
  holdDays?: number;
  /** 货物状态（件数，不含系统外采购的型号）；已取消的订单为空 */
  goods?: GoodsSummary;
  createTime: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
  /** 毛利（CNY）、毛利率（%）与是否已结算；已取消的订单为空 */
  profit?: number | null;
  profitRate?: number | null;
  profitSettled?: boolean | null;
}

export interface GoodsSummary {
  /** 合格入库（含已出库的） */
  received: number;
  shipped: number;
  handed: number;
  /** 在仓 = 合格入库 − 已交货代 − 已出运 */
  inWarehouse: number;
  inTransit: number;
  pendingShip: number;
  pendingPurchase: number;
  total: number;
  /** 在途最早的预计到货日期 */
  earliestArrival?: string;
}

export interface OrderItem extends PiItem {
  /** 1-现货、2-期货 */
  stockType: number;
  /** 申报单价（原币，仅售后补发订单，CI/PL 用） */
  declaredPrice?: number | null;
  /** 原数量（成交时）；quantity 为部分取消后的剩余数量 */
  originalQuantity?: number;
  /** 已部分取消的数量 */
  cancelledQuantity?: number;
  /** 最多还能部分取消的数量 = 剩余数量 − 已出库（出库中、已交货代、已出运） */
  cancellableQty?: number;
  /** 订单可以修改时，这个型号能改什么；订单不能修改时为空 */
  editScope?: EditScope | null;
  /** 已出库（出库中、已交货代、已出运）的数量 */
  outboundQty?: number;
  progressCode: string;
  progressName: string;
  purchaserId?: number | null;
  purchaserName?: string | null;
  /** 负责采购的人（来自采购需求，拆分给多人时都在） */
  purchaserNames?: string[];
  /** 有采购需求：「待采购 / 已下单 / 已入库」由采购与入库推进 */
  purchaseTracked?: boolean;
  purchaseOrderedQty?: number;
  /** 不需采购的数量与原因（删除采购需求，openspec purchase-requirement-delete） */
  notNeededQty?: number;
  notNeededReasons?: string[];
  /** 合格入库数量（含折价接收） */
  purchaseReceivedQty?: number;
  /** 货物状态（件数）；系统外采购的型号为空 */
  goodsReceived?: number;
  goodsShipped?: number;
  goodsHanded?: number;
  goodsInWarehouse?: number;
  goodsInTransit?: number;
  goodsPendingShip?: number;
  goodsPendingPurchase?: number;
  /** 在途发货单（按预计到货从早到晚） */
  transits?: {
    shipmentId: number;
    sdNo: string;
    carrier?: string;
    quantity: number;
    expectedArrivalDate?: string;
  }[];
  purchaseDraftQty?: number;
  purchaseOrders?: {
    id: number;
    poNo?: string;
    status: number;
    expectedShipDate?: string;
  }[];
}

export interface PartialCancelRecord {
  id: number;
  itemId: number;
  model: string;
  quantity: number;
  amount: number;
  totalBefore: number;
  totalAfter: number;
  reason: string;
  reasonName: string;
  remark?: string;
  /** 采购与库存处理结果摘要 */
  result: string;
  /** 这次取消抵扣的已有退款（原币，同一次取消的几行相同） */
  refundOffset?: number;
  operatorName?: string;
  createTime: string;
}

export interface PartialCancelBody {
  items: { itemId: number; quantity: number }[];
  reason: string;
  remark?: string;
  /** 用来抵扣的已有售后退款 */
  refundIds?: number[];
}

/** 还没抵完的有效售后退款（部分取消时可以抵扣） */
export interface OffsetRefund {
  id: number;
  refundNo: string;
  refundDate: string;
  reason: string;
  reasonName: string;
  methodName: string;
  amount: number;
  /** 还能抵的金额 */
  available: number;
}

export interface PartialCancelPoQty {
  poId: number;
  poNo?: string;
  quantity: number;
}

/** 部分取消的影响（确认前展示） */
export interface PartialCancelPreview {
  currencyCode: string;
  itemAmountBefore: number;
  itemAmountAfter: number;
  discountBefore: number;
  discountAfter: number;
  totalBefore: number;
  totalAfter: number;
  /** 已到账（含手续费差额） */
  received: number;
  /** 取消后多出的已到账（进入待处理多收） */
  overpaidAfter: number;
  /** 按所选退款抵扣的金额 */
  refundOffset?: number;
  refunds?: OffsetRefund[];
  items: {
    itemId: number;
    model: string;
    quantity: number;
    quantityBefore: number;
    quantityAfter: number;
    amount: number;
    /** 有采购需求；系统外采购的只改订单 */
    tracked: boolean;
    unplaced: number;
    drafts: PartialCancelPoQty[];
    held: number;
    ordered: PartialCancelPoQty[];
    untracked: number;
  }[];
}

export interface OrderStep {
  code: string;
  name: string;
  enabled: boolean;
}

/** 手动订单的费用行 */
export interface OrderFeeInput {
  feeCode?: string;
  feeLabel?: string;
  feeName: string;
  amount: number;
}

/** 原订单详情里的费用订单 */
export interface FeeOrderBrief {
  id: number;
  soNo: string;
  currencyCode: string;
  totalAmount: number;
  receiptStatus?: number;
  status: number;
  progressCode: string;
}

/** 删除订单时的一张关联单据：note 挡住时写怎么处理，一起处理时写删除后的结果 */
export interface OrderDeleteDoc {
  kind: string;
  no: string;
  path?: string | null;
  note: string;
}

/** 删除前检查：DIRECT 直接删除、CONFIRM 列出关联单据确认后删除、BLOCKED 不能删除 */
export interface OrderDeleteCheck {
  level: 'DIRECT' | 'CONFIRM' | 'BLOCKED';
  blockers: OrderDeleteDoc[];
  related: OrderDeleteDoc[];
}

export interface Order {
  id: number;
  soNo: string;
  /** 历史迁移的订单（只读） */
  migrated?: boolean;
  /** 1-PI 转成、2-手动创建、3-售后补发、4-费用订单 */
  source: number;
  salesDate?: string;
  /** 约定付款日（手动订单、费用订单） */
  paymentDueDate?: string;
  /** 已逾期天数：过了约定付款日还没付清时有值 */
  overdueDays?: number;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 客户国家（英文名）与主联系人：详情客户卡用（ui-redesign D14） */
  customerCountry?: string;
  customerContact?: string;
  /** 1-现货、2-期货 */
  stockType: number;
  progressCode: string;
  progressName: string;
  completedAt?: string;
  /** 有效且未完成：可以改跟单信息 */
  trackable: boolean;
  /** 所有型号到达最后一步：可以确认客户收货 */
  completable: boolean;
  /** 有效且不是历史迁移：显示「部分取消」（已完成时置灰，提示走售后） */
  partialCancelable?: boolean;
  /** 不能修改订单的原因，为空表示客户还没付款、可以在 PI 上出新版本修改 */
  editBlock?: string | null;
  /** PI 正在修改的版本号（修改订单进行中） */
  editingVersionNo?: number | null;
  /** PI 合计（PI 转成的订单；部分取消后与订单合计不同） */
  piTotalAmount?: number | null;
  /** 详情：后端按算式核对的合计 = 型号小计 + 各费用行 − 折扣；和 totalAmount 不等时页面提示核对 */
  formulaTotal?: number | null;
  /** 部分取消记录（新的在前） */
  partialCancels?: PartialCancelRecord[];
  steps: OrderStep[];
  purchasers: {
    userId?: number | null;
    name?: string | null;
    itemCount: number;
  }[];
  methodTotals: {
    paymentMethod: string;
    paymentMethodName: string;
    channel: number;
    currencyCode: string;
    amount: number;
  }[];
  /** 实际成本明细；已取消的订单为空 */
  cost?: import('@/pages/finance/profit-stats/service').OrderCost | null;
  margin: {
    salesAmountCny: number;
    receivedCny: number;
    costCny: number;
    profitCny: number;
    estimated: boolean;
    missingCostCount: number;
  };
  /** 售后补发：来源售后单与原订单；费用订单：原订单 */
  afterSalesId?: number;
  afterSalesNo?: string;
  originalSoId?: number;
  originalSoNo?: string;
  /** 原订单：关联的费用订单 */
  feeOrders?: FeeOrderBrief[];
  piId?: number;
  piNo?: string;
  piVersionNo?: number;
  piStatus?: number;
  /** 所属事业部 */
  businessUnitId?: number;
  customerId: number;
  customerName: string;
  ownerId: number;
  ownerName?: string;
  currencyCode: string;
  exchangeRate: number;
  buyer?: Party | null;
  consignee?: Party | null;
  deliveryTime: string;
  paymentTerm: string;
  incoterm: string;
  incotermPlace: string;
  portOfShipment: string;
  remark: string;
  /** PI、合同、客户 PO 等附件 */
  attachments?: Attachment[];
  itemAmount: number;
  feeAmount: number;
  discountAmount: number;
  totalAmount: number;
  totalAmountCny: number;
  netProfit?: number | null;
  netProfitCny?: number | null;
  marginRate?: number | null;
  status: number;
  statusName: string;
  cancelReason?: string;
  cancelledByName?: string;
  /** 暂不采购；holdDays 为从创建起放了几天 */
  purchaseHold?: boolean;
  holdDays?: number;
  /** 先采购后收款：原因、操作人与时间 */
  payLater?: boolean;
  payLaterReason?: string;
  payLaterByName?: string;
  payLaterAt?: string;
  cancelledAt?: string;
  receiptStatus?: number;
  receiptStatusName?: string;
  receivedAmount?: number;
  /** 已抵部分取消的售后退款（原币） */
  refundOffsetAmount?: number;
  feeDiffAmount?: number;
  remainingAmount?: number;
  items: OrderItem[];
  fees: PiFee[];
  receipts: Receipt[];
  credit?: CreditPanel;
  createTime: string;
}

export interface OrderStats {
  monthCount: number;
  inProgressCount: number;
  progressCounts: { code: string; name: string; count: number }[];
  monthNetCny: number;
  monthOnlineCny: number;
  monthOfflineCny: number;
  unassignedCount: number;
}

export interface OrderQuery {
  /** 只看先采购后收款、还没有水单也没有到账的 */
  payLaterOpen?: boolean;
  /** 只看毛利为负、进行中的订单 */
  lossOnly?: boolean;
  keyword?: string;
  status?: number;
  receiptStatus?: number;
  ownerId?: number;
  /** 所属事业部 */
  businessUnitId?: number;
  createdFrom?: string;
  createdTo?: string;
  salesFrom?: string;
  salesTo?: string;
  progressCode?: string;
  stockType?: number;
  customerType?: number;
  currencyCode?: string;
  purchaserId?: number;
  /** 1-PI 转成、2-手动创建、3-售后补发、4-费用订单 */
  source?: number;
  /** 表头排序：profit 按毛利 */
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
  page: number;
  pageSize: number;
}

export interface ChainNode {
  id: number;
  no: string;
  status: number;
  statusName: string;
  current: boolean;
}

export interface Chain {
  inquiries: ChainNode[];
  quotations: ChainNode[];
  pis: ChainNode[];
  orders: ChainNode[];
}

/** 客户的发票抬头 / 收货人选项 */
export interface PartyOption extends Party {
  /** 1-收货人、3-发票抬头 */
  partyType: number;
  isDefault: boolean;
  /** 取自客户注册信息（不是单证主体） */
  registration?: boolean;
}

export interface BankOption {
  id: number;
  /** 账户类型：1-对公、2-对私 */
  accountType?: number;
  /** 付款渠道：1-银行卡、2-支付宝、3-微信、4-平台 */
  payChannel?: number;
  /** 收款平台：平台账户的线上付款方式编码 */
  platformMethod?: string;
  currencyCode: string;
  bankName: string;
  accountName: string;
  accountNo?: string;
  accountNoMasked: string;
  swiftCode?: string;
  /** 有任何默认用途（兼容旧判断；按用途取默认见 utils/fundAccount） */
  isDefault: boolean;
  enabled: boolean;
  /** 只适用一个事业部时为该事业部，否则为空 */
  businessUnitId?: number;
  /** 分类：1-平台、2-个人、3-公司 */
  category?: number;
  /** 显示名：平台账户的名称，或「银行 · 户名 ****1234」 */
  label?: string;
  alias?: string;
  canReceive?: boolean;
  canPay?: boolean;
  /** 账户持有的币种（一个账户可以多个） */
  currencies?: { currencyCode: string; openingBalance?: number }[];
  /** 适用事业部，空为全部 */
  businessUnitIds?: number[];
  /** 默认收款方式（付款方式编码） */
  receiveMethods?: string[];
  /** 默认付款场景 */
  payScenarios?: string[];
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);

export interface ConfirmReceiptBody {
  amount: number;
  receiptDate: string;
  bankAccountId: number;
  /** 实收人民币：外币单据选人民币账户时必填，amount 即抵扣金额 */
  receivedAmount?: number;
  slipId?: number;
  feeDiff?: boolean;
  /** 手续费（单据币种）：计入手续费差额，定金也可以填（openspec feedback-1211）；传了它时不看 feeDiff */
  feeAmount?: number;
  paymentMethod?: string;
  note?: string;
}

export interface PlatformReceiptBody {
  paymentMethod: string;
  /** 收款账户：这个收款平台、币种的平台账户 */
  bankAccountId?: number;
  platformOrderNo: string;
  amount: number;
  platformFee?: number;
  receiptDate: string;
  note?: string;
}

const PI = '/api/v1/sales/pis';
const SO = '/api/v1/sales/orders';

/** 下载接口返回的文件：从响应头取文件名后触发浏览器下载；出错时接口返回 JSON 提示 */
const download = async (url: string, params: object, fallback: string) => {
  const res = (await request<Blob>(url, {
    method: 'GET',
    params,
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  })) as unknown as { data: Blob; headers: Record<string, string | undefined> };
  if (res.data.type.includes('json')) {
    const body = JSON.parse(await res.data.text()) as { message?: string };
    throw new Error(body.message || '下载失败，请稍后重试');
  }
  const disposition = res.headers?.['content-disposition'] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallback;
  const href = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);
};

export const piApi = {
  page: (q: PiQuery, mine?: boolean) =>
    send<{ total: number; records: PiListItem[] }>(
      'POST',
      scopedUrl(`${PI}/page`, mine),
      q,
    ),
  stats: (mine?: boolean) => get<PiStats>(scopedUrl(`${PI}/stats`, mine)),
  byQuotation: (quotationId: number) =>
    get<PiListItem[]>(`${PI}/by-quotation/${quotationId}`),
  /** 列表「查看」弹窗：分页列出当前版本的全部型号 */
  models: (id: number, page: number, pageSize: number) =>
    get<{ total: number; records: OrderModelLine[] }>(`${PI}/${id}/models`, {
      page,
      pageSize,
    }),
  candidateCustomers: (keyword?: string) =>
    get<CandidateCustomer[]>(`${PI}/candidates/customers`, { keyword }),
  /** model：只列含这个型号的报价单 */
  candidateQuotations: (customerId: number, model?: string) =>
    get<CandidateQuotation[]>(`${PI}/candidates/quotations`, {
      customerId,
      model,
    }),
  /** 从报价单添加型号：同客户同币种分页，keyword 匹配型号或报价单号 */
  candidateQuotationPage: (params: {
    customerId: number;
    currencyCode: string;
    keyword?: string;
    page: number;
    pageSize: number;
  }) =>
    get<{ total: number; records: CandidateQuotation[] }>(
      `${PI}/candidates/quotations/page`,
      params,
    ),
  candidateQuotation: (quotationId: number) =>
    get<CandidateQuotation>(`${PI}/candidates/quotations/${quotationId}`),
  create: (items: { quotationItemId: number; quantity?: number }[]) =>
    send<Pi>('POST', PI, { items }),
  /** customerId 不传时为 PI 的客户；传入时为数据范围内的其他客户（如母公司付款） */
  parties: (id: number, customerId?: number) =>
    get<PartyOption[]>(`${PI}/${id}/parties`, customerId ? { customerId } : {}),
  detail: (id: number, version?: number) =>
    get<Pi>(`${PI}/${id}`, version ? { version } : undefined),
  save: (id: number, body: SavePi) => send<Pi>('PUT', `${PI}/${id}`, body),
  addItems: (id: number, quotationItemIds: number[]) =>
    send<Pi>('POST', `${PI}/${id}/items`, {
      items: quotationItemIds.map((quotationItemId) => ({ quotationItemId })),
    }),
  markSent: (id: number, channel: number) =>
    send<Pi>('POST', `${PI}/${id}/sent`, { channel }),
  revise: (id: number) => send<Pi>('POST', `${PI}/${id}/revise`),
  abandon: (id: number) => send<Pi>('POST', `${PI}/${id}/abandon`),
  voidPi: (id: number) => send<Pi>('POST', `${PI}/${id}/void`),
  /** 内部备注与附件：只返回卡片内容，不冲掉正在编辑的版本 */
  saveInternalRemark: (id: number, remark: string) =>
    send<DocNotes>('PUT', `${PI}/${id}/internal-remark`, { remark }),
  attach: (id: number, ids: number[]) =>
    send<DocNotes>('POST', `${PI}/${id}/attachments`, { ids }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<DocNotes>('DELETE', `${PI}/${id}/attachments/${attachmentId}`),
  close: (
    id: number,
    body: { reason: string; note?: string; markQuotationLost: boolean },
  ) => send<Pi>('POST', `${PI}/${id}/close`, body),
  reopen: (id: number, validUntil?: string) =>
    send<Pi>('POST', `${PI}/${id}/reopen`, validUntil ? { validUntil } : {}),
  overdue: (mine?: boolean) =>
    get<OverduePis>(scopedUrl(`${PI}/overdue`, mine)),
  remove: (id: number) => send<void>('DELETE', `${PI}/${id}`),
  exportFile: (
    id: number,
    format: 'xlsx' | 'pdf' | 'jpg',
    fallback: string,
    version?: number,
  ) => download(`${PI}/${id}/export`, { format, version }, fallback),
  /** 议价测算表：测算汇率、试算的整单折扣（1-百分比、2-金额）；不传折扣时用版本当前折扣 */
  bargainExport: (
    id: number,
    params: {
      version?: number;
      rate: number;
      discountType?: number;
      discountValue?: number;
    },
    fallback: string,
  ) => download(`${PI}/${id}/bargain-export`, params, fallback),
  preview: (id: number, content: SavePi, signal?: AbortSignal) =>
    request<{ data: PreviewResult }>(`${PI}/${id}/preview`, {
      method: 'POST',
      data: content,
      signal,
      ...quiet,
    }).then((r) => r.data),
  converterStatus: () =>
    get<{ available: boolean }>('/api/v1/quotations/converter-status'),
  // 收款
  uploadSlip: (
    id: number,
    files: File[],
    amount: number,
    paidDate: string,
    note?: string,
    paymentMethod?: string,
    receivedCny?: number,
    fee?: number,
  ) => {
    const form = new FormData();
    for (const f of files) form.append('files', f);
    form.append('amount', String(amount));
    form.append('paidDate', paidDate);
    if (paymentMethod) form.append('paymentMethod', paymentMethod);
    if (note) form.append('note', note);
    if (receivedCny) form.append('receivedCny', String(receivedCny));
    if (fee) form.append('fee', String(fee));
    return request<{ data: Pi }>(`${PI}/${id}/slips`, {
      method: 'POST',
      data: form,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },
  deleteSlip: (id: number, slipId: number) =>
    send<Pi>('DELETE', `${PI}/${id}/slips/${slipId}`),
  /** 水单附件的接口地址（交给附件预览弹窗） */
  slipFilePath: (id: number, slipId: number, index: number) =>
    `${PI}/${id}/slips/${slipId}/files/${index}`,
  confirmReceipt: (id: number, body: ConfirmReceiptBody) =>
    send<Pi>('POST', `${PI}/${id}/receipts`, body),
  platformReceipt: (id: number, body: PlatformReceiptBody) =>
    send<Pi>('POST', `${PI}/${id}/platform-receipts`, body),
  claimable: (id: number) =>
    get<ReceiptRow[]>(`${PI}/${id}/claimable-receipts`),
  claimableFilePath: (id: number, receiptId: number, index: number) =>
    `${PI}/${id}/claimable-receipts/${receiptId}/files/${index}`,
  claim: (
    id: number,
    receiptId: number,
    slipId?: number,
    offsetAmount?: number,
  ) =>
    send<Pi>('POST', `${PI}/${id}/claim`, {
      receiptId,
      slipId,
      offsetAmount,
    }),
  voidReceipt: (id: number, receiptId: number, reason: string) =>
    send<Pi>('POST', `${PI}/${id}/receipts/${receiptId}/void`, { reason }),
  /** 手续费差额上限；传币种时另返回该币种的系统汇率（核对人民币收款的折合汇率） */
  receiptSettings: (currency?: string) =>
    get<{ feeTolerance: number; systemRate?: number | null }>(
      `${PI}/receipt-settings`,
      currency ? { currency } : undefined,
    ),
  /** 没有水单也没有到账时二选一：hold（暂不采购）或 reason（先采购后收款的原因）；备注不传时沿用 PI 备注 */
  convert: (
    id: number,
    salesDate?: string,
    unpaid?: { hold: true } | { reason: string },
    extra?: { remark: string; attachmentIds: number[] },
  ) =>
    send<Order>('POST', `${PI}/${id}/convert`, {
      salesDate,
      purchaseHold: !!unpaid && 'hold' in unpaid,
      payLater: !!unpaid && 'reason' in unpaid,
      payLaterReason: unpaid && 'reason' in unpaid ? unpaid.reason : undefined,
      ...extra,
    }),
  /** 财务管理 → 收款单（待确认） */
  receiptDesk: (q: ReceiptDeskQuery) =>
    send<{ total: number; records: ReceiptDeskRow[] }>(
      'POST',
      `${PI}/receipt-desk`,
      q,
    ),
};

export interface OrderCandidatePi {
  id: number;
  piNo: string;
  versionNo?: number;
  customerName: string;
  customerCountry?: string;
  currencyCode: string;
  totalAmount: number;
  receiptStatus: number;
  receiptStatusName?: string;
  /** 最近一笔有效收款：1-水单、2-到账 */
  lastKind?: number;
  lastAmount?: number;
  lastDate?: string;
  lastMethodName?: string;
  lastPlatform?: boolean;
  ownerName?: string;
}

/** 「再下一单」：按原订单预填新建手动订单的内容 */
export interface ReorderDraft {
  sourceId: number;
  sourceSoNo: string;
  customerId: number;
  customerName?: string;
  customerCountry?: string;
  currencyCode: string;
  items: {
    /** 为空表示这个型号还没有商品档案（或已停用），要先建档 */
    productId?: number | null;
    mpnDisplay?: string;
    brandName?: string;
    categoryName?: string;
    model: string;
    brand?: string;
    quantity: number;
    unitPrice: number;
    costPrice?: number | null;
    purchaserId?: number | null;
    purchaserName?: string | null;
    stockType?: number;
  }[];
  fees: {
    feeCode?: string;
    feeLabel?: string;
    feeName: string;
    amount: number;
  }[];
}

export interface CreateOrderLine {
  /** 修改手动订单时：原有型号行 ID；新增的为空 */
  id?: number;
  /** 商品档案 ID（必填）：型号、品牌、品类以商品档案为准 */
  productId: number;
  /** 只用于前端识别空行，后端不使用 */
  model?: string;
  quantity: number;
  unitPrice: number;
  costPrice?: number | null;
  purchaserId?: number | null;
  stockType?: number;
}

export interface OrderModelLine {
  id: number;
  brand: string;
  model: string;
  category: string;
  quantity: number;
  unitPrice: number;
  currencyCode: string;
}

/** 订单全部型号（复制用）：按每页 100 个依次取完 */
export const allOrderModels = async (id: number) => {
  const out: string[] = [];
  for (let page = 1; ; page++) {
    const res = await orderApi.models(id, page, 100);
    out.push(...res.records.map((r) => r.model));
    if (out.length >= res.total || res.records.length === 0) return out;
  }
};

export const orderApi = {
  /** 写或清空型号备注：有询盘的型号改询盘型号的备注，手动订单的型号改订单型号的（openspec item-remark） */
  saveItemRemark: (id: number, itemId: number, remark: string) =>
    send<ItemRemarkResult>('PUT', `${SO}/${id}/items/${itemId}/remark`, {
      remark,
    }),
  page: (q: OrderQuery, mine?: boolean) =>
    send<{ total: number; records: OrderListItem[] }>(
      'POST',
      scopedUrl(`${SO}/page`, mine),
      q,
    ),
  stats: (mine?: boolean) => get<OrderStats>(scopedUrl(`${SO}/stats`, mine)),
  /** 「再下一单」的预填内容 */
  reorder: (id: number) => get<ReorderDraft>(`${SO}/${id}/reorder`),
  candidatePis: (keyword?: string) =>
    get<OrderCandidatePi[]>(`${SO}/candidates/pis`, { keyword }),
  detail: (id: number) => get<Order>(`${SO}/${id}`),
  /** 列表「查看」弹窗：分页列出订单全部型号 */
  models: (id: number, page: number, pageSize: number) =>
    get<{ total: number; records: OrderModelLine[] }>(`${SO}/${id}/models`, {
      page,
      pageSize,
    }),
  cancel: (id: number, reason: string) =>
    send<Order>('POST', `${SO}/${id}/cancel`, { reason }),
  /** 暂不采购的订单通知采购，原因记为「先采购后收款」的原因 */
  notifyPurchase: (id: number, reason: string) =>
    send<Order>('POST', `${SO}/${id}/notify-purchase`, { reason }),
  /** 删除前检查关联单据 */
  deleteCheck: (id: number) =>
    get<OrderDeleteCheck>(`${SO}/${id}/delete-check`),
  remove: (id: number, reason: string) =>
    send<void>('POST', `${SO}/${id}/delete`, { reason }),
  partialCancelReasons: () =>
    get<Record<string, string>>(`${SO}/partial-cancel-reasons`),
  partialCancelPreview: (id: number, body: PartialCancelBody) =>
    send<PartialCancelPreview>(
      'POST',
      `${SO}/${id}/partial-cancel/preview`,
      body,
    ),
  partialCancel: (id: number, body: PartialCancelBody) =>
    send<Order>('POST', `${SO}/${id}/partial-cancel`, body),
  create: (body: {
    customerId: number;
    currencyCode: string;
    salesDate: string;
    /** 约定付款日，选填 */
    paymentDueDate?: string;
    items: CreateOrderLine[];
    remark?: string;
    /** PI、合同、客户 PO 等附件：先上传拿到 ID */
    attachmentIds?: number[];
    /** 费用行（选填，如运费） */
    fees?: OrderFeeInput[];
    /** 暂不采购：收到水单、到账或点「通知采购」后采购才看到 */
    purchaseHold?: boolean;
  }) => send<Order>('POST', SO, body),
  /** 修改未付款的手动订单：型号行与费用整体提交（openspec sales-order-edit-before-payment） */
  editManual: (
    id: number,
    body: { items: CreateOrderLine[]; fees: OrderFeeInput[] },
  ) => send<Order>('PUT', `${SO}/${id}/items`, body),
  /** 从原订单新建费用订单（只有费用行，如另收的运费） */
  createFeeOrder: (
    id: number,
    body: {
      salesDate?: string;
      /** 约定付款日，选填 */
      paymentDueDate?: string;
      fees: OrderFeeInput[];
      remark?: string;
      attachmentIds?: number[];
    },
  ) => send<Order>('POST', `${SO}/${id}/fee-orders`, body),
  /** 修改手动订单的费用（「修改订单费用」权限）；expectedTotal 为页面上看到的原合计 */
  updateFees: (
    id: number,
    body: { fees: OrderFeeInput[]; reason: string; expectedTotal: number },
  ) => send<Order>('PUT', `${SO}/${id}/fees`, body),
  addAttachments: (id: number, attachmentIds: number[]) =>
    send<Order>('POST', `${SO}/${id}/attachments`, { attachmentIds }),
  removeAttachment: (id: number, attachmentId: number) =>
    send<Order>('DELETE', `${SO}/${id}/attachments/${attachmentId}`),
  remark: (id: number, remark: string) =>
    send<Order>('POST', `${SO}/${id}/remark`, { remark }),
  salesDate: (id: number, salesDate: string) =>
    send<Order>('POST', `${SO}/${id}/sales-date`, { salesDate }),
  /** 修改或清空约定付款日（手动订单、费用订单） */
  paymentDueDate: (id: number, paymentDueDate: string | null) =>
    send<Order>('POST', `${SO}/${id}/payment-due-date`, { paymentDueDate }),
  progress: (
    id: number,
    itemIds: number[],
    progressCode: string,
    note?: string,
  ) =>
    send<Order>('POST', `${SO}/${id}/progress`, {
      itemIds,
      progressCode,
      note,
    }),
  purchaser: (id: number, itemIds: number[], purchaserId: number | null) =>
    send<Order>('POST', `${SO}/${id}/purchaser`, { itemIds, purchaserId }),
  stockType: (id: number, itemIds: number[], stockType: number) =>
    send<Order>('POST', `${SO}/${id}/stock-type`, { itemIds, stockType }),
  complete: (id: number) => send<Order>('POST', `${SO}/${id}/complete`),
  // 手动创建的订单：收款直接登记在订单上
  uploadSlip: (
    id: number,
    files: File[],
    amount: number,
    paidDate: string,
    note?: string,
    paymentMethod?: string,
    receivedCny?: number,
    fee?: number,
  ) => {
    const form = new FormData();
    for (const f of files) form.append('files', f);
    form.append('amount', String(amount));
    form.append('paidDate', paidDate);
    if (paymentMethod) form.append('paymentMethod', paymentMethod);
    if (note) form.append('note', note);
    if (receivedCny) form.append('receivedCny', String(receivedCny));
    if (fee) form.append('fee', String(fee));
    return request<{ data: Order }>(`${SO}/${id}/slips`, {
      method: 'POST',
      data: form,
      requestType: 'form',
      ...quiet,
    }).then((r) => r.data);
  },
  deleteSlip: (id: number, slipId: number) =>
    send<Order>('DELETE', `${SO}/${id}/slips/${slipId}`),
  /** 水单附件的接口地址（交给附件预览弹窗） */
  slipFilePath: (id: number, slipId: number, index: number) =>
    `${SO}/${id}/slips/${slipId}/files/${index}`,
  confirmReceipt: (id: number, body: ConfirmReceiptBody) =>
    send<Order>('POST', `${SO}/${id}/receipts`, body),
  platformReceipt: (id: number, body: PlatformReceiptBody) =>
    send<Order>('POST', `${SO}/${id}/platform-receipts`, body),
  /** 手动订单抵扣客户余额 */
  applyCredit: (id: number, amount: number) =>
    send<Order>('POST', `${SO}/${id}/credit`, { amount }),
  claimable: (id: number) =>
    get<ReceiptRow[]>(`${SO}/${id}/claimable-receipts`),
  claimableFilePath: (id: number, receiptId: number, index: number) =>
    `${SO}/${id}/claimable-receipts/${receiptId}/files/${index}`,
  claim: (
    id: number,
    receiptId: number,
    slipId?: number,
    offsetAmount?: number,
  ) =>
    send<Order>('POST', `${SO}/${id}/claim`, {
      receiptId,
      slipId,
      offsetAmount,
    }),
  voidReceipt: (id: number, receiptId: number, reason: string) =>
    send<Order>('POST', `${SO}/${id}/receipts/${receiptId}/void`, { reason }),
};

/** 收款操作返回的详情（PI 或订单）都带收款状态 */
export type ReceiptResult = { receiptStatusName?: string };

/** 收款弹窗的操作对象：PI，或手动创建的订单（同一组接口，返回各自的详情） */
export interface ReceiptOwner<T> {
  no: string;
  /** 订单（PI）所属事业部：收款账户属于其他事业部时提示可能收错 */
  businessUnitId?: number;
  currencyCode: string;
  exchangeRate: number;
  totalAmount: number;
  receivedAmount?: number;
  /** 缺货退款抵扣的部分（openspec feedback-1229） */
  refundOffsetAmount?: number;
  remainingAmount?: number;
  receipts: Receipt[];
  credit?: CreditPanel;
  customerId?: number;
  /** 手动订单抵扣客户余额；PI 上的抵扣在编辑页填写 */
  applyCredit?: (amount: number) => Promise<T>;
  uploadSlip: (
    files: File[],
    amount: number,
    paidDate: string,
    note?: string,
    paymentMethod?: string,
    receivedCny?: number,
    /** 手续费（openspec feedback-1211）：填了客户实付人民币时为人民币，否则为单据币种 */
    fee?: number,
  ) => Promise<T>;
  confirmReceipt: (body: ConfirmReceiptBody) => Promise<T>;
  platformReceipt: (body: PlatformReceiptBody) => Promise<T>;
  claimable: () => Promise<ReceiptRow[]>;
  /** 候选到账附件的接口地址（交给附件预览弹窗） */
  claimableFilePath: (receiptId: number, index: number) => string;
  claim: (
    receiptId: number,
    slipId?: number,
    offsetAmount?: number,
  ) => Promise<T>;
}

export const piReceiptOwner = (pi: Pi): ReceiptOwner<Pi> => ({
  no: pi.piNo,
  businessUnitId: pi.businessUnitId,
  currencyCode: pi.currencyCode,
  exchangeRate: pi.exchangeRate,
  totalAmount: pi.version.totalAmount,
  receivedAmount: pi.receivedAmount,
  refundOffsetAmount: pi.refundOffsetAmount,
  remainingAmount: pi.remainingAmount,
  receipts: pi.receipts,
  credit: pi.credit,
  customerId: pi.customerId,
  uploadSlip: (...a) => piApi.uploadSlip(pi.id, ...a),
  confirmReceipt: (body) => piApi.confirmReceipt(pi.id, body),
  platformReceipt: (body) => piApi.platformReceipt(pi.id, body),
  claimable: () => piApi.claimable(pi.id),
  claimableFilePath: (receiptId, index) =>
    piApi.claimableFilePath(pi.id, receiptId, index),
  claim: (receiptId, slipId, offsetAmount) =>
    piApi.claim(pi.id, receiptId, slipId, offsetAmount),
});

export const orderReceiptOwner = (o: Order): ReceiptOwner<Order> => ({
  no: o.soNo,
  businessUnitId: o.businessUnitId,
  currencyCode: o.currencyCode,
  exchangeRate: o.exchangeRate,
  totalAmount: o.totalAmount,
  receivedAmount: o.receivedAmount,
  refundOffsetAmount: o.refundOffsetAmount,
  remainingAmount: o.remainingAmount,
  receipts: o.receipts,
  credit: o.credit,
  customerId: o.customerId,
  applyCredit: (amount) => orderApi.applyCredit(o.id, amount),
  uploadSlip: (...a) => orderApi.uploadSlip(o.id, ...a),
  confirmReceipt: (body) => orderApi.confirmReceipt(o.id, body),
  platformReceipt: (body) => orderApi.platformReceipt(o.id, body),
  claimable: () => orderApi.claimable(o.id),
  claimableFilePath: (receiptId, index) =>
    orderApi.claimableFilePath(o.id, receiptId, index),
  claim: (receiptId, slipId, offsetAmount) =>
    orderApi.claim(o.id, receiptId, slipId, offsetAmount),
});

export const chainApi = {
  get: (type: 'inquiry' | 'quotation' | 'pi' | 'order', id: number) =>
    get<Chain>('/api/v1/sales/chain', { type, id }),
};

export const bankOptionsApi = {
  /** 全部启用的资金账户（平台、个人、公司）；各单据按用途、币种、事业部再筛，见 utils/fundAccount */
  options: () => get<BankOption[]>('/api/v1/system/bank-accounts/options'),
};
