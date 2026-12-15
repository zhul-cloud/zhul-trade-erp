package com.zhul.erp.modules.delivery.support;

/** 交付跟进（openspec sales-shipping-workbench）的常量 */
public final class DeliveryConstants {

    public static final String MENU = "/sales/delivery";
    public static final String PERM_EXPORT = "sales:delivery:export";
    public static final String PERM_PHOTO = "sales:delivery:photo";

    /** customer_doc_export.doc_kind */
    public static final int DOC_ARRIVAL = 1;
    public static final int DOC_SHIPPING = 2;
    /** customer_doc_export.status */
    public static final int EXPORT_RUNNING = 1;
    public static final int EXPORT_DONE = 2;
    public static final int EXPORT_FAILED = 3;
    /** 清单照片：自动带、业务员选的 */
    public static final String PHOTO_AUTO = "AUTO";
    public static final String PHOTO_MANUAL = "MANUAL";

    /** 到货页签状态 */
    public static final int ARRIVAL_NEW = 1;
    public static final int ARRIVAL_TOLD = 2;
    public static final int ARRIVAL_NONE = 3;

    /** 发货页签状态；打包超过这么多天还没导出的不再算待发（上线前的历史出库单不涌进待办） */
    public static final int SHIP_PENDING = 1;
    public static final int SHIP_SENT = 2;
    /** 打包超过 30 天还没发清单 */
    public static final int SHIP_STALE = 3;
    public static final int SHIP_PENDING_DAYS = 30;
    /** 发货页签只看近 180 天打包的 */
    public static final int SHIP_LIST_DAYS = 180;

    /** packing_photo_slot.slot */
    public static final int SLOT_BOX = 1;
    public static final int SLOT_GROUP = 2;

    private DeliveryConstants() {
    }
}
