package com.zhul.erp.modules.website.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.Data;
import lombok.ToString;

import java.util.List;

/** 保存收录设置；服务账号密钥留空表示不改 */
@Data
public class IndexSettingRequest {
    @NotNull
    @Valid
    private List<IndexEngineSetting> engines;
    @ToString.Exclude
    private String gscKey;
    private Boolean removeGscKey;
}
