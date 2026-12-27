package com.zhul.erp.modules.crm.review.constants;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

/** 每日复盘常量，码值与 V1.5.105__daily_review.sql 的字段注释一致 */
public final class ReviewConstants {

    private ReviewConstants() {
    }

    public static final String MENU = "每日复盘";
    public static final String PATH = "/crm/daily-review";
    public static final String PERM_HOST = "crm:daily-review:host";
    public static final String PERM_SETTING = "crm:daily-review:setting";
    public static final String SKILL = "daily-review";
    public static final String SKILL_COACH = "chat-coach";

    /** 参加方式 */
    public static final int MODE_JOIN = 1;
    public static final int MODE_SEPARATE = 2;

    public static final int STATUS_PENDING = 1;
    public static final int STATUS_DONE = 2;

    public static final int AI_NONE = 0;
    public static final int AI_RUNNING = 1;
    public static final int AI_DONE = 2;
    public static final int AI_FAILED = 3;

    /** 步骤；查看成果（2）只有统计，没有条目 */
    public static final int STEP_COMMITMENT = 1;
    public static final int STEP_DEAL = 3;
    public static final int STEP_NEWCOMER = 4;
    public static final int STEP_CHAT = 5;

    /** 条目原因 */
    public static final String REASON_COMMITMENT = "COMMITMENT";
    public static final String REASON_PI_OVERDUE = "PI_OVERDUE";
    public static final String REASON_PI_IDLE = "PI_IDLE";
    public static final String REASON_QUOTE_IDLE = "QUOTE_IDLE";
    public static final String REASON_OPP_FULL = "OPP_FULL";
    public static final String REASON_OPP_NO_RECORD = "OPP_NO_RECORD";
    public static final String REASON_OPP_NO_QUOTE = "OPP_NO_QUOTE";
    public static final String REASON_OPP_NO_ACTION = "OPP_NO_ACTION";
    public static final String REASON_INQUIRY_LATE = "INQUIRY_LATE";
    public static final String REASON_CHAT_REVIEW = "CHAT_REVIEW";
    public static final String REASON_CHAT_MISSING = "CHAT_MISSING";

    /** 先安排哪一类：明日计划草稿按这个顺序取前 3 件 */
    public static final List<String> DRAFT_ORDER = List.of(REASON_PI_OVERDUE, REASON_PI_IDLE, REASON_OPP_FULL, REASON_QUOTE_IDLE,
            REASON_INQUIRY_LATE, REASON_OPP_NO_RECORD, REASON_OPP_NO_QUOTE, REASON_OPP_NO_ACTION, REASON_CHAT_MISSING);

    /** 决定 */
    public static final String DECISION_PLAN = "PLAN";
    public static final String DECISION_JOIN = "JOIN";
    public static final String DECISION_INVALID = "INVALID";
    public static final String DECISION_TRANSFER = "TRANSFER";
    public static final String DECISION_SKIP = "SKIP";
    public static final String DECISION_POSTPONE = "POSTPONE";
    public static final String DECISION_CANCEL = "CANCEL";
    public static final String DECISION_RIGHT = "RIGHT";
    public static final String DECISION_WRONG = "WRONG";

    /** 计划类别 */
    public static final int KIND_PLAN = 1;
    public static final int KIND_JOIN = 2;
    public static final int KIND_PICK = 3;
    public static final int KIND_WISH = 4;
    /** 要在复盘里检查做了没有的类别 */
    public static final List<Integer> KINDS_CHECKED = List.of(KIND_PLAN, KIND_PICK, KIND_WISH);
    /** 只属于当天的类别：没做也不顺延 */
    public static final List<Integer> KINDS_DAILY = List.of(KIND_PICK, KIND_WISH);

    /** 谁定的 */
    public static final int SOURCE_HOST = 1;
    public static final int SOURCE_SYSTEM = 2;
    public static final int SOURCE_SELF = 3;

    /** 点评给谁看 */
    public static final int REVIEW_TO_HOST = 1;
    public static final int REVIEW_TO_SALES = 2;

