package com.zhul.erp.modules.website.dto;

import lombok.Data;

import java.util.List;

/** 一个搜索引擎的收录设置 */
@Data
public class IndexEngineSetting {
    private String engine;
    private Boolean enabled;
    private List<String> langs;
    /** Search Console 资源（只用于 Google） */
    private String gscProperty;
}
