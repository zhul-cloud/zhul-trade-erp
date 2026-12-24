import { request } from '@umijs/max';
import type { ActualModelResult } from '@/components/DocFields/ActualModel';
import type { ItemRemarkResult } from '@/components/DocFields/ItemRemark';
import type { DocNotes } from '@/components/DocFiles';
import type { Attachment } from '@/pages/warehouse/service';
import { fileUrl } from '@/utils/fileLink';
import { scopedUrl } from '@/utils/listScope';

export { readBizError } from '@/pages/crm/opportunity/service';

// ---------------------------------------------------------------- 类型

export interface UploadedFile {
  fileKey: string;
  fileName: string;
  contentType: string;
  fileSize: number;
}

export interface InquiryAttachment {
  id: number;
  fileName: string;
  contentType: string;
  fileSize: number;
  /** 1-询盘附件、2-铭牌图片 */
  kind?: number;
  /** 铭牌图片对应的型号 ID，0 为未对应 */
  inquiryItemId?: number;
  /** AI 从询盘附件里识别出来、没有人工调整过的铭牌图片 */
  aiNameplate?: boolean;
}

/** 询价任务能看到的铭牌图片：任务内型号对应的，以及同一询盘单未对应型号的 */
export interface TaskNameplates {
  items: { itemId: number; files: InquiryAttachment[] }[];
  unmatched: InquiryAttachment[];
}

export interface CustomerInquiry {
  id: number;
  /** 到时由系统自动确认的，以及确认时间 */
  autoConfirmed?: boolean;
  autoConfirmedAt?: string | null;
  inquiryCode: string;
  /** 历史迁移的询盘单（只读） */
  migrated?: boolean;
  customerId: number;
  customerName: string;
  customerCountry: string;
  customerContact?: string;
  customerType: number;
  source: number;
  inquiryDate: string;
  quoteDeadline: string;
  urgent: boolean;
  /** 询盘等级（字典 inquiry_level 码值，越小越优先） */
  level: number;
  status: number;
  parseMode: number;
  /** 解析中且分批解析时：已解析批数 / 总批数；不分批时没有 */
  parseProgressDone?: number;
  parseProgressTotal?: number;
  /** 分批解析当前阶段：read / extract / merge / verify */
  parseProgressStage?: string;
  totalItemCount: number;
  /** 所有型号数量之和（不区分单位）；待确认时为 AI 识别结果 */
  totalQuantity: number;
  /** 第一个型号；未解析、解析中、解析失败时为空 */
  firstModel?: string;
  /** 品牌、一级品类，按型号数从多到少 */
  brands?: string[];
  categories?: string[];
  pricedItemCount: number;
  taskCount: number;
  timeoutTaskCount: number;
  pendingVerifyCount: number;
  needsReview: boolean;
  ownerId?: number;
  ownerName?: string;
  opportunityId?: number;
  /** 来源单号：「再下一单」的来源询盘；来源已删除时只有单号（openspec feedback-1211） */
  sourceInquiryId?: number;
  sourceInquiryCode?: string;
  createTime: string;
  updateTime: string;
  createBy?: string;
  updateBy?: string;
}

export interface PriceRecord {
  id: number;
  brand: string;
  model: string;
  /** 询价平台、店铺：没有「查看货源信息」权限时为空 */
  channel?: number | null;
  shopName?: string | null;
  noStock: boolean;
  /** 内部无货原因名称；没有填原因时为空 */
  noStockReasonName?: string;
  currencyCode: string;
  unitPrice?: number;
  unitPriceCny?: number;
  taxIncluded: boolean;
  /** 税率百分比；含税时 unitPrice 为含税价，unitPriceCny 为换算后的不含税价 */
  taxRate?: number;
  itemCondition: number;
  /** 货期码值，见字典 inquiry_lead_time；0 为未填 */
  leadTime: number;
  note: string;
  /** 该采购对该型号的推荐报价 */
  recommended?: boolean;
  /** 报价后补充的记录 */
  supplement?: boolean;
  /** 是否包邮 */
  freeShipping?: boolean;
  /** 回价附件，有「查看货源信息」权限时才有 */
  attachments?: QuoteFile[];
  quotedBy: number;
  quotedByName?: string;
  quotedAt?: string;
  daysAgo?: number;
  customerInquiryId?: number;
  customerInquiryCode?: string;
}

export interface InquiryItem {
  id: number;
  lineNo: number;
  brand: string;
  brandKey: string;
  category: string;
  /** 关联的品类（细分或一级），关联不上时为空 */
  categoryId?: number | null;
  /** 分组键：品牌 + 一级品类（没关联品类时按品类文字），与询价任务拆分一致 */
  groupKey: string;
  originalModel: string;
  confirmedModel: string;
  /** 订货号（物料号、料号），辅助识别；多个用英文逗号分隔 */
  orderCode?: string;
  confidence: number;
  correctionNote: string;
  quantity: number;
  unit: string;
  description: string;
  /** 英文描述（给客户看的单据用） */
  descriptionEn?: string;
  lifecycle: number;
  replacementModel: string;
  difficulty: number;
  priceSource: number;
  quoteStatus: number;
  sourcingTaskId?: number;
  taskCode?: string;
  selectedQuote?: PriceRecord;
  noStockNote?: string;
  /** 内部无货原因名称；没有填原因时为空 */
  noStockReasonName?: string;
  /** 采购上传的实物图，可以发给客户 */
  photos?: Attachment[];
  /** 已报给客户（出现在已发送及之后的报价单中） */
  quoted?: boolean;
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  itemRemarkBy?: string;
  itemRemarkAt?: string | null;
  /** 真实型号（业务员或采购填写，单据型号以它为准） */
  actualModel?: string;
  /** 真实型号最后修改人与时间 */
  actualModelBy?: string;
  actualModelAt?: string | null;
  /** 建档状态：0-未处理、1-已建档、2-候选中、3-待回填真实型号 */
  archiveStatus?: number;
  archiveStatusName?: string;
  /** 已建档时关联的商品 */
  productId?: number | null;
}

