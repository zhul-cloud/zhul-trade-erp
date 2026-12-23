package com.zhul.erp.modules.inquiry.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Comparator;
import java.util.List;

/** 询价相关系统设置：租户覆盖值优先，其次平台模板（tenant_id=0），都没有时用默认值 */
@Component
@RequiredArgsConstructor
public class SourcingSettings {

    private static final int DEFAULT_TIMEOUT_HOURS = 24;
    private static final int DEFAULT_URGENT_TIMEOUT_HOURS = 4;
    private static final int DEFAULT_SALES_WINDOW_MINUTES = 120;
    private static final int DEFAULT_URGENT_SALES_WINDOW_MINUTES = 30;

    private final SysConfigMapper sysConfigMapper;

    public int timeoutHours(int tenantId, boolean urgent) {
        return urgent
                ? intValue(tenantId, InquiryConstants.CONFIG_URGENT_TIMEOUT_HOURS, DEFAULT_URGENT_TIMEOUT_HOURS)
                : intValue(tenantId, InquiryConstants.CONFIG_TIMEOUT_HOURS, DEFAULT_TIMEOUT_HOURS);
    }

    /** 业务员处理询价任务的时限（分钟）；0 表示直接进入待分配，负数按 0 处理，填错时用默认值 */
    public int salesWindowMinutes(int tenantId, boolean urgent) {
        int fallback = urgent ? DEFAULT_URGENT_SALES_WINDOW_MINUTES : DEFAULT_SALES_WINDOW_MINUTES;
        String v = value(tenantId, urgent ? InquiryConstants.CONFIG_SALES_WINDOW_URGENT : InquiryConstants.CONFIG_SALES_WINDOW);
        if (!StringUtils.hasText(v)) {
            return fallback;
        }
        try {
            return Math.max(0, Integer.parseInt(v.trim()));
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    public boolean autoAssign(int tenantId) {
        return "true".equalsIgnoreCase(value(tenantId, InquiryConstants.CONFIG_AUTO_ASSIGN));
    }

    public void setAutoAssign(int tenantId, boolean enabled) {
        save(tenantId, InquiryConstants.CONFIG_AUTO_ASSIGN, String.valueOf(enabled), "询价任务自动分配", "BOOLEAN", "开启后新任务按分配规则自动分配");
    }

    /** AI 解析完成后多少小时自动确认询盘；0 为关闭，没有设置或填错时按关闭处理，超过上限按上限 */
    public int autoConfirmHours(int tenantId) {
        String v = value(tenantId, InquiryConstants.CONFIG_AUTO_CONFIRM_HOURS);
        try {
            return StringUtils.hasText(v) ? Math.min(Math.max(0, Integer.parseInt(v.trim())), InquiryConstants.MAX_AUTO_CONFIRM_HOURS) : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    public void setAutoConfirmHours(int tenantId, int hours) {
        save(tenantId, InquiryConstants.CONFIG_AUTO_CONFIRM_HOURS, String.valueOf(hours), "询盘自动确认时长（小时）", "INTEGER",
                "AI 解析完成后多久还没确认就自动确认，0–72 的整数，0 为关闭；有待核实型号或没解析出的内容时只提醒负责人");
    }

    /** 写设置：平台账号改模板；租户第一次改时生成租户自己的设置 */
    private void save(int tenantId, String key, String value, String name, String type, String remark) {
        SysConfigDO own = sysConfigMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, key)
                .eq(SysConfigDO::getTenantId, tenantId)
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
        if (own != null) {
            own.setConfigValue(value);
            sysConfigMapper.updateById(own);
            return;
        }
        SysConfigDO row = new SysConfigDO();
        row.setTenantId(tenantId);
        row.setConfigKey(key);
        row.setConfigName(name);
        row.setConfigValue(value);
        row.setConfigType(type);
        row.setIsBuiltin(1);
        row.setIsEncrypted(0);
        row.setConfigGroup("inquiry");
        row.setRemark(remark);
        sysConfigMapper.insert(row);
    }

    private int intValue(int tenantId, String key, int fallback) {
        String v = value(tenantId, key);
        if (!StringUtils.hasText(v)) {
            return fallback;
        }
        try {
            int n = Integer.parseInt(v.trim());
            return n > 0 ? n : fallback;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private String value(int tenantId, String key) {
        List<SysConfigDO> rows = sysConfigMapper.selectList(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, key)
                .in(SysConfigDO::getTenantId, List.of(0, tenantId))
                .isNull(SysConfigDO::getDeletedAt));
        return rows.stream()
                .max(Comparator.comparing(SysConfigDO::getTenantId))
                .map(SysConfigDO::getConfigValue)
                .orElse(null);
    }
}
