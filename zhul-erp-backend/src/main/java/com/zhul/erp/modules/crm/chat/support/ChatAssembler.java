package com.zhul.erp.modules.crm.chat.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.crm.chat.constants.ChatConstants;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * 把 AI 逐张识别的结果整理成一段聊天（design D3、D4）：日期只取真正的日期分隔，合并相邻截图首尾重叠的消息，
 * 时间倒退或接不上的地方日期留空、分组请业务员选。
 */
public final class ChatAssembler {

    /** 只重叠一条且没有时间时，至少这么长才算重叠，避免把两次「ok」合掉 */
    private static final int SINGLE_OVERLAP_MIN = 8;

    private ChatAssembler() {
    }

    /** 整理过程中的一条：separated 为这条前面紧挨着日期分隔；gap 为和上一张接不上 */
    private static final class Item {
        private ChatLine line;
        private boolean separated;
        private boolean gap;
        private LocalDate floating;
    }

    /**
     * @param parts AI 输出的 parts：按先后排列，一张长图可能切成几段，image 是原截图序号
     */
    public static ChatResult assemble(JsonNode parts, LocalDate shotDate) {
        ChatResult result = new ChatResult();
        List<Item> all = new ArrayList<>();
        for (JsonNode part : parts) {
            if (result.getContactName().isEmpty()) {
                result.setContactName(part.path("contact").asText("").strip());
            }
            if (result.getContactPhone().isEmpty()) {
                result.setContactPhone(part.path("phone").asText("").strip());
            }
            append(all, read(part, shotDate));
        }
        fillDates(all, result);
        return result;
    }

    private static List<Item> read(JsonNode part, LocalDate shotDate) {
        LocalDate floating = ChatDates.resolve(part.path("floatingDate").asText(""), shotDate);
        List<Item> items = new ArrayList<>();
        LocalDate date = null;
        boolean separated = false;
        for (JsonNode n : part.path("items")) {
            if ("date".equals(n.path("kind").asText())) {
                date = ChatDates.resolve(n.path("text").asText(""), shotDate);
                separated = true;
                continue;
            }
            ChatLine line = new ChatLine();
            line.setImage(part.path("image").asInt(1));
            line.setDirection(switch (n.path("from").asText()) {
                case "customer" -> ChatConstants.CUSTOMER;
                case "me" -> ChatConstants.MINE;
                default -> ChatConstants.UNKNOWN;
            });
            // 只有紧跟日期分隔的那条带日期，后面的在 fillDates 里沿用
            line.setDate(separated ? date : null);
            line.setTime(n.path("time").asText(""));
            line.setType(type(n.path("type").asText()));
            line.setContent(n.path("text").asText(""));
            line.setQuote(n.hasNonNull("quote") && !n.path("quote").asText().isBlank() ? n.path("quote").asText() : null);
            line.setUnclear(n.path("unclear").asBoolean(false));
            line.setTruncated(n.path("truncated").asBoolean(false));
            Item i = new Item();
            i.line = line;
            i.separated = separated;
            i.floating = floating;
            items.add(i);
            separated = false;
        }
        return items;
    }

    private static int type(String t) {
        return switch (t) {
            case "image" -> ChatConstants.IMAGE;
            case "file" -> ChatConstants.FILE;
            case "voice" -> ChatConstants.VOICE;
            case "other" -> ChatConstants.OTHER;
            default -> ChatConstants.TEXT;
        };
    }

    // ---------------------------------------------------------------- 合并重叠

    /** 只比对上一张末尾与下一张开头的连续段；接不上时下一张的第一条标 gap */
    private static void append(List<Item> all, List<Item> next) {
        if (next.isEmpty()) {
            return;
        }
        int overlap = overlap(all, next);
        for (int k = 0; k < overlap; k++) {
            Item a = all.get(all.size() - overlap + k);
            merge(a, next.get(k));
        }
        if (overlap == 0 && !all.isEmpty()) {
            next.get(0).gap = true;
        }
        all.addAll(next.subList(overlap, next.size()));
    }

