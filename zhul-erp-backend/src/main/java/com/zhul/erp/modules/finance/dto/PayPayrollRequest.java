package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 登记发放：勾选的明细一起生成一张付款单；withheld 为 true 时登记代扣款缴纳（不选人） */
@Data
public class PayPayrollRequest {
    private List<Long> lineIds;
    private boolean withheld;
    /** 页面显示的合计，与服务端不一致时拒绝 */
    @NotNull(message = "缺少发放合计")
    private BigDecimal expectedAmount;
    @NotNull(message = "请选择付款账户")
    private Long bankAccountId;
    @NotNull(message = "请填写付款日期")
    private LocalDate payDate;
    /** 转账凭证，只保存在工资表上 */
    private List<Long> attachmentIds;
    @NotBlank(message = "缺少幂等键")
    @Size(max = 40)
    private String idempotencyKey;
}
