package com.zhul.erp.modules.lead;

import com.zhul.erp.modules.lead.constants.LeadAutoClass;
import com.zhul.erp.modules.lead.constants.LeadConstants;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.entity.LeadMessageDO;
import com.zhul.erp.modules.lead.support.LeadAutoRules;
import com.zhul.erp.modules.lead.support.LeadFacts;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 自动处理的门槛、停用与处理条件（openspec lead-auto-process） */
class LeadAutoRulesTest {

    private static List<LeadDO> handled(int total, int changed) {
        List<LeadDO> out = new ArrayList<>();
        for (int i = 0; i < total; i++) {
            LeadDO l = new LeadDO();
            l.setActionChanged(i < changed ? 1 : 0);
            l.setCustomerChanged(0);
            l.setOwnerChanged(0);
            l.setSuggestOwnerId(7L);
            out.add(l);
        }
        return out;
    }

    @Test
    void threshold() {
        assertFalse(LeadAutoRules.accuracy(List.of()).reached());
        assertNull(LeadAutoRules.accuracy(List.of()).rate());
        assertFalse(LeadAutoRules.accuracy(handled(29, 0)).reached());
        assertTrue(LeadAutoRules.accuracy(handled(30, 0)).reached());
        assertEquals(new BigDecimal("90.0"), LeadAutoRules.accuracy(handled(40, 4)).rate());
        assertTrue(LeadAutoRules.accuracy(handled(40, 2)).reached(), "95.0% 正好达标");
        LeadAutoRules.Accuracy a = LeadAutoRules.accuracy(handled(78, 4));
        assertEquals(new BigDecimal("94.9"), a.rate());
        assertFalse(a.reached());
    }

    @Test
    void ownerNotComparedWhenNotSuggested() {
        List<LeadDO> rows = handled(30, 0);
        rows.forEach(l -> l.setOwnerChanged(1));
        assertEquals(new BigDecimal("0.0"), LeadAutoRules.accuracy(rows).rate());
        rows.forEach(l -> l.setSuggestOwnerId(0L));
        assertEquals(new BigDecimal("100.0"), LeadAutoRules.accuracy(rows).rate());
        rows.get(0).setCustomerChanged(1);
        assertEquals(new BigDecimal("96.7"), LeadAutoRules.accuracy(rows).rate());
    }

    @Test
    void stop() {
        assertFalse(LeadAutoRules.shouldStop(0, 0));
        assertFalse(LeadAutoRules.shouldStop(9, 9), "不到 10 条继续观察");
        assertFalse(LeadAutoRules.shouldStop(10, 1), "正好 10% 不停");
        assertTrue(LeadAutoRules.shouldStop(10, 2));
        assertFalse(LeadAutoRules.shouldStop(20, 2));
        assertTrue(LeadAutoRules.shouldStop(20, 3));
    }

    @Test
    void classes() {
        assertEquals(LeadAutoClass.IGNORE, LeadAutoClass.of(LeadConstants.ACTION_IGNORE, LeadConstants.TYPE_AD));
        assertEquals(LeadAutoClass.IGNORE, LeadAutoClass.of(LeadConstants.ACTION_IGNORE, LeadConstants.TYPE_PLATFORM_NOTICE));
        assertNull(LeadAutoClass.of(LeadConstants.ACTION_IGNORE, LeadConstants.TYPE_OTHER), "其他类型始终留给人");
        assertNull(LeadAutoClass.of(LeadConstants.ACTION_NONE, LeadConstants.TYPE_INQUIRY));
        assertEquals(LeadAutoClass.OPPORTUNITY, LeadAutoClass.of(LeadConstants.ACTION_CUSTOMER_OPPORTUNITY, LeadConstants.TYPE_INQUIRY));
        assertEquals(LeadAutoClass.OPPORTUNITY, LeadAutoClass.of(LeadConstants.ACTION_CUSTOMER_OPPORTUNITY_INQUIRY, LeadConstants.TYPE_INQUIRY));
    }

