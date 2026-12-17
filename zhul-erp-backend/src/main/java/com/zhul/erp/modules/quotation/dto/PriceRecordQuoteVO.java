package com.zhul.erp.modules.quotation.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 按一条询价记录算出的售价与发给客户的文字（不保存，不生成报价单） */
@Data
public class PriceRecordQuoteVO {
    private String text;
    private String currencyCode;
    /** 币种符号，如 $ */
    private String currencySymbol;
    /** 外币单价，两位小数 HALF_UP */
    private BigDecimal unitPrice;
    /** 采购成本价（CNY），取询价记录的人民币单价 */
    private BigDecimal costPrice;
    private BigDecimal exchangeRate;
    private LocalDateTime rateTime;
    /** 毛利率（%）；售价为 0 时为空 */
    private BigDecimal marginRate;
    /** 该货况的毛利率红线（%）；没有设置时为空 */
    private BigDecimal floorMargin;
    private Boolean belowFloor;
    /** 询价记录的货况名称，红线按它取 */
    private String conditionName;
    /** 本次文字用的货况码值 */
    private Integer condition;
}
