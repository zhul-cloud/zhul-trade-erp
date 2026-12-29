package com.zhul.erp.framework.storage;

/**
 * 业务环节：决定文件在存储中的目录与可见性，对应规格「存储目录」表。新增环节先在这里登记。
 * legacyModule 为迁 OSS 之前本地私有目录下的模块名，用于识别、读取尚未迁移的旧文件键。
 */
public enum StorageArea {

    INQUIRY("inquiry", false, "customer-inquiry"),
    OPPORTUNITY("opportunity", false, "opportunity"),
    /** 线索：收到的原始邮件与附件 */
    LEAD("lead", false, null),
    SOURCING("sourcing", false, "sourcing-import"),
    SUPPLIER("supplier", false, "supplier"),
    /** 客户资料：上传的背调报告原件等 */
    CUSTOMER("customer", false, null),
    /** 销售订单附件：PI、合同、客户 PO 等 */
    SALES("sales", false, null),
    PURCHASE("purchase", false, "purchase"),
    SHIPMENT("shipment", false, "attachment"),
    RECEIPT("receipt", false, "attachment"),
    /** 打包出库时发给客户前的打包照片 */
    PACKING("packing", false, null),
    /** 按「品牌 / 型号」归档的实拍素材 */
    MEDIA("media", false, "attachment"),
    /** 发品：执行截图、公司图片 */
    LISTING("listing", false, null),
    LOGISTICS("logistics", false, "attachment"),
    FINANCE("finance", false, "payment-slip"),
    DOCUMENT("document", false, "document-template"),
    /** 站点外观图片，公开存储，不分年月 */
    SYSTEM("system", true, null),
    /** 共享商品库的图片与视频，公开存储，按「品牌 / 型号」归档 */
    PRODUCT("product", true, null);

    private final String dir;
    private final boolean publicRead;
    private final String legacyModule;

    StorageArea(String dir, boolean publicRead, String legacyModule) {
        this.dir = dir;
        this.publicRead = publicRead;
        this.legacyModule = legacyModule;
    }

    public String dir() {
        return dir;
    }

    public boolean publicRead() {
        return publicRead;
    }

    public String legacyModule() {
        return legacyModule;
    }
}
