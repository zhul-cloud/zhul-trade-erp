package com.zhul.erp.modules.product.constants;

/** 商品模块错误码，通过 BizException.of(...) 放进响应的 data.errorCode（design.md 决策 10）。 */
public final class ProductErrorCodes {

    private ProductErrorCodes() {
    }

    public static final String PLATFORM_ADMIN_REQUIRED = "PLATFORM_ADMIN_REQUIRED";
    /** 租户修改不属于本租户的商品（spec product/product「商品数据平台共享，按归属维护」） */
    public static final String PRODUCT_NOT_OWNED = "PRODUCT_NOT_OWNED";

    public static final String PRODUCT_NOT_FOUND = "PRODUCT_NOT_FOUND";
    public static final String PRODUCT_DUPLICATE = "PRODUCT_DUPLICATE";
    public static final String PRODUCT_MPN_INVALID = "PRODUCT_MPN_INVALID";
    public static final String PRODUCT_MPN_IMMUTABLE = "PRODUCT_MPN_IMMUTABLE";
    public static final String PRODUCT_IN_USE = "PRODUCT_IN_USE";
    public static final String PRODUCT_SERIES_MISMATCH = "PRODUCT_SERIES_MISMATCH";
    public static final String PRODUCT_LIFECYCLE_SOURCE_REQUIRED = "PRODUCT_LIFECYCLE_SOURCE_REQUIRED";

    public static final String BRAND_NOT_FOUND = "BRAND_NOT_FOUND";
    public static final String BRAND_DUPLICATE = "BRAND_DUPLICATE";
    public static final String BRAND_IN_USE = "BRAND_IN_USE";
    /** 别名与其他品牌的名称或别名冲突 */
    public static final String BRAND_ALIAS_CONFLICT = "BRAND_ALIAS_CONFLICT";

    /** 与已有品牌相似，没有填区别说明 */
    public static final String BRAND_SIMILAR = "BRAND_SIMILAR";

    public static final String CATEGORY_NOT_FOUND = "CATEGORY_NOT_FOUND";
    public static final String CATEGORY_DUPLICATE = "CATEGORY_DUPLICATE";
    /** 与同一上级下的已有品类相似，没有填区别说明 */
    public static final String CATEGORY_SIMILAR = "CATEGORY_SIMILAR";
    public static final String CATEGORY_IN_USE = "CATEGORY_IN_USE";
    public static final String CATEGORY_CODE_IMMUTABLE = "CATEGORY_CODE_IMMUTABLE";
    /** 品类层级不合法：挂到细分品类下、有细分品类的品类挂到别处、商品选了细分品类等 */
    public static final String CATEGORY_LEVEL_INVALID = "CATEGORY_LEVEL_INVALID";
    public static final String CATEGORY_HAS_CHILDREN = "CATEGORY_HAS_CHILDREN";

    public static final String SERIES_NOT_FOUND = "SERIES_NOT_FOUND";
    public static final String SERIES_DUPLICATE = "SERIES_DUPLICATE";
    public static final String SERIES_IN_USE = "SERIES_IN_USE";

    public static final String RELATIONSHIP_INVALID = "RELATIONSHIP_INVALID";
    public static final String RELATIONSHIP_DUPLICATE = "RELATIONSHIP_DUPLICATE";

    public static final String CONTENT_NOT_FOUND = "CONTENT_NOT_FOUND";
    public static final String CONTENT_DUPLICATE = "CONTENT_DUPLICATE";
    public static final String DOCUMENT_URL_INVALID = "DOCUMENT_URL_INVALID";
    public static final String FAQ_NOT_PENDING = "FAQ_NOT_PENDING";
    /** 资料已核对，且之后没有再导入资料包 */
    public static final String FACTS_ALREADY_VERIFIED = "FACTS_ALREADY_VERIFIED";
    /** 本公司没有启用该营销平台 */
    public static final String PLATFORM_NOT_ENABLED = "PLATFORM_NOT_ENABLED";

    public static final String MEDIA_URL_INVALID = "MEDIA_URL_INVALID";
    public static final String MEDIA_FILE_INVALID = "MEDIA_FILE_INVALID";
    public static final String MEDIA_TOO_LARGE = "MEDIA_TOO_LARGE";
    public static final String MEDIA_NOT_IMAGE = "MEDIA_NOT_IMAGE";

    public static final String LOGISTICS_INVALID = "LOGISTICS_INVALID";
    public static final String HS_CODE_INVALID = "HS_CODE_INVALID";
    public static final String COUNTRY_CODE_INVALID = "COUNTRY_CODE_INVALID";
    public static final String PRICE_INVALID = "PRICE_INVALID";
    public static final String CURRENCY_REQUIRED = "CURRENCY_REQUIRED";
    public static final String RATE_LIMITED = "RATE_LIMITED";

    public static final String PARAM_INVALID = "PARAM_INVALID";

    /** AI 细分、候选 AI 解析的任务查不到（不存在或不是自己提交的）：页面据此停止跟踪，其他错误继续轮询（audit UI-084） */
    public static final String AI_TASK_NOT_FOUND = "AI_TASK_NOT_FOUND";
}
