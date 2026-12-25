package com.zhul.erp.modules.crm.review.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 参加人员；移出为软删除 */
@Data
@TableName("daily_review_member")
public class ReviewMemberDO {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long userId;
    /** 方式（1-参加复盘、2-单独看） */
    private Integer mode;
    private LocalDateTime joinedAt;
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
