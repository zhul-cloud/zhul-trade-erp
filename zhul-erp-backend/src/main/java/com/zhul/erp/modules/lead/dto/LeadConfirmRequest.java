package com.zhul.erp.modules.lead.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.ToString;

/** 确认线索：customerId 为空表示新客户，这时用下面的客户信息建档；选了已有客户时不改客户档案 */
@Data
public class LeadConfirmRequest {

    /** 1-建客户商机询盘、2-建客户商机、3-建询盘、4-只提醒 */
    @NotNull(message = "请选择处理方式")
    private Integer action;

    private Long customerId;

    /** 负责人；没有「分配线索」权限时不能改 */
    private Long ownerId;

    private Integer channel;

    @Size(max = 100, message = "联系人名称不能超过100个字符")
    private String contactName;
    @Size(max = 200, message = "客户名称不能超过200个字符")
    private String customerName;
    private String country;
    @Email(message = "请输入正确的邮箱格式")
    @Size(max = 100, message = "邮箱不能超过100个字符")
    @ToString.Exclude
    private String email;
    @Size(max = 32, message = "联系电话不能超过32个字符")
    @ToString.Exclude
    private String phone;
    @Size(max = 30, message = "WhatsApp不能超过30个字符")
    @ToString.Exclude
    private String whatsapp;
    @Size(max = 200, message = "官网不能超过200个字符")
    private String website;
    @Size(max = 300, message = "地址不能超过300个字符")
    @Pattern(regexp = "^[^\\u4e00-\\u9fa5]*$", message = "地址请使用英文（单据会用到）")
    private String address;
    @Size(max = 2000, message = "需求内容不能超过2000个字符")
    private String demand;
    private Integer businessUnitId;
}
