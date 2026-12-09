package com.zhul.erp.modules.system.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ConfigVO {
    private Integer id;
    private String configKey;
    private String configName;
    private String configValue;
    private String configType;
    private Integer isBuiltin;
    private Integer isEncrypted;
    private String configGroup;
    private String remark;
    private String createBy;
    private LocalDateTime createTime;
    private String updateBy;
    private LocalDateTime updateTime;
    /** 是不是当前公司自己的行（平台账号看平台的行也算）：页面只对自己的自定义项给「删除」，与 delete 的校验同口径 */
    private Boolean own;
}