    /** 今天重点：没做完的合计不超过几位、几点生成 */
    public static final int FOCUS_MAX = 3;
    public static final LocalTime FOCUS_AT = LocalTime.of(8, 0);

    /** 今天不联系的原因 */
    public static final int SKIP_LATER = 1;
    public static final int SKIP_REFUSED = 2;
    public static final int SKIP_BUSY = 3;
    public static final int SKIP_OTHER = 4;
    public static final Map<Integer, String> SKIP_NAMES = Map.of(SKIP_LATER, "客户约了别的时间", SKIP_REFUSED, "客户已回绝",
            SKIP_BUSY, "今天来不及", SKIP_OTHER, "其他");

    /** 最该谈：最多几件；同一检查项在最近多少个复盘日里有几位客户没做到 */
    public static final int TALK_MAX = 2;
    public static final int TALK_DAYS = 10;
    public static final int TALK_CUSTOMERS = 2;

    /** 计划类型 */
    public static final int TYPE_QUOTE = 1;
    public static final int TYPE_PAYMENT = 2;
    public static final int TYPE_FOLLOW = 3;
    public static final int TYPE_CHAT = 4;
    public static final int TYPE_OTHER = 5;
    public static final Map<Integer, String> TYPE_NAMES = Map.of(TYPE_QUOTE, "报价", TYPE_PAYMENT, "催付款", TYPE_FOLLOW, "跟进客户",
            TYPE_CHAT, "补聊天", TYPE_OTHER, "其他");

    /** 计划状态 */
    public static final int PLAN_DRAFT = 1;
    public static final int PLAN_ACTIVE = 2;
    public static final int PLAN_DONE = 3;
    public static final int PLAN_UNDONE = 4;
    public static final int PLAN_POSTPONED = 5;
    public static final int PLAN_CANCELLED = 6;
    /** 已生效、还没结束 */
    public static final List<Integer> PLAN_OPEN = List.of(PLAN_ACTIVE, PLAN_UNDONE);

    public static final int JUDGED_SYSTEM = 1;
    public static final int JUDGED_USER = 2;

    /** 检查承诺的结果 */
    public static final String RESULT_DONE = "DONE";
    public static final String RESULT_UNDONE = "UNDONE";
    public static final String RESULT_PENDING = "PENDING";

    public static final int PLAN_MAX = 3;
    public static final int PLAN_TEXT_MAX = 200;
    public static final int NOTE_MAX = 200;

    /** 设置默认值 */
    public static final String DEFAULT_CUTOFF = "17:30";
    public static final List<Integer> DEFAULT_DAYS = List.of(1, 2, 3, 4, 5);
    public static final BigDecimal DEFAULT_THRESHOLD = new BigDecimal("5000.00");
    public static final String THRESHOLD_CURRENCY = "USD";
    public static final int DEFAULT_IDLE_DAYS = 2;
    public static final int DEFAULT_OBSERVE_DAYS = 7;

    /** 只看最近这么多天发出的报价 */
    public static final int QUOTE_WINDOW_DAYS = 30;
    /** 登记后第几天起，没有询盘和报价要处理 */
    public static final int NO_QUOTE_DAY = 3;
    /** 采购回价后超过这么多小时还没报价要处理 */
    public static final int PRICED_HOURS = 24;
    /** 有效率只算最近这么多天内满观察期的商机 */
    public static final int RATE_WINDOW_DAYS = 7;

    /** 聊天点评：每份最多几位客户、每位最多多少字、一次任务合计最多多少字 */
    public static final int CHAT_REVIEW_MAX = 2;
    public static final int CHAT_CHARS = 20000;
    public static final int CHAT_TOTAL_CHARS = 60000;

    /** 点评 4 项 */
    public static final Map<String, String> CHECKS = Map.of("NEED", "问清需求", "VALUE", "讲清价值", "PRICE", "守住价格", "NEXT", "约定下步");
    public static final List<String> CHECK_ORDER = List.of("NEED", "VALUE", "PRICE", "NEXT");
    public static final String CHECK_YES = "YES";
    public static final String CHECK_NO = "NO";
}
