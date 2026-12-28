package com.zhul.erp.modules.finance.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** 季度提成规则的一个版本（保存与展示共用）；比例、利润点都是小数，0.01 = 1% */
@Data
public class PayCommissionRuleDTO {
    private Long id;
    /** 生效季度，如 2026Q4 */
    @NotNull(message = "请选择生效季度")
    @Pattern(regexp = "\\d{4}Q[1-4]", message = "生效季度格式不正确")
    private String startQuarter;
    @NotNull(message = "请填写利润点门槛")
    @DecimalMin(value = "0", message = "利润点门槛须在 0 到 100% 之间")
    @DecimalMax(value = "1", message = "利润点门槛须在 0 到 100% 之间")
    @Digits(integer = 1, fraction = 6)
    private BigDecimal marginThreshold;
    @NotNull(message = "请填写全职下调比例")
    @DecimalMin(value = "0", message = "下调比例须在 0 到 100% 之间")
    @DecimalMax(value = "1", message = "下调比例须在 0 到 100% 之间")
    @Digits(integer = 1, fraction = 6)
    private BigDecimal fullCut;
    @NotNull(message = "请填写兼职下调比例")
    @DecimalMin(value = "0", message = "下调比例须在 0 到 100% 之间")
    @DecimalMax(value = "1", message = "下调比例须在 0 到 100% 之间")
    @Digits(integer = 1, fraction = 6)
    private BigDecimal partCut;
    @Valid
    @NotEmpty(message = "请至少填写一个提成档位")
    private List<Tier> tiers;
    private String updateBy;
    private LocalDateTime updateTime;

    @Data
    public static class Tier {
        @NotNull(message = "请填写档位下限")
        @DecimalMin(value = "0", message = "档位下限不能为负")
        @Digits(integer = 16, fraction = 2)
        private BigDecimal salesFrom;
        /** 不含；为空表示不封顶 */
        @Digits(integer = 16, fraction = 2)
        private BigDecimal salesTo;
        @NotNull(message = "请填写全职比例")
        @DecimalMin(value = "0", message = "提成比例须在 0 到 100% 之间")
        @DecimalMax(value = "1", message = "提成比例须在 0 到 100% 之间")
        @Digits(integer = 1, fraction = 6)
        private BigDecimal fullRate;
        @NotNull(message = "请填写兼职比例")
        @DecimalMin(value = "0", message = "提成比例须在 0 到 100% 之间")
        @DecimalMax(value = "1", message = "提成比例须在 0 到 100% 之间")
        @Digits(integer = 1, fraction = 6)
        private BigDecimal partRate;
    }
}
