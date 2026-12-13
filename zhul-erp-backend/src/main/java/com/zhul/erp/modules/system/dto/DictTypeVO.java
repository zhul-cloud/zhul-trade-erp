package com.zhul.erp.modules.system.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class DictTypeVO {
    private Integer id;
    private String dictType;
    private String dictName;
    private Integer isBuiltin;
    private Integer status;
    private String remark;
    /** 未删除的字典项数（含停用）：类型列表显示数量，进页默认选第一个有字典项的类型 */
    private Integer itemCount;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    /** 平台字典类型对公司账号只读（SEC-027） */
    private Boolean readOnly;
}
