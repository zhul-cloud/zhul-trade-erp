package com.zhul.erp.modules.website.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 收录设置：站点每个搜索引擎一行；langs 为 JSON 数组字符串。服务账号密钥在站点凭据表 */
@Data
@TableName("website_index_setting")
public class WebsiteIndexSettingDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long siteId;
    private String engine;
    private Integer enabled;
    private String langs;
    private String gscProperty;
    private String gscAccount;
    private String lastError;
    private LocalDateTime lastErrorTime;
    private LocalDateTime lastRunTime;
    private String lastRunNote;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
