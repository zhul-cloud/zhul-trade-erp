package com.zhul.erp.modules.aftersales.dto;

import lombok.Data;

import java.util.List;

/** 售后管理分页 */
@Data
public class AfterSalesQuery {
    private Integer page;
    private Integer pageSize;
    /** 1-处理中、2-待客户确认、3-已结案、4-已撤销；为空为全部 */
    private Integer status;
    /** 多个状态任一（列表「未结案」= 1、2）；为空不限 */
    private List<Integer> statuses;
    /** 售后单号、订单号、型号 */
    private String keyword;
    private Long customerId;
    private String levelCode;
    /** 原因与责任（字典 after_sales_reason） */
    private String reasonCode;
    private Long ownerId;
    /** 只看逾期（处理中、待客户确认且已过截止时间） */
    private Boolean overdue;
    /** 已逾期或 1 小时内到期（工作台「售后要更新客户」进入） */
    private Boolean dueSoon;
}
