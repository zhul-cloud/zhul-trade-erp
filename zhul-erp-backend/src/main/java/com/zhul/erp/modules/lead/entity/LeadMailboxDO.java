package com.zhul.erp.modules.lead.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.ToString;

import java.time.LocalDateTime;

/** 线索收信邮箱（openspec lead-intake） */
@Data
@TableName("lead_mailbox")
public class LeadMailboxDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 邮箱地址（也是登录名，小写） */
    private String address;
    /** IMAP 服务器，固定 993 加密端口 */
    private String host;
    /** 专用密码或授权码（AES-256-GCM 密文） */
    @ToString.Exclude
    private String passwordEnc;
    /** 收取范围（1-全部邮件、2-只收规则里的发件人） */
    private Integer receiveScope;
    /** 收件箱的 UIDVALIDITY；NULL 表示还没定过位置 */
    private Long uidValidity;
    /** 已收到的最后一封邮件 UID */
    private Long lastUid;
    /** 最近一次收信成功时间 */
    private LocalDateTime lastSuccessAt;
    /** 连续失败次数，成功后清零 */
    private Integer failCount;
    /** 最近一次失败原因（不含密码） */
    private String lastError;
    /** 状态（0-停用、1-启用） */
    private Integer status;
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
