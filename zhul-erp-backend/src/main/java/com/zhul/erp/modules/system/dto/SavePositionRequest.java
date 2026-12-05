package com.zhul.erp.modules.system.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/** 岗位编码由系统生成（PS + 主键），创建后不可修改，所以请求里不带编码 */
@Data
public class SavePositionRequest {
    @NotBlank(message = "岗位名称不能为空")
    private String name;
    private Integer sort = 0;
    private Integer status = 1;
    private String remark;
}
