package com.zhul.erp.modules.sales.constants;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** 销售管理（PI、收款、销售订单）常量，码值与 V1.2.27__proforma_invoice.sql 的字段注释一致 */
public final class SalesConstants {

    /** PI 状态 */
    public static final int PI_DRAFT = 1;
    public static final int PI_SENT = 2;
    public static final int PI_CONVERTED = 3;
    public static final int PI_VOID = 4;
    /** 客户最终没有付款，业务员关闭 */
    public static final int PI_CLOSED = 5;
    public static final Map<Integer, String> PI_STATUS_NAMES = Map.of(PI_DRAFT, "草稿", PI_SENT, "已发送", PI_CONVERTED, "已转订单", PI_VOID, "已作废",
            PI_CLOSED, "已关闭");
    /** 有效期默认天数：开 PI 当天 + 60 天 */
    public static final int PI_VALID_DAYS = 60;
    public static final String CLOSED_MESSAGE = "PI 已关闭，需要继续请先重新打开";

    /** PI 版本状态 */
    public static final int VERSION_EDITING = 1;
    public static final int VERSION_SENT = 2;
    public static final int VERSION_ABANDONED = 3;

    /** 收款状态 */
    public static final int RECEIPT_NONE = 1;
    public static final int RECEIPT_SLIP_ONLY = 2;
    public static final int RECEIPT_PARTIAL = 3;
    public static final int RECEIPT_PAID = 4;
    /** 售后补发订单：不收款 */
    public static final int RECEIPT_FREE = 5;
    public static final Map<Integer, String> RECEIPT_STATUS_NAMES = Map.of(RECEIPT_NONE, "未付款", RECEIPT_SLIP_ONLY, "待到账",
            RECEIPT_PARTIAL, "部分到账", RECEIPT_PAID, "已到账", RECEIPT_FREE, "无需收款");

    /** 收款记录类型与状态 */
    public static final int KIND_SLIP = 1;
    public static final int KIND_RECEIPT = 2;

    /** 付款方式：字典与线上 / 线下（字典项的值 ONLINE / OFFLINE） */
    public static final String DICT_PAYMENT_METHOD = "payment_method";
    public static final String METHOD_ONLINE = "ONLINE";
    public static final String PERM_RECEIPT_CONFIRM = "sales:pi:receipt-confirm";
    /** 余额抵扣：系统内置付款方式，不在字典里，不能手选，既不算线上也不算线下（channel 为 0） */
    public static final String METHOD_CREDIT = "CREDIT";
    public static final String METHOD_CREDIT_NAME = "余额抵扣";
    public static final int CHANNEL_NONE = 0;
    public static final int CHANNEL_OFFLINE = 1;
    public static final int CHANNEL_ONLINE = 2;
    public static final Map<Integer, String> RECEIPT_CHANNEL_NAMES = Map.of(CHANNEL_OFFLINE, "线下", CHANNEL_ONLINE, "线上");
    /** 实收人民币的汇率来源 */
    public static final int RATE_SYSTEM = 1;
    /** 旧数据：登记时填的实际入账人民币（迁移后视为已结汇） */
    public static final int RATE_ACTUAL = 2;
    /** 外币到账：登记时的记账汇率，结汇后不变 */
    public static final int RATE_BOOK = 3;
    /** 旧数据：结完后按结汇汇率改写过的外币到账，之后不再产生 */
    public static final int RATE_SETTLED = 4;
    /** 余额抵扣：人民币取余额流水锁定的价值，不参与结汇 */
    public static final int RATE_CREDIT = 5;
    /** 人民币收款：外币单据用人民币账户收款，汇率 = 实收人民币 ÷ 抵扣金额，登记即确定，不参与结汇（openspec rmb-wallet-receipt） */
    public static final int RATE_RMB = 6;
    /** 结汇状态 */
    public static final int SETTLE_NA = 0;
    public static final int SETTLE_NONE = 1;
    public static final int SETTLE_PARTIAL = 2;
    public static final int SETTLE_DONE = 3;
    public static final int RECORD_VALID = 1;
    public static final int RECORD_VOID = 2;

