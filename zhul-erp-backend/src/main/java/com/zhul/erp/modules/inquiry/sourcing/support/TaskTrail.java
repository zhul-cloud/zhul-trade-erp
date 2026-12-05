package com.zhul.erp.modules.inquiry.sourcing.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.sourcing.dto.TaskLogVO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskDO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskLogDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskLogMapper;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 询价任务流转记录（12-04 反馈第 3 条）：任务每次状态变化写一条，在调用方的事务里写入。
 * 「已退回」不是任务状态，而是待分配且待业务核实，记录里按状态 7 写，便于看懂。
 */
@Component
@RequiredArgsConstructor
public class TaskTrail {

    /** 记录里的「已退回」：待分配 + 待业务核实 */
    public static final int RETURNED = 7;

    private static final Map<Integer, String> NAMES = Map.of(
            InquiryConstants.TASK_UNASSIGNED, "待分配", InquiryConstants.TASK_SOURCING, "询价中",
            InquiryConstants.TASK_DONE, "已回价", InquiryConstants.TASK_CANCELLED, "已取消",
            InquiryConstants.TASK_SALES, "待业务处理", RETURNED, "已退回");

    private final SourcingTaskLogMapper mapper;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;

    /** 任务在记录里的状态：待分配且待业务核实时为「已退回」 */
    public static int stateOf(SourcingTaskDO t) {
        return t.getStatus() == InquiryConstants.TASK_UNASSIGNED && Objects.equals(t.getAwaitingVerify(), 1) ? RETURNED : t.getStatus();
    }

    public static String nameOf(int status) {
        return NAMES.getOrDefault(status, "");
    }

    /** 记一条：操作人取当前登录用户，没有（定时任务等）时记为系统 */
    public void record(SourcingTaskDO t, int from, int to, String action, String note) {
        Long me = currentUser.resolve();
        SourcingTaskLogDO log = new SourcingTaskLogDO();
        log.setTenantId(t.getTenantId());
        log.setTaskId(t.getId());
        log.setFromStatus(from);
        log.setToStatus(to);
        log.setAction(cut(action, 64));
        log.setNote(cut(note, 500));
        log.setOperatorId(me == null ? 0L : me);
        mapper.insert(log);
    }

    /** 记为系统操作（自动分配、到期转采购等），即使当前有登录用户 */
    public void recordSystem(SourcingTaskDO t, int from, int to, String action, String note) {
        SourcingTaskLogDO log = new SourcingTaskLogDO();
        log.setTenantId(t.getTenantId());
        log.setTaskId(t.getId());
        log.setFromStatus(from);
        log.setToStatus(to);
        log.setAction(cut(action, 64));
        log.setNote(cut(note, 500));
        log.setOperatorId(0L);
        mapper.insert(log);
    }

    /** 一个任务的流转记录，新的在前 */
    public List<TaskLogVO> of(Long taskId) {
        List<SourcingTaskLogDO> rows = mapper.selectList(new LambdaQueryWrapper<SourcingTaskLogDO>()
                .eq(SourcingTaskLogDO::getTaskId, taskId)
                .isNull(SourcingTaskLogDO::getDeletedAt)
                .orderByDesc(SourcingTaskLogDO::getId));
        Map<Long, String> names = lookups.userNames(rows.stream().map(SourcingTaskLogDO::getOperatorId)
                .filter(id -> id != null && id > 0).distinct().toList());
        return rows.stream().map(r -> {
            TaskLogVO vo = new TaskLogVO();
            vo.setFromStatus(r.getFromStatus());
            vo.setFromStatusName(nameOf(r.getFromStatus()));
            vo.setToStatus(r.getToStatus());
            vo.setToStatusName(nameOf(r.getToStatus()));
            vo.setAction(r.getAction());
            vo.setNote(r.getNote());
            vo.setOperatorName(r.getOperatorId() == null || r.getOperatorId() == 0 ? "系统" : names.getOrDefault(r.getOperatorId(), ""));
            vo.setTime(r.getCreateTime());
            return vo;
        }).toList();
    }

    private static String cut(String s, int max) {
        String v = s == null ? "" : s.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }
}
