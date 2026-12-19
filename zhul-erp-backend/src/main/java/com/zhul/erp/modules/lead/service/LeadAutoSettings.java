package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.dto.LeadAutoVO;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import com.zhul.erp.modules.lead.support.LeadAutoRules;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/** 自动处理的开关、门槛与试运行统计（openspec lead-auto-process）；每类一项 sys_config，按租户，没设为关闭、达标才能开 */
@Service
@RequiredArgsConstructor
public class LeadAutoSettings {

    private static final String MENU = "线索管理";

    private final SysConfigMapper configMapper;
    private final LeadMapper leadMapper;
    private final UserBasicMapper userMapper;
    private final DataScopeResolver scopes;
    private final LogService logService;
    private final LeadNotices notices;
    private final ObjectMapper objectMapper;

    /** sys_config 里存的内容 */
    @Data
    static class State {
        private boolean enabled;
        private boolean unlimited;
        private Long enabledBy;
        private LocalDateTime enabledAt;
        private LocalDateTime stoppedAt;
        private Integer stopTotal;
        private Integer stopUndone;
    }

    public boolean enabled(LeadAutoClass type) {
        return type != null && read(type).isEnabled();
    }

    public List<LeadAutoVO> list() {
        LocalDateTime from = LocalDateTime.now().minusDays(LeadAutoRules.WINDOW_DAYS);
        List<LeadDO> handled = handled(from);
        return Arrays.stream(LeadAutoClass.values()).map(type -> {
            State s = read(type);
            LeadAutoRules.Accuracy a = accuracy(handled, type);
            LeadAutoVO vo = new LeadAutoVO();
            vo.setCode(type.code());
            vo.setLabel(type.label());
            vo.setEnabled(s.isEnabled());
            vo.setUnlimited(s.isUnlimited());
            vo.setTotal(a.total());
            vo.setRate(a.rate());
            vo.setNeedTotal(LeadAutoRules.MIN_TOTAL);
            vo.setNeedRate(LeadAutoRules.MIN_RATE);
            vo.setReached(a.reached());
            vo.setEnabledAt(s.getEnabledAt());
            UserBasicDO u = s.getEnabledBy() == null ? null : userMapper.selectById(s.getEnabledBy().intValue());
            vo.setEnabledByName(u == null ? null : u.getName());
            if (s.isEnabled()) {
                vo.setAutoTotal(count(type, s.getEnabledAt(), false));
                vo.setAutoUndone(count(type, s.getEnabledAt(), true));
                vo.setAutoUndoneRate(LeadAutoRules.percent(vo.getAutoUndone(), vo.getAutoTotal()));
            }
            if (s.getStoppedAt() != null) {
                vo.setStoppedAt(s.getStoppedAt());
                vo.setStopTotal(s.getStopTotal());
                vo.setStopUndone(s.getStopUndone());
                vo.setStopRate(LeadAutoRules.percent(s.getStopUndone(), s.getStopTotal()));
            }
            return vo;
        }).toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public void setEnabled(LeadAutoClass type, boolean on) {
        State s = read(type);
        if (s.isEnabled() == on) {
            return;
        }
        if (on) {
            if (!s.isUnlimited()) {
                requireReached(accuracy(handled(LocalDateTime.now().minusDays(LeadAutoRules.WINDOW_DAYS)), type));
            }
            s.setEnabledBy(scopes.current().selfId());
            // 处理时间在库里只到秒：不截断的话，开启后同一秒内处理的会被算成开启之前
            s.setEnabledAt(LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS));
            s.setStoppedAt(null);
            s.setStopTotal(null);
            s.setStopUndone(null);
        }
        s.setEnabled(on);
        write(type, s);
        logService.recordOperateLog(MENU, on ? "开启线索自动处理" : "关闭线索自动处理", Map.of("类别", type.label(), "开启", !on),
                Map.of("类别", type.label(), "开启", on));
    }

    /** 改门槛不改变当前开关；改回「达标才能开」后，下次打开时再检查 */
    @Transactional(rollbackFor = Exception.class)
    public void setUnlimited(LeadAutoClass type, boolean unlimited) {
        State s = read(type);
        if (s.isUnlimited() == unlimited) {
            return;
        }
        s.setUnlimited(unlimited);
        write(type, s);
        logService.recordOperateLog(MENU, "修改线索自动处理的开启门槛", Map.of("类别", type.label(), "开启门槛", gate(!unlimited)),
                Map.of("类别", type.label(), "开启门槛", gate(unlimited)));
    }

