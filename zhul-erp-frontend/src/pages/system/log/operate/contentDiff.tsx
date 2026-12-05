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
  customerCode: '客户编码',
  inquiryCode: '询盘编号',
  opportunityCode: '商机编号',
  taskCode: '任务编号',
};

export const FIELD_LABEL: Record<string, string> = {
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
  country: '国家',
  rule: '规则',
  tiers: '分层档位',
  post: '岗位',
  users: '接收人',
  role: '角色',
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
export const diffRows = (before: unknown, after: unknown): Row[] | null => {
  const b = before ?? {};
  const a = after ?? {};
  if (!isPlainObject(b) || !isPlainObject(a)) return null;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return keys.map((key) => ({
    key,
    label: FIELD_LABEL[key] ?? key,
    before: before == null ? '—' : formatValue(b[key]),
    after: after == null ? '—' : formatValue(a[key]),
  }));
};

export const ContentDiff: React.FC<{ before: unknown; after: unknown }> = ({
  before,
  after,
}) => {
  const { palette: p } = useAppTheme();
  const rows = diffRows(before, after) ?? [];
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
