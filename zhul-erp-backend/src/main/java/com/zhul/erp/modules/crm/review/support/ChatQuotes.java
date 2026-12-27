package com.zhul.erp.modules.crm.review.support;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;
import com.zhul.erp.modules.crm.chat.entity.ChatMessageDO;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 聊天交给 AI、核对 AI 引用的原话：每日复盘和聊完的点评共用一份规则 */
public final class ChatQuotes {

    private static final int QUOTE_MIN = 2;
    private static final int QUOTES_MAX = 3;

    private ChatQuotes() {
    }

    public record Message(String from, String at, String text) {
    }

    /** 从最近的往前取，合计不超过 limit 字 */
    public static List<Message> recent(List<ChatMessageDO> all, int limit) {
        List<Message> out = new ArrayList<>();
        int used = 0;
        for (int i = all.size() - 1; i >= 0; i--) {
            ChatMessageDO m = all.get(i);
            String text = m.getContent() == null ? "" : m.getContent();
            if (used + text.length() > limit && !out.isEmpty()) {
                break;
            }
            text = text.length() > limit ? text.substring(text.length() - limit) : text;
            used += text.length();
            out.add(0, new Message(m.getDirection() == ChatConstants.MINE ? "sales" : "customer", time(m), text));
        }
        return out;
    }

    /** 只留「做到」「没做到」且原话在聊天里找得到的检查项，按固定顺序 */
    public static List<ItemEvidence.Check> checks(List<OutCheck> found, List<ChatMessageDO> messages) {
        Map<String, ItemEvidence.Check> checks = new HashMap<>();
        for (OutCheck k : Objects.requireNonNullElse(found, List.<OutCheck>of())) {
            boolean judged = ReviewConstants.CHECK_YES.equals(k.result()) || ReviewConstants.CHECK_NO.equals(k.result());
            if (!judged || k.key() == null || !ReviewConstants.CHECKS.containsKey(k.key())) {
                continue;
            }
            List<ItemEvidence.Quote> quotes = Objects.requireNonNullElse(k.quotes(), List.<String>of()).stream()
                    .map(q -> quote(q, messages)).filter(Objects::nonNull).limit(QUOTES_MAX).toList();
            if (!quotes.isEmpty()) {
                checks.put(k.key(), new ItemEvidence.Check(k.key(), ReviewConstants.CHECKS.get(k.key()), k.result(), quotes));
            }
        }
        return ReviewConstants.CHECK_ORDER.stream().map(checks::get).filter(Objects::nonNull).toList();
    }

    /** AI 给出的一项检查 */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record OutCheck(String key, String result, List<String> quotes) {
    }

    /** 在聊天里找到引用的那条消息，忽略空白差异；找不到返回 null */
    private static ItemEvidence.Quote quote(String text, List<ChatMessageDO> messages) {
        String key = squash(text);
        return key.length() < QUOTE_MIN ? null : messages.stream().filter(m -> squash(m.getContent()).contains(key)).findFirst()
                .map(m -> new ItemEvidence.Quote(m.getDirection() == ChatConstants.MINE, time(m), text.trim())).orElse(null);
    }

    private static String time(ChatMessageDO m) {
        return m.getChatTime() == null || m.getChatTime().isEmpty() ? m.getChatDate().toString() : m.getChatDate() + " " + m.getChatTime();
    }

    private static String squash(String s) {
        return s == null ? "" : s.replaceAll("\\s+", "");
    }
}
