package com.zhul.erp.modules.listing.constants;

/** 发品任务常量（spec product/listing-task） */
public final class ListingConstants {

    private ListingConstants() {
    }

    /** 状态：1-待发布、2-已发布、3-已取消、4-发布中、5-已上线待确认（后两个只用于自动发布的独立站）、6-资料待补（视频入口生成，资料或内容还没齐） */
    public static final int STATUS_PENDING = 1;
    public static final int STATUS_PUBLISHED = 2;
    public static final int STATUS_CANCELLED = 3;
    public static final int STATUS_PUBLISHING = 4;
    public static final int STATUS_LIVE_UNCONFIRMED = 5;
    public static final int STATUS_NEED_CONTENT = 6;
    /** 7-待核实：照单发品已提交，等运营核实 */
    public static final int STATUS_VERIFY = 7;

    /** 发品单状态：1-待完善、2-待审核、3-已审核 */
    public static final int SHEET_INCOMPLETE = 1;
    public static final int SHEET_REVIEW = 2;
    public static final int SHEET_APPROVED = 3;

    public static final String CANCEL_DISABLED = "平台已停用";
    public static final String CANCEL_SKIPPED = "标记不发布";
    public static final String CANCEL_SITE_DISABLED = "站点已停用";
    public static final String CANCEL_OUT_OF_SCOPE = "不在站点商品范围";

    public static final String MENU = "/operations/listings";
    public static final String PERM_EDIT = "operations:listing:edit";
    public static final String PERM_EXECUTE = "operations:listing:execute";
    public static final String SETTING_MENU = "/operations/listing-settings";
    public static final String PERM_SETTING = "operations:listing-setting:edit";

    /** 领取后多久没提交就放回 */
    public static final int CLAIM_HOURS = 24;
    /** 售价、询价的有效天数 */
    public static final int PRICE_DAYS = 180;
    /** 一次 AI 填写、批量审核的任务数上限 */
    public static final int MAX_BATCH = 20;
    /** 主图上限（两个平台相同） */
    public static final int MAX_IMAGES = 6;
    /** 国际站产品图集：最多 30 张，每边至少 600，类型只有这三种 */
    public static final int MAX_GALLERY = 30;
    public static final int GALLERY_EDGE = 600;
    public static final String ALBUM_DEFAULT = "细节实拍";
    public static final java.util.List<String> ALBUMS = java.util.List.of("产品规格", "场景图", ALBUM_DEFAULT);

    /** 平台设置修改后按批重算，每批商品数 */
    public static final int SYNC_BATCH = 500;

    public static final int MAX_URL = 500;
    public static final int MAX_ITEM_ID = 64;
    public static final int MAX_NOTE = 300;
}
