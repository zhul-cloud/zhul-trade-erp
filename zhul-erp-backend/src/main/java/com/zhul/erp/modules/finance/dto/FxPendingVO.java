package com.zhul.erp.modules.finance.dto;

import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 某币种的待结汇：余额、账面人民币与按先进先出排好的到账 */
@Data
public class FxPendingVO {
    /** 所属事业部（公司没有事业部时为空） */
    private Integer businessUnitId;
    private String currencyCode;
    private BigDecimal balance;
    /** 账面人民币 = Σ 各笔未结汇金额 × 记账汇率（逐笔 HALF_UP 2 位） */
    private BigDecimal bookCny;
    private List<ReceiptRowVO> receipts;
}