    /** 销售订单状态 */
    public static final int SO_ACTIVE = 1;
    public static final int SO_CANCELLED = 2;
    /** 订单来源：PI 转成 / 手动创建 / 售后补发 / 费用订单 */
    public static final int SO_FROM_PI = 1;
    public static final int SO_MANUAL = 2;
    public static final int SO_REPLACEMENT = 3;
    /** 费用订单：只有费用行（如另收的运费），关联原订单，不走采购与出运，收款到账即完成 */
    public static final int SO_FEE = 4;
    /** 收款登记在订单自己身上的来源：手动创建、费用订单 */
    public static final List<Integer> ORDER_RECEIPT_SOURCES = List.of(SO_MANUAL, SO_FEE);

    public static boolean ordersOwnReceipts(Integer source) {
        return ORDER_RECEIPT_SOURCES.contains(source);
    }
    /** 免费补发在 CI/PL 上的说明 */
    public static final String REPLACEMENT_DOC_NOTE = "Free of charge replacement, no commercial value";
    /** 现货 / 期货 */
    public static final int STOCK_SPOT = 1;
    public static final int STOCK_FUTURES = 2;
    public static final Map<Integer, String> STOCK_NAMES = Map.of(STOCK_SPOT, "现货", STOCK_FUTURES, "期货");
    /** 货期字典里「现货」的码值 */
    public static final int LEAD_TIME_SPOT = 1;
    /** 字典「销售订单状态」与内置码 */
    public static final String DICT_SO_STATUS = "sales_order_status";
    public static final String PROGRESS_PENDING = "PENDING_PURCHASE";
    /** 列表筛选与统计用：暂不采购的订单（库里进度是 PENDING_PURCHASE，另有 purchase_hold 标记） */
    public static final String PROGRESS_HOLD = "PURCHASE_HOLD";
    public static final String PROGRESS_HOLD_NAME = "暂不采购";
    /** 已下单：由采购订单自动推进，手动推进不能选 */
    public static final String PROGRESS_ORDERED = "ORDERED";
    public static final String PROGRESS_RECEIVED = "RECEIVED";
    public static final String PROGRESS_TO_FORWARDER = "TO_FORWARDER";
    public static final String PROGRESS_SHIPPED = "SHIPPED";
    public static final String PROGRESS_COMPLETED = "COMPLETED";
    public static final String PROGRESS_CANCELLED = "CANCELLED";
    public static final String PERM_ORDER_CREATE = "sales:order:create";
    public static final String PERM_ORDER_PROGRESS = "sales:order:progress";

    /** 费用类型：普通费用 / 代收款（客户请我们多做、收到后转回给客户，不计入销售额） */
    public static final int FEE_NORMAL = 1;
    public static final int FEE_COLLECTION = 2;

    /** 整单折扣方式 */
    public static final int DISCOUNT_NONE = 0;
    public static final int DISCOUNT_PERCENT = 1;
    public static final int DISCOUNT_AMOUNT = 2;

    /** 发送方式（与报价单一致，PI 没有文字） */
    public static final int CHANNEL_EXCEL = 2;
    public static final int CHANNEL_PDF = 3;
    public static final int CHANNEL_IMAGE = 4;
    public static final Map<Integer, String> CHANNEL_NAMES = Map.of(CHANNEL_EXCEL, "Excel", CHANNEL_PDF, "PDF", CHANNEL_IMAGE, "图片");

    public static final Set<String> DEFAULT_FEES = Set.of("Shipping Cost", "Bank Charge");
    public static final String DISCOUNT_NAME = "Discount";
    public static final String DEFAULT_WARRANTY = "1 year";
    public static final int MAX_ITEMS = 300;
    public static final int MAX_SLIP_FILES = 5;
    public static final long MAX_SLIP_BYTES = 10L * 1024 * 1024;
    public static final String CONFIG_FEE_TOLERANCE = "sales.receipt.fee-tolerance";
    public static final int DEFAULT_FEE_TOLERANCE = 50;

    public static final String PERM_SLIP = "sales:pi:receipt-slip";
    public static final String PERM_CONFIRM = "sales:pi:receipt-confirm";
    public static final String MENU_PI = "PI";
    public static final String MENU_RECEIPTS = "收款单";
    public static final String MENU_SO = "销售订单";

    private SalesConstants() {
    }
}