    private static int overlap(List<Item> all, List<Item> next) {
        for (int n = Math.min(all.size(), next.size()); n > 0; n--) {
            boolean match = true;
            boolean sure = n > 1;
            for (int k = 0; k < n && match; k++) {
                ChatLine a = all.get(all.size() - n + k).line;
                ChatLine b = next.get(k).line;
                match = same(a, b);
                sure |= !a.getTime().isEmpty() && a.getTime().equals(b.getTime())
                        || ChatKeys.normalize(a.getContent()).length() >= SINGLE_OVERLAP_MIN;
            }
            if (match && sure) {
                return n;
            }
        }
        return 0;
    }

    private static boolean same(ChatLine a, ChatLine b) {
        if (a.getDirection() != b.getDirection() || a.getType() != b.getType()
                || (!a.getTime().isEmpty() && !b.getTime().isEmpty() && !a.getTime().equals(b.getTime()))
                || (a.getDate() != null && b.getDate() != null && !a.getDate().equals(b.getDate()))) {
            return false;
        }
        String x = ChatKeys.normalize(a.getContent());
        String y = ChatKeys.normalize(b.getContent());
        if (x.equals(y)) {
            return true;
        }
        // 没截全的一条：看得见的部分要包含在完整的那条里
        return (a.isTruncated() && !x.isEmpty() && y.contains(x)) || (b.isTruncated() && !y.isEmpty() && x.contains(y));
    }

    /** 重叠的两条留完整的那条，日期、时间、引用互相补 */
    private static void merge(Item a, Item b) {
        ChatLine x = a.line;
        ChatLine y = b.line;
        boolean takeNext = (x.isTruncated() && !y.isTruncated())
                || (x.isTruncated() == y.isTruncated() && x.isUnclear() && !y.isUnclear());
        ChatLine keep = takeNext ? y : x;
        ChatLine other = takeNext ? x : y;
        if (keep.getDate() == null) {
            keep.setDate(other.getDate());
        }
        if (keep.getTime().isEmpty()) {
            keep.setTime(other.getTime());
        }
        if (keep.getQuote() == null) {
            keep.setQuote(other.getQuote());
        }
        a.line = keep;
        a.separated |= b.separated;
    }

    // ---------------------------------------------------------------- 日期

    private static void fillDates(List<Item> all, ChatResult result) {
        LocalDate date = null;
        String prevTime = "";
        ChatResult.DateGroup group = null;
        int seq = 0;
        for (Item i : all) {
            ChatLine line = i.line;
            String time = line.getTime();
            String reason = null;
            if (i.separated) {
                date = line.getDate();
                reason = ChatResult.DateGroup.TOP;
            } else if (i.gap) {
                date = null;
                reason = ChatResult.DateGroup.GAP;
            } else if (!time.isEmpty() && time.compareTo(prevTime) < 0) {
                // 同一日期下时间倒退：漏了日期分隔，从这条起不再沿用
                date = null;
                reason = ChatResult.DateGroup.CROSS;
            } else if (group == null) {
                reason = ChatResult.DateGroup.TOP;
            }
            line.setDate(date);
            if (date != null) {
                group = null;
            } else {
                if (reason != null) {
                    group = new ChatResult.DateGroup();
                    group.setId(result.getGroups().size() + 1);
                    group.setReason(reason);
                    group.setPrevTime(ChatResult.DateGroup.CROSS.equals(reason) ? prevTime : null);
                    group.setTime(time);
                    group.setHint(i.floating);
                    result.getGroups().add(group);
                }
                group.setCount(group.getCount() + 1);
                line.setGroup(group.getId());
            }
            prevTime = !time.isEmpty() ? time : i.separated || i.gap ? "" : prevTime;
            line.setSeq(++seq);
            result.getMessages().add(line);
        }
    }
}
