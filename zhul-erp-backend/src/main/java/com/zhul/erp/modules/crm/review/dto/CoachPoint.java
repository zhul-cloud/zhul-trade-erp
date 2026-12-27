package com.zhul.erp.modules.crm.review.dto;

import java.util.List;

/**
 * 点评里的一条：做得好的或最该改的
 *
 * @param name   检查项名称，如「守住价格」
 * @param text   中文说明
 * @param better 可以照用的英文改法；做得好的为 null
 * @param quotes 聊天原话
 */
public record CoachPoint(String key, String name, String text, String better, List<ItemEvidence.Quote> quotes) {
}
