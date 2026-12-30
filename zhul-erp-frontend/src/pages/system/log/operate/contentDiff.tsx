import { Table } from 'antd';
import React from 'react';
import { useAppTheme } from '@/theme/AppTheme';

/**
 * 操作日志详情的「字段 / 操作前 / 操作后」对照：日志内容是写入时的 before / after（各业务自己拼的键值），
 * 这里把常见的键翻成中文名，值转成可读文字，改动过的行加粗；没收录的键原样显示。原始 JSON 由页面的「查看原始数据」展开。
 * 中文名按各业务写日志时的含义（LogService.recordOperateLog 的调用处），新增常用键时在这里补。
 */
/**
 * 单据号的键：与后端 OperateLogDocs 的 NO_KEYS、CODE_KEYS 是同一份清单（列表「单据」列只取这些键），
 * 契约测试 operateLogDocKeys.test.ts 比对两边。中文名按目前写日志的业务：receiptNo 只有售后退货入库
 * （ReturnReceiptService）、requestNo 只有退款申请（RefundRequestService）在用，别的模块用同名键时要改名或另起键。
 */
export const DOC_FIELD_LABEL: Record<string, string> = {
  soNo: '销售订单',
  originalSoNo: '原销售订单',
  quotationNo: '报价单',
  piNo: 'PI',
  poNo: '采购订单',
  shNo: '出运单',
  obNo: '发货通知',
  sdNo: '发货单',
  grNo: '入库单',
  asNo: '售后单',
  returnNo: '销售退货单',
  receiptNo: '退货入库单',
  requestNo: '退款申请',
  refundNo: '退款单',
  settleNo: '结汇单',
  paymentNo: '付款单',
  reimburseNo: '报销单',
  expenseNo: '费用单',
  incomeNo: '其他收入',
  docNo: '单据号',
  sheetNo: '工资表',
  customerCode: '客户编码',
  inquiryCode: '询盘编号',
  opportunityCode: '商机编号',
  taskCode: '任务编号',
};