export interface TaskBrief {
  id: number;
  taskCode: string;
  brand: string;
  category: string;
  itemCount: number;
  pricedCount: number;
  status: number;
  timeout: boolean;
  firstAssignedAt?: string;
  assigneeNames: string[];
  returnReason: number;
  returnNote: string;
  /** 待业务处理：距自动转给采购的分钟数 */
  salesRemainingMinutes?: number;
  /** 当前账号是询盘负责人且任务待业务处理 */
  canTransfer?: boolean;
  /** 可以转采购且能打开我的询价 */
  canClaim?: boolean;
  /** 业务员自询 */
  selfSourcing?: boolean;
  /** 待分配且延后中：回来的日期与原因 */
  deferUntil?: string;
  deferReason?: string;
}

export interface InquiryDetail {
  inquiry: CustomerInquiry;
  rawContent: string;
  parseError: string;
  /** 解析中途自动切换了 AI 连接方式时：最后使用的方式（如 api:openai）与切换记录 */
  parseUsedConnection?: string | null;
  parseFailovers?: { connection: string; reason: string; at?: number }[] | null;
  /** 询盘备注：只在系统内显示，在「备注与附件」卡里修改 */
  remark: string;
  /** 录入、追加时的原始附件（供 AI 解析） */
  attachments: InquiryAttachment[];
  /** 录入之后补充的附件（备注与附件卡），不参与解析（openspec quote-pi-inquiry-docs） */
  files?: Attachment[];
  /** 能否改备注、增删补充附件：历史迁移的只读 */
  docEditable?: boolean;
  /** 铭牌图片（含追加的），inquiryItemId 为对应的型号 */
  nameplates: InquiryAttachment[];
  items: InquiryItem[];
  tasks: TaskBrief[];
  /** 未完成的追加型号 */
  openAppend?: InquiryAppend | null;
  opportunityCode?: string;
  opportunityStageName?: string;
}

export interface PriceMatch {
  /** 品牌匹配键（按品牌及别名识别），拆分预览按它分组 */
  brandKey: string;
  sameBrand: PriceRecord[];
  otherBrands: PriceRecord[];
  defaultQuoteId?: number;
}

export interface DraftRow {
  brand: string;
  category: string;
  /** 关联的品类：AI 解析或从下拉选中时有值；手填文字时为空，确认时由后端按文字匹配 */
  categoryId?: number | null;
  originalModel?: string;
  confirmedModel: string;
  /** 订货号（物料号、料号），辅助识别；多个用英文逗号分隔 */
  orderCode?: string;
  confidence: number;
  correctionNote?: string;
  quantity: number;
  unit?: string;
  description?: string;
  /** 英文描述（给客户看的单据用） */
  descriptionEn?: string;
  lifecycle: number;
  replacementModel?: string;
  difficulty: number;
  inquiryScript?: string;
  searchKeywords?: string[];
  match?: PriceMatch;
  /** 这一行对应的铭牌图片（附件 ID） */
  nameplateIds?: number[];
}

/** 未完成的追加型号：1-解析中、2-待确认、3-解析失败 */
export interface InquiryAppend {
  id: number;
  status: number;
  /** 1-AI、2-手动 */
  parseMode: number;
  parseError?: string;
  rawContent?: string;
  createTime?: string;
}

export interface Draft {
  inquiry: CustomerInquiry;
  /** 追加型号的批次 ID；首次确认时为空 */
  appendId?: number;
  rawContent: string;
  attachments: InquiryAttachment[];
  /** 这次录入或追加的铭牌图片 */
  nameplates: InquiryAttachment[];
  rows: DraftRow[];
  /** AI 没能解析的部分（大附件分批解析时）；手动录入或没有时为空 */
  unparsed?: UnparsedPart[];
  /** 到这个时间还没确认就自动确认；没有计划时为空 */
  autoConfirmAt?: string | null;
  /** 到时也不会自动确认的原因；可以自动确认时为空 */
  autoConfirmBlock?: string | null;
}

/** 未解析的部分：文件名、范围（如「第 15 页」，整个文件时为空）、原因 */
export interface UnparsedPart {
  file: string;
  range?: string;
  reason: string;
}

export interface ConfirmRow extends Omit<DraftRow, 'match'> {
  reuseQuoteId?: number | null;
}

export interface InquiryQuery {
  keyword?: string;
  statusList?: number[];
  source?: number;
  ownerId?: number;
  customerType?: number;
  inquiryDateFrom?: string;
  inquiryDateTo?: string;
  urgentOnly?: boolean;
  timeoutOnly?: boolean;
  level?: number;
  minItemCount?: number;
  maxItemCount?: number;
  minTotalQuantity?: number;
  maxTotalQuantity?: number;
  sortField?: 'level' | 'totalItemCount' | 'totalQuantity';
  sortOrder?: 'asc' | 'desc';
}

export interface SubmitPayload {
  /** 询盘等级（字典 inquiry_level 码值），默认 3-B */
  level?: number;
  customerId: number;
  source: number;
  inquiryDate?: string;
  quoteDeadline?: string;
  urgent?: boolean;
  rawContent?: string;
  attachments?: { fileKey: string; fileName: string }[];
  /** 铭牌图片：只收 JPG、PNG，采购能看到 */
  nameplates?: { fileKey: string; fileName: string }[];
  opportunityId?: number;
  /** 再下一单：来源询盘，传入时内容与附件可以为空 */
  sourceInquiryId?: number;
  remark?: string;
}

export interface Purchaser {
  id: number;
  name: string;
  partTime: boolean;
  activeTasks: number;
  timeoutTasks: number;
}

export interface BoardTask {
  id: number;
  taskCode: string;
  customerInquiryId: number;
  /** 所属业务员（询盘单负责人） */
  salesId?: number;
  salesName?: string;
  /** 询盘等级（字典 inquiry_level 码值） */
  level?: number;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 兼职采购看不到，为空 */
  customerName?: string;
  /** 业务员在询盘单上写的备注；兼职采购没有 */
  inquiryRemark?: string;
  quoteDeadline?: string;
  /** 回价是否还能修改（业务员报价后为 false） */
  editable?: boolean;
  brand: string;
  category: string;
  itemCount: number;
  pricedCount: number;
  urgent: boolean;
  status: number;
  timeout: boolean;
  waitingMinutes?: number;
  firstAssignedAt?: string;
  returnReason: number;
  returnReasonLabel?: string;
  returnNote?: string;
  returnedByName?: string;
  /** 退回时间（已退回页签） */
  returnedAt?: string;
  /** 型号存疑退回、等业务员核实（已退回页签，不能分配） */
  awaitingVerify?: boolean;
  /** 业务员自询的回价人 */
  selfSourcedBy?: string;
  recommendedId?: number;
  recommendedName?: string;
  recommendReason?: string;
  assignees: Purchaser[];
  /** 待审核页签：有待审核回价的型号数、最早一批提交时间与已等待分钟数、提交的兼职采购 */
  reviewItemCount?: number;
  reviewSubmittedAt?: string;
  reviewWaitingMinutes?: number;
  reviewBuyerNames?: string[];
}

