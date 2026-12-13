package com.zhul.erp.modules.sales.dto;

import lombok.Data;
import java.math.BigDecimal;

/** PI 费用行 */
@Data
public class PiFeeVO {
    /** 对客名称（导出用） */
    private String feeName;
    /** 费用类型编码；中文名 feeLabel 为空时（代收款行）退回 feeName */
    private String feeCode;
    private String feeLabel;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private String remark;
    /** 1-普通费用、2-代收款 */
    private Integer feeType;
}
