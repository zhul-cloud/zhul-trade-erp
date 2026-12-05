package com.zhul.erp.modules.crm.constants;

import java.util.Map;
import java.util.Set;

/** 商机常量，码值与 V1.2.12__opportunity.sql 的字段注释一致 */
public final class OpportunityConstants {

    private OpportunityConstants() {
    }

    public static final String CODE_PREFIX = "OPP";

    /** 阶段类别 */
    public static final int CATEGORY_ACTIVE = 1;
    public static final int CATEGORY_WON = 2;
    public static final int CATEGORY_LOST = 3;
    public static final int CATEGORY_INVALID = 4;

    public static final String STAGE_FIRST = "S1";
    /** 已报价：关联询盘生成报价单时自动推进到这里 */
    public static final String STAGE_QUOTED = "S4";
    public static final String STAGE_WON = "WON";
    public static final String STAGE_LOST = "LOST";
    public static final String STAGE_INVALID = "INVALID";

    /** 阶段记录动作 */
    public static final int ACTION_REGISTER = 1;
    public static final int ACTION_CHANGE = 2;
    public static final int ACTION_CLOSE = 3;
    public static final int ACTION_REOPEN = 4;

    /** 无效原因 */
    public static final Map<Integer, String> INVALID_REASONS = Map.of(
            1, "同行套价", 2, "垃圾询盘", 3, "联系不上", 4, "需求不符", 9, "其他");
    /**
     * 输单原因：按 SOP 卡点字典（sop_blocker.lost_reason），加无货源、客户取消、其他。
     * 原有码值 11–15、19 的文字不变；16、17、18、20–23 为客户跟进新增（openspec customer-followup）。按弹窗显示顺序排列。
     */
    public static final Map<Integer, String> LOST_REASONS = lostReasons();

    private static Map<Integer, String> lostReasons() {
        Map<Integer, String> m = new java.util.LinkedHashMap<>(16);
        m.put(11, "价格");
        m.put(16, "技术");
        m.put(17, "付款");
        m.put(12, "交期");
        m.put(18, "信任");
        m.put(20, "预算");
        m.put(15, "选择了竞争对手");
        m.put(21, "内部审批");
        m.put(22, "项目延期");
        m.put(23, "无回复");
        m.put(13, "无货源");
        m.put(14, "客户取消");
        m.put(19, "其他");
        return java.util.Collections.unmodifiableMap(m);
    }

    /**
     * 超期自动结束（12-04 反馈第 6 条）：首次接触满 {@link #AUTO_CLOSE_DAYS} 天还在进行中的商机，系统自动结束——
     * 到过有效阶段的记为输单、没到过的记为无效，原因都是「超期未确认」，由业务员在「待补原因」里补真实原因。
     * 这个码值不在输单、无效原因的可选项里，只由系统写入。
     */
    public static final int REASON_AUTO_CLOSED = 24;
    public static final String REASON_AUTO_CLOSED_LABEL = "超期未确认";
    public static final int AUTO_CLOSE_DAYS = 20;
    /**
     * 历史商机：起算日超过这么多天才自动结束的（上线首次运行时积压的老商机），原因记为「历史超期」，
     * 不进「待补原因」、不改客户的跟进状态——业务员已记不清原因，补填只会是负担。客户之后付款照样自动赢单。
     */
    public static final int AUTO_CLOSE_HISTORY_DAYS = 60;
    public static final int REASON_HISTORY_CLOSED = 25;
    public static final String REASON_HISTORY_CLOSED_LABEL = "历史超期";
    /** 首次接触满这么多天时提醒负责人（离自动结束还有 3 天） */
    public static final int AUTO_CLOSE_REMIND_DAYS = 17;
    /** 列表筛选：待补原因（超期自动结束、还没补真实原因） */
    public static final String STAGE_PENDING_REASON = "PENDING_REASON";

    /** 自动推进、自动赢单的阶段记录操作人 */
    public static final String OPERATOR_SYSTEM = "系统";

    /** 手动赢单被拒绝时的提示：赢单只由收款到账自动触发 */
    public static final String AUTO_WIN_MESSAGE = "收款到账后系统自动赢单";

    /** 需求附件：图片与 Excel，单个 ≤10MB，每条商机 ≤10 个 */
    public static final Set<String> ATTACHMENT_EXTS = Set.of("jpg", "png", "xlsx", "xls", "csv");
    public static final long ATTACHMENT_MAX_BYTES = 10L * 1024 * 1024;
    public static final int MAX_ATTACHMENTS = 10;
    public static final String ATTACHMENT_TYPE_MESSAGE = "只支持图片（JPG、PNG）和 Excel";

    /** S1 超过这么多天没有推进，列表概览里单独计数 */
    public static final int STALE_DAYS = 2;
    /** 统计日期范围上限 */
    public static final int STATS_MAX_DAYS = 366;

    /** 来源渠道「阿里巴巴国际站」与阿里等级 */
    public static final int CHANNEL_ALIBABA = com.zhul.erp.modules.masterdata.constants.CustomerConstants.CHANNEL_ALIBABA;

    public static final String ERROR_EXISTS = "OPPORTUNITY_EXISTS";
    /** 从主动开发转商机：客户已有进行中的商机 */
    public static final String ERROR_ALREADY_ACTIVE = "OPPORTUNITY_ALREADY_ACTIVE";
    /** 来源渠道「主动开发」（字典 source_channel） */
    public static final int SOURCE_DEVELOP = 7;
}