export const FIELD_LABEL: Record<string, string> = {
  reviewId: '复盘编号',
  reviewDate: '复盘日期',
  plans: '明日计划件数',
  blockCompanyMail: '本公司的邮件不收',
  ...DOC_FIELD_LABEL,
  reportNo: '报告编号',
  customer: '客户',
  supplier: '供应商',
  forwarder: '货代',
  payee: '收款方',
  payer: '付款方',
  ownerName: '负责人',
  name: '名称',
  model: '型号',
  models: '型号',
  brand: '品牌',
  items: '明细',
  lines: '明细',
  reason: '原因',
  note: '说明',
  status: '状态',
  amount: '金额',
  amountCny: '人民币金额',
  netAmountCny: '人民币净额',
  total: '合计',
  currency: '币种',
  rate: '汇率',
  price: '单价',
  count: '数量',
  itemCount: '型号数',
  totalQuantity: '总数量',
  paymentMethod: '付款方式',
  // 工资管理（openspec payroll）
  employee: '员工',
  positions: '岗位数',
  grade: '职级',
  startQuarter: '生效季度',
  performanceLine: '绩效达标线',
  // 资金账户、转账、对账（openspec fund-accounts）
  account: '账户',
  enabled: '启用',
  out: '转出账户',
  in: '转入账户',
  transferNo: '转账单号',
  system: '系统余额',
  actual: '实际余额',
  diff: '差额',
  docType: '单据类型',
  version: '版本',
  month: '月份',
  // 库存月结「结账」（InventoryPeriodService.close）：这几个中文名只按月结的含义写，目前没有别的模块用同名键；
  // 别的模块写日志要用这些键时改名或另起键，免得套错中文名
  closingAmount: '期末库存金额',
  cogsAmount: '本月销售成本',
  adjustAmount: '成本调整单合计',
  stockGapChecked: '已核对差异，仍要结账',
  adjustStockAmount: '调整单在库部分',
  stockAdjustAmount: '台账在库成本调整',
  period: '期间',
  days: '天数',
  autoConfirmHours: '自动确认时长（小时）',
  country: '国家',
  rule: '规则',
  tiers: '分层档位',
  post: '岗位',
  users: '接收人',
  role: '角色',
  // 2026-12-05 UI-139 第 6 批：按后端 recordOperateLog 调用处补齐，不再露英文键名（lint 契约见 contentDiff.test.ts）
  user: '人员',
  pieces: '件数',
  actualCny: '实际人民币',
  actualModel: '真实型号',
  affected: '影响条数',
  approved: '已通过',
  attachmentId: '附件',
  attachments: '附件',
  boxes: '装箱',
  candidate: '候选',
  changes: '改动',
  channel: '渠道',
  ci: 'CI 与 PL',
  code: '编码',
  content: '内容',
  created: '新建条数',
  customerId: '客户 ID',
  date: '日期',
  deferUntil: '延后到',
  done: '完成条数',
  drafts: '草稿',
  exportCount: '导出条数',
  failed: '失败条数',
  files: '文件',
  freight: '运费',
  carrier: '快递公司',
  sentDate: '寄出日期',
  cancelled: '取消的型号',
  refundOffset: '抵扣已有退款',
  id: 'ID',
  itemId: '型号行 ID',
  jobId: '任务 ID',
  key: '关联标识',
  keys: '关联标识',
  level: '等级',
  method: '方式',
  mode: '库存模式',
  no: '单号',
  operator: '操作人',
  orders: '订单',
  our: '我方合计',
  outbounds: '出库单',
  ownerId: '负责人 ID',
  leadId: '线索 ID',
  ignoreReason: '忽略原因',
  address: '邮箱地址',
  host: '收信服务器',
  passwordChanged: '更换了密码',
  receiveScope: '收取范围',
  platform: '平台',
  addresses: '通知地址',
  partial: '部分完成条数',
  payable: '应付单',
  payables: '应付单',
  paymentDueDate: '付款到期日',
  payments: '付款单',
  expenses: '费用单',
  prefix: '前缀',
  productId: '商品 ID',
  purchaser: '采购员',
  quotationsRestored: '恢复的报价单',
  quote: '回价',
  quoteIds: '回价',
  quotes: '回价',
  receiptId: '收款记录 ID',
  receipts: '收款单',
  received: '实收',
  recommendedQuoteId: '推荐回价',
  remain: '剩余数量',
  remark: '备注',
  adjustNo: '成本调整单',
  stockAmount: '在库调整',
  otherAmount: '其他出库调整',
  differenceNo: '汇兑差异单',
  gainCny: '计入汇兑损益',
  tenantId: '公司编号',
  restored: '改了记账汇率的收款',
  legacy: '按旧口径的收款',
  differences: '补生成的差异单',
  recalculated: '重算的差异单',
  internalRemark: '内部备注',
  requirements: '采购需求',
  result: '结果',
  salesDate: '销售日期',
  shop: '店铺',
  skipped: '跳过条数',
  source: '来源',
  split: '拆分条数',
  statement: '对账单合计',
  summary: '摘要',
  supplierId: '供应商 ID',
  symptom: '现象',
  tasks: '任务',
  tracking: '运单号',
  value: '折算金额',
  voidedQuoteIds: '作废的回价',
  waybill: '运单',
  // 品牌、品类防重复（openspec brand-category-dedupe）
  brandAliasAdded: '原写法已记为品牌别名',
  category: '品类',
  similar: '相似的已有项',
  // 发品设置（openspec listing-sheet）
  erpCategoryId: '品类 ID',
  heightCm: '高（cm）',
  lengthCm: '长（cm）',
  path: '平台类目',
  weightKg: '毛重（kg）',
  widthCm: '宽（cm）',
};

/**
 * 同一个键在不同业务里含义不同时，按操作名改中文名：兼职结算写日志用的也是 settleNo（后端 PartTimeSettlementService），
 * 不能标成「结汇单」（UI-139 第 6 批 C17）。后端改成独立的键之前在这里区分。
 */
