package com.zhul.erp.modules.finance.dto;

import lombok.Data;

/** 登记退款时选订单：按订单号、PI 编号或客户搜索有到账的有效订单，分页 */
@Data
public class RefundableOrderQuery {
    private Integer page = 1;
    private Integer pageSize = 20;
    /** 订单号、PI 编号、客户名称或简称 */
    private String keyword;
}
