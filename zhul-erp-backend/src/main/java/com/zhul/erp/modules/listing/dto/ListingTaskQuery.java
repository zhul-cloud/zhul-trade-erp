package com.zhul.erp.modules.listing.dto;

import lombok.Data;

/** 发品任务列表查询 */
@Data
public class ListingTaskQuery {
    /** 商品页签：pending、need、verify、updated、replace、published、cancelled、all；为空按 pending */
    private String tab;
    private Long brandId;
    private Long categoryId;
    /** 型号、名称 */
    private String keyword;
    /** 发品方式：video 实拍发品、model 型号发品；为空不筛 */
    private String mode;
    /** 发品单：ready 可用发品单、none 未开始、incomplete 待完善、review 待审核、approved 已审核、claimed 发布中、problem 有问题；为空不筛 */
    private String sheet;
    private Integer page;
    private Integer pageSize;
}