export interface Board {
  stats: {
    unassigned: number;
    longestWaitingMinutes: number;
    sourcing: number;
    multiAssigned: number;
    timeout: number;
    returned: number;
    returnedForDoubt: number;
    timeoutHours: number;
    urgentTimeoutHours: number;
    autoAssign: boolean;
    /** 已回价、业务员还没报价的任务数 */
    done?: number;
    /** 有兼职回价待审核的任务数、型号数，最早一批已等待分钟数 */
    pendingReview?: number;
    pendingReviewItems?: number;
    longestReviewMinutes?: number;
    /** 延后中的待分配任务数（不计入 unassigned） */
    deferred?: number;
  };
  /** 当前页签的任务总数 */
  total: number;
  /** 当前页签按品牌的汇总，覆盖全部页 */
  brands: BrandGroup[];
  /** 当前页的任务 */
  tasks: BoardTask[];
  purchasers: Purchaser[];
  /** 页签数字：按搜索与采购员筛选后统计（stats 不受筛选影响） */
  tabs?: {
    unassigned: number;
    sourcing: number;
    review: number;
    done: number;
    deferred?: number;
    /** 已退回：型号存疑、等业务员核实 */
    returned?: number;
  };
  /** 「已延后」：同一询盘、延后到同一天的任务合成一行 */
  deferredGroups?: DeferredGroup[];
}

export interface DeferredGroup {
  deferUntil: string;
  customerInquiryId: number;
  inquiryCode: string;
  level?: number;
  customerName?: string;
  salesName?: string;
  taskIds: number[];
  /** 只有一个任务时的编号、品牌、品类 */
  taskCode?: string;
  brand?: string;
  category?: string;
  taskCount: number;
  itemCount: number;
  /** 这张询盘待分配的任务都延后了 */
  wholeInquiry: boolean;
  reason?: string;
  deferByName?: string;
  deferTime?: string;
}

/** 延后整张询盘前的确认信息 */
export interface DeferPreview {
  customerInquiryId: number;
  inquiryCode: string;
  level?: number;
  customerName?: string;
  salesName?: string;
  taskCount: number;
  itemCount: number;
  /** 不在待分配、不受影响的任务数 */
  otherCount: number;
}

/** 询价分配「全部」页签的一行 */
export interface BoardHistoryRow {
  id: number;
  taskCode: string;
  customerInquiryId: number;
  inquiryCode?: string;
  brand: string;
  itemCount: number;
  urgent?: boolean;
  /** 当前在办的在前，被改派掉的在后 */
  purchaserNames: string[];
  /** 1-待分配、2-询价中、3-已回价、4-已报价、5-已关闭 */
  state: number;
  stateName: string;
  salesHandling?: boolean;
  completedAt?: string;
  createTime?: string;
  createBy?: string;
  updateTime?: string;
  updateBy?: string;
}

export interface BoardHistoryQuery {
  keyword?: string;
  purchaserId?: number;
  state?: number;
  dateFrom?: string;
  dateTo?: string;
  page: number;
  pageSize: number;
}

/** 品牌分组汇总（覆盖全部页），用于分页后的组头 */
export interface BrandGroup {
  brand: string;
  total: number;
  urgent: number;
  timeout: number;
  /** 待分配：最久已等分钟数；待认领：最早自动转给采购的剩余分钟数 */
  minutes?: number;
}

export interface RulePreview {
  taskId: number;
  taskCode: string;
  brand: string;
  category: string;
  assigneeId?: number;
  assigneeName?: string;
  basis: string;
}

export interface AssignRule {
  id: number;
  priority: number;
  matchType: number;
  matchValues: string[];
  assigneeId: number;
  assigneeName?: string;
  status: number;
  hits: number;
}

export interface MyTask {
  id: number;
  taskCode: string;
  /** 所属业务员（询盘单负责人） */
  salesId?: number;
  salesName?: string;
  /** 询盘等级（字典 inquiry_level 码值） */
  level?: number;
  /** 1-新客户、2-老客户 */
  customerType?: number;
  /** 兼职采购看不到，为空 */
  customerName?: string;
  quoteDeadline?: string;
  /** 回价是否还能修改（业务员报价后为 false） */
  editable?: boolean;
  brand: string;
  category: string;
  itemCount: number;
  filledCount: number;
  status: number;
  urgent: boolean;
  timeout: boolean;
  remainingMinutes?: number;
  assignedAt?: string;
  /** 任务更新时间与本人最近一次保存回价时间的较晚者 */
  updateTime?: string;
  shared: boolean;
  /** 业务员自询 */
  selfSourcing?: boolean;
  /** 最近一次退回 */
  returnReasonLabel?: string;
  returnNote?: string;
  returnedByName?: string;
  /** 回价需审核的账号：本人待审核的型号数；没有要做的型号且有待审核时为「审核中」 */
  pendingReviewCount?: number;
  /** 本人被退回、还要修改重新提交的型号数 */
  rejectedCount?: number;
  reviewing?: boolean;
}

/** 接手人看到的上一轮记录；兼职看不到价格 */
export interface PreviousQuote {
  quotedByName?: string;
  /** 改派前只保存、没有提交的记录 */
  draft?: boolean;
  noStock: boolean;
  /** 内部无货原因名称；没有填原因时为空 */
  noStockReasonName?: string;
  channel: number;
  shopName?: string;
  note?: string;
  unitPriceCny?: number;
  currencyCode?: string;
}

/** 询盘负责人待认领的任务 */
export interface SalesPendingTask {
  id: number;
  taskCode: string;
  customerInquiryId: number;
  inquiryCode: string;
  level?: number;
  customerName?: string;
  quoteDeadline?: string;
  urgent: boolean;
  brand: string;
  category: string;
  itemCount: number;
  remainingMinutes: number;
}

/** 待认领：当前页任务 + 全部页的品牌汇总 */
export interface SalesPending {
  total: number;
  brands: BrandGroup[];
  tasks: SalesPendingTask[];
}