    // ---------------------------------------------------------------- 处理条件

    private static final class Case {
        final LeadDO lead = new LeadDO();
        final LeadMessageDO message = new LeadMessageDO();
        final LeadFacts facts = new LeadFacts();
        CustomerDO customer = new CustomerDO();
        long owner = 7;
    }

    private static boolean confident(LeadAutoClass type, Consumer<Case> change) {
        Case c = new Case();
        c.lead.setRecognizeFailed(0);
        c.lead.setMatchType(type == LeadAutoClass.OPPORTUNITY ? LeadConstants.MATCH_NEW : LeadConstants.MATCH_EXISTING);
        c.lead.setSuggestOwnerId(7L);
        c.lead.setChannel(1);
        c.lead.setContentKind(LeadConstants.CONTENT_RFQ);
        c.message.setSenderVerified(1);
        c.message.setSenderName("Marco Ruiz");
        c.message.setSenderAddress("marco@gulf-star.example");
        c.facts.setEmail(new LeadFacts.Item("marco@gulf-star.example", "x"));
        c.facts.setCompany(new LeadFacts.Item("Gulf Star", "x"));
        c.customer.setInPool(0);
        change.accept(c);
        return LeadAutoRules.confident(type, c.lead, c.message, c.facts, c.customer, c.owner);
    }

    @Test
    void commonConditions() {
        for (LeadAutoClass type : LeadAutoClass.values()) {
            assertTrue(confident(type, c -> { }), type.label());
            assertFalse(confident(type, c -> c.lead.setRecognizeFailed(1)), type.label());
            assertFalse(confident(type, c -> c.message.setSenderVerified(0)), type.label());
            assertFalse(confident(type, c -> c.message.setSenderName("Alibaba.com")), "名字像平台、域名不对");
        }
    }

    @Test
    void existingCustomerConditions() {
        for (LeadAutoClass type : List.of(LeadAutoClass.NOTIFY, LeadAutoClass.INQUIRY)) {
            assertFalse(confident(type, c -> c.lead.setMatchType(LeadConstants.MATCH_SUSPECT)));
            assertFalse(confident(type, c -> c.lead.setMatchType(LeadConstants.MATCH_POOL)));
            assertFalse(confident(type, c -> c.customer.setInPool(1)), "识别后进了公海");
            assertFalse(confident(type, c -> c.customer.setDeletedAt(LocalDateTime.now())));
            assertFalse(confident(type, c -> c.customer = null));
            assertFalse(confident(type, c -> c.owner = 0), "负责人停用");
            assertFalse(confident(type, c -> c.owner = 8), "负责人刚换过");
        }
        assertFalse(confident(LeadAutoClass.INQUIRY, c -> c.lead.setChannel(0)));
        assertFalse(confident(LeadAutoClass.INQUIRY, c -> c.lead.setContentKind(LeadConstants.CONTENT_CONTACT_ONLY)));
        assertTrue(confident(LeadAutoClass.INQUIRY, c -> {
            c.lead.setContentKind(0);
            c.message.setRuleId(3L);
        }), "固定询盘来源按规则算询价");
    }

    @Test
    void newCustomerConditions() {
        LeadAutoClass type = LeadAutoClass.OPPORTUNITY;
        assertFalse(confident(type, c -> c.lead.setMatchType(LeadConstants.MATCH_SUSPECT)));
        assertFalse(confident(type, c -> c.owner = 0));
        assertFalse(confident(type, c -> c.lead.setChannel(0)));
        assertFalse(confident(type, c -> c.facts.setEmail(null)));
        assertFalse(confident(type, c -> c.facts.setCompany(null)), "联系人和公司都没有");
        assertTrue(confident(type, c -> {
            c.facts.setCompany(null);
            c.facts.setContactName(new LeadFacts.Item("Marco Ruiz", "x"));
        }));
    }
}