const OPERATION_FIELD_LABEL: {
  match: (operation: string) => boolean;
  labels: Record<string, string>;
}[] = [
  {
    match: (op) => op.includes('兼职结算'),
    labels: { settleNo: '兼职结算单' },
  },
  // 一键多义（复审补）：确认直发货的 received 是收货的型号行数（LogisticsShipmentService），不是金额
  {
    match: (op) => op === '确认直发货',
    labels: { received: '收货行数' },
  },
  {
    match: (op) => op === '修改国内快递',
    labels: { payer: '垫付人', tracking: '快递单号' },
  },
  // 余额转给客户的 value 是这笔余额的账面人民币（CustomerCreditService），与实际转出人民币的差额记汇兑损益
  {
    match: (op) => op === '转给客户',
    labels: { value: '账面人民币' },
  },
];

/** 字段中文名：先看操作名对应的特殊叫法，再看通用表，都没有时原样显示键名 */
export const fieldLabel = (key: string, operation?: string): string => {
  const special = operation
    ? OPERATION_FIELD_LABEL.find((o) => o.match(operation))?.labels[key]
    : undefined;
  return special ?? FIELD_LABEL[key] ?? key;
};

type Row = { key: string; label: string; before: string; after: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** 值转成一行文字：空为「—」，布尔为是/否，简单数组用顿号连接，其余对象压成一行 JSON */
export const formatValue = (v: unknown): string => {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object' || x === null))
    return v.length ? v.map((x) => formatValue(x)).join('、') : '—';
  return JSON.stringify(v);
};

/** before / after 都是对象（或一边为空）时逐字段对照；其他形状返回 null，由页面显示原始数据 */
export const diffRows = (
  before: unknown,
  after: unknown,
  operation?: string,
): Row[] | null => {
  const b = before ?? {};
  const a = after ?? {};
  if (!isPlainObject(b) || !isPlainObject(a)) return null;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return keys.map((key) => ({
    key,
    label: fieldLabel(key, operation),
    before: before == null ? '—' : formatValue(b[key]),
    after: after == null ? '—' : formatValue(a[key]),
  }));
};

export const ContentDiff: React.FC<{
  before: unknown;
  after: unknown;
  /** 操作名，用来区分同名键在不同业务里的叫法 */
  operation?: string;
}> = ({ before, after, operation }) => {
  const { palette: p } = useAppTheme();
  const rows = diffRows(before, after, operation) ?? [];
  // 新增或删除时只有一边，不算「改动」，不加粗；也不画一整列「—」，只留有值的那一列（R49）
  const both = before != null && after != null;
  const cell = (text: string, r: Row) => {
    const changed = both && r.before !== r.after;
    return (
      <span
        style={{
          color: changed ? p.ink : p.sub,
          fontWeight: changed ? 600 : 400,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
        }}
      >
        {text}
      </span>
    );
  };
  return (
    <Table<Row>
      size="small"
      rowKey="key"
      pagination={false}
      dataSource={rows}
      scroll={{ y: 320 }}
      columns={[
        {
          title: '字段',
          dataIndex: 'label',
          width: 140,
          render: (v: string, r) => (
            <span title={r.key} style={{ color: p.mute }}>
              {v}
            </span>
          ),
        },
        ...(both
          ? [
              {
                title: '操作前',
                dataIndex: 'before',
                render: (v: string, r: Row) => cell(v, r),
              },
              {
                title: '操作后',
                dataIndex: 'after',
                render: (v: string, r: Row) => cell(v, r),
              },
            ]
          : [
              {
                // 只有操作后的不一定是新建（登记退款、调整余额等），列名照旧写操作前 / 操作后
                title: after != null ? '操作后' : '操作前',
                dataIndex: after != null ? 'after' : 'before',
                render: (v: string, r: Row) => cell(v, r),
              },
            ]),
      ]}
    />
  );
};
