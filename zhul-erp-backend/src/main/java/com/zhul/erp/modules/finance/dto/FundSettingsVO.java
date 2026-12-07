package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 资金起算日与期初余额 */
@Data
public class FundSettingsVO {
    private LocalDate startDate;
    /** 已有对账记录时起算日不能再改 */
    private Boolean startDateLocked;
    private List<Opening> openings;

    @Data
    public static class Opening {
        private Integer accountId;
        private String label;
        private Integer category;
        private Boolean enabled;
        private String currencyCode;
        private BigDecimal openingBalance;
    }
}
