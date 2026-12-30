package com.zhul.erp.modules.sales.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.modules.crm.followup.support.FollowupHooks;
import com.zhul.erp.modules.purchase.support.RequirementLifecycle;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.support.Notice;
import com.zhul.erp.modules.system.notification.support.Notifier;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 暂不采购的订单（spec sales/sales-order「暂不采购的订单」「通知采购」）：没有采购需求，收款或业务员点「通知采购」后放行。
 * 放行在调用方事务内执行（登记水单、到账的同一事务），每张订单只放行一次，之后不能改回。
 */
@Component
@RequiredArgsConstructor
public class PurchaseHold {

    private final SalesOrderMapper orderMapper;
    private final SalesOrderItemMapper itemMapper;
    private final RequirementLifecycle requirementLifecycle;
    private final Notifier notifier;
    private final LogService logService;
    private final FollowupHooks followupHooks;

    /** 有效且暂不采购 */
    public static boolean held(SalesOrderDO o) {
        return o != null && Objects.equals(o.getPurchaseHold(), 1) && Objects.equals(o.getStatus(), SalesConstants.SO_ACTIVE);
    }

    /** 已放天数：从订单创建那天算起 */
    public static int days(SalesOrderDO o, LocalDate today) {
        return (int) Math.max(0, ChronoUnit.DAYS.between(o.getCreateTime().toLocalDate(), today));
    }

    /** 收款状态变化后调用：不再是「未付款」就放行，并通知业务员 */
    public void releaseIfPaid(SalesOrderDO o, Integer receiptStatus) {
        if (!held(o) || Objects.equals(receiptStatus, SalesConstants.RECEIPT_NONE)) {
            return;
        }
        if (release(o)) {
            logService.recordOperateLog(SalesConstants.MENU_SO, "自动通知采购", null, Map.of("soNo", o.getSoNo(),
                    "收款状态", SalesConstants.RECEIPT_STATUS_NAMES.getOrDefault(receiptStatus, "")));
            notifier.send(Notice.of(NotificationNode.SO_HOLD_RELEASED, o.getSoNo(), "/sales/orders/" + o.getId())
                    .merge(o.getId()).to(o.getOwnerId()));
        }
    }

    /**
     * 放行：标记从 1 改为 0，按订单当时的型号生成采购需求、排入草稿、通知采购员。
     * 带条件更新，两处同时放行时只有一处更新到，不会生成两份需求。
     */
    public boolean release(SalesOrderDO o) {
        int updated = orderMapper.update(null, new LambdaUpdateWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getId, o.getId())
                .eq(SalesOrderDO::getPurchaseHold, 1)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt)
                .set(SalesOrderDO::getPurchaseHold, 0)
                .set(SalesOrderDO::getUpdateTime, LocalDateTime.now()));
        if (updated == 0) {
            return false;
        }
        o.setPurchaseHold(0);
        // 加锁读：登记收款的事务可能早于型号修改开始，要按最新的型号生成
        List<SalesOrderItemDO> items = itemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .eq(SalesOrderItemDO::getSoId, o.getId())
                .gt(SalesOrderItemDO::getQuantity, 0)
                .isNull(SalesOrderItemDO::getDeletedAt)
                .orderByAsc(SalesOrderItemDO::getLineNo)
                .last("FOR UPDATE"));
        requirementLifecycle.onOrderCreated(o, items);
        followupHooks.orderChanged(o.getId());
        return true;
    }
}
