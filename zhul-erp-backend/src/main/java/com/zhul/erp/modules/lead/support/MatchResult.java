package com.zhul.erp.modules.lead.support;

import com.zhul.erp.modules.lead.constants.LeadConstants;

import java.util.List;

/**
 * 客户匹配结果。candidates 与 checked 存为 sales_lead.match_detail（JSON）。
 *
 * @param type       见 LeadConstants.MATCH_*
 * @param customerId 已有客户、公海客户时有值
 * @param candidates 命中的客户与依据；疑似重复时由人选择
 * @param checked    实际比对过的项（邮箱、电话、WhatsApp、公司、姓名），页面据此说明查过什么
 */
public record MatchResult(int type, Long customerId, List<Candidate> candidates, List<String> checked) {

    /** @param basis 匹配依据，如「邮箱一致」 */
    public record Candidate(Long customerId, List<String> basis) {
    }

    public static MatchResult unknown() {
        return new MatchResult(LeadConstants.MATCH_UNKNOWN, null, List.of(), List.of());
    }
}