/** 按型号退回前的预览 */
export interface ReturnPreview {
  pendingReview: boolean;
  /** 还有其他采购在比价：退回只是退出比价 */
  othersActive?: boolean;
  rows: {
    itemId: number;
    model: string;
    quantity: number;
    quoteStatus: number;
    must: boolean;
    locked: boolean;
    lockedQuotationNo?: string;
    checkedChannels: string;
    unitPriceCny?: number;
    currencyCode?: string;
  }[];
  drafts: { quotationNo: string; models: string[] }[];
}

export interface MyQuote {
  id: number;
  channel: number;
  shopName: string;
  supplierId?: number;
  unitPrice?: number;
  taxIncluded: boolean;
  /** 税率百分比；含税时 unitPrice 为含税价，unitPriceCny 为换算后的不含税价 */
  taxRate?: number;
  itemCondition: number;
  leadTime: number;
  note: string;
  recommended?: boolean;
  /** 报价后补充的记录 */
  supplement?: boolean;
  /** 能否删除：只有本人补充、还没被报价单取用的可以 */
  deletable?: boolean;
  /** 已取用这条回价的报价单编号 */
  usedByQuotationNo?: string | null;
  noStock: boolean;
  /** 内部无货原因（字典值） */
  noStockReason?: number;
  /** 内部无货原因名称；没有填原因时为空 */
  noStockReasonName?: string;
  /** 是否包邮，默认包邮 */
  freeShipping?: boolean;
  /** 回价附件（截图、报价单） */
  attachments?: QuoteFile[];
  /** 1-草稿、2-已提交、3-待审核、4-已作废 */
  status: number;
  /** 作废原因（status=4）或退回原因（被退回的草稿） */
  reviewNote?: string;
  quotedAt?: string;
}

export interface MyTaskItem {
  id: number;
  model: string;
  /** 订货号（物料号、料号），辅助识别 */
  orderCode?: string;
  originalModel: string;
  quantity: number;
  unit: string;
  description: string;
  /** 英文描述（给客户看的单据用） */
  descriptionEn?: string;
  lifecycle: number;
  replacementModel: string;
  difficulty: number;
  inquiryScript: string;
  searchKeywords: string[];
  quotes: MyQuote[];
  quoteStatus?: number;
  /** 型号实物图；photoEditable 为能否上传、删除（已回价、询盘没取消） */
  photos?: Attachment[];
  photoEditable?: boolean;
  /** 上一轮记录 */
  previous?: PreviousQuote[];
  /** 历史询价摘要：DEAL 最近成交、QUOTE 最近询价，没有时为空 */
  historyKind?: 'DEAL' | 'QUOTE';
  historyPrice?: number;
  historyDate?: string;
  /** 已报给客户（出现在已发送及之后的报价单中），回价只读 */
  locked?: boolean;
  /** 能否补充新渠道价：已报给客户、还没开 PI */
  supplementAllowed?: boolean;
  /** 不能补充的原因，如已开 PI */
  supplementBlocked?: string;
  /** 采购成本价由采购负责人手动指定；回价需审核的账号为空 */
  costManual?: boolean | null;
  /** 兼职回价的审核状态：1-待审核、2-已通过、3-被退回 */
  reviewStatus?: number;
  reviewNote?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  /** 真实型号（业务员或采购填写，单据型号以它为准） */
  actualModel?: string;
  /** 真实型号最后修改人与时间 */
  actualModelBy?: string;
  actualModelAt?: string | null;
  /** 建档状态：0-未处理、1-已建档、2-候选中、3-待回填真实型号 */
  archiveStatus?: number;
  archiveStatusName?: string;
  /** 已建档时关联的商品 */
  productId?: number | null;
}

export interface QuoteEntry {
  channel: number;
  shopName?: string;
  /** 渠道为供应商时必填 */
  supplierId?: number;
  unitPrice?: number | null;
  taxIncluded?: boolean;
  /** 含税时的税率（百分比整数），不传按 13 */
  taxRate?: number;
  itemCondition?: number;
  leadTime?: number;
  note?: string;
  /** 推荐报价，同一型号最多一条；都不标时按全新原装最低价自动推荐 */
  recommended?: boolean;
  /** 是否包邮，不传按包邮 */
  freeShipping?: boolean;
  /** 附件 ID：新上传的或这条回价原有的 */
  attachmentIds?: number[];
}

/** 回价附件（图片或 PDF） */
export interface QuoteFile {
  id: number;
  kind: number;
  fileName: string;
  fileSize: number;
  contentType: string;
}

/** 型号历史询价明细 */
export interface ItemHistoryDetail {
  deals: { price: number; date: string; poNo: string; supplierName?: string }[];
  quotes: {
    price: number;
    date: string;
    channelName?: string;
    shopName?: string;
    conditionName?: string;
    leadTimeName?: string;
    freeShipping: boolean;
  }[];
}

/** 粘贴报价识别出的一行（不落库，预览修改后填进草稿） */
export interface PasteRow {
  raw: string;
  itemId?: number | null;
  model?: string | null;
  unitPrice?: number | null;
  taxIncluded: boolean;
  taxRate?: number | null;
  itemCondition: number;
  leadTime: number;
  note: string;
  status: 'MATCHED' | 'UNMATCHED' | 'NO_PRICE';
  /** 型号已报给客户，回价不能再修改 */
  locked: boolean;
  /** AI 识别才有：确定 / 请核对 */
  confidence?: 'SURE' | 'CHECK';
  /** 含税时的不含税价（含税价 ÷ (1 + 税率)，两位小数四舍五入）；不含税时等于单价 */
  unitPriceExTax?: number | null;
}

/** AI 识别：原文里属于本人其他待处理任务的型号 */
export interface PasteOtherTask {
  taskId: number;
  taskCode: string;
  brand?: string;
  category?: string;
  modelCount: number;
}

export interface PastePreview {
  rows: PasteRow[];
  common: string;
  otherTasks?: PasteOtherTask[];
  unknownModels?: string[];
}

export interface PasteAiState {
  aiTaskId: number;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  errorMessage?: string;
  preview?: PastePreview;
}

export interface ItemQuotes {
  itemId: number;
  noStock?: boolean;
  /** 内部无货原因（字典值），提交时无货必填 */
  noStockReason?: number;
  noStockNote?: string;
  /** 无货时的附件 ID，最多 5 个 */
  noStockAttachmentIds?: number[];
  quotes?: QuoteEntry[];
  /** 采购核实的生产状态（1-在产、2-停产、3-待查），不传表示不改 */
  lifecycle?: number;
  replacementModel?: string;
}

