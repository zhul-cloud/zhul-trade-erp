package com.zhul.erp.modules.website.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 收录记录：一个站点、一个链接、一个搜索引擎一条（openspec website-index-tracking） */
@Data
@TableName("website_index_record")
public class WebsiteIndexRecordDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long siteId;
    private String url;
    private String urlHash;
    private String lang;
    /** product、brand、category、other */
    private String pageType;
    private Long websiteProductId;
    /** google、bing、yandex */
    private String engine;
    /** 见 IndexConstants.ST_* */
    private Integer status;
    private Integer prevStatus;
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
    private LocalDateTime deletedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
