package com.zhul.erp.modules.aftersales.service;

import com.zhul.erp.modules.aftersales.dto.AfterSalesQuery;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 售后列表工作队列视图的默认排序（2026-12-05 用户决定 13，UI-139 第 6 批） */
class AfterSalesQueueOrderTest {

    private static AfterSalesQuery query(Integer status, List<Integer> statuses) {
        AfterSalesQuery q = new AfterSalesQuery();
        q.setStatus(status);
        q.setStatuses(statuses);
        return q;
    }

    @Test
    void unclosedViewIsQueue() {
        // 默认的「未结案」：处理中 + 待客户确认
        assertTrue(AfterSalesService.isQueueView(query(null, List.of(1, 2))));
        assertTrue(AfterSalesService.isQueueView(query(1, null)));
        assertTrue(AfterSalesService.isQueueView(query(2, null)));
    }

    @Test
    void otherViewsKeepUpdateTimeOrder() {
        assertFalse(AfterSalesService.isQueueView(query(null, null)));
        assertFalse(AfterSalesService.isQueueView(query(3, null)));
        assertFalse(AfterSalesService.isQueueView(query(4, null)));
        assertFalse(AfterSalesService.isQueueView(query(null, List.of(1, 3))));
        assertFalse(AfterSalesService.isQueueView(query(null, List.of())));
    }

    @Test
    void queueOrderPutsOverdueThenS1S2First() {
        String o = AfterSalesService.QUEUE_ORDER;
        assertTrue(o.startsWith("CASE WHEN status IN (1, 2) AND due_at IS NOT NULL AND due_at < NOW() THEN 0 ELSE 1 END, "));
        assertTrue(o.contains("CASE level_code WHEN 'S1' THEN 0 WHEN 'S2' THEN 1 ELSE 2 END, "));
        assertTrue(o.endsWith(", "));
    }
}
