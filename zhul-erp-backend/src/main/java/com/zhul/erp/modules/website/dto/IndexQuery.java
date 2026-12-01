package com.zhul.erp.modules.website.dto;

import lombok.Data;

/** 收录任务列表查询 */
@Data
public class IndexQuery {
    /** 页签：all、google_pending、confirm、failed、overdue、indexed；为空按 all */
    private String tab;
    private Long siteId;
    /** google、bing、yandex */
    private String engine;
    private String lang;
    /** product、brand、category、other */
    private String pageType;
    /** 链接、型号 */
    private String keyword;
    /** 商品ID：发品详情跳过来时按商品筛选 */
    private Long productId;
    private Integer page;
    private Integer pageSize;
}
