package com.zhul.erp.modules.lead.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.ToString;

/** 新增、修改、测试收信邮箱；修改时地址不能变，密码留空表示不改 */
@Data
public class LeadMailboxRequest {

    /** 修改或测试已保存的邮箱时传入 */
    private Long id;

    @NotBlank(message = "请填写邮箱地址")
    @Email(message = "请输入正确的邮箱格式")
    @Size(max = 128, message = "邮箱地址不能超过128个字符")
    private String address;

    @NotBlank(message = "请填写收信服务器")
    @Size(max = 128, message = "服务器地址不能超过128个字符")
    private String host;

    /** 1-全部邮件、2-只收规则里的发件人 */
    @NotNull(message = "请选择收取范围")
    @Min(value = 1, message = "收取范围不正确")
    @Max(value = 2, message = "收取范围不正确")
    private Integer receiveScope;

    @Size(max = 128, message = "专用密码不能超过128个字符")
    @ToString.Exclude
    private String password;
}
