package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.repository.PartTimePieceMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;

/**
 * 兼职询价计件与计件单价（spec finance/part-time-settlement）：兼职的回价审核通过时，按「任务 + 兼职」记一件，单价取当时的设置。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PartTimePieceService {

    public static final String CONFIG_PRICE = "finance.part-time.piece-price";
    static final BigDecimal DEFAULT_PRICE = new BigDecimal("3.00");
    private static final String MENU = "兼职结算";

    private final PartTimePieceMapper pieceMapper;
    private final SysConfigMapper configMapper;
    private final LogService logService;

    /**
     * 审核通过时记件（与审核同一事务）：每个兼职在这个任务上只记一件，已有的不再记。
     *
     * @param userIds 本次审核通过的回价的提交人（都是兼职；非兼职的回价不进待审核）
     */
    public void record(int tenantId, long taskId, Long inquiryId, Collection<Long> userIds, Long reviewerId, String reviewerName,
                       LocalDateTime approvedAt) {
        BigDecimal price = price();
        for (Long userId : userIds.stream().filter(Objects::nonNull).distinct().toList()) {
            int added = pieceMapper.insertIfAbsent(tenantId, taskId, inquiryId == null ? 0L : inquiryId, userId, approvedAt,
                    reviewerId == null ? 0L : reviewerId, price, cut(reviewerName == null ? "sys" : reviewerName, 32));
            if (added > 0) {
                log.info("兼职计件，taskId={}, userId={}, price={}", taskId, userId, price);
            }
        }
    }

    /** 当前计件单价（人民币）：本租户的设置，没有时取平台默认，再没有时为 3.00 */
    public BigDecimal price() {
        SysConfigDO row = config(PiStore.tenantId());
        if (row == null && PiStore.tenantId() != 0) {
            row = config(0);
        }
        if (row == null || row.getConfigValue() == null || row.getConfigValue().isBlank()) {
            return DEFAULT_PRICE;
        }
        try {
            BigDecimal v = new BigDecimal(row.getConfigValue().trim()).setScale(2, RoundingMode.HALF_UP);
            return v.signum() > 0 ? v : DEFAULT_PRICE;
        } catch (NumberFormatException e) {
            log.warn("兼职计件单价配置不是数字，按默认处理，value={}", row.getConfigValue());
            return DEFAULT_PRICE;
        }
    }

    /** 修改计件单价：只影响之后审核通过的任务，已记下的计件不变 */
    @Transactional(rollbackFor = Exception.class)
    public BigDecimal setPrice(BigDecimal value) {
        if (value == null || value.setScale(2, RoundingMode.HALF_UP).signum() <= 0) {
            throw new BizException("计件单价需要大于 0");
        }
        BigDecimal v = value.setScale(2, RoundingMode.HALF_UP);
        if (v.compareTo(new BigDecimal("9999")) > 0) {
            throw new BizException("计件单价不能超过 9999");
        }
        BigDecimal before = price();
        int tenant = PiStore.tenantId();
        SysConfigDO row = config(tenant);
        if (row == null) {
            SysConfigDO base = config(0);
            row = new SysConfigDO();
            row.setTenantId(tenant);
            row.setConfigKey(CONFIG_PRICE);
            row.setConfigName(base == null ? "兼职询价计件单价" : base.getConfigName());
            row.setConfigType("STRING");
            row.setIsBuiltin(0);
            row.setIsEncrypted(0);
            row.setConfigGroup("finance");
            row.setRemark(base == null ? "" : base.getRemark());
            row.setConfigValue(v.toPlainString());
            configMapper.insert(row);
        } else {
            row.setConfigValue(v.toPlainString());
            configMapper.updateById(row);
        }
        logService.recordOperateLog(MENU, "修改计件单价", Map.of("price", before.toPlainString()), Map.of("price", v.toPlainString()));
        return v;
    }

    private SysConfigDO config(int tenant) {
        return configMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, CONFIG_PRICE)
                .eq(SysConfigDO::getTenantId, tenant)
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    private static String cut(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
