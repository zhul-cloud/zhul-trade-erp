package com.zhul.erp.modules.inquiry.customerinquiry.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 询盘单附件（非公开存储） */
@Data
@TableName("customer_inquiry_attachment")
public class CustomerInquiryAttachmentDO {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Integer tenantId;
    private Long customerInquiryId;
    /** 追加批次ID，0 为录入询盘单时的附件 */
    private Long appendId;
    /** 类别（1-询盘附件、2-铭牌图片） */
    private Integer kind;
    /** 铭牌图片对应的型号，关联 inquiry_item.id；0 为未对应 */
    private Long inquiryItemId;
    /** AI 解析编号：每次提交解析时从 1 统一编号，AI 按它指回图片；0 为没有编号或之后改过归类，NULL 为没有参加解析或上线前提交 */
    private Integer parseNo;
    /** 类别来源（0-上传时选择、1-AI 识别、2-人工调整） */
    private Integer kindSource;
    private String fileName;
    private String fileKey;
    /** 存储方式（LOCAL-服务器目录、OSS-对象存储） */
    private String storage;
    private String contentType;
    private Long fileSize;
    private Integer sort;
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
