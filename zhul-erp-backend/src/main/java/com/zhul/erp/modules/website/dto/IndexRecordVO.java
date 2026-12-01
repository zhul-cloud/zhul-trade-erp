package com.zhul.erp.modules.website.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 收录记录 */
@Data
public class IndexRecordVO {
    private Long id;
    private Long siteId;
    private String siteName;
    private String url;
    private String lang;
    private String pageType;
    private String engine;
    /** 1-待提交、2-已提交、3-已推送、4-推送失败、5-已收录 */
    private Integer status;
    /** 超期未收录的天数；没有超期为 null */
    private Integer overdueDays;
    private Long productId;
    private String brandName;
    private String model;
    private LocalDateTime onlineTime;
    private LocalDateTime submitTime;
    private String submitBy;
    private LocalDateTime pushTime;
    private String pushError;
    private LocalDateTime indexedTime;
    private String indexedBy;
    private LocalDateTime lastCheckTime;
    private String lastCheckNote;
    private String remark;
    /** 检查工具的链接：Search Console 网址检查、Bing 网址检查、Yandex 搜索 */
    private String inspectUrl;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
}