export interface ImportRow {
  position: string;
  itemId?: number;
  model: string;
  channel: number;
  shopName: string;
  rawPrice: string;
  unitPrice?: number;
  /** 单价里写了「含税」 */
  taxIncluded?: boolean;
  taxRate?: number;
  noStock: boolean;
  itemCondition: number;
  rawCondition: string;
  leadTime: number;
  rawLeadTime: string;
  note: string;
  problems: string[];
}

export interface ImportFile {
  fileName: string;
  fileKey?: string;
  rejectReason?: string;
  taskId?: number;
  taskCode?: string;
  brand?: string;
  category?: string;
  assigneeId?: number;
  assigneeName?: string;
  rows: ImportRow[];
}

export interface PriceHistoryGroup {
  brand: string;
  model: string;
  category?: string;
  brandKey: string;
  modelKey: string;
  minPriceCny?: number;
  maxPriceCny?: number;
  recordCount: number;
  lastQuotedAt?: string;
  daysAgo?: number;
  records: PriceRecord[];
}

// ---------------------------------------------------------------- 请求

const quiet = { skipErrorHandler: true } as const;
/** 撤回回价前的预览：会撤回的型号、已报给客户不能撤回的型号、用了这些价格的草稿报价单 */
export interface WithdrawPreview {
  models: string[];
  locked: { model: string; quotationNo: string }[];
  drafts: { quotationNo: string; models: string[] }[];
}

/** 新建询盘时可关联的商机（这个客户进行中的商机） */
export interface UpdatePayload {
  source: number;
  inquiryDate: string;
  quoteDeadline: string;
  urgent: boolean;
  opportunityId?: number;
  /** 保留的已有附件（含铭牌图片），不在里面的删除 */
  keepAttachmentIds: number[];
  attachments: { fileKey: string; fileName: string }[];
  /** 补传的铭牌图片：不解析，先未对应型号 */
  nameplates?: { fileKey: string; fileName: string }[];
  remark?: string;
}

export interface OpportunityOption {
  id: number;
  opportunityCode: string;
  stageCode: string;
  stageName: string;
  firstContactDate?: string;
  /** 需求摘要：作为原始内容带入询盘 */
  demandSummary?: string;
  attachments: { id: number; fileName: string; fileSize: number }[];
}

/** 引用询盘单、未取消或作废的下游单据；有任一条时询盘不能删除 */
export interface InquiryDownstream {
  kind: 'TASK' | 'QUOTATION' | 'PI' | 'ORDER';
  id: number;
  no: string;
  statusName: string;
}

const get = <T>(url: string, params?: object) =>
  request<{ data: T }>(url, { method: 'GET', params, ...quiet }).then(
    (r) => r.data,
  );
const send = <T>(method: string, url: string, data?: unknown) =>
  request<{ data: T }>(url, { method, data, ...quiet }).then((r) => r.data);
const upload = <T>(url: string, field: string, files: File[]) => {
  const data = new FormData();
  for (const f of files) data.append(field, f);
  return request<{ data: T }>(url, {
    method: 'POST',
    data,
    requestType: 'form',
    ...quiet,
  }).then((r) => r.data);
};
const blob = (url: string, params: object) =>
  request<Blob>(url, {
    method: 'GET',
    params,
    responseType: 'blob',
    getResponse: true,
    ...quiet,
  });

const INQ = '/api/v1/inquiry/customer-inquiries';
const BOARD = '/api/v1/inquiry/sourcing-board';
const MY = '/api/v1/inquiry/my-tasks';

/** 下载接口返回的文件：从响应头取文件名后触发浏览器下载（request 基于 axios，getResponse 时返回完整响应） */
const saveBlob = async (p: Promise<unknown>, fallback: string) => {
  const res = (await p) as {
    data: Blob;
    headers: Record<string, string | undefined>;
  };
  // 出错时接口返回的是 JSON 提示而不是文件
  if (res.data.type.includes('json')) {
    const body = JSON.parse(await res.data.text()) as { message?: string };
    throw new Error(body.message || '下载失败，请稍后重试');
  }
  const disposition = res.headers?.['content-disposition'] ?? '';
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallback;
  const url = window.URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
};

/** 列表「查看」弹窗的一行型号 */
export interface InquiryModelLine {
  brand: string;
  model: string;
  category: string;
  quantity?: number;
  unit?: string;
}

