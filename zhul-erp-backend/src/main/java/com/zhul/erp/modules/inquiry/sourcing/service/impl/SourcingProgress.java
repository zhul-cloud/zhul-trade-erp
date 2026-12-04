package com.zhul.erp.modules.inquiry.sourcing.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO;
import com.zhul.erp.modules.inquiry.item.repository.InquiryItemMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskMapper;
import com.zhul.erp.modules.quotation.support.QuotationLocks;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * 回价进度联动：明细 → 询价任务 → 询盘单。调用方须在「读已提交」事务内、先 {@link #lock} 询盘单再调用：
 * 行锁让多人同时提交串行执行，读已提交让拿到锁之后的统计能看到前一个事务刚提交的结果。
 */
@Component
@RequiredArgsConstructor
public class SourcingProgress {

    private final CustomerInquiryMapper inquiryMapper;
    private final com.zhul.erp.modules.inquiry.sourcing.support.SourcingNotices notices;
    private final InquiryItemMapper itemMapper;
    private final SourcingTaskMapper taskMapper;
    private final SourcingQuoteMapper quoteMapper;
    private final QuotationLocks quotationLocks;
    private final com.zhul.erp.modules.inquiry.sourcing.support.TaskTrail trail;

    public void lock(Long inquiryId) {
        inquiryMapper.lockById(inquiryId);
    }

    /** 按已提交的询价记录重算明细的回价状态；还没有选定价格时按默认规则选一条 */
    /**
     * 采购成本价：采购负责人手动指定且那条记录仍有效时用它；否则在各采购的推荐报价里取全新原装最低、其次最低价，
     * 没有推荐报价时在全部有价记录里取。手动指定的记录被修改掉后自动回到按推荐取。
     */
    static Long costQuoteId(InquiryItemDO item, List<SourcingQuoteDO> submitted) {
        if (Objects.equals(item.getCostManual(), 1) && item.getSelectedQuoteId() != null) {
            boolean valid = submitted.stream().anyMatch(q -> q.getId().equals(item.getSelectedQuoteId()) && !Objects.equals(q.getNoStock(), 1));
            if (valid) {
                return item.getSelectedQuoteId();
            }
        }
        item.setCostManual(0);
        List<SourcingQuoteDO> recommended = submitted.stream().filter(q -> Objects.equals(q.getRecommended(), 1)).toList();
        SourcingQuoteDO pick = PriceHistoryServiceImpl.pickDefault(recommended.isEmpty() ? submitted : recommended);
        if (pick == null && !recommended.isEmpty()) {
            pick = PriceHistoryServiceImpl.pickDefault(submitted);
        }
        return pick == null ? null : pick.getId();
    }

    public void refreshItems(Collection<Long> itemIds) {
        if (itemIds.isEmpty()) {
            return;
        }
        for (InquiryItemDO item : itemMapper.selectBatchIds(itemIds)) {
            if (Objects.equals(item.getPriceSource(), InquiryConstants.PRICE_SOURCE_HISTORY)) {
                continue;
            }
            List<SourcingQuoteDO> submitted = quoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                    .eq(SourcingQuoteDO::getInquiryItemId, item.getId())
                    .eq(SourcingQuoteDO::getStatus, InquiryConstants.QUOTE_SUBMITTED)
                    .isNull(SourcingQuoteDO::getDeletedAt));
            // 按型号退回后开始新一轮：本轮没有已提交的结果就是待询价，上一轮的价格和无货都先不算
            int round = Objects.requireNonNullElse(item.getQuoteRound(), 0);
            if (submitted.stream().noneMatch(q -> Objects.equals(Objects.requireNonNullElse(q.getQuoteRound(), 0), round))) {
                if (round > 0) {
                    item.setSelectedQuoteId(null);
                    item.setCostManual(0);
                    item.setQuoteStatus(InquiryConstants.ITEM_PENDING);
                    itemMapper.updateById(item);
                    continue;
                }
            }
            item.setSelectedQuoteId(costQuoteId(item, submitted));
            int status;
            if (item.getSelectedQuoteId() != null) {
                status = InquiryConstants.ITEM_PRICED;
            } else if (submitted.stream().anyMatch(q -> Objects.equals(q.getNoStock(), 1))) {
                status = InquiryConstants.ITEM_NO_STOCK;
            } else {
                status = InquiryConstants.ITEM_PENDING;
            }
            item.setQuoteStatus(status);
            itemMapper.updateById(item);
        }
    }

    /**
     * 任务里每个型号都有了结果时变为已回价：有价格、无货，或已经报给了客户（业务员直接按无货或自定价格报出，
     * 型号被报价单锁住，采购无法再回价也无法退回，BUS-031）。报价单作废后又出现待询价的型号时回到询价中。
     */
    public void refreshTask(Long taskId) {
        SourcingTaskDO task = taskMapper.selectById(taskId);
        if (task == null || (task.getStatus() != InquiryConstants.TASK_SOURCING && task.getStatus() != InquiryConstants.TASK_DONE)) {
            return;
        }
        List<Long> pending = itemMapper.selectList(new LambdaQueryWrapper<InquiryItemDO>()
                        .select(InquiryItemDO::getId)
                        .eq(InquiryItemDO::getSourcingTaskId, taskId)
                        .eq(InquiryItemDO::getQuoteStatus, InquiryConstants.ITEM_PENDING)
                        .isNull(InquiryItemDO::getDeletedAt))
                .stream().map(InquiryItemDO::getId).toList();
        Set<Long> quoted = quotationLocks.lockedItemIds(pending);
        long open = pending.stream().filter(id -> !quoted.contains(id)).count();
        if (open == 0 && task.getStatus() == InquiryConstants.TASK_SOURCING) {
            task.setStatus(InquiryConstants.TASK_DONE);
            task.setCompletedAt(LocalDateTime.now());
            taskMapper.updateById(task);
            trail.recordSystem(task, InquiryConstants.TASK_SOURCING, InquiryConstants.TASK_DONE, "型号都有了结果", "");
        } else if (open > 0 && task.getStatus() == InquiryConstants.TASK_DONE) {
            taskMapper.update(null, new LambdaUpdateWrapper<SourcingTaskDO>()
                    .eq(SourcingTaskDO::getId, taskId)
                    .set(SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING)
                    .set(SourcingTaskDO::getCompletedAt, null)
                    .set(SourcingTaskDO::getUpdateTime, LocalDateTime.now()));
            trail.recordSystem(task, InquiryConstants.TASK_DONE, InquiryConstants.TASK_SOURCING, "有型号重新待询价", "");
        }
    }

    /** 报价单状态变化后重算这个询盘下的询价任务（询价中、已回价） */
    public void refreshTasksOf(Long inquiryId) {
        taskMapper.selectList(new LambdaQueryWrapper<SourcingTaskDO>()
                        .select(SourcingTaskDO::getId)
                        .eq(SourcingTaskDO::getCustomerInquiryId, inquiryId)
                        .in(SourcingTaskDO::getStatus, InquiryConstants.TASK_SOURCING, InquiryConstants.TASK_DONE)
                        .isNull(SourcingTaskDO::getDeletedAt))
                .forEach(t -> refreshTask(t.getId()));
    }

    /** 重算回价进度；询价中的全部有价格或无货时进入可报价 */
    public void refreshInquiry(Long inquiryId) {
        CustomerInquiryDO inquiry = inquiryMapper.selectById(inquiryId);
        if (inquiry == null) {
            return;
        }
        LambdaQueryWrapper<InquiryItemDO> all = new LambdaQueryWrapper<InquiryItemDO>()
                .eq(InquiryItemDO::getCustomerInquiryId, inquiryId).isNull(InquiryItemDO::getDeletedAt);
        long total = itemMapper.selectCount(all);
        long priced = itemMapper.selectCount(new LambdaQueryWrapper<InquiryItemDO>()
                .eq(InquiryItemDO::getCustomerInquiryId, inquiryId).isNull(InquiryItemDO::getDeletedAt)
                .ne(InquiryItemDO::getQuoteStatus, InquiryConstants.ITEM_PENDING));
        inquiry.setTotalItemCount((int) total);
        inquiry.setPricedItemCount((int) priced);
        boolean ready = inquiry.getStatus() == InquiryConstants.STATUS_SOURCING && priced == total && total > 0;
        if (ready) {
            inquiry.setStatus(InquiryConstants.STATUS_READY_TO_QUOTE);
        }
        inquiryMapper.updateById(inquiry);
        if (ready) {
            notices.quotable(inquiry);
        }
    }
}
