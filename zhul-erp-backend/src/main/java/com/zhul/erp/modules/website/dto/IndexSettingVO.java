package com.zhul.erp.modules.website.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/** 站点的收录设置与统计；服务账号只给是否已配置和邮箱 */
@Data
public class IndexSettingVO {
    private Long siteId;
    /** 站点启用的语言代码 */
    private List<String> siteLangs;
    private List<IndexEngineSetting> engines;
    private Boolean gscConfigured;
    private String gscAccount;
    private Boolean indexNowConfigured;
    private String lastError;
    private LocalDateTime lastErrorTime;
    private LocalDateTime lastRunTime;
    private String lastRunNote;
    private List<Stat> stats;

    /** 各搜索引擎的已收录、未收录、超期数 */
    @Data
    public static class Stat {
        private String engine;
        private Long indexed;
        private Long notIndexed;
        private Long overdue;
    }
}
