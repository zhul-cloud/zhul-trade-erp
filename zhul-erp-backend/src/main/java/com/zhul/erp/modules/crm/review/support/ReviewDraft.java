package com.zhul.erp.modules.crm.review.support;

import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import lombok.Data;

/** 规则算出、还没落库的一个条目 */
@Data
public class ReviewDraft {
    private int step;
    private String reason;
    private String key;
    private Long customerId = 0L;
    private Long opportunityId = 0L;
    private Long planId = 0L;
    /** 金额最大的一张单据 */
    private ReviewRows.Doc main;
    private ItemEvidence evidence = new ItemEvidence();
    private int suggestType;
    private String suggestText = "";
}
