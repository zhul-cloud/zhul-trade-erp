package com.zhul.erp.modules.finance.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.ToString;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 薪资档案（员工） */
@Data
@ToString(exclude = "payeeAccount")
@TableName("pay_employee")
public class PayEmployeeDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 姓名 */
    private String name;
    /** 关联系统账号（user_basic.id）；NULL 表示不关联 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private Long userId;
    /** 用工（1-全职、2-兼职） */
    private Integer employmentType;
    /** 入职日期 */
    private LocalDate hireDate;
    /** 离职日期；NULL 表示在职 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDate leaveDate;
    /** 收款方式（1-支付宝、2-微信、3-银行卡） */
    private Integer payeeChannel;
    /** 收款户名 */
    private String payeeName;
    /** 收款账号（AES-256-GCM 密文） */
    private String payeeAccount;
    /** 收款账号后四位 */
    private String payeeAccountTail;
    /** 开户行 */
    private String payeeBank;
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