export const inquiryApi = {
  transferTasks: (taskIds: number[]) =>
    send<void>(
      'POST',
      '/api/v1/inquiry/customer-inquiries/sourcing-tasks/transfer',
      {
        taskIds,
      },
    ),
  upload: (file: File) =>
    upload<UploadedFile>(`${INQ}/attachments`, 'file', [file]),
  opportunityOptions: (customerId: number) =>
    get<OpportunityOption[]>(`${INQ}/opportunity-options`, { customerId }),
  copyFromOpportunity: (opportunityId: number, attachmentId: number) =>
    send<UploadedFile>('POST', `${INQ}/attachments/from-opportunity`, {
      opportunityId,
      attachmentId,
    }),
  customerType: (customerId: number) =>
    get<{
      customerType: number;
      wonCount: number;
      lastWonDate?: string;
      /** 客户档案的来源渠道 */
      sourceChannel?: number;
    }>(`${INQ}/customer-type`, { customerId }),
  priceMatch: (brand: string, model: string) =>
    get<PriceMatch>(`${INQ}/price-match`, { brand, model }),
  submit: (data: SubmitPayload) => send<CustomerInquiry>('POST', INQ, data),
  page: (
    query: InquiryQuery & { page: number; pageSize: number },
    mine?: boolean,
  ) =>
    send<{ records: CustomerInquiry[]; total: number }>(
      'POST',
      scopedUrl(`${INQ}/page`, mine),
      query,
    ),
  detail: (id: number) => get<InquiryDetail>(`${INQ}/${id}`),
  /** 询盘自动确认的小时数，0 为关闭 */
  autoConfirm: () => get<{ hours: number }>(`${INQ}/auto-confirm`),
  setAutoConfirm: (hours: number) =>
    send<{ hours: number }>('PUT', `${INQ}/auto-confirm`, { hours }),
  /** 正在修改时顺延自动确认，返回新的时间；没有计划时为空 */
  deferAutoConfirm: (id: number) =>
    send<string | null>('POST', `${INQ}/${id}/defer-auto-confirm`),
  models: (id: number) => get<InquiryModelLine[]>(`${INQ}/${id}/models`),
  /** 列表「查看」弹窗分页 */
  modelsPage: (id: number, page: number, pageSize: number) =>
    get<{ total: number; records: InquiryModelLine[] }>(
      `${INQ}/${id}/models/page`,
      { page, pageSize },
    ),
  /** 附件的临时访问链接（10 分钟有效），可直接用于预览 */
  attachmentBlobUrl: (id: number, attachmentId: number) =>
    fileUrl(`${INQ}/${id}/attachments/${attachmentId}`),
  /** 附件接口地址（不含 /url），给预览组件取签名链接 */
  attachmentEndpoint: (id: number, attachmentId: number) =>
    `${INQ}/${id}/attachments/${attachmentId}`,
  /** 业务员填写或清空真实型号；还没发出的下游单据一起改 */
  saveActualModel: (id: number, itemId: number, actualModel: string) =>
    send<ActualModelResult>(
      'PUT',
      `${INQ}/${id}/items/${itemId}/actual-model`,
      { actualModel },
    ),
  /** 业务员写或清空型号备注（openspec item-remark） */
  saveItemRemark: (id: number, itemId: number, remark: string) =>
    send<ItemRemarkResult>('PUT', `${INQ}/${id}/items/${itemId}/remark`, {
      remark,
    }),
  /** 备注与补充附件：补充附件走 /files，与原始附件（/attachments）分开 */
  saveRemark: (id: number, remark: string) =>
    send<DocNotes>('PUT', `${INQ}/${id}/remark`, { remark }),
  attachFiles: (id: number, ids: number[]) =>
    send<DocNotes>('POST', `${INQ}/${id}/files`, { ids }),
  removeFile: (id: number, attachmentId: number) =>
    send<DocNotes>('DELETE', `${INQ}/${id}/files/${attachmentId}`),
  /** 改铭牌图片对应的型号，0 为未对应 */
  linkNameplate: (id: number, attachmentId: number, inquiryItemId: number) =>
    send<void>('PUT', `${INQ}/${id}/nameplates/${attachmentId}`, {
      inquiryItemId,
    }),
  /** 询盘附件与铭牌图片互转 */
  changeKind: (id: number, attachmentId: number, nameplate: boolean) =>
    send<void>('PUT', `${INQ}/${id}/attachments/${attachmentId}/kind`, {
      nameplate,
    }),
  startParse: (id: number) =>
    send<CustomerInquiry>('POST', `${INQ}/${id}/start-parse`),
  retryParse: (id: number) =>
    send<CustomerInquiry>('POST', `${INQ}/${id}/retry-parse`),
  draft: (id: number) => get<Draft>(`${INQ}/${id}/draft`),
  confirm: (id: number, rows: ConfirmRow[]) =>
    send<void>('POST', `${INQ}/${id}/confirm`, { rows }),
  startAppend: (
    id: number,
    body: {
      rawContent?: string;
      attachments?: { fileKey: string; fileName: string }[];
      nameplates?: { fileKey: string; fileName: string }[];
      manual?: boolean;
    },
  ) => send<InquiryAppend>('POST', `${INQ}/${id}/appends`, body),
  retryAppend: (id: number, appendId: number) =>
    send<InquiryAppend>('POST', `${INQ}/${id}/appends/${appendId}/retry`),
  appendDraft: (id: number, appendId: number) =>
    get<Draft>(`${INQ}/${id}/appends/${appendId}/draft`),
  confirmAppend: (id: number, appendId: number, rows: ConfirmRow[]) =>
    send<void>('POST', `${INQ}/${id}/appends/${appendId}/confirm`, { rows }),
  discardAppend: (id: number, appendId: number) =>
    send<void>('POST', `${INQ}/${id}/appends/${appendId}/discard`),
  /** 修改询盘：客户、询盘内容与型号不在这里改；补传的附件只保存，不解析 */
  update: (id: number, data: UpdatePayload) =>
    send<void>('PUT', `${INQ}/${id}`, data),
  cancel: (id: number) => send<void>('PUT', `${INQ}/${id}/cancel`),
  downstream: (id: number) =>
    get<InquiryDownstream[]>(`${INQ}/${id}/downstream`),
  remove: (id: number) => send<void>('DELETE', `${INQ}/${id}`),
  updateLevel: (id: number, level: number) =>
    send<void>('PUT', `${INQ}/${id}/level`, { level }),
  reviewed: (id: number) => send<void>('POST', `${INQ}/${id}/reviewed`),
  /** 等业务员核实的询价任务（采购以型号存疑退回） */
  returnedTasks: (id: number) =>
    get<ReturnedTask[]>(`${INQ}/${id}/returned-tasks`),
  /** 核实型号：填真实型号、补铭牌照片，任务回到待分配 */
  verifyReturned: (id: number, data: VerifyReturnedPayload) =>
    send<void>('POST', `${INQ}/${id}/verify-returned`, data),
};

