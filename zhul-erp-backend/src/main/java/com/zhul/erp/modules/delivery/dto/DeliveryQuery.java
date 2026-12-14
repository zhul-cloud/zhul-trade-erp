package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

/** 交付跟进列表的查询（到货、发货两个页签共用） */
@Data
public class DeliveryQuery {
    private Integer page;
    private Integer pageSize;
    /** 到货：订单号、PI 号、客户、型号；发货：出库单号、订单号、客户、型号 */
    private String keyword;
    /** 到货：1-有新到货、2-已告知、3-还没到货；发货：1-待发清单、2-已发清单；不传为全部 */
    private Integer status;
    /** 只要总数（工作台待办用） */
    private Boolean countOnly;
}
