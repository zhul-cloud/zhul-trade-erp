package com.zhul.erp.modules.finance.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 新建或修改费用单 */
@Data
public class SaveExpenseRequest {
    @NotBlank(message = "请填写名称")
    @Size(max = 64, message = "名称不能超过 64 字")
    private String name;
    /** 费用类别；为空时关联订单的为 ORDER、否则为 OTHER */
    private String category;
    /** 分摊月数，默认 1 */
    @jakarta.validation.constraints.Min(value = 1, message = "分摊月数至少 1 个月")
    @jakarta.validation.constraints.Max(value = 36, message = "分摊月数最多 36 个月")
    private Integer amortizeMonths;
    /** 获客渠道（字典 source_channel）；为空或 0 表示不是获客投入 */
    private Integer sourceChannel;
    @NotNull(message = "请填写发生日期")
    private LocalDate occurDate;
    /** 1-供应商、2-线上店铺、3-货代、4-其他 */
    @NotNull(message = "请选择收款方")
    private Integer payeeType;
    private Long supplierId;
    /** 线上店铺平台（采购渠道编码） */
    private Integer shopChannel;
    private String shopName;
    /** 其他：收款方名称 */
    private String payeeName;
    @NotBlank(message = "请选择币种")
    private String currencyCode;
    @NotNull(message = "请填写金额")
    @DecimalMin(value = "0.01", message = "金额须大于 0")
    private BigDecimal amount;
    /** 1-公司对公、2-员工垫付、3-私对私、4-账户扣款、5-之前已付 */
    @NotNull(message = "请选择付款方式")
    private Integer method;
    /** 员工垫付的垫付人，默认当前用户 */
    private Long advanceUserId;
    /** 私对私：我方付款账户（收款账户里的对私账户） */
    private Long bankAccountId;
    /** 私对私：对方收款方式（1-支付宝、2-微信、3-银行卡） */
    private Integer payeeChannel;
    /** 私对私：对方户名 */
    @Size(max = 50, message = "户名不能超过 50 字")
    private String payeeAccountName;
    /** 私对私：对方账号（支付宝账号、微信号或银行卡号），只以脱敏快照保存在付款单上 */
    @Size(max = 50, message = "账号不能超过 50 字")
    private String payeeAccountNo;
    @Size(max = 500)
    private String remark;
    /** 所属事业部（公司设置了事业部时有效）：为空表示「公共」，按销售额比例分摊 */
    private Integer businessUnitId;
    private List<Long> attachmentIds;
    /** 关联售后单（选填，须是分摊订单的售后单） */
    private Long afterSalesId;
    @Valid
    private List<Alloc> allocations;

    @Data
    public static class Alloc {
        @NotNull
        private Long soItemId;
        @NotNull
        @DecimalMin(value = "0.01", message = "分摊金额须大于 0")
        private BigDecimal amount;
    }
}