export const boardApi = {
  board: (
    status: number,
    page: number,
    pageSize: number,
    filter: { keyword?: string; purchaserId?: number } = {},
  ) => get<Board>(BOARD, { status, page, pageSize, ...filter }),
  /** 「全部」页签：全部询价任务，含已报价、已关闭 */
  history: (q: BoardHistoryQuery) =>
    get<{ total: number; records: BoardHistoryRow[] }>(`${BOARD}/all`, q),
  purchasers: () => get<Purchaser[]>(`${BOARD}/purchasers`),
  taskDetail: (id: number) => get<BoardTaskDetail>(`${BOARD}/tasks/${id}`),
  nameplates: (id: number) =>
    get<TaskNameplates>(`${BOARD}/tasks/${id}/nameplates`),
  nameplateEndpoint: (id: number, attachmentId: number) =>
    `${BOARD}/tasks/${id}/nameplates/${attachmentId}`,
  itemHistory: (itemId: number) =>
    get<ItemHistoryEntry[]>(`${BOARD}/items/${itemId}/history`),
  reviewDetail: (taskId: number) =>
    get<ReviewDetail>(`${BOARD}/reviews/${taskId}`),
  approveReview: (taskId: number, items: ReviewApproveItem[]) =>
    send<void>('POST', `${BOARD}/reviews/${taskId}/approve`, { items }),
  rejectReview: (
    taskId: number,
    items: { itemId: number; quotedBy: number }[],
    reason: string,
  ) =>
    send<void>('POST', `${BOARD}/reviews/${taskId}/reject`, { items, reason }),
  /** 指定采购成本价；quoteId 为 null 时恢复按推荐自动取 */
  setCostQuote: (itemId: number, quoteId: number | null) =>
    send<void>('PUT', `${BOARD}/items/${itemId}/cost-quote`, { quoteId }),
  assign: (taskIds: number[], assigneeId: number) =>
    send<void>('POST', `${BOARD}/assign`, { taskIds, assigneeId }),
  assignRecommended: (taskIds: number[]) =>
    send<void>('POST', `${BOARD}/assign-recommended`, { taskIds }),
  reassign: (taskId: number, assigneeId: number) =>
    send<void>('POST', `${BOARD}/tasks/${taskId}/reassign`, { assigneeId }),
  addAssignee: (taskId: number, assigneeId: number) =>
    send<void>('POST', `${BOARD}/tasks/${taskId}/assignees`, { assigneeId }),
  /** 延后到某天：给任务 ID，或给询盘 ID 延后整张询盘的待分配任务 */
  defer: (body: {
    taskIds?: number[];
    customerInquiryId?: number;
    deferUntil: string;
    reason?: string;
  }) => send<void>('POST', `${BOARD}/defer`, body),
  undefer: (taskIds: number[]) =>
    send<void>('POST', `${BOARD}/undefer`, { taskIds }),
  deferPreview: (customerInquiryId: number) =>
    get<DeferPreview>(`${BOARD}/defer-preview`, { customerInquiryId }),
  rulePreview: (taskIds: number[]) =>
    send<RulePreview[]>('POST', `${BOARD}/rule-preview`, { taskIds }),
  assignByRule: (taskIds: number[]) =>
    send<void>('POST', `${BOARD}/assign-by-rule`, { taskIds }),
  rules: () =>
    get<{ autoAssign: boolean; rules: AssignRule[] }>(`${BOARD}/rules`),
  createRule: (data: Partial<AssignRule>) =>
    send<void>('POST', `${BOARD}/rules`, data),
  updateRule: (id: number, data: Partial<AssignRule>) =>
    send<void>('PUT', `${BOARD}/rules/${id}`, data),
  deleteRule: (id: number) => send<void>('DELETE', `${BOARD}/rules/${id}`),
  reorderRules: (ids: number[]) =>
    send<void>('PUT', `${BOARD}/rules/order`, ids),
  setAutoAssign: (enabled: boolean) =>
    send<void>('PUT', `${BOARD}/rules/auto-assign`, { enabled }),
  downloadPackage: (taskIds: number[]) =>
    saveBlob(
      blob(`${BOARD}/package`, { taskIds: taskIds.join(',') }),
      '询价包.xlsx',
    ),
  importPreview: (files: File[]) =>
    upload<ImportFile[]>(`${BOARD}/import/preview`, 'files', files),
  importConfirm: (files: unknown[]) =>
    send<void>('POST', `${BOARD}/import/confirm`, { files }),
};

export interface BoardTaskItem {
  /** 型号备注（业务员填写，只在系统内显示，openspec item-remark） */
  itemRemark?: string;
  id: number;
  model: string;
  originalModel: string;
  quantity: number;
  unit: string;
  description: string;
  /** 英文描述（给客户看的单据用） */
  descriptionEn?: string;
  lifecycle: number;
  replacementModel: string;
  difficulty: number;
  /** 1-待询价、2-已回价、3-无货 */
  quoteStatus: number;
  /** 当前采购成本价对应的询价记录 */
  selectedQuoteId?: number;
  /** 成本价是否由采购负责人手动指定 */
  costManual: boolean;
  quotes: PriceRecord[];
  /** 修改过的次数（修改回价 + 调整成本价），大于 0 时显示「修改记录」 */
  changeCount: number;
}

export interface ItemHistoryEntry {
  /** QUOTE-回价版本、COST-成本价调整、REVIEW-审核兼职回价 */
  type: 'QUOTE' | 'COST' | 'REVIEW';
  time: string;
  operatorName?: string;
  action: string;
  /** QUOTE：是否为该采购当前有效的版本 */
  current?: boolean;
  quotes?: PriceRecord[];
  note?: string;
}

/** 询价任务的一条流转记录 */
export interface TaskLog {
  fromStatus: number;
  fromStatusName?: string;
  toStatus: number;
  toStatusName?: string;
  action: string;
  note?: string;
  operatorName?: string;
  time: string;
}

export interface BoardTaskDetail {
  task: BoardTask;
  items: BoardTaskItem[];
  /** 流转记录，新的在前 */
  logs?: TaskLog[];
}

/** 询盘里等业务员核实的询价任务（采购以型号存疑退回） */
export interface ReturnedTask {
  taskId: number;
  taskCode: string;
  brand: string;
  category?: string;
  returnedByName?: string;
  returnedAt?: string;
  returnNote?: string;
  items: {
    itemId: number;
    model: string;
    actualModel?: string;
    quantity?: number;
    nameplates: { id: number; fileName: string }[];
  }[];
}

export interface VerifyReturnedPayload {
  taskId: number;
  note?: string;
  items: {
    itemId: number;
    actualModel?: string;
    nameplates: { fileKey: string; fileName: string }[];
  }[];
}

/** 待审核的一个型号：某位兼职采购提交的一批回价 */
export interface ReviewItem {
  itemId: number;
  model: string;
  originalModel: string;
  quantity: number;
  unit: string;
  description: string;
  /** 英文描述（给客户看的单据用） */
  descriptionEn?: string;
  quotedBy: number;
  quotedByName?: string;
  submittedAt?: string;
  quotes: PriceRecord[];
  /** 同品牌同型号询价记录最低价 */
  historyLowest?: PriceRecord;
  /** 报价后补充的回价：型号已报给客户 */
  supplement?: boolean;
  /** 报价后补充时，型号当前的采购成本价 */
  currentCost?: number | null;
  /** 不能通过、只能退回的原因，如已开 PI */
  approveBlocked?: string | null;
}

