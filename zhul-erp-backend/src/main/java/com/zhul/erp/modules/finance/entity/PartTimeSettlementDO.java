package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 兼职结算单（JZ）：按人结算到截止日，生成私对私费用单（openspec part-time-sourcing-settlement） */
@Data
@ToString(exclude = "payeeAccountNo")
@TableName("fin_part_time_settlement")
public class PartTimeSettlementDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private String settleNo;
    private Long userId;
    private LocalDate periodFrom;
    private LocalDate periodTo;
    private Integer pieceCount;
    private String currencyCode;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private LocalDate payDate;
    private Integer bankAccountId;
    /** 对方收款方式（1-支付宝、2-微信、3-银行卡） */
    private Integer payeeChannel;
    private String payeeAccountName;
    /** 对方账号：下次结算带出，查询展示脱敏 */
    private String payeeAccountNo;
    private Long expenseId;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private String remark;
    private Long operatorId;
    private LocalDateTime deletedAt;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    @TableField(fill = FieldFill.INSERT)
    private String createBy;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private String updateBy;
}
