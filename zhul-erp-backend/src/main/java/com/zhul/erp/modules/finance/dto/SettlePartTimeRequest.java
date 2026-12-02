package com.zhul.erp.modules.finance.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 兼职结算：一个兼职结算到截止日；件数、金额是页面确认时的值，和服务端不一致时拒绝（防重复结算） */
@Data
@ToString(exclude = "payeeAccountNo")
public class SettlePartTimeRequest {
    @NotNull(message = "请选择兼职")
    private Long userId;
    @NotNull(message = "请选择结算到哪天")
    private LocalDate cutoff;
    @NotNull(message = "缺少件数")
    private Integer expectedCount;
    @NotNull(message = "缺少金额")
    private BigDecimal expectedAmount;
    @NotNull(message = "请选择付款日期")
    private LocalDate payDate;
    @NotNull(message = "请选择我方付款账户")
    private Long bankAccountId;
    /** 对方收款方式（1-支付宝、2-微信、3-银行卡） */
    @NotNull(message = "请选择对方收款方式")
    private Integer payeeChannel;
    @NotNull(message = "请填写对方户名")
    @Size(min = 1, max = 50, message = "户名 1 到 50 字")
    private String payeeAccountName;
    @NotNull(message = "请填写对方账号")
    @Size(min = 1, max = 50, message = "账号 1 到 50 字")
    private String payeeAccountNo;
    @NotEmpty(message = "请上传付款凭证")
    private List<Long> attachmentIds;
    @Size(max = 500, message = "备注不能超过 500 字")
    private String remark;
}
