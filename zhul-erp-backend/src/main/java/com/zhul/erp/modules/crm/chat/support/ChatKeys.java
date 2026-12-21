package com.zhul.erp.modules.crm.chat.support;

import com.zhul.erp.modules.crm.chat.constants.ChatConstants;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;

/** 去重用的比较键（design D4） */
public final class ChatKeys {

    private ChatKeys() {
    }

    /** 规整：全半角统一、去掉空白与不可见字符、转小写；同一句话在截图和导出文件里只差空格时视为相同 */
    public static String normalize(String content) {
        if (content == null) {
            return "";
        }
        return Normalizer.normalize(content, Normalizer.Form.NFKC).replaceAll("[\\s\\p{Z}\\p{Cc}\\p{Cf}]+", "").toLowerCase(Locale.ROOT);
    }

    /** 内容摘要；没有文字的图片、文件按类型区分 */
    public static String contentKey(int type, String content) {
        String text = normalize(content);
        return sha256(text.isEmpty() ? "#" + type : text);
    }

    /**
     * 去重键：渠道、谁说的、日期、时间、内容，加上同键内的第几次出现；没有时间的返回 null（不自动去重）。
     * 客户不放进键里，由唯一索引的 customer_id 区分，合并客户后仍能对上。
     *
     * @param seen 这次上传里每个键已出现的次数，调用方按消息先后传入同一个
     */
    public static String dedupKey(int channel, int direction, LocalDate date, String time, String contentKey, Map<String, Integer> seen) {
        if (date == null || time == null || time.isEmpty() || direction == ChatConstants.UNKNOWN) {
            return null;
        }
        String base = sha256(channel + "|" + direction + "|" + date + "|" + time + "|" + contentKey);
        return base + "-" + seen.merge(base, 1, Integer::sum);
    }

    private static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("缺少 SHA-256", e);
        }
    }
}
