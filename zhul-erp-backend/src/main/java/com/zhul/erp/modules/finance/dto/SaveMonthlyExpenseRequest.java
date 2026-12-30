package com.zhul.erp.modules.finance.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 提交月度费用：每行一张费用单，币种固定人民币 */
@Data
public class SaveMonthlyExpenseRequest {
    @NotBlank(message = "请选择月份")
    @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "月份格式不正确")
    private String month;
    /** 自动付款的付款日期，整批共用 */
    private LocalDate payDate;
    /** 页面上已显示的该月费用单号；提交时出现不在其中的重复，整批拒绝 */
    private List<String> knownExpenseNos;
    @NotEmpty(message = "请至少选择一行")
    @Size(max = 50, message = "一次最多登记 50 行")
    @Valid
    private List<Row> rows;

    @Data
    public static class Row {
        @NotBlank(message = "请选择费用类别")
        private String category;
        @NotBlank(message = "请填写名称")
        @Size(max = 64, message = "名称不能超过 64 字")
        private String name;
        private Integer businessUnitId;
        @NotNull(message = "请选择收款方")
        private Integer payeeType;
        private Long supplierId;
        private Integer shopChannel;
        private String shopName;
        private String payeeName;
        @NotNull(message = "请填写金额")
        @DecimalMin(value = "0.01", message = "金额须大于 0")
        @Digits(integer = 16, fraction = 2, message = "金额最多两位小数")
        private BigDecimal amount;
        /** 付款处理：1-自动付款、2-之前已付、3-稍后付 */
        @NotNull(message = "请选择付款处理")
        private Integer payMode;
        /** 自动付款的账户：公司账户或平台账户 */
        private Long bankAccountId;
        /** 付款截图（选填）；同一收款方、同一账户的多行合并到一张付款单 */
        private List<Long> attachmentIds;
    }
}
