package com.zhul.erp.modules.website.constants;

import java.util.List;
import java.util.Map;

/** 收录任务常量（openspec website-index-tracking） */
public final class IndexConstants {

    private IndexConstants() {
    }

    public static final String MENU = "/operations/index-tasks";
    /** 处理收录任务：状态操作、重新推送、备注 */
    public static final String PERM_EDIT = "operations:index:edit";

    public static final String GOOGLE = "google";
    public static final String BING = "bing";
    public static final String YANDEX = "yandex";
    public static final List<String> ENGINES = List.of(GOOGLE, BING, YANDEX);
    /** 默认跟踪的语言：Google、Bing 英文，Yandex 俄文 */
    public static final Map<String, String> DEFAULT_LANG = Map.of(GOOGLE, "en", BING, "en", YANDEX, "ru");

    /** 记录状态 */
    public static final int ST_PENDING = 1;
    public static final int ST_SUBMITTED = 2;
    public static final int ST_PUSHED = 3;
    public static final int ST_PUSH_FAILED = 4;
    public static final int ST_INDEXED = 5;

    /** 页面类型 */
    public static final String TYPE_PRODUCT = "product";
    public static final String TYPE_BRAND = "brand";
    public static final String TYPE_CATEGORY = "category";
    public static final String TYPE_OTHER = "other";
    public static final List<String> PAGE_TYPES = List.of(TYPE_PRODUCT, TYPE_BRAND, TYPE_CATEGORY, TYPE_OTHER);

    /** 已提交或已推送超过这么多天仍未收录，标「超期未收录」 */
    public static final int OVERDUE_DAYS = 14;
    /** Google 自动查询：每个站点每天最多查这么多条 */
    public static final int DAILY_CHECK_LIMIT = 200;
    /** 自动查询两次请求的间隔（每分钟不超过 60 次） */
    public static final long CHECK_INTERVAL_MS = 1000;
    public static final String AUTO_CHECKER = "自动检查";
    public static final int MAX_REMARK = 300;
    public static final int MAX_BATCH = 500;
    /** IndexNow 每次最多推送的链接数 */
    public static final int INDEXNOW_BATCH = 100;
    /** Search Console 服务账号密钥在站点凭据表里的类型 */
    public static final String SECRET_GSC = "gsc_account";
    /** 导入预览的 Redis 键：zhul:erp:index:import:{tenantId}:{token}，有效 300 秒 */
    public static final String IMPORT_KEY = "zhul:erp:index:import:";
    public static final long IMPORT_TTL_SECONDS = 300;
}
