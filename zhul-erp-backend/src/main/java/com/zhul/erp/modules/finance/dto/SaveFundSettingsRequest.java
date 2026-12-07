package com.zhul.erp.modules.finance.dto;

import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 保存资金起算日与期初余额 */
@Data
public class SaveFundSettingsRequest {
    private LocalDate startDate;
    private List<Opening> openings;

    @Data
    public static class Opening {
        private Integer accountId;
        private String currencyCode;
        private BigDecimal openingBalance;
    }
}