    /** 撤销后检查：近 14 天且最近一次开启之后的自动处理，撤销太多就关闭这一类并提醒。返回是否关闭 */
    @Transactional(rollbackFor = Exception.class)
    public boolean stopIfUndoneTooMany(LeadAutoClass type) {
        State s = read(type);
        if (!s.isEnabled()) {
            return false;
        }
        LocalDateTime from = LocalDateTime.now().minusDays(LeadAutoRules.WINDOW_DAYS);
        if (s.getEnabledAt() != null && s.getEnabledAt().isAfter(from)) {
            from = s.getEnabledAt();
        }
        long total = count(type, from, false);
        long undone = count(type, from, true);
        if (!LeadAutoRules.shouldStop(total, undone)) {
            return false;
        }
        s.setEnabled(false);
        s.setStoppedAt(LocalDateTime.now());
        s.setStopTotal((int) total);
        s.setStopUndone((int) undone);
        write(type, s);
        String reason = "近 14 天自动处理 " + total + " 条，撤销 " + undone + " 条（" + LeadAutoRules.percent(undone, total) + "%）";
        logService.recordOperateLog(MENU, "撤销太多，自动关闭线索自动处理", Map.of("类别", type.label(), "开启", true),
                Map.of("类别", type.label(), "开启", false, "原因", reason));
        notices.autoStopped(type, reason, s.getEnabledBy());
        return true;
    }

    private static void requireReached(LeadAutoRules.Accuracy a) {
        if (a.total() < LeadAutoRules.MIN_TOTAL) {
            throw new BizException("近 14 天只手动处理了 " + a.total() + " 条，还差 " + (LeadAutoRules.MIN_TOTAL - a.total()) + " 条才能开启");
        }
        if (!a.reached()) {
            throw new BizException("准确率 " + a.rate() + "%，达到 " + LeadAutoRules.MIN_RATE.stripTrailingZeros().toPlainString() + "% 才能开启");
        }
    }

    private static String gate(boolean unlimited) {
        return unlimited ? "无限制" : "达标才能开";
    }

    private static LeadAutoRules.Accuracy accuracy(List<LeadDO> handled, LeadAutoClass type) {
        return LeadAutoRules.accuracy(handled.stream()
                .filter(l -> LeadAutoClass.of(l.getSuggestAction(), l.getLeadType()) == type).toList());
    }

    /** 人工处理的线索；自动处理过又撤销、再由人处理的不算 */
    private List<LeadDO> handled(LocalDateTime from) {
        return leadMapper.selectList(new LambdaQueryWrapper<LeadDO>()
                .select(LeadDO::getId, LeadDO::getLeadType, LeadDO::getSuggestAction, LeadDO::getSuggestOwnerId,
                        LeadDO::getActionChanged, LeadDO::getCustomerChanged, LeadDO::getOwnerChanged)
                .in(LeadDO::getStatus, LeadConstants.STATUS_CREATED, LeadConstants.STATUS_NOTIFIED, LeadConstants.STATUS_IGNORED)
                .eq(LeadDO::getAutoClass, 0)
                .ge(LeadDO::getHandledAt, from)
                .isNull(LeadDO::getDeletedAt));
    }

    private long count(LeadAutoClass type, LocalDateTime from, boolean undone) {
        return leadMapper.selectCount(new LambdaQueryWrapper<LeadDO>()
                .eq(LeadDO::getAutoClass, type.code())
                .ge(from != null, LeadDO::getAutoProcessedAt, from)
                .isNotNull(undone, LeadDO::getAutoUndoneAt)
                .isNull(LeadDO::getDeletedAt));
    }

    // ---------------------------------------------------------------- 读写

    private State read(LeadAutoClass type) {
        SysConfigDO row = row(type);
        if (row == null || !StringUtils.hasText(row.getConfigValue())) {
            return new State();
        }
        try {
            return objectMapper.readValue(row.getConfigValue(), State.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索自动处理的设置读取失败，key=" + type.configKey(), e);
        }
    }

    private void write(LeadAutoClass type, State s) {
        String value;
        try {
            value = objectMapper.writeValueAsString(s);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("线索自动处理的设置保存失败，key=" + type.configKey(), e);
        }
        SysConfigDO row = row(type);
        if (row != null) {
            row.setConfigValue(value);
            configMapper.updateById(row);
            return;
        }
        row = new SysConfigDO();
        row.setTenantId(TenantContext.getTenantId());
        row.setConfigKey(type.configKey());
        row.setConfigName("线索自动处理：" + type.label());
        row.setConfigValue(value);
        row.setConfigType("JSON");
        row.setIsBuiltin(0);
        row.setIsEncrypted(0);
        row.setConfigGroup("lead");
        row.setRemark("在线索管理的收信设置里修改");
        configMapper.insert(row);
    }

    private SysConfigDO row(LeadAutoClass type) {
        return configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getTenantId, TenantContext.getTenantId())
                .eq(SysConfigDO::getConfigKey, type.configKey())
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
    }
}
