package com.zhul.erp.modules.crm.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** 商机：一个新客户从首次接触到赢单 / 输单 / 无效的获客过程；一个客户最多一条 */
@Data
@TableName("opportunity")
public class OpportunityDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    /** 所属事业部（department.id）；NULL：公共，或公司没有设置事业部 */
    private Integer businessUnitId;
    private String opportunityCode;
    private Long customerId;
    /** 来源渠道，同客户来源渠道枚举 */
    private Integer sourceChannel;
    /** 阿里等级（L0、L1、L1+、L2、L3、L4，空表示未填） */
    private String aliLevel;
    /** 首次接触日期：统计归属日 */
    private LocalDate firstContactDate;
    private Long ownerId;
    private String stageCode;
    private LocalDateTime stageChangedAt;
    /** 进入结束状态前的阶段，重新打开时回到这里 */
    private String reopenStageCode;
    private Integer closeReason;
    private String closeNote;
    @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private LocalDateTime closedAt;
    /** 超期自动结束的起算日：空表示从首次接触日起算；重新打开时记为当天 */
    private LocalDate autoCloseFrom;
    /** 是否曾进入有效阶段（0/1），只会从 0 变 1 */
    private Integer reachedValid;
    private String demandSummary;
    /** 历史迁移（0-否、1-是）；迁移数据只读，见 MigratedGuard */
    private Integer migrated;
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
