package com.zhul.erp.modules.system.dto;

import lombok.Data;

@Data
public class UserPageQuery {
    private Integer page = 1;
    private Integer pageSize = 10;
    /** 关键词：姓名、用户名、手机号任一包含即可（UI-139 第 4 批） */
    private String keyword;
    private String name;
    private String phone;
    private Integer deptId;
    private Integer status;
}
