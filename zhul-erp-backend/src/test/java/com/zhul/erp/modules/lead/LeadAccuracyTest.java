package com.zhul.erp.modules.lead;

import com.zhul.erp.modules.lead.dto.LeadAccuracyVO;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.support.LeadAccuracy;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** 建议准确率：舍入、数量为 0、负责人为空（spec crm/lead-intake「建议准确率」） */
class LeadAccuracyTest {

    private static LeadDO lead(int channel, long suggestOwner, int action, int customer, int owner) {
        LeadDO l = new LeadDO();
        l.setChannel(channel);
        l.setSuggestOwnerId(suggestOwner);
        l.setActionChanged(action);
        l.setCustomerChanged(customer);
        l.setOwnerChanged(owner);
        return l;
    }

    @Test
    void noData_onlyTotalWithoutRates() {
        List<LeadAccuracyVO> rows = LeadAccuracy.of(List.of());
        assertEquals(1, rows.size());
        assertEquals(LeadAccuracyVO.TOTAL, rows.get(0).channel());
        assertEquals(0, rows.get(0).total());
        assertNull(rows.get(0).allRate());
    }

    @Test
    void ratesByChannel_andTotal() {
        List<LeadDO> leads = new ArrayList<>();
        for (int i = 0; i < 40; i++) {
            leads.add(lead(2, 7, i < 2 ? 1 : 0, 0, 0));
        }
        leads.add(lead(1, 7, 0, 0, 1));
        List<LeadAccuracyVO> rows = LeadAccuracy.of(leads);
        assertEquals(List.of(2, 1, LeadAccuracyVO.TOTAL), rows.stream().map(LeadAccuracyVO::channel).toList());
        assertEquals(new BigDecimal("95.0"), rows.get(0).allRate());
        assertEquals(new BigDecimal("0.0"), rows.get(1).ownerRate());
        // 38 / 41 = 92.68…%
        assertEquals(new BigDecimal("92.7"), rows.get(2).allRate());
    }

    @Test
    void roundsHalfUp() {
        List<LeadDO> leads = new ArrayList<>();
        for (int i = 0; i < 16; i++) {
            leads.add(lead(1, 7, i == 0 ? 0 : 1, 0, 0));
        }
        // 1 / 16 = 6.25% → 6.3%
        assertEquals(new BigDecimal("6.3"), LeadAccuracy.of(leads).get(0).actionRate());
    }

    @Test
    void leadsWithoutSuggestedOwner_notCountedInOwnerRate() {
        List<LeadAccuracyVO> rows = LeadAccuracy.of(List.of(lead(3, 0, 0, 0, 0), lead(3, 7, 0, 0, 1)));
        assertEquals(new BigDecimal("0.0"), rows.get(0).ownerRate());
        assertEquals(new BigDecimal("50.0"), rows.get(0).allRate());
        assertNull(LeadAccuracy.of(List.of(lead(3, 0, 0, 0, 0))).get(0).ownerRate());
    }
}
