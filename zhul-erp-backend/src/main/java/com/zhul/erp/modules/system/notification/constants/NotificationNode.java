package com.zhul.erp.modules.system.notification.constants;

/**
 * 通知节点（spec system/notification）。标题按节点模板 + 单据编号 + 数量生成，数量变化时标题随之更新。
 * 待办型节点由业务模块的 {@code NotificationTodoChecker} 判断是否已处理。
 */
public enum NotificationNode {
    // 询价
    SOURCING_POOL("询价任务待分配", Kind.TODO, NotificationPost.PURCHASE_LEAD, "{no} 有 {n} 个任务待分配"),
    SOURCING_ASSIGNED("询价任务分配给我", Kind.TODO, null, "你有 {n} 个新的询价任务"),
    INQUIRY_QUOTABLE("询盘可以报价了", Kind.INFO, null, "{no} 已全部回价，可以报价了"),
    MODEL_DOUBT("型号存疑，请核实", Kind.INFO, null, "{no} 有 {n} 个型号被退回：型号存疑"),
    INQUIRY_AUTO_CONFIRMED("询盘已自动确认", Kind.INFO, null, "{no} 到时没确认，系统已自动确认"),
    INQUIRY_UNCONFIRMED("询盘到时未确认", Kind.TODO, null, "{no} 到时没确认，请核对后确认"),
    SOURCING_PHOTO("实物图已上传", Kind.INFO, null, "{no} 有 {n} 个型号上传了实物图"),
    SOURCING_COST_CHANGED("型号有新成本价", Kind.INFO, null, "{no} 有 {n} 个型号更新了成本价"),
    // 商机
    OPPORTUNITY_DUE("商机快到期", Kind.INFO, null, "{no} 首次接触已 17 天，3 天后没有赢单或输单将自动结束"),
    // 线索（openspec lead-intake）
    LEAD_PENDING("线索待处理", Kind.TODO, null, "有新线索待处理：{no}"),
    LEAD_UNASSIGNED("线索待分配", Kind.TODO, NotificationPost.LEAD_ASSIGNER, "有 {n} 条线索待分配"),
    LEAD_CUSTOMER_MESSAGE("客户有新消息", Kind.INFO, null, "{no} 有新消息"),
    LEAD_AUTO_INQUIRY("线索自动建单", Kind.INFO, null, "系统已自动建询盘：{no}"),
    LEAD_AUTO_OPPORTUNITY("线索自动建单", Kind.INFO, null, "系统已自动建客户和商机：{no}"),
    LEAD_AUTO_STOPPED("线索自动处理已停用", Kind.INFO, null, "撤销较多，已自动关闭：{no}"),
    LEAD_MAILBOX_ERROR("收信邮箱异常", Kind.TODO, NotificationPost.LEAD_ASSIGNER, "收信邮箱 {no} 收不到邮件"),
    // 收款
    RECEIPT_SLIP("付款水单待登记", Kind.TODO, NotificationPost.FINANCE, "{no} 客户付款待登记"),
    RECEIPT_CONFIRMED("客户款已到账", Kind.INFO, null, "{no} 客户款已到账"),
    // 付款（openspec feedback-1217）
    PAYABLE_DUE("应付到期", Kind.TODO, NotificationPost.FINANCE, "{no} 今天到期"),
    // 销售订单与采购
    SO_PURCHASE("有型号需要你采购", Kind.TODO, null, "{no} 有 {n} 个型号需要你采购"),
    SO_NO_PURCHASER("有型号没指定采购员", Kind.TODO, NotificationPost.PURCHASE_LEAD, "{no} 有 {n} 个型号没指定采购员"),
    SO_HOLD_RELEASED("已自动通知采购", Kind.INFO, null, "{no} 客户已付款，已通知采购"),
    SO_HOLD_DUE("暂不采购的订单", Kind.INFO, null, "{no} 已放 {n} 天还没收款"),
    PURCHASER_CHANGED("采购员变更", Kind.INFO, null, "{no} 的 {n} 个型号已转给别人"),
    SO_CANCELLED("订单已取消", Kind.INFO, null, "{no} 取消了 {n} 个已下单的型号"),
    // 收货
    SUPPLIER_SHIPPED("供应商已发货", Kind.TODO, NotificationPost.RECEIVER, "{no} 供应商已发货，待收货"),
    SHIPPED_FOR_SALES("供应商已发货", Kind.INFO, null, "{no} 有货已发出"),
    ARRIVAL_DUE("到期还没收货", Kind.TODO, NotificationPost.RECEIVER, "{no} 到了预计到货日，还没收货"),
    GOODS_RECEIVED("货已入库", Kind.INFO, null, "{no} 有货已入库"),
    DISCREPANCY("到货有差异", Kind.TODO, null, "{no} 到货有 {n} 处差异"),
    ORDER_READY("货已到齐", Kind.INFO, null, "{no} 的货已到齐，可以安排打包出运"),
    // 客户清单后台生成（发给导出人）
    CUSTOMER_DOC_READY("客户清单", Kind.INFO, null, "{no} 已生成"),
    CUSTOMER_DOC_FAILED("客户清单", Kind.INFO, null, "{no} 生成失败"),
    // 聊天截图识别（发给上传人，openspec chat-upload）
    CHAT_READY("聊天识别", Kind.INFO, null, "{no} 的聊天识别好了"),
    CHAT_FAILED("聊天识别", Kind.INFO, null, "{no} 的聊天没有识别出来"),
    // 每日复盘（openspec daily-review）：生成后发给主持人；完成后把明日计划告诉业务员
    REVIEW_READY("每日复盘", Kind.TODO, null, "{n} 人待复盘"),
    REVIEW_PLAN("明日计划", Kind.INFO, null, "收到 {n} 件明日计划");

    public enum Kind {
        TODO(1), INFO(2);

        private final int code;

        Kind(int code) {
            this.code = code;
        }

        public int code() {
            return code;
        }
    }

    private final String label;
    private final Kind kind;
    private final NotificationPost post;
    private final String titleTemplate;

    NotificationNode(String label, Kind kind, NotificationPost post, String titleTemplate) {
        this.label = label;
        this.kind = kind;
        this.post = post;
        this.titleTemplate = titleTemplate;
    }

    public String label() {
        return label;
    }

    public Kind kind() {
        return kind;
    }

    public boolean todo() {
        return kind == Kind.TODO;
    }

    /** 发给哪个岗位的接收人；null 表示只发给单据负责人 */
    public NotificationPost post() {
        return post;
    }

    public String title(String bizNo, int count, boolean urgent) {
        if (this == PAYABLE_DUE && urgent) {
            return (bizNo == null ? "" : bizNo) + " 有款逾期未付";
        }
        if (this == SOURCING_ASSIGNED && count == 1) {
            return "你有新的询价任务 " + bizNo;
        }
        return titleTemplate.replace("{no}", bizNo == null ? "" : bizNo).replace("{n}", String.valueOf(count));
    }

    public static NotificationNode of(String code) {
        try {
            return valueOf(code);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
