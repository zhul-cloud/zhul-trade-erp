package com.zhul.erp.modules.crm.followup.support;

import com.zhul.erp.modules.crm.followup.dto.EvidenceRow;
import com.zhul.erp.modules.crm.followup.repository.FollowupEvidenceMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * 跟进凭据（spec crm/sales-day「跟进凭据」，design D4）：没跟进天数、检查承诺、今天重点、团队视图都从这里取，不各写一遍。
 * 一次查一批客户或业务员，不在循环里逐个查。
 */
@Component
@RequiredArgsConstructor
public class FollowupEvidence {

    public static final int NONE = 0;
    public static final int CHAT = 1;
    public static final int DOC = 2;
    public static final int TALK = 3;
    public static final String DOC_QUOTE = "QUOTE";
    public static final String DOC_PI = "PI";
    public static final String DOC_RECEIPT = "RECEIPT";
    public static final Map<Integer, String> NAMES = Map.of(CHAT, "有聊天", DOC, "有单据", TALK, "电话");
    public static final String ORAL_NAME = "只有口头记录";

    private final FollowupEvidenceMapper mapper;

    /**
     * @param customers 为 null 时不限客户
     * @param users     为 null 时不限业务员
     * @param from      沟通日期从哪天起，为 null 时不限
     * @param until     单据和电话的登记时间上限
     * @param chatUntil 聊天的保存时间上限；复盘「更新」时会晚于 until
     */
    public List<EvidenceRow> find(Collection<Long> customers, Collection<Long> users, LocalDate from, LocalDateTime until,
                                  LocalDateTime chatUntil) {
        if ((customers != null && customers.isEmpty()) || (users != null && users.isEmpty())) {
            return List.of();
        }
        List<EvidenceRow> out = new ArrayList<>(typed(CHAT, null, mapper.chats(customers, users, from, chatUntil)));
        out.addAll(typed(DOC, DOC_QUOTE, mapper.quotes(customers, users, from, until)));
        out.addAll(typed(DOC, DOC_PI, mapper.pis(customers, users, from, until)));
        out.addAll(typed(DOC, DOC_RECEIPT, mapper.receipts(customers, users, from, until)));
        out.addAll(typed(TALK, null, mapper.talks(customers, users, from, until)));
        return out;
    }

    /** 口头记录：照常保存，但不算跟进过 */
    public List<EvidenceRow> orals(Collection<Long> customers, LocalDateTime from, LocalDateTime until) {
        return customers.isEmpty() ? List.of() : mapper.orals(customers, from, until);
    }

    public List<EvidenceRow> recorded(Collection<Long> users, LocalDate from, LocalDateTime until) {
        return users != null && users.isEmpty() ? List.of() : mapper.recorded(users, from, until);
    }

    private static List<EvidenceRow> typed(int type, String doc, List<EvidenceRow> rows) {
        rows.forEach(r -> {
            r.setType(type);
            r.setDoc(doc);
        });
        return rows;
    }
}
