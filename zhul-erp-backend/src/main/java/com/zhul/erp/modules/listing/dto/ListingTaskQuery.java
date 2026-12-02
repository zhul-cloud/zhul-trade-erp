package com.zhul.erp.modules.listing.dto;

import lombok.Data;

/** 发品任务列表查询 */
@Data
public class ListingTaskQuery {
    /** 商品页签：pending、need、updated、replace、published、cancelled、all；为空按 pending */
    private String tab;
    private Long brandId;
    private Long categoryId;
    /** 型号、名称 */
    private String keyword;
    /** 发品方式：video 实拍发品、model 型号发品；为空不筛 */
    private String mode;
    private Integer page;
    private Integer pageSize;
}