export interface ReviewDetail {
  task: BoardTask;
  items: ReviewItem[];
  /** 还没有任何回价的型号数 */
  unsubmittedCount: number;
}

export interface ReviewApproveItem {
  itemId: number;
  quotedBy: number;
  /** 审核时看到的全部记录，和后端不一致时拒绝 */
  quoteIds: number[];
  recommendedQuoteId?: number | null;
  voids: { quoteId: number; reason?: string }[];
}

export const myTaskApi = {
  nameplates: (id: number) => get<TaskNameplates>(`${MY}/${id}/nameplates`),
  nameplateEndpoint: (id: number, attachmentId: number) =>
    `${MY}/${id}/nameplates/${attachmentId}`,
  list: (done: boolean, keyword?: string) =>
    get<MyTask[]>(MY, { done, keyword: keyword || undefined }),
  /** 已回价：分页 */
  donePage: (page: number, pageSize: number, keyword?: string) =>
    get<{ total: number; records: MyTask[] }>(`${MY}/done`, {
      page,
      pageSize,
      keyword: keyword || undefined,
    }),
  history: (id: number, itemId: number) =>
    get<ItemHistoryDetail>(`${MY}/${id}/items/${itemId}/history`),
  detail: (id: number) =>
    get<{ task: MyTask; items: MyTaskItem[]; reviewRequired?: boolean }>(
      `${MY}/${id}`,
    ),
  save: (id: number, items: ItemQuotes[], submit: boolean) =>
    send<void>('PUT', `${MY}/${id}/quotes`, { items, submit }),
  pastePreview: (id: number, text: string) =>
    send<PastePreview>('POST', `${MY}/${id}/paste-preview`, { text }),
  /** 租户没开启 AI 时粘贴报价只有按规则识别 */
  pasteAiEnabled: () => send<boolean>('GET', `${MY}/paste-ai/enabled`),
  pasteAi: (id: number, text: string) =>
    send<PasteAiState>('POST', `${MY}/${id}/paste-ai`, { text }),
  pasteAiResult: (id: number, aiTaskId: number) =>
    send<PasteAiState>('GET', `${MY}/${id}/paste-ai/${aiTaskId}`),
  pasteAiCancel: (id: number, aiTaskId: number) =>
    send<void>('POST', `${MY}/${id}/paste-ai/${aiTaskId}/cancel`),
  /** 采购回填真实型号：离开输入框即保存，不受「已报给客户」限制 */
  saveActualModel: (id: number, itemId: number, actualModel: string) =>
    send<{
      actualModel: string;
      actualModelBy?: string;
      actualModelAt?: string | null;
      archiveStatus: number;
      archiveStatusName?: string;
    }>('PUT', `${MY}/${id}/items/${itemId}/actual-model`, { actualModel }),
  /** 报价后补充新渠道价：只新增记录，不改原来的回价 */
  supplement: (id: number, itemId: number, quotes: QuoteEntry[]) =>
    send<void>('POST', `${MY}/${id}/items/${itemId}/supplements`, { quotes }),
  removeSupplement: (id: number, itemId: number, quoteId: number) =>
    send<void>('DELETE', `${MY}/${id}/items/${itemId}/supplements/${quoteId}`),
  /** 给已回价的型号补传实物图，返回该型号的全部实物图 */
  addPhotos: (id: number, itemId: number, attachmentIds: number[]) =>
    send<Attachment[]>('POST', `${MY}/${id}/items/${itemId}/photos`, {
      attachmentIds,
    }),
  removePhoto: (id: number, itemId: number, attachmentId: number) =>
    send<Attachment[]>(
      'DELETE',
      `${MY}/${id}/items/${itemId}/photos/${attachmentId}`,
    ),
  returnTask: (id: number, reason: number, note?: string, itemIds?: number[]) =>
    send<void>('POST', `${MY}/${id}/return`, { reason, note, itemIds }),
  returnPreview: (id: number) =>
    get<ReturnPreview>(`${MY}/${id}/return-preview`),
  salesPending: (page: number, pageSize: number) =>
    get<SalesPending>(`${MY}/sales-pending`, { page, pageSize }),
  claim: (taskIds: number[]) => send<void>('POST', `${MY}/claim`, { taskIds }),
  withdrawPreview: (id: number) =>
    get<WithdrawPreview>(`${MY}/${id}/withdraw-preview`),
  withdraw: (id: number) => send<void>('POST', `${MY}/${id}/withdraw`),
  downloadPackage: (taskIds: number[]) =>
    saveBlob(
      blob(`${MY}/package`, { taskIds: taskIds.join(',') }),
      '询价包.xlsx',
    ),
  importPreview: (files: File[]) =>
    upload<ImportFile[]>(`${MY}/import/preview`, 'files', files),
  importConfirm: (files: unknown[]) =>
    send<void>('POST', `${MY}/import/confirm`, { files }),
};

export interface PriceQuoteBody {
  currencyCode: string;
  /** 毛利率（%）与单价二选一 */
  marginRate?: number;
  unitPrice?: number;
  quantity: number;
  condition?: number;
  leadTime: string;
}

/** 按询价记录算出的售价与文字，不保存 */
export interface PriceQuote {
  text: string;
  currencyCode: string;
  currencySymbol: string;
  unitPrice: number;
  costPrice: number;
  exchangeRate: number;
  marginRate?: number | null;
  floorMargin?: number | null;
  belowFloor: boolean;
  /** 询价记录自己的货况，红线按它取 */
  conditionName?: string;
  condition: number;
}

export const priceHistoryApi = {
  /** 按一条询价记录生成文字报价，不留报价单 */
  textQuote: (id: number, body: PriceQuoteBody) =>
    send<PriceQuote>(
      'POST',
      `/api/v1/inquiry/price-history/${id}/text-quote`,
      body,
    ),
  page: (query: {
    model?: string;
    brand?: string;
    itemCondition?: number;
    channel?: number;
    /** true 只看无货、false 只看有价 */
    noStock?: boolean;
    /** 一级品类（含细分） */
    categoryId?: number;
    /** 询盘客户、负责人：无货分析点客户 / 业务员跳过来 */
    customerId?: number;
    ownerId?: number;
    dateFrom?: string;
    dateTo?: string;
    page: number;
    pageSize: number;
  }) =>
    send<{ records: PriceHistoryGroup[]; total: number }>(
      'POST',
      '/api/v1/inquiry/price-history/page',
      query,
    ),
};
