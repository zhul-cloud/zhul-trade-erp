package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingSheetMapper;
import com.zhul.erp.modules.listing.repository.ListingTaskMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingSnapshot;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 发品单的读写与退回；都在当前租户内 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ListingSheetStore {

    private static final TypeReference<ListingSnapshot> SNAPSHOT = new TypeReference<>() {
    };

    private final ListingSheetMapper mapper;
    private final ListingTaskMapper taskMapper;
    private final ListingJson json;

    public ListingSheetDO find(Long taskId) {
        return mapper.selectOne(new LambdaQueryWrapper<ListingSheetDO>().eq(ListingSheetDO::getTenantId, TenantContext.getTenantId())
                .eq(ListingSheetDO::getTaskId, taskId).isNull(ListingSheetDO::getDeletedAt));
    }

    public Map<Long, ListingSheetDO> byTasks(Collection<Long> taskIds) {
        return taskIds.isEmpty() ? Map.of() : mapper.selectList(new LambdaQueryWrapper<ListingSheetDO>()
                        .eq(ListingSheetDO::getTenantId, TenantContext.getTenantId()).in(ListingSheetDO::getTaskId, taskIds)
                        .isNull(ListingSheetDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ListingSheetDO::getTaskId, Function.identity()));
    }

    /** 没有就建一张；并发时用另一个请求先建好的 */
    public ListingSheetDO ensure(Long taskId, Long categoryId) {
        ListingSheetDO s = find(taskId);
        if (s != null) {
            return s;
        }
        ListingSheetDO row = new ListingSheetDO();
        row.setTenantId(TenantContext.getTenantId());
        row.setTaskId(taskId);
        row.setCategoryId(categoryId);
        row.setStatus(ListingConstants.SHEET_INCOMPLETE);
        try {
            mapper.insert(row);
        } catch (DuplicateKeyException e) {
            log.debug("发品单已由另一个请求建好，taskId={}", taskId);
        }
        return find(taskId);
    }

    /** 带原状态条件更新，返回影响行数；0 表示状态已被别人改变 */
    public int update(ListingSheetDO s, Consumer<LambdaUpdateWrapper<ListingSheetDO>> set) {
        LambdaUpdateWrapper<ListingSheetDO> w = new LambdaUpdateWrapper<ListingSheetDO>().eq(ListingSheetDO::getId, s.getId())
                .eq(ListingSheetDO::getStatus, s.getStatus());
        set.accept(w);
        return mapper.update(null, w.set(ListingSheetDO::getUpdateTime, LocalDateTime.now())
                .set(ListingSheetDO::getUpdateBy, SecurityUtils.getCurrentUsername()));
    }

    /** 退回待审核并取消领取；进度清空，因为内容可能变了 */
    public boolean reopen(ListingSheetDO s, String reason) {
        boolean done = update(s, w -> release(w).set(ListingSheetDO::getStatus, ListingConstants.SHEET_REVIEW)
                .set(ListingSheetDO::getBackReason, reason)) > 0;
        if (done) {
            log.info("发品单退回待审核，taskId={}，原因={}", s.getTaskId(), reason);
        }
        return done;
    }

    public static LambdaUpdateWrapper<ListingSheetDO> release(LambdaUpdateWrapper<ListingSheetDO> w) {
        return w.set(ListingSheetDO::getClaimedBy, null).set(ListingSheetDO::getClaimedAt, null).set(ListingSheetDO::getProgress, null);
    }

    public ListingSnapshot snapshot(ListingSheetDO s) {
        return json.read(s.getSnapshot(), SNAPSHOT, ListingSnapshot::new);
    }

    /** 已审核、还没发布的发品单 */
    public List<ListingSheetDO> approved() {
        List<ListingSheetDO> rows = mapper.selectList(new LambdaQueryWrapper<ListingSheetDO>()
                .eq(ListingSheetDO::getTenantId, TenantContext.getTenantId())
                .eq(ListingSheetDO::getStatus, ListingConstants.SHEET_APPROVED).isNull(ListingSheetDO::getDeletedAt));
        if (rows.isEmpty()) {
            return rows;
        }
        Set<Long> pending = taskMapper.selectList(new LambdaQueryWrapper<ListingTaskDO>().select(ListingTaskDO::getId)
                        .eq(ListingTaskDO::getTenantId, TenantContext.getTenantId())
                        .in(ListingTaskDO::getId, rows.stream().map(ListingSheetDO::getTaskId).toList())
                        .eq(ListingTaskDO::getStatus, ListingConstants.STATUS_PENDING))
                .stream().map(ListingTaskDO::getId).collect(Collectors.toSet());
        return rows.stream().filter(r -> pending.contains(r.getTaskId())).toList();
    }

    /** 选项停用或删除后，用到它的已审核发品单退回待审核 */
    public void reopenByOption(Long categoryId, String key, String label, Set<String> gone) {
        for (ListingSheetDO s : approved()) {
            if (categoryId.equals(s.getCategoryId()) && snapshot(s).getFields().stream()
                    .anyMatch(f -> f.getKey().equals(key) && f.getValues().stream().anyMatch(gone::contains))) {
                reopen(s, "「" + label + "」的选项已停用");
            }
        }
    }
}
